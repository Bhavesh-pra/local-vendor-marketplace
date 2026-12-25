const { indiaDateOffset } = require('./indiaDate');
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const conflict = message => Object.assign(new Error(message), { code:'PICKUP_CONFLICT' });

async function options(db) {
  const today = indiaDateOffset(0);
  const tomorrow = indiaDateOffset(1);
  const rows = await db.all(`SELECT s.pickup_time, d.pickup_date, s.capacity - COUNT(o.order_id)::int AS remaining
    FROM pickup_slots s CROSS JOIN (VALUES (?::text),(?::text)) d(pickup_date)
    LEFT JOIN orders o ON o.pickup_time=s.pickup_time AND o.pickup_date=d.pickup_date AND o.status <> 'cancelled'
    WHERE s.enabled AND (d.pickup_date || ' ' || s.pickup_time)::timestamp >=
      (clock_timestamp() AT TIME ZONE 'Asia/Kolkata') + interval '10 minutes'
    GROUP BY s.pickup_time,s.capacity,d.pickup_date ORDER BY d.pickup_date,s.pickup_time`, [today,tomorrow]);
  const rules=await require('./deliveryService').getRules(db);
  return rows.filter(row => row.remaining > 0&&!rules.holidays.includes(row.pickup_date));
}

// Called inside the serializable checkout or reschedule transaction.
async function reserve(db, id, input, previous) {
  const {pickup_time: time, pickup_date: date} = input;
  if (typeof time !== 'string' || !timePattern.test(time) || typeof date !== 'string') {
    throw conflict('Select a pickup date and time.');
  }
  if (previous?.pickup_time === time && previous.pickup_date === date) throw conflict('Select a different pickup time.');
  const slot = await db.get('SELECT capacity FROM pickup_slots WHERE enabled AND pickup_time=? FOR UPDATE',[time]);
  if (!slot || !(await options(db)).some(s => s.pickup_time===time && s.pickup_date===date)) {
    throw conflict('Pickup time unavailable. Refresh and choose another time.');
  }
  const entry = {pickup_time:time,pickup_date:date,changed_at:new Date().toISOString()};
  if (previous?.pickup_time) Object.assign(entry,{from_time:previous.pickup_time,from_date:previous.pickup_date});
  await db.run(`UPDATE orders SET pickup_time=?, pickup_date=?, pickup_history=pickup_history || ?::jsonb,
    updated_at=CURRENT_TIMESTAMP WHERE order_id=?`,[time,date,JSON.stringify([entry]),id]);
  return entry;
}

const reschedule = db => async (req,res) => {
  try {
    const result = await db.withContext(async () => {
      await db.run('BEGIN');
      try {
        const order = await db.get("SELECT * FROM orders WHERE order_id=? FOR UPDATE",[req.params.id]);
        if (!order || (order.user_id !== req.userId && req.role !== 'admin')) {
          await db.run('ROLLBACK');
          return null;
        }
        if (order.fulfillment_method !== 'pickup' || !['placed','pending','confirmed','packed','ready_for_pickup'].includes(order.status))
          throw conflict('This order cannot be rescheduled.');
        const change = await reserve(db,order.order_id,req.body || {},order);
        await db.run('COMMIT');
        return change;
      } catch (err) { await db.run('ROLLBACK'); throw err; }
    });
    if (!result) return res.status(404).json({message:'Order not found.'});
    res.json(result);
  } catch (err) {
    if (err.code === 'PICKUP_CONFLICT') return res.status(409).json({message:err.message});
    if (['40001','40P01'].includes(err.code)) return res.status(409).json({message:'Availability changed. Please refresh.'});
    res.status(500).json({message:'Could not change pickup time.'});
  }
};

const saveSlot = db => async (req,res) => {
  const {pickup_time, capacity, enabled} = req.body || {};
  if (typeof pickup_time !== 'string' || !timePattern.test(pickup_time) || !Number.isInteger(capacity) ||
      capacity < 1 || capacity > 1000 || typeof enabled !== 'boolean')
    return res.status(400).json({message:'Enter a time and capacity between 1 and 1000.'});
  try {
    await db.run(`INSERT INTO pickup_slots(pickup_time,capacity,enabled) VALUES (?,?,?)
      ON CONFLICT(pickup_time) DO UPDATE SET capacity=excluded.capacity,enabled=excluded.enabled`,
      [pickup_time,capacity,enabled]);
    res.json({pickup_time,capacity,enabled});
  } catch { res.status(500).json({message:'Unable to save pickup time.'}); }
};
module.exports = { options, reserve, reschedule, saveSlot };
