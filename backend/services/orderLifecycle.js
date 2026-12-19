const { adjustInventory } = require('./inventoryService');
const { createNotification } = require('./notificationService');
const { indiaDateOffset } = require('./indiaDate');

function allowedStatuses(order) {
  const handoff = order.fulfillment_method === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery';
  const transitions = {
    placed: ['confirmed', 'cancelled'],
    pending: ['confirmed', 'cancelled'],
    confirmed: ['packed', 'cancelled'],
    processing: ['packed', 'cancelled'],
    packed: [handoff, 'cancelled'],
    ready_for_pickup: ['completed', 'cancelled'],
    out_for_delivery: ['completed'],
    shipped: ['completed'],
    completed: ['returned'],
    delivered: ['returned'],
  };
  const allowed = transitions[order.status] || [];
  const awaitingPayment = ['CARD', 'UPI', 'WALLET'].includes(order.payment_method) && order.payment_status !== 'paid';
  return awaitingPayment ? allowed.filter(status => status === 'cancelled') : allowed;
}

function conflict(message) {
  return Object.assign(new Error(message), { status: 409 });
}

// The caller owns the transaction. Claim the state change before touching stock or credit.
async function cancelOrder(db, id, actor, message, customerOnly = false) {
  const order = await db.get('SELECT * FROM orders WHERE order_id=? FOR UPDATE', [id]);
  if (!order || !allowedStatuses(order).includes('cancelled') ||
      (customerOnly && (order.user_id !== actor || !['pending', 'placed'].includes(order.status)))) {
    throw conflict('Order can no longer be cancelled. Refresh to see its current status.');
  }
  await db.run("UPDATE orders SET status='cancelled', updated_at=now() WHERE order_id=?", [id]);
  const items = await db.all('SELECT variant_id, quantity FROM order_items WHERE order_id=? ORDER BY variant_id', [id]);
  for (const item of items) {
    await adjustInventory(db, {
      variant_id: item.variant_id, actor_user_id: actor, movement_type: 'ORDER_CANCELLATION_RESTOCK',
      quantity: Number(item.quantity), notes: 'Order cancelled: ' + order.order_number, skipTransaction: true,
    });
    await db.run(`UPDATE alerts SET resolved_at=now(), is_read=1 WHERE variant_id=? AND type IN ('low_stock','out_of_stock') AND resolved_at IS NULL
      AND EXISTS (SELECT 1 FROM inventory WHERE variant_id=? AND available_stock > reorder_level)`, [item.variant_id, item.variant_id]);
  }
  if (order.payment_mode === 'udhari') {
    const debit = await db.get(`SELECT e.entry_id, e.store_customer_id, e.amount FROM udhari_entries e
      JOIN store_customers c ON c.store_customer_id=e.store_customer_id
      WHERE c.user_id=? AND e.reference=? AND e.entry_type='debit' ORDER BY e.entry_id DESC LIMIT 1`,
      [order.user_id, order.order_number]);
    if (!debit) throw conflict('The order credit entry needs review before cancellation.');
    await db.run(`INSERT INTO udhari_entries (store_customer_id,entry_type,amount,entry_date,note,reference,reverses_entry_id,created_by)
      SELECT ?, 'credit', ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM udhari_entries WHERE reverses_entry_id=?)`,
      [debit.store_customer_id, debit.amount, indiaDateOffset(), 'Order cancelled ' + order.order_number,
        order.order_number, debit.entry_id, actor, debit.entry_id]);
  }
  await db.run(`UPDATE supplier_payouts SET status='failed', updated_at=now()
    WHERE order_id=? AND status IN ('pending','scheduled','processing')`, [id]);
  await db.run("INSERT INTO order_events (order_id,status,message) VALUES (?,'cancelled',?)", [id, message]);
  await createNotification(db, {
    user_id: order.user_id, type: 'ORDER_CANCELLED', title: 'Order cancelled',
    message: 'Your order ' + order.order_number + ' has been cancelled.',
    metadata: { order_id: Number(id), order_number: order.order_number }, event_key: 'ORDER_CANCELLED:' + id,
  });
  return order;
}

function lifecycleError(res, error) {
  if (error.code === '40001' || error.code === '40P01') {
    return res.status(409).json({ message: 'Order changed. Refresh and try again.' });
  }
  if (error.status === 409) return res.status(409).json({ message: error.message });
  return res.status(500).json({ message: 'Unable to update this order. Please try again.' });
}

module.exports = { allowedStatuses, cancelOrder, lifecycleError };
