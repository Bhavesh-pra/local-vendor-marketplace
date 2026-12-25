const { authenticateHeader } = require('../middleware/authenticate');
const { settings, enroll, change, customers, balance, check } = require('../services/club');
const { indiaDateOffset: today } = require('../services/indiaDate');
const { published } = require('../services/deals');
const { sendExpoPush } = require('../services/expoPushService');
const productNames = require('../services/hindiProducts.json');
const stock = require('../services/saleableInventory');
async function catalog(db, user) {
  const rows = await db.all(
    `WITH active AS (SELECT cart_id FROM cart WHERE user_id=? AND status='active' ORDER BY created_at DESC LIMIT 1),
 sales AS (SELECT oi.variant_id,sum(oi.quantity) AS qty,max(o.placed_at) FILTER(WHERE o.user_id=?) AS bought
 FROM orders o JOIN order_items oi USING(order_id) WHERE o.status='completed' AND o.placed_at>=now()-interval '90 days' GROUP BY oi.variant_id)
 SELECT v.variant_id id,v.product_id product,p.product_name AS name,p.product_name_mr AS mr,p.category_id AS category,
 coalesce(v.size,'') AS size,coalesce(v.price_override,p.selling_price) AS price,coalesce(v.cost_override,p.cost_price,0) AS cost,
 coalesce(i.available_stock,0) AS stock,coalesce(ci.quantity,0) AS cart,ci.updated_at<now()-interval '24 hours' AS abandoned,
 coalesce(sales.qty,0) AS sold,sales.bought<now()-interval '21 days' AS refill
 FROM product_variants v JOIN products p USING(product_id) JOIN categories c ON c.category_id=p.category_id
 LEFT JOIN ${stock(db)} i ON i.variant_id=v.variant_id LEFT JOIN sales ON sales.variant_id=v.variant_id
 LEFT JOIN cart_items ci ON ci.variant_id=v.variant_id AND ci.cart_id=(SELECT cart_id FROM active)
 WHERE v.status='active' AND p.product_status='active' AND c.category_slug LIKE 'kirana-%' ORDER BY sold DESC,v.variant_id`,
    [user, user],
  );
  return rows.map((p) => ({ ...p, hi: productNames[p.name], price: +p.price, cost: +p.cost }));
}
const pack = ({ id, name, mr, hi, product, size, price, stock, cart }) => ({
  id,
  name,
  mr,
  hi,
  product,
  size,
  price,
  stock,
  cart,
});
async function load(db, m, admin, home = false) {
  const user = m.user_id,
    p = m.preferences,
    day = today(),
    packs = await catalog(db, user);
  const state = (await db.get('SELECT lists,favorites FROM customer_shopping WHERE user_id=?', [user])) || {
    lists: [],
    favorites: [],
  };
  const find = (id) => packs.find((x) => x.id === id);
  const lists = state.lists.map((l) => ({
    name: l.name,
    ...m.plans[l.name],
    items: l.items.map((i) => ({ ...i, ...(find(i.id) ? pack(find(i.id)) : { stock: 0, cart: 0 }) })),
  }));
  const recent = p.personal ? m.recent.map(find).filter(Boolean) : [];
  const tracked = [...state.favorites, ...state.lists.flatMap((l) => l.items), ...recent];
  const offers = (await published(db, packs, { user, subtotal: 0, rows: [] })).filter((x) => x.items.length);
  const alertRows = [];
  const alert = (key, title, body, category = 'general') =>
    alertRows.push({ key, title, body: String(body), category });
  if (p.offers) {
    for (const o of offers)
      alert(
        'deal:' + o.code + o.ends,
        'New offer|नवीन ऑफर|नया ऑफ़र',
        o.code + ' · ' + [o.en, o.mr, o.hi].join(' / '),
        'offers',
      );
    const prices = {};
    for (const x of tracked) {
      const item = find(x.id);
      if (!item) continue;
      if (item.price < (m.seen[x.id] ?? x.price))
        alert(
          'price:' + x.id + ':' + day,
          'Price drop|दर कमी झाला|कीमत घटी',
          item.name + ' ' + item.size + ' · ₹' + item.price,
          'offers',
        );
      prices[x.id] = item.price;
    }
    if (JSON.stringify(prices) !== JSON.stringify(m.seen))
      await db.run('UPDATE club_members SET seen=? WHERE user_id=?', [JSON.stringify(prices), user]);
  }
  const audience = admin ? await customers(db) : await customers(db, user);
  const me = audience.find((x) => x.id === user);
  const forgot = packs.filter((x) => x.refill && !x.cart && x.stock > 0);
  if (p.reminders) {
    for (const x of lists)
      if (x.day > 0 && +day.slice(-2) >= x.day)
        alert(
          'list:' + day.slice(0, 7) + ':' + x.name,
          'Monthly groceries|मासिक किराणा|मासिक राशन',
          x.name,
          'reminders',
        );
    if (packs.some((x) => x.abandoned))
      alert('cart:' + day, 'Items waiting in your cart|टोपलीत वस्तू आहेत|कार्ट में सामान है', '🛒', 'reminders');
    if (me?.due > 0) alert('due:' + day, 'Udhari balance|उधारी बाकी|उधार बाकी', '₹' + me.due, 'reminders');
    if (forgot.length)
      alert(
        'refill:' + day.slice(0, 7),
        'Time to restock?|पुन्हा हवे का?|फिर चाहिए?',
        forgot
          .slice(0, 4)
          .map((x) => x.name)
          .join(', '),
        'reminders',
      );
  }
  if (admin) {
    const stats = await db.get(
      `SELECT
  (SELECT count(*) FROM inventory i WHERE i.available_stock<=coalesce(i.reorder_level,0)) AS low,
  (SELECT count(*) FROM shop_lots WHERE quantity>0 AND expiry<=?::date+30) AS expiry,
  (SELECT coalesce(sum(amount),0) FROM shop_records WHERE kind='sale' AND business_day=?::date) AS counter,
  (SELECT count(*) FROM orders WHERE (placed_at AT TIME ZONE 'Asia/Kolkata')::date=?::date) AS orders`,
      [day, today(-1), today(-1)],
    );
    alert(
      'summary:' + day,
      'Yesterday · POS / online orders|काल · बिलिंग / ऑनलाइन ऑर्डर|कल · बिलिंग / ऑनलाइन ऑर्डर',
      '₹' + stats.counter + ' / ' + stats.orders,
    );
    if (+stats.low) alert('low:' + day, 'Low stock|कमी साठा|कम स्टॉक', stats.low);
    if (+stats.expiry)
      alert('expiry:' + day, 'Expiry within 30 days|३० दिवसांत मुदत संपेल|३० दिन में समाप्ति', stats.expiry);
    const due = audience.filter((x) => x.due > 0).length;
    if (due) alert('credit:' + day, 'Customers with dues|बाकी असलेले ग्राहक|बकाया ग्राहक', due);
  }
  const fresh = alertRows.length
    ? await db.all(
        `INSERT INTO club_alerts(user_id,key,title,body,category)
 SELECT ?,a.key,a.title,a.body,a.category FROM jsonb_to_recordset(?::jsonb) AS a(key text,title text,body text,category text)
 ON CONFLICT DO NOTHING RETURNING title`,
        [user, JSON.stringify(alertRows)],
      )
    : [];
  const messages = await db.all(
    `SELECT key,title,body,seen AS read,(created_at AT TIME ZONE 'Asia/Kolkata')::date::text AS date FROM club_alerts
 WHERE user_id=? AND (category='general' OR (category='offers' AND ?::boolean) OR (category='reminders' AND ?::boolean))
 UNION ALL SELECT 'n:'||notification_id,title,message,is_read=1,(created_at AT TIME ZONE 'Asia/Kolkata')::date::text FROM notifications WHERE user_id=?
 ORDER BY date DESC, key DESC LIMIT 100`,
    [user, !!p.offers, !!p.reminders, user],
  );
  const base = { unread: messages.filter((x) => !x.read).length, push: !!(fresh.length && p.push) };
  if (home) {
    const missing = [...tracked, ...packs.filter((x) => x.cart)]
      .map((x) => find(x.id))
      .filter((x) => x?.stock === 0);
    const available = packs.filter((x) => x.stock > 0 && !x.cart);
    const festival = offers.filter((o) => o.format === 'festival').flatMap((o) => o.items.map((x) => x.id));
    const some = (rows) => rows.slice(0, 4).map(pack);
    return {
      ...base,
      offers: p.offers ? offers.filter((x) => x.segment && x.segment !== 'all') : [],
      recent: some(recent),
      popular: some(available.filter((x) => x.sold > 0)),
      forgot: some(forgot),
      festival: some(available.filter((x) => festival.includes(x.id))),
      alternatives: some(available.filter((x) => missing.some((i) => i.category === x.category))),
    };
  }
  const { config, version } = await settings(db);
  const coupon = await db.get(
    "SELECT coupon_code,discount_value FROM coupons WHERE club_owner=? AND status='active' AND expiration_date=?",
    [user, day],
  );
  const wallet = {
    ...(await balance(db, user)),
    tier: me?.total >= 15000 ? 'platinum' : me?.total >= 5000 ? 'gold' : 'silver',
    enabled: config.enabled,
    rate: config.rate,
    min: config.min,
    cap: config.cap,
    percent: config.percent,
    member: m.member,
    invite: m.invite,
    birthday: m.birthday,
    canRefer: !m.referred && me?.segments.includes('first'),
    coupon: coupon?.coupon_code,
    amount: coupon?.discount_value,
  };
  return {
    ...base,
    wallet,
    preferences: p,
    lists,
    messages,
    ...(admin ? { admin: { config, version, customers: audience } } : {}),
  };
}
async function transaction(db, work) {
  return db.withContext(async () => {
    await db.exec('BEGIN');
    try {
      const result = await work();
      await db.exec('COMMIT');
      return result;
    } catch (e) {
      await db.exec('ROLLBACK').catch(() => {});
      throw e;
    }
  });
}
function register(app, db) {
  app.get('/cron/club', async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.headers.authorization !== 'Bearer ' + secret) return res.sendStatus(401);
    res.set('Cache-Control', 'private, no-store');
    try {
      const users = await db.all(`SELECT m.user_id,u.role FROM club_members m JOIN users u USING(user_id)
   WHERE u.status='active' AND (u.role='admin' OR m.preferences->>'reminders'='true' OR m.preferences->>'offers'='true') ORDER BY m.user_id`);
      let failed = 0;
      for (const { user_id: u, role } of users) {
        try {
          const data = await transaction(db, async () =>
            load(db, await enroll(db, u), role === 'admin', true),
          );
          if (data.push)
            await sendExpoPush(db, u, { title: 'HariOm Kirana', body: 'New updates · नवीन सूचना · नई सूचनाएँ' });
        } catch {
          failed++;
        }
      }
      res.status(failed ? 503 : 200).json({ checked: users.length, failed });
    } catch {
      res.sendStatus(503);
    }
  });
  const handle = (type) => async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const u = req.userId,
        admin = req.role === 'admin';
      const data = await transaction(db, async () => {
        if (type === 'view') {
          const v = req.body?.id;
          check(Number.isSafeInteger(v) && v > 0);
          await db.run(
            `UPDATE club_members SET recent=(SELECT jsonb_agg(n ORDER BY pos) FROM
       (SELECT n,pos FROM jsonb_array_elements(jsonb_build_array(?::int)||recent) WITH ORDINALITY AS r(n,pos)
        WHERE pos=1 OR n<>to_jsonb(?::int) ORDER BY pos LIMIT 8) AS v)
       WHERE user_id=? AND preferences->>'personal'='true'`,
            [v, v, u],
          );
          return { ok: true };
        }
        const m = await enroll(db, u);
        if (type === 'change') await change(db, m, req.body || {}, admin);
        return load(db, m, admin, type === 'home');
      });
      if (data.push)
        await sendExpoPush(db, u, {
          title: 'HariOm Kirana',
          body: 'New updates · नवीन सूचना · नई सूचनाएँ',
        }).catch(() => {});
      delete data.push;
      res.json(data);
    } catch (e) {
      if (!e.club) console.error('Club', e.code);
      res
        .status(e.club ? 400 : ['40001', '23505', '40P01'].includes(e.code) ? 409 : 500)
        .json({ message: 'Refresh and try again.' });
    }
  };
  app.get('/club', authenticateHeader, handle('wallet'));
  app.get('/club/home', authenticateHeader, handle('home'));
  app.post('/club', authenticateHeader, handle('change'));
  app.post('/club/view', authenticateHeader, handle('view'));
}
module.exports = { register, load, transaction };
