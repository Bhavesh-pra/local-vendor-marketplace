const hindi = require('./hindiProducts.json');
const cents = (n) => Math.round(Number(n) * 100);
const fail = (message) => {
  throw Object.assign(new Error(message), { deal: true });
};
function requireValue(ok, message) {
  if (!ok) fail(message);
}
function instant(s) {
  requireValue(
    typeof s === 'string' && /^\d{4}-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d$/.test(s),
    'Use YYYY-MM-DD HH:mm in IST.',
  );
  const iso = s.replace(' ', 'T');
  const time = Date.parse(iso + ':00+05:30');
  requireValue(
    Number.isFinite(time) && new Date(time + 19800000).toISOString().slice(0, 16) === iso,
    'Invalid date.',
  );
  return new Date(time).toISOString();
}
function number(n, min, max, whole = false) {
  requireValue(
    ['number', 'string'].includes(typeof n) &&
      /^\d+(\.\d{1,2})?$/.test(String(n)) &&
      +n >= min &&
      +n <= max &&
      (!whole || Number.isInteger(+n)),
    'Check quantities, amounts and limits.',
  );
  return Number(n);
}
function clean(body, packs) {
  const f = {};
  f.format=body.format||'standard'; f.segment=body.segment||'all';
  requireValue(['standard','gift','bogo','festival'].includes(f.format)&&['all','first','regular','new','high','idle','lost','due'].includes(f.segment),'Invalid audience or campaign.');

  for (const k of ['code', 'en', 'mr', 'hi']) {
    requireValue(
      typeof body[k] === 'string' && body[k].trim() && body[k].length <= 40,
      'Enter a code and all three banner titles.',
    );
    f[k] = body[k].trim();
  }
  f.code = f.code.toUpperCase();
  requireValue(/^[A-Z0-9_-]{3,24}$/.test(f.code), 'Use 3–24 letters, digits, _ or - for the code.');
  f.start = body.start;
  f.end = body.end;
  f.starts = instant(f.start);
  f.ends = instant(f.end);
  requireValue(
    f.ends > f.starts && Date.parse(f.ends) > Date.now(),
    'Choose a future end after the start.',
  );
  requireValue(['fixed', 'percentage'].includes(body.type), 'Invalid discount type.');
  f.type = body.type;
  const free=['bogo','gift'].includes(f.format);
  if(free){
    const items=body.items;
    requireValue(Array.isArray(items)&&(f.format==='bogo'?items.length===1&&Number(items[0]?.qty)===2:items.length>1&&Number(items.at(-1)?.qty)===1),'Select two identical units for 1+1, or a paid pack and one gift last.');
    const gift=packs.find(p=>p.id===items.at(-1)?.id);
    requireValue(gift&&Number(body.cap)>=gift.price,'The cap must cover the free pack.');
    body={...body,value:gift.price};f.type='fixed';
  }
  f.value = number(body.value, 0.01, f.type === 'fixed' ? 100000 : 100);
  f.cap = number(body.cap, 0.01, 100000);
  f.min = number(body.min, 0, 1000000);
  f.margin = number(body.margin, 0, 99);
  f.limit = number(body.limit, 1, 1000000, true);
  f.per = number(body.per, 1, f.limit, true);
  requireValue(
    Array.isArray(body.items) && body.items.length > 0 && body.items.length <= 20,
    'Select 1–20 packs.',
  );
  const seen = new Set();
  f.items = body.items.map((x) => {
    const p = packs.find((p) => p.id === x?.id);
    requireValue(p && !seen.has(p.id), 'Choose distinct active packs.');
    seen.add(p.id);
    const cost = number(x.cost, 0.01, 1000000);
    requireValue(cost >= p.cost, 'Cost cannot be lower than the recorded cost.');
    return { id: p.id, qty: number(x.qty, 1, 99, true), cost, size: p.size };
  });
  requireValue(
    quote(
      f,
      packs.map((p) => ({ ...p, quantity: 99, stock: 99 })),
      false,
    ),
    'Discount breaches the margin or is too small.',
  );
  return f;
}
function quote(f, rows, scheduled = true, now = Date.now()) {
  if (scheduled && (now < Date.parse(f.starts) || now >= Date.parse(f.ends))) return null;
  let gross = 0,
    cost = 0;
  for (const x of f.items) {
    const p = rows.find((r) => r.id === x.id);
    if (!p || p.size !== x.size || p.quantity < x.qty || p.stock < p.quantity || !(p.price > 0))
      return null;
    gross += cents(p.price) * x.qty;
    cost += cents(Math.max(p.cost, x.cost)) * x.qty;
  }
  if(['gift','bogo'].includes(f.format)&&cents(rows.find(p=>p.id===f.items.at(-1).id).price)!==cents(f.value))return null;
  const off = Math.min(
    cents(f.cap),
    f.type === 'percentage' ? Math.round((gross * cents(f.value)) / 10000) : cents(f.value),
  );
  const profit = gross - off - cost;
  if (
    !Number.isSafeInteger(profit) ||
    off <= 0 ||
    profit < 0 ||
    profit * 10000 < (gross - off) * cents(f.margin)
  )
    return null;
  return { discount: off / 100, profit: profit / 100, net: (gross - off) / 100 };
}
async function catalog(db, admin = false) {
  const rows =
    await db.all(`SELECT v.variant_id AS id,p.product_id AS product,p.product_name AS name,p.product_name_mr AS mr,
  coalesce(v.size,'') AS size,coalesce(v.price_override,p.selling_price) AS price,coalesce(v.cost_override,p.cost_price,0) AS cost,
  coalesce(i.available_stock,0) AS stock ${admin ? ",(SELECT coalesce(sum(oi.quantity),0) FROM order_items oi JOIN orders o USING(order_id) WHERE oi.variant_id=v.variant_id AND o.status='completed' AND o.placed_at>=now()-interval '30 days') AS sold" : ''}
  FROM product_variants v JOIN products p USING(product_id) JOIN categories c ON c.category_id=p.category_id
  LEFT JOIN ${require('../services/saleableInventory')(db)} i ON i.variant_id=v.variant_id WHERE v.status='active' AND p.product_status='active'
  AND c.category_slug LIKE 'kirana-%' ORDER BY p.product_name,v.variant_id`);
  return rows.map((p) => ({
    ...p,
    hi: hindi[p.name],
    price: +p.price,
    cost: +p.cost,
    stock: +p.stock,
    sold: Number(p.sold || 0),
  }));
}
const publicPack = ({ id, name, mr, hi, size, product }) => ({ id, name, mr, hi, size, product });
async function published(db, packs, cart = null) {
  const codes = (process.env.PUBLIC_COUPON_CODES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);
  const rows = await db.all(
    `SELECT c.* ${cart ? ',(SELECT count(*) FROM coupon_redemptions r WHERE r.coupon_id=c.coupon_id AND r.user_id=?) AS personal_uses' : ''}
 FROM coupons c WHERE status='active' AND
 (promotion IS NOT NULL ${codes.length ? 'OR coupon_code IN (' + codes.map(() => '?').join(',') + ')' : ''})
 AND (usage_limit IS NULL OR usage_limit>(SELECT count(*) FROM coupon_redemptions r WHERE r.coupon_id=c.coupon_id))
 ORDER BY coupon_id DESC`,
    cart ? [cart.user, ...codes] : codes,
  );
  const offers = [];
  for (const c of rows) {
    const f = c.promotion;
    if(f?.segment&&f.segment!=='all'&&(!cart?.user||!await require('./club').eligible(db,cart.user,f.segment)))continue;
    if (
      f &&
      !quote(
        f,
        packs.map((p) => ({ ...p, quantity: f.items.find((x) => x.id === p.id)?.qty || 0 })),
      )
    )
      continue;
    const ends =
      f?.ends ||
      (c.expiration_date ? String(c.expiration_date).slice(0, 10) + 'T23:59:59.999+05:30' : null);
    if (ends && !(Date.parse(ends) > Date.now())) continue;
    let saving;
    if (cart && f && Number(c.personal_uses) < f.per && cart.subtotal >= f.min) {
      saving = quote(f, cart.rows)?.discount;
    }
    offers.push({
      ...(cart && f ? { saving: saving || 0 } : {}),
      format:f?.format,segment:f?.segment,code: c.coupon_code,
      type: c.coupon_type,
      value: Number(c.discount_value),
      min: Number(c.min_order_value || 0),
      cap: Number(c.max_discount_amount || 0),
      ends,
      en: f?.en,
      mr: f?.mr,
      hi: f?.hi,
      items:
        f?.items.map((x) => ({ ...publicPack(packs.find((p) => p.id === x.id)), qty: x.qty })) || [],
    });
  }
  return offers;
}
module.exports = { clean, quote, catalog, published, publicPack, requireValue, cents };
