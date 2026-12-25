const { randomBytes } = require('node:crypto');
const { indiaDateOffset: today } = require('./indiaDate');
const deposits = "('debit','adjustment_debit')";
const id = () => randomBytes(6).toString('hex').toUpperCase();
const check = (ok) => {
  if (!ok) throw Object.assign(new Error('Invalid club request'), { club: true });
};
const sum = (a, fn) => a.reduce((s, x) => s + Number(fn(x)), 0);
const integer = (x, min, max) => {
  check(['string', 'number'].includes(typeof x) && /^\d+$/.test(String(x)) && +x >= min && +x <= max);
  return +x;
};
const validDate = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().slice(0, 10) === d;
const settings = (db) => db.get('SELECT config,version FROM club_settings WHERE id=1');
function rules(c) {
  check(typeof c?.enabled === 'boolean' && typeof c.date === 'string' && (!c.date || validDate(c.date)));
  const r = { enabled: c.enabled, date: c.date };
  for (const [k, lo, hi] of [
    ['rate', 0, 20],
    ['min', 1, 100000],
    ['cap', 1, 5000],
    ['percent', 1, 50],
    ['margin', 0, 99],
    ['expiry', 1, 730],
    ['birthday', 0, 500],
    ['festival', 0, 500],
    ['referral', 0, 500],
  ])
    r[k] = integer(c[k], lo, hi);
  check(r.birthday + r.festival + r.referral <= r.min);
  return r;
}
// Rebuild FIFO lots so spent points do not expire a second time. Invalidated
// sales remove their credit; their use on other orders creates a carry-forward debt.
function ledger(rows, user, day = today()) {
  const lots = [],
    history = [];
  let debt = 0;
  const expire = (on) => {
    for (const x of lots)
      if (x.left && x.expiry <= on) {
        history.push({ key: 'exp' + x.key, date: x.expiry, label: '⌛ ' + x.label, points: -x.left });
        x.left = 0;
      }
  };
  for (const r of rows) {
    expire(r.date);
    const own = r.user_id === user,
      amount = own ? r.earn : r.bonus,
      label = own ? r.source : 'Referral · आमंत्रण · रेफरल';
    if (own && r.spend) {
      history.push({ key: 'spend' + r.source, date: r.date, label, points: -r.spend });
      const restored = r.reversed ? r.spend : Math.floor(r.spend * Number(r.partial || 0));
      if (restored) history.push({ key: 'undo' + r.source, date: r.date, label: '↩ ' + label, points: restored });
      if (restored < r.spend) {
        let due = r.spend - restored;
        for (const x of lots) {
          const n = Math.min(due, x.left);
          x.left -= n;
          due -= n;
          if (!due) break;
        }
        debt += due;
      }
    }
    if (amount && (r.complete || r.reversed)) {
      history.push({ key: r.source, date: r.date, label, points: amount, expiry: r.expiry });
      const removed = r.reversed ? amount : Math.ceil(amount * Number(r.partial || 0));
      if (removed) history.push({ key: 'reverse' + r.source, date: r.date, label: '↩ ' + label, points: -removed });
      if (removed < amount) {
        const paid = Math.min(debt, amount - removed);
        debt -= paid;
        lots.push({ key: r.source, label, left: amount - removed - paid, expiry: r.expiry });
      }
    }
  }
  expire(day);
  return { balance: Math.max(0, sum(lots, (x) => x.left) - debt), history: history.reverse() };
}
async function balance(db, user) {
  const rows = await db.all(
    `SELECT e.*,e.day::text AS date,e.expiry::text AS expiry,
 e.bill IS NOT NULL OR o.status='completed' AS complete,
 (o.status IN ('cancelled','canceled','returned','refunded','rejected','failed') OR o.payment_status='refunded'
 ) AS reversed,
 CASE WHEN o.total_amount>0 THEN least(1.0,coalesce((SELECT sum(r.amount) FROM payments p JOIN refunds r USING(payment_id)
 WHERE p.order_id=e.order_id AND r.status='completed'),0)/o.total_amount) ELSE 0 END AS partial
 FROM club_events e LEFT JOIN orders o USING(order_id) WHERE e.user_id=? OR e.referrer=? ORDER BY e.created_at,e.source`,
    [user, user],
  );
  return ledger(rows, user);
}
function segments(count, total, last, due, any) {
  const tags = ['all'];
  if (!any) tags.push('first');
  if (count < 2) tags.push('new');
  if (count >= 3) tags.push('regular');
  if (total >= 5000) tags.push('high');
  if (last && last <= today(-30)) tags.push('idle');
  if (last && last <= today(-90)) tags.push('lost');
  if (due > 0) tags.push('due');
  return tags;
}
async function customers(db, user = null) {
  const filter = user == null ? '' : ' AND u.user_id=?';
  const list = await db.all(
    `SELECT u.user_id AS id,u.username AS name,
 EXISTS(SELECT 1 FROM orders o WHERE o.user_id=u.user_id AND o.status NOT IN ('cancelled','canceled','failed','rejected')) AS any_order,
 coalesce((SELECT sum(CASE WHEN e.entry_type IN ${deposits} THEN e.amount ELSE -e.amount END) FROM store_customers c JOIN udhari_entries e USING(store_customer_id) WHERE c.user_id=u.user_id),0) AS due
 FROM users u WHERE true${filter} ORDER BY u.user_id`,
    user == null ? [] : [user],
  );
  const sales = await db.all(
    `SELECT u.user_id AS id,'WEB-'||o.order_id AS key,(o.placed_at AT TIME ZONE 'Asia/Kolkata')::date::text AS date,
 o.total_amount-coalesce(ref.total,0) AS amount,json_agg(json_build_object('name',p.product_name,'qty',oi.quantity)) AS lines
 FROM orders o JOIN users u USING(user_id) JOIN order_items oi ON oi.order_id=o.order_id JOIN product_variants v ON v.variant_id=oi.variant_id JOIN products p ON p.product_id=v.product_id
 LEFT JOIN LATERAL (SELECT sum(r.amount) AS total FROM payments pay JOIN refunds r USING(payment_id)
 WHERE pay.order_id=o.order_id AND r.status='completed') ref ON true
 WHERE o.status='completed' AND coalesce(o.payment_status,'')<>'refunded' AND coalesce(ref.total,0)<o.total_amount${filter} GROUP BY u.user_id,o.order_id,ref.total
 UNION ALL SELECT u.user_id,'POS-'||r.id,r.business_day::text,r.amount,(r.payload->'lines')::json
 FROM shop_records r JOIN users u ON u.user_id=(r.payload->>'memberId')::int WHERE r.kind='sale'${filter} ORDER BY date DESC`,
    user == null ? [] : [user, user],
  );
  if (user == null) {
    const counter =
      await db.all(`SELECT -c.store_customer_id AS id,c.customer_name AS name,coalesce(sum(CASE WHEN e.entry_type IN ${deposits} THEN e.amount ELSE -e.amount END),0) AS due
    FROM store_customers c LEFT JOIN udhari_entries e USING(store_customer_id) WHERE c.user_id IS NULL GROUP BY c.store_customer_id,c.customer_name`);
    list.push(...counter);
    sales.push(
      ...(await db.all(`SELECT -c.store_customer_id AS id,'POS-'||r.id AS key,r.business_day::text AS date,r.amount,r.payload->'lines' AS lines
    FROM shop_records r JOIN store_customers c ON c.store_customer_id=(r.payload->>'customer')::int
    WHERE r.kind='sale' AND r.payload->>'memberId' IS NULL AND c.user_id IS NULL ORDER BY r.id DESC`)),
    );
  }
  return list.map((x) => {
    const counts = new Map(),
      history = sales
        .filter((h) => h.id === x.id)
        .map(({ lines, ...h }) => ({
          ...h,
          items: lines
            .map((p) => {
              counts.set(p.name, (counts.get(p.name) || 0) + p.qty);
              return p.name + ' × ' + p.qty;
            })
            .join(', '),
        }));
    const count = history.length,
      total = sum(history, (h) => h.amount),
      last = history[0]?.date,
      due = +x.due;
    return {
      id: x.id,
      name: x.name || '#' + x.id,
      history,
      count,
      total,
      last,
      due,
      average: count ? total / count : 0,
      top: [...counts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map((x) => x[0])
        .join(', '),
      segments: segments(count, total, last, due, x.any_order || count),
    };
  });
}
async function eligible(db, user, segment) {
  if (!segment || segment === 'all') return true;
  return !!(await customers(db, user))[0]?.segments.includes(segment);
}
async function validateReward(db, user, c, items, subtotal) {
  if (c.club_owner !== user || c.expiration_date !== today()) return false;
  const { config: r } = await settings(db),
    amount = Number(c.discount_value);
  if (
    !r.enabled ||
    subtotal < r.min ||
    amount > r.cap ||
    amount * 100 > subtotal * r.percent ||
    amount > (await balance(db, user)).balance
  )
    return false;
  const packs = await require('./deals').catalog(db);
  let costs = 0;
  for (const x of items) {
    const p = packs.find((p) => p.id === x.variant_id);
    if (!p || !p.cost || p.price !== +x.unit_price || x.quantity > p.stock) return false;
    costs += p.cost * x.quantity;
  }
  return (subtotal - amount) * (100 - r.margin) >= costs * 100 - 0.001;
}
async function enroll(db, user) {
  await db.run(
    'INSERT INTO club_members(user_id,member,invite) VALUES(?,?,?) ON CONFLICT(user_id) DO NOTHING',
    [user, id(), id()],
  );
  return db.get('SELECT * FROM club_members WHERE user_id=? FOR UPDATE', [user]);
}
async function change(db, m, body, admin) {
  const u = m.user_id,
    k = body.kind;
  if (k === 'rules') {
    check(admin);
    const r = rules(body.config);
    check(
      (
        await db.run('UPDATE club_settings SET config=?,version=version+1 WHERE id=1 AND version=?', [
          JSON.stringify(r),
          body.version,
        ])
      ).changes,
    );
  } else if (k === 'preferences') {
    check(['offers', 'personal', 'push', 'reminders'].includes(body.key) && typeof body.value === 'boolean');
    m.preferences[body.key] = body.value;
    if (!m.preferences.personal) m.recent = [];
    await db.run('UPDATE club_members SET preferences=?,recent=? WHERE user_id=?', [
      JSON.stringify(m.preferences),
      JSON.stringify(m.recent),
      u,
    ]);
  } else if (k === 'plan') {
    check(typeof body.name === 'string' && body.name.length <= 40 && body.name !== '__proto__');
    const state = await db.get('SELECT lists FROM customer_shopping WHERE user_id=?', [u]);
    check(state?.lists.some((x) => x.name === body.name));
    m.plans[body.name] = { day: integer(body.day, 0, 28), budget: integer(body.budget, 0, 10000000) };
    await db.run('UPDATE club_members SET plans=? WHERE user_id=?', [JSON.stringify(m.plans), u]);
  } else if (k === 'birthday') {
    check(!m.birthday && validDate('2000-' + body.birthday));
    m.birthday = body.birthday;
    await db.run('UPDATE club_members SET birthday=? WHERE user_id=?', [m.birthday, u]);
  } else if (k === 'invite') {
    check(!m.referred && typeof body.code === 'string' && (await eligible(db, u, 'first')));
    const ref = await db.get(
      `SELECT x.user_id FROM club_members x JOIN users a USING(user_id) JOIN users b ON b.user_id=?
  WHERE x.invite=? AND a.user_id<>b.user_id AND a.created_at<b.created_at AND (a.google_subject IS NOT NULL OR a.phone_verified_at IS NOT NULL)
  AND (b.google_subject IS NOT NULL OR b.phone_verified_at IS NOT NULL)
  AND (a.verified_phone_e164 IS NULL OR a.verified_phone_e164 IS DISTINCT FROM b.verified_phone_e164)
  AND (a.verified_email IS NULL OR lower(a.verified_email) IS DISTINCT FROM lower(b.verified_email))`,
      [u, body.code.trim().toUpperCase()],
    );
    check(ref);
    m.referred = ref.user_id;
    await db.run('UPDATE club_members SET referred=? WHERE user_id=?', [m.referred, u]);
  } else if (k === 'redeem') {
    const { config: r } = await settings(db),
      amount = integer(body.amount, 1, r.cap);
    check(r.enabled && amount <= (await balance(db, u)).balance);
    await db.run("UPDATE coupons SET status='inactive' WHERE club_owner=? AND status='active'", [u]);
    await db.run(
      `INSERT INTO coupons(coupon_code,coupon_type,discount_value,min_order_value,max_discount_amount,usage_limit,per_user_limit,expiration_date,status,club_owner)
   VALUES(?,'fixed',?,?,?,1,1,?,'active',?)`,
      ['HK' + id(), amount, r.min, amount, today(), u],
    );
  } else if (k === 'read') {
    const all = body.key === 'all';
    check(typeof body.key === 'string');
    await db.run(
      'UPDATE club_alerts SET seen=true WHERE user_id=?' + (all ? '' : ' AND key=?'),
      all ? [u] : [u, body.key],
    );
    if (all || body.key.startsWith('n:'))
      await db.run(
        'UPDATE notifications SET is_read=1,read_at=now() WHERE user_id=? AND is_read=0' +
          (all ? '' : ' AND notification_id=?'),
        all ? [u] : [u, integer(body.key.slice(2), 1, 2147483647)],
      );
  } else check(false);
}
module.exports = {
  balance,
  ledger,
  validateReward,
  rules,
  eligible,
  customers,
  settings,
  enroll,
  change,
  check,
  segments,
};
