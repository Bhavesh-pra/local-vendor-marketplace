const { authenticateHeader } = require('../middleware/authenticate');
const { requireAdmin } = require('../middleware/requireAdmin');
const { clean, cents, catalog, published, publicPack, requireValue } = require('../services/deals');
const { validateCouponAndCalculateDiscount } = require('../services/couponService');

async function adminView(db, packs) {
  const rows = await db.all(`SELECT c.promotion,c.status,count(r.order_id) AS uses,
  coalesce(sum(o.total_amount) FILTER(WHERE o.status='completed'),0) AS sales,
  coalesce(sum(r.discount_amount) FILTER(WHERE o.status='completed'),0) AS spend,
  coalesce(sum(r.promoted_net) FILTER(WHERE o.status='completed'),0) AS net,
  coalesce(sum(r.promoted_profit) FILTER(WHERE o.status='completed'),0) AS profit
  FROM coupons c LEFT JOIN coupon_redemptions r USING(coupon_id) LEFT JOIN orders o ON r.order_id=o.order_id
  WHERE c.promotion IS NOT NULL GROUP BY c.coupon_id ORDER BY c.coupon_id DESC`);
  return {
    packs: packs.sort((a, b) => a.sold - b.sold || b.stock - a.stock),
    campaigns: rows.map(({ promotion, ...stats }) => ({ ...promotion, ...stats })),
  };
}
async function manage(db, body, packs) {
  const code = body.toggle || (typeof body.code === 'string' && body.code.trim().toUpperCase());
  requireValue(typeof code === 'string', 'Invalid code.');
  const c = await db.get('SELECT * FROM coupons WHERE lower(coupon_code)=lower(?) FOR UPDATE', [code]);
  requireValue(!c || c.promotion, 'Code belongs to another coupon.');
  if (body.toggle) {
    requireValue(c && typeof body.active === 'boolean', 'Unknown campaign.');
    if (body.active) clean(c.promotion, packs);
    await db.run('UPDATE coupons SET status=?,updated_at=now() WHERE coupon_id=?', [
      body.active ? 'active' : 'inactive',
      c.coupon_id,
    ]);
    return;
  }
  if (c)
    requireValue(
      body.status === c.status && body.code === c.coupon_code,
      'Code already in use. Open the existing campaign to edit.',
    );
  const f = clean(body, packs);
  const values = [f.type, f.value, f.min, f.cap, f.limit, f.per, JSON.stringify(f), f.code];
  if (c) {
    requireValue(
      !(await db.get('SELECT 1 FROM coupon_redemptions WHERE coupon_id=? LIMIT 1', [c.coupon_id])),
      'Already redeemed. Pause it and create a new code.',
    );
    await db.run(
      `UPDATE coupons SET coupon_type=?,discount_value=?,min_order_value=?,max_discount_amount=?,usage_limit=?,per_user_limit=?,promotion=?,status='inactive',updated_at=now() WHERE coupon_code=?`,
      values,
    );
  } else
    await db.run(
      `INSERT INTO coupons(coupon_type,discount_value,min_order_value,max_discount_amount,usage_limit,per_user_limit,promotion,coupon_code,status)
 VALUES(?,?,?,?,?,?,?,?,'inactive')`,
      values,
    );
}
async function suggest(db, user, summary) {
  if (!summary.subtotal) return [];
  const cart = await db.get(
    "SELECT cart_id FROM cart WHERE user_id=? AND status='active' ORDER BY created_at DESC LIMIT 1",
    [user],
  );
  if (!cart) return [];
  // Quote all pack campaigns from one cart snapshot. Checkout rechecks against its own transaction.
  const packs = await catalog(db);
  const lines = await db.all('SELECT variant_id,quantity,unit_price FROM cart_items WHERE cart_id=?', [
    cart.cart_id,
  ]);
  const rows = packs.map((p) => {
    const line = lines.find((r) => r.variant_id === p.id);
    return {
      ...p,
      quantity: line && cents(line.unit_price) === cents(p.price) ? Number(line.quantity) : 0,
    };
  });
  const offers = await published(db, packs, { user, subtotal: summary.subtotal, rows });
  for (const o of offers) {
    o.gap = Math.max(0, Math.round((o.min - summary.subtotal) * 100) / 100);
    if (o.gap || o.items.length) continue;
    const result = await validateCouponAndCalculateDiscount(
      db,
      user,
      cart.cart_id,
      o.code,
      summary.pricing_ready ? summary.shipping_fee : 0,
    );
    if (result.valid) o.saving = result.discount_amount;
  }
  return offers.sort((a, b) => (b.saving || 0) - (a.saving || 0));
}
function register(app, db) {
  const handle = (fn) => async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const result = await db.withContext(async () => {
        if (req.method === 'GET') return fn(req);
        await db.exec('BEGIN');
        try {
          const data = await fn(req);
          await db.exec('COMMIT');
          return data;
        } catch (e) {
          await db.exec('ROLLBACK').catch(() => {});
          throw e;
        }
      });
      res.json(result);
    } catch (e) {
      if (!e.deal) console.error('Deals error', e.code);
      res
        .status(e.deal ? 400 : ['23505', '40001'].includes(e.code) ? 409 : 500)
        .json({ message: e.deal ? e.message : 'Refresh and try again.' });
    }
  };
  app.get(
    '/admin/deals',
    authenticateHeader,
    requireAdmin,
    handle(async () => adminView(db, await catalog(db, true))),
  );
  app.post(
    '/admin/deals',
    authenticateHeader,
    requireAdmin,
    handle(async (req) => {
      const packs = await catalog(db, true);
      await manage(db, req.body || {}, packs);
      return adminView(db, packs);
    }),
  );
  app.get(
    '/deals',
    handle(async () => {
      const packs = await catalog(db);
      const top = await db.get(`SELECT a.variant_id AS first_id,b.variant_id AS second_id
    FROM order_items a JOIN order_items b ON a.order_id=b.order_id AND a.variant_id<b.variant_id
    JOIN orders o ON o.order_id=a.order_id JOIN product_variants va ON va.variant_id=a.variant_id
    JOIN product_variants vb ON vb.variant_id=b.variant_id WHERE o.status='completed' AND va.product_id<>vb.product_id
    GROUP BY a.variant_id,b.variant_id HAVING count(distinct o.user_id)>=2 ORDER BY count(distinct a.order_id) DESC LIMIT 1`);
      const pairs = packs.filter((p) => p.stock > 0 && [top?.first_id, top?.second_id].includes(p.id));
      return {
        offers: await published(db, packs),
        pairs: pairs.length === 2 ? pairs.map(publicPack) : [],
      };
    }),
  );
  app.get(
    '/deals/me',
    authenticateHeader,
    handle(async (req) => {
      const packs = await catalog(db);
      const history = await db.all(
        `SELECT oi.variant_id AS id,count(*) AS freq FROM orders o JOIN order_items oi USING(order_id)
   WHERE o.user_id=? AND o.status='completed' GROUP BY oi.variant_id ORDER BY count(*) DESC,max(o.placed_at) DESC`,
        [req.userId],
      );
      const alerts = await db.all(
        'SELECT variant_id FROM stock_watches WHERE user_id=? AND notified_at IS NOT NULL',
        [req.userId],
      );
      const picks = [],
        seen = new Set();
      for (const row of history) {
        const p = packs.find((x) => x.id === row.id);
        if (p?.stock > 0 && !seen.has(p.product)) {
          picks.push(publicPack(p));
          seen.add(p.product);
        }
      }
      return {
        picks: picks.slice(0, 4),
        alerts: packs
          .filter((p) => p.stock > 0 && alerts.some((a) => a.variant_id === p.id))
          .map(publicPack),
      };
    }),
  );
  app.post(
    '/deals/watch',
    authenticateHeader,
    handle(async (req) => {
      const { id, remove } = req.body || {};
      requireValue(Number.isSafeInteger(id), 'Choose a pack.');
      if (remove)
        await db.run('DELETE FROM stock_watches WHERE user_id=? AND variant_id=?', [req.userId, id]);
      else {
        const p = (await catalog(db)).find((x) => x.id === id);
        requireValue(p && p.stock <= 0, 'Refresh product availability.');
        await db.run(
          `INSERT INTO stock_watches(user_id,variant_id) VALUES(?,?) ON CONFLICT(user_id,variant_id)
     DO UPDATE SET created_at=now(),notified_at=NULL`,
          [req.userId, id],
        );
      }
      return { ok: true };
    }),
  );
}
module.exports = { register, suggest, manage, adminView };
