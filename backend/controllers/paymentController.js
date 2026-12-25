const { safeErrorMetadata } = require('../middleware/logger');
const crypto = require('crypto');
const { indiaDateOffset } = require('../services/indiaDate');
const { getCheckoutSettings, getAvailablePaymentMethods, isOnlineGatewayConfigured } = require('../services/checkoutSettings');

const createPaymentController = (database, integrations = {}) => {
  const recentPaymentFailureCutoff = database.isPostgres
    ? "CURRENT_TIMESTAMP - INTERVAL '5 minutes'"
    : "datetime('now', '-5 minutes')";
  const simulatorEnabled = () => process.env.NODE_ENV !== 'production' && process.env.ENABLE_PAYMENT_SIMULATOR === 'true';
  const razorpayEnabled = () => isOnlineGatewayConfigured();
  const validAmount = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 10000000 && Math.abs(value * 100 - Math.round(value * 100)) < 0.00001;
  let razorpayClient = integrations.razorpayClient || null;
  const getRazorpayClient = () => {
    if (!razorpayEnabled()) return null;
    if (!razorpayClient) {
      const Razorpay = require('razorpay');
      razorpayClient = new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
    }
    return razorpayClient;
  };
  const paymentForClient = (payment) => ({
    payment_id: payment.payment_id,
    status: payment.status,
    provider: payment.provider,
    provider_order_id: payment.provider_order_id,
    key_id: process.env.RAZORPAY_KEY_ID,
    amount_paise: Math.round(Number(payment.amount) * 100),
    currency: 'INR'
  });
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
      console.error('[Financial Event Log Error]:', safeErrorMetadata(err));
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
      console.error('[Telemetry Event Log Error]:', safeErrorMetadata(err));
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

  const initiateRazorpayPayment = async (req, res, order, paymentMethod, idempotencyKey) => {
    let payment;
    try {
      const existing = await checkIdempotency(idempotencyKey, 'payment', req);
      if (existing) {
        if (existing.provider_order_id) return res.status(200).json(paymentForClient(existing));
        if (existing.status === 'failed') {
          return res.status(409).json({ message: 'This payment attempt failed. Start a new attempt to continue.' });
        }
        payment = existing;
      }

      if (!payment) {
        const active = await database.get(
          "SELECT * FROM payments WHERE order_id = ? AND provider = 'razorpay' AND status IN ('created', 'initiated', 'processing') ORDER BY payment_id DESC LIMIT 1",
          [order.order_id]
        );
        if (active?.provider_order_id) return res.status(200).json(paymentForClient(active));
        if (active) payment = active;
      }

      if (!payment) {
        const amount = Number(order.total_amount);
        if (!validAmount(amount)) return res.status(400).json({ message: 'Order amount cannot be processed.' });
        await database.run('BEGIN TRANSACTION');
        try {
          const result = await database.run(
            `INSERT INTO payments (order_id, payment_method, status, amount, idempotency_key, provider, gateway_outcome)
             VALUES (?, ?, 'created', ?, ?, 'razorpay', 'pending')`,
            [order.order_id, paymentMethod, amount, idempotencyKey || null]
          );
          const paymentId = result.lastID;
          await database.run("UPDATE orders SET payment_method = ?, payment_status = 'pending' WHERE order_id = ?", [paymentMethod, order.order_id]);
          await database.run(
            `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
             VALUES (?, NULL, 'created', 'customer', ?)`,
            [paymentId, JSON.stringify({ provider: 'razorpay', message: 'Razorpay payment order requested.' })]
          );
          await database.run('COMMIT');
          payment = await database.get('SELECT * FROM payments WHERE payment_id = ?', [paymentId]);
        } catch (error) {
          await database.run('ROLLBACK');
          throw error;
        }
      }

      if (payment.provider_order_id) return res.status(200).json(paymentForClient(payment));
      const providerOrder = await getRazorpayClient().orders.create({
        amount: Math.round(Number(payment.amount) * 100),
        currency: 'INR',
        receipt: `pay_${payment.payment_id}`,
        notes: { local_order_id: String(order.order_id), payment_id: String(payment.payment_id) }
      });
      if (!providerOrder?.id || Number(providerOrder.amount) !== Math.round(Number(payment.amount) * 100) || providerOrder.currency !== 'INR') {
        throw new Error('Razorpay returned an invalid payment order.');
      }
      await database.run(
        "UPDATE payments SET provider_order_id = ?, status = 'initiated', gateway_outcome = 'pending', updated_at = datetime('now') WHERE payment_id = ?",
        [providerOrder.id, payment.payment_id]
      );
      const updated = await database.get('SELECT * FROM payments WHERE payment_id = ?', [payment.payment_id]);
      return res.status(201).json(paymentForClient(updated));
    } catch (error) {
      if (payment?.payment_id) {
        await database.run(
          "UPDATE payments SET status = 'failed', gateway_outcome = 'failure', failure_reason = 'Unable to create provider payment order', updated_at = datetime('now') WHERE payment_id = ? AND provider_order_id IS NULL",
          [payment.payment_id]
        ).catch(() => {});
      }
      console.error('[Razorpay order creation error]:', safeErrorMetadata(error));
      return res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to start online payment. Please retry or choose cash on delivery.' });
    }
  };

  const settleRazorpayPayment = async ({ payment, providerPaymentId, actor, webhookEvent }) => {
    await database.run('BEGIN TRANSACTION');
    try {
      const lock = database.isPostgres ? ' FOR UPDATE' : '';
      const current = await database.get(`SELECT * FROM payments WHERE payment_id = ?${lock}`, [payment.payment_id]);
      if (!current || current.provider !== 'razorpay') throw Object.assign(new Error('Payment record not found.'), { status: 404 });
      if (current.provider_payment_id && current.provider_payment_id !== providerPaymentId) {
        throw Object.assign(new Error('Payment was already settled with a different provider transaction.'), { status: 409 });
      }
      if (['completed', 'captured'].includes(current.status)) {
        if (webhookEvent) {
          await database.run('INSERT INTO razorpay_webhook_events (event_id, event_type) VALUES (?, ?)', [webhookEvent.id, webhookEvent.type]);
        }
        await database.run('COMMIT');
        return { duplicate: true, status: current.status };
      }
      const order = await database.get(`SELECT * FROM orders WHERE order_id = ?${lock}`, [current.order_id]);
      if (!order) throw Object.assign(new Error('Associated order not found.'), { status: 404 });
      if (Math.round(Number(current.amount) * 100) !== Math.round(Number(order.total_amount) * 100)) {
        throw Object.assign(new Error('Payment amount does not match the order.'), { status: 409 });
      }

      await database.run(
        `UPDATE payments SET status = 'completed', gateway_outcome = 'success', failure_reason = NULL,
           provider_payment_id = ?, transaction_reference = ?, updated_at = datetime('now') WHERE payment_id = ?`,
        [providerPaymentId, providerPaymentId, current.payment_id]
      );
      await database.run(
        `UPDATE orders
         SET payment_status = 'paid',
             status = CASE WHEN status IN ('pending', 'processing') THEN 'confirmed' ELSE status END,
             updated_at = datetime('now')
         WHERE order_id = ?`,
        [current.order_id]
      );
      const nextOrderStatus = ['pending', 'processing'].includes(order.status) ? 'confirmed' : order.status;
      await database.run(
        `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata)
         VALUES (?, ?, 'completed', 'system', ?)`,
        [current.payment_id, current.status, JSON.stringify({ provider: 'razorpay', provider_payment_id: providerPaymentId, confirmed_by: actor })]
      );
      await database.run(
        `INSERT INTO order_events (order_id, status, message) VALUES (?, ?, ?)`,
        [current.order_id, nextOrderStatus, 'Online payment captured by Razorpay.']
      );
      await logFinancialEvent('payment', current.payment_id, 'payment_completed', 'system', { order_id: current.order_id, provider: 'razorpay', provider_payment_id: providerPaymentId });
      await logTelemetryEvent('payment_success', order.user_id, null, null, { order_id: current.order_id, payment_id: current.payment_id, provider: 'razorpay' });
      await logTelemetryEvent('purchase_complete', order.user_id, null, null, { order_id: current.order_id, payment_id: current.payment_id, payment_method: current.payment_method });

      const orderItems = await database.all('SELECT * FROM order_items WHERE order_id = ?', [current.order_id]);
      const supplierGroups = {};
      orderItems.forEach((item) => {
        supplierGroups[item.supplier_id] = (supplierGroups[item.supplier_id] || 0) + Number(item.line_total);
      });
      const comms = await getCommissionSettings();
      for (const [supplierId, itemTotal] of Object.entries(supplierGroups)) {
        const payoutKey = `payout-${current.order_id}-${supplierId}`;
        const existingPayout = await database.get('SELECT payout_id FROM supplier_payouts WHERE idempotency_key = ?', [payoutKey]);
        if (existingPayout) continue;
        let commission = itemTotal * comms.pct / 100;
        if (commission < comms.min) commission = comms.min;
        if (commission > comms.max) commission = comms.max;
        commission = Math.round(Math.min(itemTotal, Math.max(0, commission)) * 100) / 100;
        const flatFee = Math.round(Math.min(Math.max(0, Number(comms.flat)), itemTotal - commission) * 100) / 100;
        const netPayout = Math.round((itemTotal - commission - flatFee) * 100) / 100;
        const result = await database.run(
          `INSERT INTO supplier_payouts (supplier_id, order_id, amount, commission_deducted, platform_fee_deducted, status, timeline, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [supplierId, current.order_id, netPayout, commission, flatFee, ['completed', 'delivered'].includes(order.status) ? 'scheduled' : 'pending', JSON.stringify({ created_at: new Date() }), payoutKey]
        );
        await logFinancialEvent('payout', result.lastID, 'payout_created', 'system', { supplier_id: supplierId, amount: netPayout, provider: 'razorpay' });
      }
      if (webhookEvent) {
        await database.run('INSERT INTO razorpay_webhook_events (event_id, event_type) VALUES (?, ?)', [webhookEvent.id, webhookEvent.type]);
      }
      await database.run('COMMIT');
      return { duplicate: false, status: 'completed' };
    } catch (error) {
      await database.run('ROLLBACK');
      throw error;
    }
  };

  const withDbContext = (callback) => database.withContext ? database.withContext(callback) : callback();
  const settleUdhariPayment = async ({ intent, providerPaymentId, actor, webhookEvent, capturedPayment }) => {
    const verifiedPayment=capturedPayment||await getRazorpayClient().payments.fetch(providerPaymentId);
    return withDbContext(async () => {
    await database.run('BEGIN TRANSACTION');
    try {
      const lock = database.isPostgres ? ' FOR UPDATE' : '';
      const current = await database.get(`SELECT * FROM udhari_payment_intents WHERE intent_id=?${lock}`, [intent.intent_id]);
      if (!current) throw Object.assign(new Error('Udhari payment was not found.'), { status: 404 });
      if (current.status === 'completed') {
        if (webhookEvent) await database.run('INSERT INTO razorpay_webhook_events (event_id,event_type) VALUES (?,?)', [webhookEvent.id,webhookEvent.type]);
        await database.run('COMMIT');
        return { duplicate: true };
      }
      if (current.provider_payment_id && current.provider_payment_id !== providerPaymentId) throw Object.assign(new Error('This Udhari payment was settled with a different transaction.'), { status: 409 });
      if (verifiedPayment.order_id !== current.provider_order_id || verifiedPayment.id !== providerPaymentId || Number(verifiedPayment.amount) !== Math.round(Number(current.amount) * 100) || verifiedPayment.currency !== 'INR' || verifiedPayment.status !== 'captured') {
        throw Object.assign(new Error('Razorpay capture does not match this Udhari payment.'), { status: 409 });
      }
      await database.run(`INSERT INTO udhari_entries (store_customer_id,entry_type,amount,entry_date,due_date,note,reference,created_by)
        VALUES (?,'credit',?,?,NULL,?,?,?)`, [current.store_customer_id,Number(current.amount),indiaDateOffset(),'Online Udhari repayment',String(providerPaymentId).slice(0,100),current.user_id]);
      await database.run("UPDATE udhari_payment_intents SET status='completed',provider_payment_id=?,updated_at=CURRENT_TIMESTAMP WHERE intent_id=?", [providerPaymentId,current.intent_id]);
      if (webhookEvent) await database.run('INSERT INTO razorpay_webhook_events (event_id,event_type) VALUES (?,?)', [webhookEvent.id,webhookEvent.type]);
      await logFinancialEvent('udhari_payment',current.intent_id,'udhari_payment_completed',actor,{store_customer_id:current.store_customer_id,amount:Number(current.amount),provider_payment_id:providerPaymentId});
      await database.run('COMMIT');
      return { duplicate:false };
    } catch (error) { await database.run('ROLLBACK'); throw error; }
    });
  };

  return {
    getRazorpayConfig: async (_req, res) => {
      try {
        const settings = await withDbContext(() => getCheckoutSettings(database));
        const onlineConfigured = razorpayEnabled();
        const availableMethods = getAvailablePaymentMethods(settings, onlineConfigured);
        const onlineEnabled = onlineConfigured && availableMethods.some((method) => ['UPI', 'CARD'].includes(method));
        return res.json({
          enabled: onlineEnabled,
          cod_enabled: settings.codEnabled,
          online_payments_enabled: settings.onlinePaymentsEnabled,
          available_methods: availableMethods,
          key_id: onlineEnabled ? process.env.RAZORPAY_KEY_ID : null,
          currency: 'INR',
          methods: onlineEnabled ? ['upi', 'card', 'netbanking', 'wallet'] : []
        });
      } catch (err) {
        console.error('[Payment config error]:', safeErrorMetadata(err));
        return res.status(500).json({ message: 'Unable to load payment options.' });
      }
    },

    // ─── Initiate Payment ───
    initiatePayment: async (req, res) => {
      const { order_id, payment_method } = req.body;
      const idempotencyKey = req.headers['x-idempotency-key'] || req.body.idempotency_key;

      if (!order_id || !payment_method) {
        return res.status(400).json({ message: 'Order ID and payment method are required.' });
      }

      if (razorpayEnabled() && ['UPI', 'CARD'].includes(payment_method)) {
        try {
          const order = await database.get('SELECT * FROM orders WHERE order_id = ?', [order_id]);
          if (!order) return res.status(404).json({ message: 'Order not found.' });
          if (String(order.user_id) !== String(req.userId) && req.role !== 'admin') {
            return res.status(403).json({ message: 'Forbidden. You do not own this order.' });
          }
          const alreadySettled = order.payment_status === 'paid' || ['refunded', 'partially_refunded'].includes(order.payment_status);
          if (['cancelled', 'returned'].includes(order.status) || alreadySettled) {
            return res.status(400).json({ message: 'Order cannot accept another payment.' });
          }
          return initiateRazorpayPayment(req, res, order, payment_method, idempotencyKey);
        } catch (error) {
          console.error('[Payment initiate error]:', safeErrorMetadata(error));
          return res.status(error.status || 500).json({ message: error.status ? error.message : 'Unable to complete payment operation.' });
        }
      }

      if (!simulatorEnabled() || req.role !== 'admin') {
        return res.status(503).json({ message: 'Online payments are unavailable. Please use cash on delivery.' });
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
        console.error('[Payment initiate error]:', safeErrorMetadata(err));
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    },

    initiateUdhariPayment: async (req, res) => {
      if (!razorpayEnabled()) return res.status(503).json({ message: 'Online payments are not configured. Please pay at the store.' });
      const amount=Number(req.body?.amount);
      const key=req.headers['x-idempotency-key']||req.body?.idempotency_key||`udhari-${req.userId}-${crypto.randomBytes(12).toString('hex')}`;
      if(!validAmount(amount))return res.status(400).json({message:'Enter a valid repayment amount.'});
      if(typeof key!=='string'||key.length>200)return res.status(400).json({message:'Invalid idempotency key.'});
      let intent;
      try{
        intent=await withDbContext(async()=>{
          await database.run('BEGIN TRANSACTION');
          try{
            // Lock the customer row inside this PostgreSQL transaction before balance changes.
            const customer=await database.get(`SELECT * FROM store_customers WHERE user_id=? AND udhari_enabled=1${database.isPostgres?' FOR UPDATE':''}`,[req.userId]);
            if(!customer)throw Object.assign(new Error('Udhari is not enabled for this account.'),{status:403});
            const existing=await database.get('SELECT * FROM udhari_payment_intents WHERE idempotency_key=?',[key]);
            if(existing){
              if(String(existing.user_id)!==String(req.userId)||Number(existing.amount)!==amount)throw Object.assign(new Error('This payment key was already used.'),{status:409});
              if(existing.provider_order_id){await database.run('COMMIT');return existing;}
              if(existing.status==='created')throw Object.assign(new Error('This Udhari payment is still being prepared. Retry shortly.'),{status:409});
            }
            const balance=await database.get("SELECT COALESCE(SUM(CASE WHEN entry_type IN ('debit','adjustment_debit') THEN amount ELSE -amount END),0) AS balance FROM udhari_entries WHERE store_customer_id=?",[customer.store_customer_id]);
            if(amount>Number(balance.balance)+0.0001)throw Object.assign(new Error('Repayment cannot exceed your current Udhari balance.'),{status:409});
            let pending=existing;
            if(!pending){
              const active=await database.get("SELECT * FROM udhari_payment_intents WHERE user_id=? AND status IN ('created','initiated') ORDER BY intent_id DESC LIMIT 1",[req.userId]);
              if(active?.provider_order_id&&Number(active.amount)===amount){await database.run('COMMIT');return active;}
              if(active)throw Object.assign(new Error('A Udhari payment is already in progress. Complete it or contact the shop before starting another.'),{status:409});
              const inserted=await database.run("INSERT INTO udhari_payment_intents (store_customer_id,user_id,amount,status,idempotency_key) VALUES (?,?,?,'created',?)",[customer.store_customer_id,req.userId,amount,key]);
              pending=await database.get('SELECT * FROM udhari_payment_intents WHERE intent_id=?',[inserted.lastID]);
            }
            await database.run('COMMIT');
            return pending;
          }catch(error){await database.run('ROLLBACK');throw error;}
        });
        if(intent.provider_order_id)return res.json({intent_id:intent.intent_id,status:intent.status,provider_order_id:intent.provider_order_id,key_id:process.env.RAZORPAY_KEY_ID,amount_paise:Math.round(Number(intent.amount)*100),currency:'INR'});
        const providerOrder=await getRazorpayClient().orders.create({amount:Math.round(amount*100),currency:'INR',receipt:`udhari_${intent.intent_id}`,notes:{local_udhari_payment_id:String(intent.intent_id),user_id:String(req.userId)}});
        if(!providerOrder?.id||Number(providerOrder.amount)!==Math.round(amount*100)||providerOrder.currency!=='INR')throw new Error('Razorpay returned an invalid payment order.');
        await database.run("UPDATE udhari_payment_intents SET status='initiated',provider_order_id=?,updated_at=CURRENT_TIMESTAMP WHERE intent_id=?",[providerOrder.id,intent.intent_id]);
        return res.status(201).json({intent_id:intent.intent_id,status:'initiated',provider_order_id:providerOrder.id,key_id:process.env.RAZORPAY_KEY_ID,amount_paise:Math.round(amount*100),currency:'INR'});
      }catch(error){if(intent?.intent_id&&!intent.provider_order_id)await database.run("UPDATE udhari_payment_intents SET status='failed',updated_at=CURRENT_TIMESTAMP WHERE intent_id=? AND status='created'",[intent.intent_id]).catch(()=>{});console.error('[Razorpay Udhari initiate error]:', safeErrorMetadata(error));return res.status(error.status||502).json({message:error.status?error.message:'Unable to start Udhari payment. Please retry or pay at the shop.'});}
    },

    verifyUdhariPayment: async (req,res)=>{
      if(!razorpayEnabled())return res.status(503).json({message:'Online payments are not configured.'});
      const {razorpay_order_id:providerOrderId,razorpay_payment_id:providerPaymentId,razorpay_signature:signature}=req.body||{};
      if([providerOrderId,providerPaymentId,signature].some(value=>typeof value!=='string'||!value.trim()||value.length>200)||!/^[a-f\d]{64}$/i.test(signature||''))return res.status(400).json({message:'Payment verification details are invalid.'});
      try{
        const intent=await database.get('SELECT * FROM udhari_payment_intents WHERE provider_order_id=?',[providerOrderId]);
        if(!intent)return res.status(404).json({message:'Udhari payment attempt not found.'});
        if(String(intent.user_id)!==String(req.userId)&&req.role!=='admin')return res.status(403).json({message:'You do not own this Udhari payment.'});
        const expected=crypto.createHmac('sha256',process.env.RAZORPAY_KEY_SECRET).update(`${intent.provider_order_id}|${providerPaymentId}`).digest();
        const received=Buffer.from(signature,'hex');
        if(received.length!==expected.length||!crypto.timingSafeEqual(received,expected))return res.status(400).json({message:'Payment signature verification failed.'});
        const result=await settleUdhariPayment({intent,providerPaymentId,actor:'customer'});
        return res.json({success:true,status:'paid',duplicate:result.duplicate});
      }catch(error){console.error('[Razorpay Udhari verification error]:', safeErrorMetadata(error));return res.status(error.status||502).json({message:error.status?error.message:'Unable to confirm repayment. Check your balance before retrying.'});}
    },

    verifyRazorpayPayment: async (req, res) => {
      if (!razorpayEnabled()) return res.status(503).json({ message: 'Online payments are not configured.' });
      const { razorpay_order_id: providerOrderId, razorpay_payment_id: providerPaymentId, razorpay_signature: signature } = req.body || {};
      if ([providerOrderId, providerPaymentId, signature].some((value) => typeof value !== 'string' || !value.trim() || value.length > 200)
        || !/^[a-f\d]{64}$/i.test(signature)) {
        return res.status(400).json({ message: 'Payment verification details are invalid.' });
      }

      try {
        const payment = await database.get(
          `SELECT p.*, o.user_id, o.total_amount FROM payments p JOIN orders o ON o.order_id = p.order_id
           WHERE p.provider_order_id = ? AND p.provider = 'razorpay'`,
          [providerOrderId]
        );
        if (!payment) return res.status(404).json({ message: 'Payment attempt not found.' });
        if (String(payment.user_id) !== String(req.userId) && req.role !== 'admin') {
          return res.status(403).json({ message: 'Forbidden. You do not own this payment.' });
        }

        const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
          .update(`${payment.provider_order_id}|${providerPaymentId}`)
          .digest();
        const received = Buffer.from(signature, 'hex');
        if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
          return res.status(400).json({ message: 'Payment signature verification failed.' });
        }

        const providerPayment = await getRazorpayClient().payments.fetch(providerPaymentId);
        if (providerPayment.order_id !== payment.provider_order_id
          || Number(providerPayment.amount) !== Math.round(Number(payment.amount) * 100)
          || providerPayment.currency !== 'INR') {
          return res.status(400).json({ message: 'Payment details do not match the order.' });
        }
        if (providerPayment.status !== 'captured') {
          return res.status(409).json({ message: 'Payment has not been captured yet. We will confirm it when Razorpay reports the final status.' });
        }

        const result = await settleRazorpayPayment({ payment, providerPaymentId, actor: 'checkout' });
        return res.status(200).json({ success: true, payment_status: 'paid', duplicate: result.duplicate });
      } catch (error) {
        console.error('[Razorpay payment verification error]:', safeErrorMetadata(error));
        return res.status(error.status || 502).json({ message: error.status ? error.message : 'Unable to verify payment. Please refresh your order status before retrying.' });
      }
    },

    handleRazorpayWebhook: async (req, res) => {
      if (!razorpayEnabled()) return res.status(503).json({ message: 'Webhook endpoint is not configured.' });
      const signature = req.headers['x-razorpay-signature'];
      const eventId = req.headers['x-razorpay-event-id'];
      if (!Buffer.isBuffer(req.rawBody) || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)
        || typeof eventId !== 'string' || !eventId || eventId.length > 200) {
        return res.status(400).json({ message: 'Webhook headers or payload are invalid.' });
      }
      const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(req.rawBody).digest();
      let received;
      try { received = Buffer.from(signature, 'hex'); } catch { received = Buffer.alloc(0); }
      if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) {
        return res.status(401).json({ message: 'Webhook signature verification failed.' });
      }

      try {
        let body;
        try { body = JSON.parse(req.rawBody.toString('utf8')); }
        catch { return res.status(400).json({ message: 'Webhook payload is invalid.' }); }
        const eventType = body?.event;
        const prior = await database.get('SELECT event_id FROM razorpay_webhook_events WHERE event_id = ?', [eventId]);
        if (prior) return res.status(200).json({ received: true, duplicate: true });

        if (eventType === 'payment.captured') {
          const providerPayment = body?.payload?.payment?.entity;
          if (!providerPayment?.id || !providerPayment?.order_id || providerPayment.status !== 'captured') {
            return res.status(400).json({ message: 'Captured payment details are invalid.' });
          }
          const payment = await database.get(
            `SELECT * FROM payments WHERE provider_order_id = ? AND provider = 'razorpay'`,
            [providerPayment.order_id]
          );
          if (payment) {
            if (Number(providerPayment.amount) !== Math.round(Number(payment.amount) * 100) || providerPayment.currency !== 'INR') {
              return res.status(400).json({ message: 'Captured payment does not match the local order.' });
            }
            await settleRazorpayPayment({
              payment,
              providerPaymentId: providerPayment.id,
              actor: 'webhook',
              webhookEvent: { id: eventId, type: eventType }
            });
            return res.status(200).json({ received: true });
          }
          const udhariIntent=await database.get("SELECT * FROM udhari_payment_intents WHERE provider_order_id=?",[providerPayment.order_id]);
          if(udhariIntent){
            if(Number(providerPayment.amount)!==Math.round(Number(udhariIntent.amount)*100)||providerPayment.currency!=='INR')return res.status(400).json({message:'Captured amount does not match the Udhari repayment.'});
            await settleUdhariPayment({intent:udhariIntent,providerPaymentId:providerPayment.id,actor:'webhook',webhookEvent:{id:eventId,type:eventType},capturedPayment:providerPayment});
            return res.status(200).json({received:true});
          }
        }

        if (eventType === 'payment.failed') {
          const providerPayment = body?.payload?.payment?.entity;
          if (!providerPayment?.id || !providerPayment?.order_id || providerPayment.status !== 'failed') {
            return res.status(400).json({ message: 'Failed payment details are invalid.' });
          }
          const payment = await database.get(
            `SELECT * FROM payments WHERE provider_order_id = ? AND provider = 'razorpay'`,
            [providerPayment.order_id]
          );
          if (payment) {
            if (Number(providerPayment.amount) !== Math.round(Number(payment.amount) * 100) || providerPayment.currency !== 'INR') {
              return res.status(400).json({ message: 'Failed payment does not match the local order.' });
            }
            await database.run('BEGIN TRANSACTION');
            try {
              const lock = database.isPostgres ? ' FOR UPDATE' : '';
              const current = await database.get(`SELECT * FROM payments WHERE payment_id = ?${lock}`, [payment.payment_id]);
              if (!['completed', 'captured'].includes(current.status)) {
                const reason = String(providerPayment.error_description || providerPayment.error_reason || 'Razorpay payment failed').slice(0, 500);
                await database.run(
                  `UPDATE payments SET status = 'failed', gateway_outcome = 'failure', failure_reason = ?, updated_at = datetime('now') WHERE payment_id = ?`,
                  [reason, current.payment_id]
                );
                await database.run(
                  `UPDATE orders SET payment_status = 'failed', updated_at = datetime('now') WHERE order_id = ? AND payment_status != 'paid'`,
                  [current.order_id]
                );
                await database.run(
                  `INSERT INTO payment_events (payment_id, previous_state, new_state, actor, metadata) VALUES (?, ?, 'failed', 'system', ?)`,
                  [current.payment_id, current.status, JSON.stringify({ provider: 'razorpay', provider_payment_id: providerPayment.id, reason })]
                );
                await logFinancialEvent('payment', current.payment_id, 'payment_failed', 'system', { order_id: current.order_id, provider: 'razorpay', reason });
              }
              await database.run('INSERT INTO razorpay_webhook_events (event_id, event_type) VALUES (?, ?)', [eventId, eventType]);
              await database.run('COMMIT');
            } catch (error) {
              await database.run('ROLLBACK');
              throw error;
            }
            return res.status(200).json({ received: true });
          }
        }

        await database.run('INSERT INTO razorpay_webhook_events (event_id, event_type) VALUES (?, ?)', [eventId, eventType || 'unknown']);
        return res.status(200).json({ received: true, ignored: eventType !== 'payment.captured' });
      } catch (error) {
        if (error.code === '23505') {
          return res.status(200).json({ received: true, duplicate: true });
        }
        console.error('[Razorpay webhook error]:', safeErrorMetadata(error));
        return res.status(error.status || 500).json({ message: 'Unable to process payment notification.' });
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
          if (['pending', 'processing'].includes(orderStatus)) orderStatus = 'confirmed';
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
            [payment.order_id, orderStatus, `Order status synced. Payment: ${orderPaymentStatus}.`]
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
                [supplierId, payment.order_id, netPayout, commission, flatFee, ['completed', 'delivered'].includes(order.status) ? 'scheduled' : 'pending', JSON.stringify({ created_at: new Date() }), payoutIdempotency]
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
        console.error('[Payment simulation error]:', safeErrorMetadata(err));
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
           WHERE order_id = ? AND status = 'failed' AND created_at > ${recentPaymentFailureCutoff}`,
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
        console.error('[Payment retry error]:', safeErrorMetadata(err));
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
        console.error('[Wallet deposit error]:', safeErrorMetadata(err));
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
        // PostgreSQL returns SUM(NUMERIC) as a string; keep the API's numeric
        // balance contract consistent with the former SQLite path.
        const balance = Number(ledgerSum?.balance || 0);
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

        if (order.payment_method !== 'COD' || order.payment_mode === 'udhari') {
          return res.status(400).json({ message: 'Order is not a COD order.' });
        }

        if (['cancelled', 'returned'].includes(order.status) || ['paid', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
          return res.status(400).json({ message: 'COD cash has already been marked as collected for this order.' });
        }

        const ref = 'COD-' + crypto.randomBytes(8).toString('hex').toUpperCase();

        await database.run('BEGIN TRANSACTION');
        try {
          const hasCare = database.isPostgres
            ? (await database.get("SELECT to_regclass('public.care_tasks') AS name"))?.name
            : null;
          if (hasCare) {
            const careTask = await database.get(
              'SELECT 1 FROM care_tasks WHERE order_id = ? AND (proposal IS NOT NULL OR driver IS NOT NULL)',
              [order_id]
            );
            if (careTask) {
              await database.run('ROLLBACK');
              return res.status(409).json({
                message: 'Use the Delivery & Orders workflow (/care) to collect payment for this order.'
              });
            }
          }
          const claimed = await database.run(
            `UPDATE orders SET payment_status = 'paid', updated_at=CURRENT_TIMESTAMP
             WHERE order_id=? AND payment_method='COD' AND payment_status IN ('pending','failed')
               AND status=? AND status NOT IN ('cancelled','returned')`, [order_id, order.status]
          );
          if (!claimed.changes) {
            await database.run('ROLLBACK');
            return res.status(409).json({ message: 'Order or payment changed. Refresh before collecting cash.' });
          }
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
                [supplierId, order_id, netPayout, commission, flatFee, ['completed', 'delivered'].includes(order.status) ? 'scheduled' : 'pending', JSON.stringify({ created_at: new Date() }), payoutIdempotency]
              );
            }
          }

          await database.run('COMMIT');

          return res.status(200).json({
            message: 'COD cash marked as collected. Order payment status updated to paid.',
            transaction_reference: ref,
            payment_id,
            payment_status: 'paid'
          });
        } catch (trxErr) {
          await database.run('ROLLBACK');
          throw trxErr;
        }
      } catch (err) {
        if (['40001','23505'].includes(err.code)) return res.status(409).json({ message: 'Refresh to check the latest payment status.' });
        console.error('[COD collect error]:', safeErrorMetadata(err));
        return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to complete payment operation.' });
      }
    }
  };
};

module.exports = { createPaymentController: require('../services/controllerScope').scopeController(createPaymentController) };
