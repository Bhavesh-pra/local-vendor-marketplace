const hindiProducts = require('../services/hindiProducts.json');
const lifecycle = require('../services/orderLifecycle');
const { guestTransaction } = require('../services/guestPickup');
const { safeErrorMetadata } = require('../middleware/logger');
const { validateCouponAndCalculateDiscount } = require('../services/couponService');
const { createNotification } = require('../services/notificationService');
const { sendExpoPush } = require('../services/expoPushService');
const { indiaDateOffset } = require('../services/indiaDate');
const { getCheckoutSettings, isOnlineGatewayConfigured } = require('../services/checkoutSettings');
const withDbContext = (database, callback) => database.withContext ? database.withContext(callback) : callback();

const createOrderController = (database, sendOrderEmail) => ({
  getMyOrders: async (req, res) => {
    try {
      const ordersList = await database.all(
        `SELECT 
          o.order_id, 
          o.order_number, 
          o.status, 
          o.placed_at AS created_at, 
          o.subtotal_amount AS subtotal, 
          o.total_amount,
          o.payment_method,
          o.payment_status,
          o.payment_mode,
          o.fulfillment_method,
          SUM(oi.quantity) AS item_count,
          (
            SELECT CASE WHEN oi2.product_snapshot IS NULL THEN p.product_name ELSE oi2.product_snapshot->>'product_name' END 
            FROM order_items oi2
            JOIN product_variants pv ON oi2.variant_id = pv.variant_id
            JOIN products p ON pv.product_id = p.product_id
            WHERE oi2.order_id = o.order_id ORDER BY oi2.order_item_id
            LIMIT 1
          ) AS first_product_name,
          (
            SELECT CASE WHEN oi2.product_snapshot IS NULL THEN p.image_url ELSE oi2.product_snapshot->>'image_url' END 
            FROM order_items oi2
            JOIN product_variants pv ON oi2.variant_id = pv.variant_id
            JOIN products p ON pv.product_id = p.product_id
            WHERE oi2.order_id = o.order_id ORDER BY oi2.order_item_id
            LIMIT 1
          ) AS first_product_image
        FROM orders o
        LEFT JOIN order_items oi ON o.order_id = oi.order_id
        WHERE o.user_id = ?
        GROUP BY o.order_id
        ORDER BY o.placed_at DESC, o.order_id DESC`,
        [req.userId]
      );
      res.json(ordersList);
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  getOrder: async (req, res) => {
    const { id } = req.params;
    try {
      const order = await database.get(
        'SELECT * FROM orders WHERE order_id = ?',
        [id]
      );
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      if (order.user_id !== req.userId && req.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden' });
      }
      const items = await database.all(
        `SELECT oi.*, pv.product_id, CASE WHEN oi.product_snapshot IS NULL THEN pv.size ELSE oi.product_snapshot->>'size' END AS size,
          CASE WHEN oi.product_snapshot IS NULL THEN pv.color ELSE oi.product_snapshot->>'color' END AS color,
          CASE WHEN oi.product_snapshot IS NULL THEN p.product_name ELSE oi.product_snapshot->>'product_name' END AS product_name,
          CASE WHEN oi.product_snapshot IS NULL THEN p.product_name_mr ELSE oi.product_snapshot->>'product_name_mr' END AS product_name_mr,
          CASE WHEN oi.product_snapshot IS NULL THEN p.image_url ELSE oi.product_snapshot->>'image_url' END AS image_url
         FROM order_items oi
         JOIN product_variants pv ON oi.variant_id = pv.variant_id
         JOIN products p ON pv.product_id = p.product_id
         WHERE oi.order_id = ? ORDER BY oi.order_item_id`,
        [id]
      );

      const returnEligibilityService = require('../services/returnEligibility');
      const enrichedItems = [];
      for (const item of items) {
        const eligibility = await returnEligibilityService.getReturnEligibility(database, id, item.variant_id);
        enrichedItems.push({
          ...item,
          product_name_hi: hindiProducts[item.product_name] || null,
          return_eligibility: eligibility
        });
      }

      res.json({ ...order, items: enrichedItems });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  cancelOrder: async (req, res) => {
    const { id } = req.params;
    try {
      const order = await database.get('SELECT * FROM orders WHERE order_id = ?', [id]);
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      if (order.user_id !== req.userId && req.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden' });
      }

      const status = order.status ? order.status.toLowerCase() : '';
      if (!['pending', 'placed'].includes(status)) {
        return res.status(400).json({ message: 'Order cannot be cancelled at its current status: ' + order.status });
      }

      await withDbContext(database, async () => {
      await database.run('BEGIN TRANSACTION');
      try {
        await lifecycle.cancelOrder(database, id, req.userId, 'Order cancelled by customer.', req.role !== 'admin');
        await database.run('COMMIT');
        res.json({ message: 'Order cancelled successfully' });
      } catch (txErr) {
        await database.run('ROLLBACK');
        throw txErr;
      }
      });
    } catch (err) {
      return lifecycle.lifecycleError(res, err);
    }
  },

  placeOrder: async (request, response) => {
    const {
      name, email, address, phone, paymentMethod, cart_id, coupon_code, notes,
      fulfillment_method = 'delivery', delivery_area_id, delivery_village,
      delivery_landmark, delivery_pincode, delivery_run_id, delivery_run_date,
      substitution_preference = 'contact_first',
    } = request.body;

    if (!cart_id) {
      return response.status(400).json({ message: 'cart_id is required.' });
    }

    if (typeof name !== 'string' || !name.trim() || !paymentMethod) {
      return response.status(400).json({ message: 'Customer name and payment method are required.' });
    }
    const customerEmail = typeof email === 'string' ? email.trim() : '';
    if (email != null && email !== '' && (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail))) {
      return response.status(400).json({ message: 'Enter a valid email address or leave it blank.' });
    }
    if (!['delivery', 'pickup'].includes(fulfillment_method)) {
      return response.status(400).json({ message: 'Choose delivery or store pickup.' });
    }
    if (!['contact_first', 'no_substitutes'].includes(substitution_preference)) {
      return response.status(400).json({ message: 'Choose a valid substitution preference.' });
    }
    if (fulfillment_method === 'delivery' && (!delivery_area_id || !/^\d{6}$/.test(String(delivery_pincode || '')))) {
      return response.status(400).json({ message: 'Choose a delivery village and enter its 6-digit pincode.' });
    }

    const validMethods = ['Cash', 'COD', 'UPI', 'CARD', 'UDHARI'];
    if (!validMethods.includes(paymentMethod)) {
      return response.status(400).json({ message: 'Invalid payment method. Accepted: COD, UPI, CARD, UDHARI' });
    }

    let udhariCustomer = null;
    if (paymentMethod === 'UDHARI') {
      udhariCustomer = await database.get('SELECT store_customer_id FROM store_customers WHERE user_id=? AND udhari_enabled=1', [request.userId]);
      if (!udhariCustomer) return response.status(403).json({ message: 'Udhari is available only after the shop owner approves your account.' });
    }

    try {
      const checkoutSettings = await withDbContext(database, () => getCheckoutSettings(database));
      if (['Cash', 'COD'].includes(paymentMethod) && !checkoutSettings.codEnabled) {
        return response.status(400).json({ message: 'Cash payment is currently unavailable. Choose another payment method.' });
      }
      if (['UPI', 'CARD'].includes(paymentMethod)
        && (!checkoutSettings.onlinePaymentsEnabled || !isOnlineGatewayConfigured())) {
        return response.status(400).json({ message: 'Online payment is currently unavailable. Please choose cash payment.' });
      }

      // Price, stock, and the cart claim share one serializable checkout snapshot.
      if (!request[guestTransaction]) await database.run('BEGIN TRANSACTION');
      const activeCart = await database.get(
        `SELECT cart_id FROM cart WHERE cart_id = ? AND user_id = ? AND status = 'active'`,
        [cart_id, request.userId]
      );

      if (!activeCart) {
        return response.status(400).json({ message: 'No active cart found. Please add items to your cart first.' });
      }

      const cartItems = await database.all(`
        SELECT ci.variant_id, ci.quantity, ci.unit_price,
               p.product_name, p.product_name_mr, p.image_url, pv.size, pv.color, p.product_id, p.supplier_id, p.sku AS product_sku,
               i.available_stock, pv.sku, p.product_status, pv.status AS variant_status,
               COALESCE(pv.price_override, p.selling_price) AS current_price,
               IFNULL(ps.free_shipping, 0) AS free_shipping
        FROM cart_items ci
        JOIN product_variants pv ON ci.variant_id = pv.variant_id
        JOIN products p ON pv.product_id = p.product_id
        LEFT JOIN inventory i ON pv.variant_id = i.variant_id
        LEFT JOIN product_shipping ps ON p.product_id = ps.product_id
        WHERE ci.cart_id = ?
      `, [activeCart.cart_id]);

      if (cartItems.length === 0) {
        return response.status(400).json({ message: 'Cart is empty' });
      }

      const testOrder = cartItems.some(item => String(item.product_sku).startsWith('TEST-GROCERY-'));
      if (testOrder && paymentMethod !== 'COD') return response.status(409).json({message:'Testing products require cash payment.'});
      for (const item of cartItems) {
        if (String(item.product_sku || '').startsWith('DEMO-GROCERY-')) {
          return response.status(409).json({ message: 'This demo catalog is for preview only; ordering is disabled.' });
        }
        if (item.product_status !== 'active' || item.variant_status !== 'active') return response.status(409).json({ message: 'A product in your cart is no longer available.' });
        if (Number(item.unit_price) !== Number(item.current_price)) return response.status(409).json({ message: 'A product price changed. Remove and re-add it to confirm the new price.' });
        if (!Number.isInteger(item.quantity) || item.quantity < 1) {
          return response.status(400).json({ message: `Invalid quantity for product ${item.product_name}` });
        }
      }

      for (const item of cartItems) {
        const stock = item.available_stock || 0;
        if (stock < item.quantity) {
          return response.status(400).json({ message: `Insufficient stock for: ${item.product_name}` });
        }
      }

      // ─── Pricing & Coupon calculations (Phase 5F) ──────────────────────
      const { calculateOrderSummary } = require('../services/pricingService');
      const deliveryInput = {
        fulfillment_method,
        delivery_area_id,
        pincode: delivery_pincode,
        delivery_run: { delivery_run_id, date: delivery_run_date },
      };
      const summaryResult = await calculateOrderSummary(database, request.userId, coupon_code, deliveryInput, activeCart.cart_id);
      if (fulfillment_method === 'delivery' && String(delivery_pincode) !== String(summaryResult.delivery_pincode)) {
        return response.status(400).json({ message: 'Pincode does not match the selected delivery village.' });
      }
      if (fulfillment_method === 'delivery' && summaryResult.run_shifted) {
        return response.status(409).json({
          message: 'That delivery run has closed. Review and confirm the next available run.',
          code: 'DELIVERY_RUN_SHIFTED',
          delivery_run: {
            delivery_run_id: summaryResult.delivery_run_id,
            date: summaryResult.delivery_run_date,
            time: summaryResult.delivery_run_time,
          },
        });
      }
      if (coupon_code && !summaryResult.coupon_valid) {
        return response.status(400).json({ message: summaryResult.coupon_message });
      }

      const subtotal = summaryResult.subtotal;
      const shipping = summaryResult.shipping_fee;
      const tax = summaryResult.tax_amount;
      const discountAmount = summaryResult.coupon_savings;
      const total = summaryResult.final_total;
      const appliedCouponId = summaryResult.coupon_id;
      const couponCodeSnapshot = coupon_code ? coupon_code.trim().toUpperCase() : null;

      const now = new Date();
      const dateStr = now.getFullYear().toString() +
        String(now.getMonth() + 1).padStart(2, '0') +
        String(now.getDate()).padStart(2, '0');
      const seq = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
      const orderNumber = `ORD-${dateStr}-${seq}`;
      const dbMethod = ['UPI', 'CARD'].includes(paymentMethod) ? paymentMethod : 'COD';
      const paymentMode = paymentMethod === 'UDHARI' ? 'udhari' : 'standard';

      await withDbContext(database, async () => {
      try {
        const consumed = await database.run("UPDATE cart SET status = 'converted' WHERE cart_id = ? AND user_id = ? AND status = 'active'", [activeCart.cart_id, request.userId]);
        if (consumed.changes !== 1) throw Object.assign(new Error('Cart changed'), { code: '40001' });
        const createOrderQuery = `
          INSERT INTO orders
            (user_id, order_number, status, payment_method, payment_status, payment_mode,
             subtotal_amount, shipping_amount, tax_amount, total_amount,
             customer_name, customer_email, address_line_1, customer_phone,
             coupon_id, discount_amount, coupon_code_snapshot, notes,
             fulfillment_method, delivery_area_id, delivery_village, delivery_landmark, delivery_pincode,
             delivery_distance_km, delivery_extra_km_rate, delivery_base_fee, delivery_extra_km,
             delivery_extra_fee, delivery_discount_amount, delivery_discount_tier_id,
             delivery_fee_before_discount, delivery_run_id, delivery_run_date, delivery_run_time,
             substitution_preference)
          VALUES (?, ?, 'pending', ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const savedAddress = fulfillment_method === 'pickup'
          ? null
          : (address || [summaryResult.delivery_village, delivery_landmark, summaryResult.delivery_pincode].filter(Boolean).join(', '));
        const result = await database.run(createOrderQuery, [
          request.userId,
          orderNumber,
          dbMethod,
          paymentMode,
          subtotal,
          shipping,
          tax,
          total,
          name.trim(),
          customerEmail,
          savedAddress,
          phone || '',
          appliedCouponId,
          discountAmount,
          couponCodeSnapshot,
          typeof notes === 'string' ? notes.trim().slice(0, 2000) : null,
          fulfillment_method,
          summaryResult.delivery_area_id,
          summaryResult.delivery_village,
          fulfillment_method === 'delivery' ? String(delivery_landmark || '').trim().slice(0, 200) : null,
          summaryResult.delivery_pincode,
          summaryResult.delivery_distance_km,
          summaryResult.delivery_extra_km_rate,
          summaryResult.delivery_base_fee,
          summaryResult.delivery_extra_km,
          summaryResult.delivery_extra_fee,
          summaryResult.delivery_discount_amount,
          summaryResult.delivery_discount_tier_id,
          summaryResult.delivery_fee_before_discount,
          summaryResult.delivery_run_id,
          summaryResult.delivery_run_date,
          summaryResult.delivery_run_time,
          substitution_preference,
        ]);
        const order_id = result.lastID;
        if (fulfillment_method === 'pickup') await require('../services/pickupService').reserve(database,order_id,request.body);

        if (paymentMode === 'udhari') {
          await database.run(`INSERT INTO udhari_entries (store_customer_id,entry_type,amount,entry_date,due_date,note,reference,created_by)
            VALUES (?,'debit',?,?,?,?,?,?)`, [udhariCustomer.store_customer_id, total, indiaDateOffset(), indiaDateOffset(30), `Order ${orderNumber}`, orderNumber, request.userId]);
        }

        // Insert event record
        await database.run(
          `INSERT INTO order_events (order_id, status, message)
           VALUES (?, 'placed', 'Order placed successfully.')`,
          [order_id]
        );

        // Generate transactional notification
        await createNotification(database, {
          user_id: request.userId,
          type: 'ORDER_PLACED',
          title: 'Order Placed',
          message: `Your order ${orderNumber} has been placed successfully.`,
          metadata: { order_id, order_number: orderNumber },
          event_key: `ORDER_PLACED:${order_id}`
        });

        const emailItems = [];
        for (const item of cartItems) {
          const line_total = item.unit_price * item.quantity;
          await database.run(
            `INSERT INTO order_items (order_id, variant_id, supplier_id, quantity, unit_price, line_total, product_snapshot)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [order_id, item.variant_id, item.supplier_id, item.quantity, item.unit_price, line_total,
              JSON.stringify({ product_name: item.product_name, product_name_mr: item.product_name_mr,
                image_url: item.image_url, size: item.size, color: item.color, sku: item.sku })]
          );

          const invBefore = await database.get('SELECT available_stock FROM inventory WHERE variant_id = ?', [item.variant_id]);
          if (!invBefore) {
            throw new Error(`Inventory record not found for variant ID ${item.variant_id}`);
          }
          const previous_quantity = invBefore.available_stock;
          const new_quantity = previous_quantity - item.quantity;

          if (new_quantity < 0) {
            throw new Error(`Insufficient stock for ${item.product_name}`);
          }

          const invResult = await database.run(
            `UPDATE inventory
             SET available_stock = available_stock - ?, updated_at = CURRENT_TIMESTAMP
             WHERE variant_id = ? AND available_stock >= ?`,
            [item.quantity, item.variant_id, item.quantity]
          );
          if (invResult.changes === 0) {
            throw new Error(`Inventory update failed for ${item.product_name} — possible stock discrepancy`);
          }

          // Log Inventory Movement
          await database.run(
            `INSERT INTO inventory_movements (variant_id, actor_user_id, movement_type, quantity_change, previous_quantity, new_quantity, notes, created_at)
             VALUES (?, ?, 'ORDER_SALE', ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
            [item.variant_id, request.userId || 1, -item.quantity, previous_quantity, new_quantity, `Order placed: ${orderNumber}`]
          );

          // Check if reorder level reached, generate active alert if needed
          const inv = await database.get(
            `SELECT available_stock, reorder_level FROM inventory WHERE variant_id = ?`,
            [item.variant_id]
          );
          if (inv && inv.available_stock <= inv.reorder_level) {
            const type = inv.available_stock === 0 ? 'out_of_stock' : 'low_stock';
            const severity = inv.available_stock === 0 ? 'critical' : 'warning';
            
            // Check if active alert already exists to prevent duplication
            const activeAlert = await database.get(
              `SELECT alert_id FROM alerts WHERE type = ? AND variant_id = ? AND resolved_at IS NULL`,
              [type, item.variant_id]
            );
            if (!activeAlert) {
              await database.run(
                `INSERT INTO alerts (type, severity, product_id, variant_id, message)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                  type,
                  severity,
                  item.product_id,
                  item.variant_id,
                  `Stock alert for SKU ${item.sku}. Available: ${inv.available_stock}`
                ]
              );
            }
          }

          emailItems.push({
            product_id: item.product_id,
            product_name: item.product_name,
            quantity: item.quantity,
            unit_price: item.unit_price
          });
        }

        // ─── Coupon redemption record (Phase 5D) ──────────────────────
        if (appliedCouponId) {
          await database.run(
            `INSERT INTO coupon_redemptions (coupon_id, order_id, user_id, discount_amount)
             VALUES (?, ?, ?, ?)`,
            [appliedCouponId, order_id, request.userId, discountAmount]
          );
          if(summaryResult.profit!=null)await database.run('UPDATE coupon_redemptions SET promoted_profit=?,promoted_net=? WHERE order_id=?',[summaryResult.profit,summaryResult.net,order_id]);

          // Generate transactional notification
          await createNotification(database, {
            user_id: request.userId,
            type: 'COUPON_APPLIED',
            title: 'Coupon Applied',
            message: `Coupon ${couponCodeSnapshot} has been applied to your order.`,
            metadata: { coupon_id: appliedCouponId, coupon_code: couponCodeSnapshot, order_id },
            event_key: `COUPON_APPLIED:${order_id}`
          });
        }

        await database.run('DELETE FROM cart_items WHERE cart_id = ?', [activeCart.cart_id]);
        await database.run("UPDATE cart SET status = 'converted', updated_at = CURRENT_TIMESTAMP WHERE cart_id = ?", [activeCart.cart_id]);

        if (!request[guestTransaction]) await database.run('COMMIT');

        if (!testOrder && !request[guestTransaction]) try {
          await sendOrderEmail(orderNumber, name, customerEmail, address, dbMethod, emailItems, total, phone || '');
        } catch (emailErr) {
          console.error('Email notification failed (order preserved):', safeErrorMetadata(emailErr));
        }
        if (!testOrder && !request[guestTransaction]) await sendExpoPush(database,request.userId,{title:'Order received',body:`The store received order ${orderNumber}.`,data:{order_id,screen:'orders'}});

        const orderResponse = {
          message: 'Order placed successfully', order_id, order_number: orderNumber,
          fulfillment_method,
          pickup_date: fulfillment_method === 'pickup' ? request.body.pickup_date : null,
          pickup_time: fulfillment_method === 'pickup' ? request.body.pickup_time : null,
          delivery_run_date: summaryResult.delivery_run_date,
          delivery_run_time: summaryResult.delivery_run_time,
        };
        if (appliedCouponId) {
          orderResponse.discount_amount = discountAmount;
        }
        response.status(201).json(orderResponse);
      } catch (txErr) {
        if (!request[guestTransaction]) await database.run('ROLLBACK');
        throw txErr;
      }
      });
    } catch (err) {
      if (err.code === '40001' || err.code === '40P01') {
        return response.status(409).json({ message: 'Cart or stock changed. Refresh your cart before retrying.' });
      }
      if (err.code === 'PICKUP_CONFLICT') return response.status(409).json({message:err.message,code:err.code});
      if (['NO_DELIVERY_RUN', 'INVALID_FULFILLMENT', 'DELIVERY_NOT_CONFIGURED', 'INVALID_DELIVERY_AREA', 'INVALID_DELIVERY_PINCODE'].includes(err.code)) {
        const status = err.code === 'DELIVERY_NOT_CONFIGURED' ? 409 : 400;
        return response.status(status).json({ message: err.message, code: err.code });
      }
      response.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  createOrderRequest: async (req, res) => {
    const { id } = req.params;
    const { request_type, reason } = req.body;
    if (!request_type || !['cancel', 'return', 'replacement'].includes(request_type)) {
      return res.status(400).json({ message: 'Missing or invalid request_type' });
    }
    try {
      const order = await database.get('SELECT * FROM orders WHERE order_id = ?', [id]);
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      if (order.user_id !== req.userId) {
        return res.status(403).json({ message: 'Unauthorized access to order' });
      }
      
      if (request_type === 'cancel' && !['pending', 'confirmed', 'processing'].includes(order.status)) {
        return res.status(400).json({ message: 'Order cannot be cancelled at its current status: ' + order.status });
      }
      if (request_type === 'return' && !['completed', 'delivered'].includes(order.status)) {
        return res.status(400).json({ message: 'Only delivered orders can be returned' });
      }
      if (request_type === 'replacement' && !['completed', 'delivered'].includes(order.status)) {
        return res.status(400).json({ message: 'Only delivered orders can be replaced' });
      }

      const existing = await database.get(
        `SELECT request_id FROM order_requests WHERE order_id = ? AND request_type = ? AND status = 'pending'`,
        [id, request_type]
      );
      if (existing) {
        return res.status(409).json({ message: 'A pending request of this type already exists for this order' });
      }

      await database.run(
        `INSERT INTO order_requests (order_id, user_id, request_type, reason, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        [id, req.userId, request_type, reason || null]
      );
      
      res.status(201).json({ message: 'Request submitted successfully' });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  getOrderEvents: async (req, res) => {
    const { id } = req.params;
    try {
      const order = await database.get('SELECT user_id FROM orders WHERE order_id = ?', [id]);
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      if (order.user_id !== req.userId && req.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden' });
      }

      const events = await database.all(
        'SELECT status, message, created_at FROM order_events WHERE order_id = ? ORDER BY created_at ASC, id ASC',
        [id]
      );
      res.json(events.map(event => event.message?.startsWith('COD cash collected by admin')
        ? { ...event, event_type: 'cash_collected', message: 'Cash collected' }
        : event));
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  getItemEligibility: async (req, res) => {
    const { id, variant_id } = req.params;
    try {
      const order = await database.get('SELECT user_id FROM orders WHERE order_id = ?', [id]);
      if (!order) {
        return res.status(404).json({ message: 'Order not found' });
      }
      if (order.user_id !== req.userId && req.role !== 'admin') {
        return res.status(403).json({ message: 'Forbidden' });
      }
      const returnEligibilityService = require('../services/returnEligibility');
      const eligibility = await returnEligibilityService.getReturnEligibility(database, id, variant_id);
      res.json(eligibility);
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },
});

module.exports = { createOrderController: require('../services/controllerScope').scopeController(createOrderController) };
