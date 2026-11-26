const crypto = require('crypto');

const createPaymentController = (database) => {
  const simulatorEnabled = () => process.env.NODE_ENV !== 'production' && process.env.ENABLE_PAYMENT_SIMULATOR === 'true';
  const validAmount = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 10000000 && Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;
  const checkIdempotency = async (key, type, req) => {
    if (!key) return null;
    if (typeof key !== 'string' || key.length > 200) throw Object.assign(new Error('Invalid idempotency key'), { status: 400 });
    const table = { payment: 'payments', refund: 'refunds', wallet: 'wallet_transactions' }[type];
    const row = await database.get(`SELECT * FROM ${table} WHERE idempotency_key = ?`, [key]);
    if (!row) return null;
    let ownerId = row.user_id;
    if (type === 'payment') ownerId = (await database.get('SELECT user_id FROM orders WHERE order_id = ?', [row.order_id]))?.user_id;
    if (type === 'refund') ownerId = (await database.get('SELECT o.user_id FROM orders o JOIN payments p ON p.order_id = o.order_id WHERE p.payment_id = ?', [row.payment_id]))?.user_id;
    const matches = type === 'payment'
      ? String(row.order_id) === String(req.body.order_id) && row.payment_method === req.body.payment_method
      : type === 'refund'
        ? String(row.payment_id) === String(req.body.payment_id) && Number(row.amount) === req.body.amount && row.reason === req.body.reason
        : Number(row.amount) === req.body.amount && String(row.user_id) === String(req.body.user_id);
    if ((String(ownerId) !== String(req.userId) && req.role !== 'admin') || !matches) {
      throw Object.assign(new Error('Idempotency key is already used for another request.'), { status: 409 });
    }
    return row;
  };

  // Helper to log platform financial event
  const logFinancialEvent = async (entityType, entityId, action, actor, metadata = {}) => {
    try {
      await database.run(
        `INSERT INTO financial_events (entity_type, entity_id, action, actor, metadata)
         VALUES (?, ?, ?, ?, ?)`,
        [entityType, entityId, action, actor, JSON.stringify(metadata)]
      );
    } catch (err) {
      console.error('[Financial Event Log Error]:', err.message);
    }
  };

  // Helper to log Phase 7 telemetry event
  const logTelemetryEvent = async (eventName, userId, productId, categoryId, metadata = {}) => {
    try {
      const sessionId = metadata.session_id || 'mock-session-id';
      await database.run(
        `INSERT INTO analytics_events (event_name, user_id, session_id, product_id, category_id, metadata)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [eventName, userId, sessionId, productId, categoryId, JSON.stringify(metadata)]
      );
    } catch (err) {
      console.error('[Telemetry Event Log Error]:', err.message);
    }
  };

  // Helper to get platform commission settings
  const getCommissionSettings = async () => {
    const settings = await database.all("SELECT key, value FROM platform_settings");
    const map = {};
    settings.forEach(s => { map[s.key] = parseFloat(s.value); });
    return {
      pct: map.commission_percentage ?? 10.0,
      flat: map.fixed_transaction_fee ?? 15.0,
      min: map.minimum_commission ?? 0.0,
      max: map.maximum_commission ?? 10000.0
    };
  };

  return {
    // ─── Initiate Payment ───
    initiatePayment: async (req, res) => {
      if (!simulatorEnabled() || req.role !== 'admin') {
        return res.status(503).json({ message: 'Online payments are unavailable. Please use cash on delivery.' });
      }
      const { order_id, payment_method } = req.body;
      const idempotencyKey = req.headers['x-idempotency-key'] || req.body.idempotency_key;

      if (!order_id || !payment_method) {
        return res.status(400).json({ message: 'Order ID and payment method are required.' });
      }

      try {
        // 1. Idempotency Check
        const existing = await checkIdempotency(idempotencyKey, 'payment', req);
        if (existing) {
          return res.status(200).json(existing);
        }

        // 2. Fetch Order
        const order = await database.get("SELECT * FROM orders WHERE order_id = ?", [order_id]);
        if (!order) {
          return res.status(404).json({ message: 'Order not found.' });
        }

        if (order.user_id !== req.userId && req.role !== 'admin') {
          return res.status(403).json({ message: 'Forbidden. You do not own this order.' });
        }

        // 3. Check order paid status
        if (['cancelled', 'returned'].includes(order.status) || ['paid', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
          return res.status(400).json({ message: 'Order has already been paid.' });
        }

        // Check if there is already an active successful payment attempt
        const activePayment = await database.get(
          "SELECT * FROM payments WHERE order_id = ? AND status IN ('captured', 'completed')",
          [order_id]
        );
        if (activePayment) {
          return res.status(400).json({ message: 'Order has an active successful payment.' });
        }

        const amount = order.total_amount;

        // 4. If WALLET payment, check ledger balance
        if (payment_method === 'WALLET') {
          const ledgerSum = await database.get(
            `SELECT SUM(CASE WHEN type IN ('deposit', 'refund', 'adjustment_credit') THEN amount ELSE -amount END) AS balance 
             FROM wallet_transactions WHERE user_id = ?`,
            [req.userId]
          );
          const currentBalance = ledgerSum ? (ledgerSum.balance || 0) : 0;
          if (currentBalance < amount) {
            return res.status(400).json({ message: 'Insufficient wallet balance.' });
          }
        }

        // 5. Generate transaction reference
        const ref = 'PAY-' + crypto.randomBytes(8).toString('hex').toUpperCase();

        // 6. Insert payment row
        await database.run('BEGIN TRANSACTION');
        try {
          const result = await database.run(
            `INSERT INTO payments (order_id, payment_method, status, amount, transaction_reference, idempotency_key)
             VALUES (?, ?, 'created', ?, ?, ?)`,
            [order_id, payment_method, amount, ref, idempotencyKey || null]
          );
          const payment_id = result.lastID;

          // Update order's payment method in case of retry switch
          await database.run("UPDATE orders SET payment_method = ? WHERE order_id = ?", [payment_method, order_id]);

          // Log payment events
          await database.run(
            `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
             VALUES (?, NULL, 'created', 'customer', ?)`,
            [payment_id, JSON.stringify({ message: 'Payment initiated by customer.' })]
          );

          await logFinancialEvent('payment', payment_id, 'payment_created', 'customer', { order_id, amount });
          await logTelemetryEvent('payment_initiated', req.userId, null, null, { order_id, payment_id, amount });

          await database.run('COMMIT');

          const newPayment = await database.get("SELECT * FROM payments WHERE payment_id = ?", [payment_id]);
          return res.status(201).json(newPayment);
        } catch (trxErr) {
          await database.run('ROLLBACK');
          throw trxErr;
        }
      } catch (err) {
        console.error('[Payment initiate error]:', err.message);
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Simulate Gateway Payment Outcome ───
    simulatePayment: async (req, res) => {
      if (!simulatorEnabled() || req.role !== 'admin') {
        return res.status(503).json({ message: 'Online payments are unavailable. Please use cash on delivery.' });
      }
      const { payment_id, outcome, failure_reason } = req.body;

      if (!payment_id || !outcome) {
        return res.status(400).json({ message: 'Payment ID and outcome are required.' });
      }

      try {
        const payment = await database.get("SELECT * FROM payments WHERE payment_id = ?", [payment_id]);
        if (!payment) {
          return res.status(404).json({ message: 'Payment record not found.' });
        }

        if (payment.status === 'completed' || payment.status === 'failed') {
          return res.status(400).json({ message: `Payment is already in final state: ${payment.status}` });
        }

        const order = await database.get("SELECT * FROM orders WHERE order_id = ?", [payment.order_id]);
        if (!order) {
          return res.status(404).json({ message: 'Associated order not found.' });
        }

        const prevStatus = payment.status;
        let newStatus = 'processing';
        let orderPaymentStatus = 'pending';
        let orderStatus = order.status;

        if (outcome === 'success') {
          newStatus = 'completed';
          orderPaymentStatus = 'paid';
          orderStatus = 'processing'; // Transition to Confirmed/Processing
        } else if (outcome === 'failure' || outcome === 'timeout') {
          newStatus = 'failed';
          orderPaymentStatus = 'failed';
        } else if (outcome === 'cancelled') {
          newStatus = 'cancelled';
          orderPaymentStatus = 'failed';
        } else if (outcome === 'expired') {
          newStatus = 'expired';
          orderPaymentStatus = 'failed';
        } else if (outcome === 'pending') {
          newStatus = 'processing';
          orderPaymentStatus = 'pending';
        }

        await database.run('BEGIN TRANSACTION');
        try {
          // 1. Update Payment Status
          await database.run(
            `UPDATE payments 
             SET status = ?, gateway_outcome = ?, failure_reason = ?, updated_at = datetime('now')
             WHERE payment_id = ?`,
            [newStatus, outcome, failure_reason || null, payment_id]
          );

          // 2. Log Payment Event
          await database.run(
            `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
             VALUES (?, ?, ?, 'system', ?)`,
            [payment_id, prevStatus, newStatus, JSON.stringify({ outcome, failure_reason })]
          );

          // 3. Update Order Status
          await database.run(
            `UPDATE orders 
             SET payment_status = ?, status = ?, updated_at = datetime('now')
             WHERE order_id = ?`,
            [orderPaymentStatus, orderStatus, payment.order_id]
          );

          // Log order audit event
          await database.run(
            `INSERT INTO order_events (order_id, status, message)
             VALUES (?, ?, ?)`,
            [payment.order_id, orderStatus === 'pending' ? 'placed' : orderStatus, `Order status synced. Payment: ${orderPaymentStatus}.`]
          );

          // 4. Financial Audit Event & Telemetry
          if (outcome === 'success') {
            await logFinancialEvent('payment', payment_id, 'payment_completed', 'system', { order_id: payment.order_id });
            await logTelemetryEvent('payment_success', order.user_id, null, null, { order_id: payment.order_id, payment_id });

            // If WALLET payment, debit client wallet
            if (payment.payment_method === 'WALLET') {
              const walletRef = `order:${payment.order_id}`;
              const walletIdempotency = `wallet-debit-${payment.payment_id}`;
              const walletInsert = await database.run(
                `INSERT INTO wallet_transactions (user_id, type, amount, reference_id, idempotency_key)
                 VALUES (?, 'payment', ?, ?, ?)`,
                [order.user_id, payment.amount, walletRef, walletIdempotency]
              );
              const walletTxRow = { id: walletInsert.lastID };
              await logFinancialEvent('wallet_transaction', walletTxRow.id, 'wallet_debited', 'system', { user_id: order.user_id, amount: payment.amount });
              await logTelemetryEvent('wallet_debit', order.user_id, null, null, { order_id: payment.order_id, amount: payment.amount });
            }

            // 5. Generate protected Payout records for each supplier in the order
            const orderItems = await database.all("SELECT * FROM order_items WHERE order_id = ?", [payment.order_id]);
            const supplierGroups = {};
            orderItems.forEach(item => {
              if (!supplierGroups[item.supplier_id]) supplierGroups[item.supplier_id] = 0;
              supplierGroups[item.supplier_id] += Number(item.line_total);
            });

            const comms = await getCommissionSettings();

            for (const [supplierId, itemTotal] of Object.entries(supplierGroups)) {
              let commission = (itemTotal * comms.pct / 100);
              if (commission < comms.min) commission = comms.min;
              if (commission > comms.max) commission = comms.max;
              commission = Math.round(Math.min(Number(itemTotal), Math.max(0, commission)) * 100) / 100;
              const flatFee = Math.round(Math.min(Math.max(0, Number(comms.flat)), Number(itemTotal) - commission) * 100) / 100;
              const netPayout = Math.round((Number(itemTotal) - commission - flatFee) * 100) / 100;

              const payoutIdempotency = `payout-${payment.order_id}-${supplierId}`;
              const payoutInsert = await database.run(
                `INSERT INTO supplier_payouts (supplier_id, order_id, amount, commission_deducted, platform_fee_deducted, status, timeline, idempotency_key)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [supplierId, payment.order_id, netPayout, commission, flatFee, order.status === 'delivered' ? 'scheduled' : 'pending', JSON.stringify({ created_at: new Date() }), payoutIdempotency]
              );
              const payoutRow = { id: payoutInsert.lastID };
              await logFinancialEvent('payout', payoutRow.id, 'payout_created', 'system', { supplier_id: supplierId, amount: netPayout });
            }
          } else {
            await logFinancialEvent('payment', payment_id, 'payment_failed', 'system', { order_id: payment.order_id, reason: failure_reason });
            await logTelemetryEvent('payment_failed', order.user_id, null, null, { order_id: payment.order_id, payment_id, reason: failure_reason });
          }

          await database.run('COMMIT');
          return res.status(200).json({ message: 'Payment state transitioned successfully.', status: newStatus });
        } catch (trxErr) {
          await database.run('ROLLBACK');
          throw trxErr;
        }
      } catch (err) {
        console.error('[Payment simulation error]:', err.message);
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Switch Method & Retry Payment ───
    retryPayment: async (req, res) => {
      if (!simulatorEnabled() || req.role !== 'admin') {
        return res.status(503).json({ message: 'Online payments are unavailable. Please use cash on delivery.' });
      }
      const { order_id, payment_method } = req.body;
      const idempotencyKey = req.headers['x-idempotency-key'] || req.body.idempotency_key;

      if (!order_id || !payment_method) {
        return res.status(400).json({ message: 'Order ID and payment method are required.' });
      }

      try {
        // 1. Idempotency Check
        const existing = await checkIdempotency(idempotencyKey, 'payment', req);
        if (existing) {
          return res.status(200).json(existing);
        }

        const order = await database.get("SELECT * FROM orders WHERE order_id = ?", [order_id]);
        if (!order) {
          return res.status(404).json({ message: 'Order not found.' });
        }

        if (order.user_id !== req.userId && req.role !== 'admin') {
          return res.status(403).json({ message: 'Forbidden.' });
        }

        if (['cancelled', 'returned'].includes(order.status) || ['paid', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
          return res.status(400).json({ message: 'Order is already paid.' });
        }

        // Limit retries if too many failures in 5 mins
        const recentFailures = await database.get(
          `SELECT COUNT(*) AS count FROM payments 
           WHERE order_id = ? AND status = 'failed' AND created_at > datetime('now', '-5 minutes')`,
          [order_id]
        );
        if (recentFailures && recentFailures.count >= 5) {
          return res.status(429).json({ message: 'Too many payment attempts. Please retry in 5 minutes.' });
        }

        const amount = order.total_amount;

        // WALLET balance check
        if (payment_method === 'WALLET') {
          const ledgerSum = await database.get(
            `SELECT SUM(CASE WHEN type IN ('deposit', 'refund', 'adjustment_credit') THEN amount ELSE -amount END) AS balance 
             FROM wallet_transactions WHERE user_id = ?`,
            [req.userId]
          );
          const currentBalance = ledgerSum ? (ledgerSum.balance || 0) : 0;
          if (currentBalance < amount) {
            return res.status(400).json({ message: 'Insufficient wallet balance.' });
          }
        }

        const ref = 'PAY-' + crypto.randomBytes(8).toString('hex').toUpperCase();

        await database.run('BEGIN TRANSACTION');
        try {
          const result = await database.run(
            `INSERT INTO payments (order_id, payment_method, status, amount, transaction_reference, idempotency_key)
             VALUES (?, ?, 'created', ?, ?, ?)`,
            [order_id, payment_method, amount, ref, idempotencyKey || null]
          );
          const payment_id = result.lastID;

          await database.run("UPDATE orders SET payment_method = ?, payment_status = 'pending' WHERE order_id = ?", [payment_method, order_id]);

          await database.run(
            `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
             VALUES (?, NULL, 'created', 'customer', ?)`,
            [payment_id, JSON.stringify({ message: 'Payment retried / method switched.' })]
          );

          await logFinancialEvent('payment', payment_id, 'payment_created', 'customer', { order_id, amount, is_retry: true });
          await logTelemetryEvent('payment_retry', req.userId, null, null, { order_id, payment_id });

          await database.run('COMMIT');

          const newPayment = await database.get("SELECT * FROM payments WHERE payment_id = ?", [payment_id]);
          return res.status(201).json(newPayment);
        } catch (trxErr) {
          await database.run('ROLLBACK');
          throw trxErr;
        }
      } catch (err) {
        console.error('[Payment retry error]:', err.message);
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Request Refund ───
    requestRefund: async (req, res) => {
      const { payment_id, amount, reason } = req.body;
      const key = req.headers['x-idempotency-key'] || req.body.idempotency_key;
      if (!payment_id || !validAmount(amount) || typeof reason !== 'string' || !reason.trim()) {
        return res.status(400).json({ message: 'Payment ID, positive amount and reason are required.' });
      }
      let transaction = false;
      try {
        const existing = await checkIdempotency(key, 'refund', req);
        if (existing) return res.status(200).json(existing);
        await database.run('BEGIN TRANSACTION'); transaction = true;
        const payment = await database.get('SELECT * FROM payments WHERE payment_id = ?' + (database.isPostgres ? ' FOR UPDATE' : ''), [payment_id]);
        if (!payment || !['completed', 'captured', 'partially_refunded'].includes(payment.status)) {
          await database.run('ROLLBACK'); transaction = false;
          return res.status(400).json({ message: 'Refunds require a successful payment with a remaining balance.' });
        }
        const order = await database.get('SELECT user_id FROM orders WHERE order_id = ?', [payment.order_id]);
        if (!order || (String(order.user_id) !== String(req.userId) && req.role !== 'admin')) {
          await database.run('ROLLBACK'); transaction = false;
          return res.status(403).json({ message: 'You do not own this payment.' });
        }
        const used = await database.get("SELECT COALESCE(SUM(amount), 0) AS total FROM refunds WHERE payment_id = ? AND status IN ('requested','approved','processing','completed')", [payment_id]);
        if (Math.round((Number(used.total) + amount) * 100) > Math.round(Number(payment.amount) * 100)) {
          await database.run('ROLLBACK'); transaction = false;
          return res.status(400).json({ message: 'Refund amount exceeds captured payment total.' });
        }
        const result = await database.run("INSERT INTO refunds (payment_id, amount, reason, status, idempotency_key) VALUES (?, ?, ?, 'requested', ?)", [payment_id, amount, reason, key || null]);
        await logFinancialEvent('refund', result.lastID, 'refund_requested', 'customer', { payment_id, amount, user_id: req.userId });
        const refund = await database.get('SELECT * FROM refunds WHERE refund_id = ?', [result.lastID]);
        await database.run('COMMIT'); transaction = false;
        return res.status(201).json(refund);
      } catch (error) {
        if (transaction) await database.run('ROLLBACK');
        return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to request refund. Please retry.' });
      }
    },

    // ─── Wallet Deposit ───
    walletDeposit: async (req, res) => {
      if (req.role !== 'admin') return res.status(403).json({ message: 'Wallet top-ups require verified settlement and are currently unavailable.' });
      const { amount, user_id, reason } = req.body;
      if (!Number.isInteger(user_id) || user_id < 1 || typeof reason !== 'string' || reason.trim().length < 10) {
        return res.status(400).json({ message: 'A customer user_id and a reason of at least 10 characters are required for an audited adjustment.' });
      }
      const idempotencyKey = req.headers['x-idempotency-key'] || req.body.idempotency_key;

      if (!validAmount(amount)) {
        return res.status(400).json({ message: 'Positive amount is required.' });
      }

      try {
        const existing = await checkIdempotency(idempotencyKey, 'wallet', req);
        if (existing) {
          return res.status(200).json(existing);
        }

        const result = await database.run(
          `INSERT INTO wallet_transactions (user_id, type, amount, reference_id, idempotency_key)
           VALUES (?, 'adjustment_credit', ?, ?, ?)`,
          [user_id, amount, `admin:${req.userId}:${reason.trim()}`, idempotencyKey || null]
        );
        const txId = result.lastID;

        await logFinancialEvent('wallet_transaction', txId, 'wallet_credited', 'admin', { user_id, amount, actor_user_id: req.userId, reason });
        await logTelemetryEvent('wallet_credit', req.userId, null, null, { amount });

        const tx = await database.get("SELECT * FROM wallet_transactions WHERE id = ?", [txId]);
        return res.status(201).json(tx);
      } catch (err) {
        console.error('[Wallet deposit error]:', err.message);
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Wallet Balance ───
    getWalletBalance: async (req, res) => {
      try {
        const ledgerSum = await database.get(
          `SELECT SUM(CASE WHEN type IN ('deposit', 'refund', 'adjustment_credit') THEN amount ELSE -amount END) AS balance 
           FROM wallet_transactions WHERE user_id = ?`,
          [req.userId]
        );
        const balance = ledgerSum ? (ledgerSum.balance || 0) : 0;
        return res.status(200).json({ balance });
      } catch (err) {
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Wallet History ───
    getWalletHistory: async (req, res) => {
      try {
        const list = await database.all(
          "SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC",
          [req.userId]
        );
        return res.status(200).json(list);
      } catch (err) {
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Customer Transaction History ───
    getTransactionHistory: async (req, res) => {
      try {
        const paymentsList = await database.all(
          `SELECT p.*, o.order_number 
           FROM payments p
           JOIN orders o ON p.order_id = o.order_id
           WHERE o.user_id = ? 
           ORDER BY p.created_at DESC`,
          [req.userId]
        );

        const refundsList = await database.all(
          `SELECT r.*, p.transaction_reference, o.order_number
           FROM refunds r
           JOIN payments p ON r.payment_id = p.payment_id
           JOIN orders o ON p.order_id = o.order_id
           WHERE o.user_id = ?
           ORDER BY r.created_at DESC`,
          [req.userId]
        );

        return res.status(200).json({ payments: paymentsList, refunds: refundsList });
      } catch (err) {
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    // ─── Admin: Mark COD Cash as Collected ───
    // Decision: COD cash is considered "paid" the moment admin confirms physical collection.
    // A payment row is created with method=COD, status=completed, and the order is moved to paid.
    // This gives a full audit trail without requiring a real payment gateway.
    markCodCollected: async (req, res) => {
      if (req.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden. Admin access required.' });
      }

      const { order_id, notes } = req.body;
      if (!order_id) {
        return res.status(400).json({ message: 'order_id is required' });
      }

      try {
        const order = await database.get('SELECT * FROM orders WHERE order_id = ?', [order_id]);
        if (!order) {
          return res.status(404).json({ message: 'Order not found.' });
        }

        if (order.payment_method !== 'COD') {
          return res.status(400).json({ message: 'Order is not a COD order.' });
        }

        if (['cancelled', 'returned'].includes(order.status) || ['paid', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
          return res.status(400).json({ message: 'COD cash has already been marked as collected for this order.' });
        }

        const ref = 'COD-' + crypto.randomBytes(8).toString('hex').toUpperCase();

        await database.run('BEGIN TRANSACTION');
        try {
          // Create a completed payment record for COD collection
          const result = await database.run(
            `INSERT INTO payments (order_id, payment_method, status, amount, transaction_reference, idempotency_key)
             VALUES (?, 'COD', 'completed', ?, ?, ?)`,
            [order_id, order.total_amount, ref, `cod-collect-${order_id}`]
          );
          const payment_id = result.lastID;

          // Log payment state event
          await database.run(
            `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
             VALUES (?, NULL, 'completed', 'admin', ?)`,
            [payment_id, JSON.stringify({ message: 'COD cash collected by admin.', notes: notes || null, admin_id: req.userId })]
          );

          // Update order payment status to paid
          await database.run(
            `UPDATE orders SET payment_status = 'paid', updated_at = datetime('now') WHERE order_id = ?`,
            [order_id]
          );

          // Log order event for audit trail
          await database.run(
            `INSERT INTO order_events (order_id, status, message)
             VALUES (?, ?, ?)`,
            [order_id, order.status === 'pending' ? 'placed' : order.status, `COD cash collected by admin (ref: ${ref}). ${notes ? 'Notes: ' + notes : ''}`]
          );

          await logFinancialEvent('payment', payment_id, 'cod_cash_collected', 'admin', {
            order_id,
            amount: order.total_amount,
            admin_id: req.userId,
            notes: notes || null
          });
          await logTelemetryEvent('cod_collected', req.userId, null, null, { order_id, payment_id });

          // Generate payout records for suppliers now that cash is confirmed
          const orderItems = await database.all('SELECT * FROM order_items WHERE order_id = ?', [order_id]);
          const supplierGroups = {};
          orderItems.forEach(item => {
            if (!supplierGroups[item.supplier_id]) supplierGroups[item.supplier_id] = 0;
            supplierGroups[item.supplier_id] += Number(item.line_total);
          });

          const comms = await getCommissionSettings();
          for (const [supplierId, itemTotal] of Object.entries(supplierGroups)) {
            let commission = (itemTotal * comms.pct / 100);
            if (commission < comms.min) commission = comms.min;
            if (commission > comms.max) commission = comms.max;
            commission = Math.round(Math.min(Number(itemTotal), Math.max(0, commission)) * 100) / 100;
              const flatFee = Math.round(Math.min(Math.max(0, Number(comms.flat)), Number(itemTotal) - commission) * 100) / 100;
              const netPayout = Math.round((Number(itemTotal) - commission - flatFee) * 100) / 100;

            const payoutIdempotency = `payout-${order_id}-${supplierId}-cod`;
            // Only create if payout doesn't already exist
            const existingPayout = await database.get(
              'SELECT payout_id FROM supplier_payouts WHERE idempotency_key = ?',
              [payoutIdempotency]
            );
            if (!existingPayout) {
              await database.run(
                `INSERT INTO supplier_payouts (supplier_id, order_id, amount, commission_deducted, platform_fee_deducted, status, timeline, idempotency_key)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [supplierId, order_id, netPayout, commission, flatFee, order.status === 'delivered' ? 'scheduled' : 'pending', JSON.stringify({ created_at: new Date() }), payoutIdempotency]
              );
            }
          }

          await database.run('COMMIT');
          const updatedOrder = await database.get('SELECT payment_status, payment_method FROM orders WHERE order_id = ?', [order_id]);
          return res.status(200).json({
            message: 'COD cash marked as collected. Order payment status updated to paid.',
            transaction_reference: ref,
            payment_id,
            payment_status: updatedOrder.payment_status
          });
        } catch (trxErr) {
          await database.run('ROLLBACK');
          throw trxErr;
        }
      } catch (err) {
        console.error('[COD collect error]:', err.message);
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    }
  };
};

module.exports = { createPaymentController: require('../services/controllerScope').scopeController(createPaymentController) };
