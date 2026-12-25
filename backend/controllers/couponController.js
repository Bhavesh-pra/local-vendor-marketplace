/**
 * Phase 5D — Coupon Controller
 */
const { validateCouponAndCalculateDiscount } = require('../services/couponService');

const createCouponController = (database) => ({

  // ─── POST /coupons/validate ───────────────────────────────────────────────
  // Only advertise codes the shop explicitly opts into publishing.
  publicCoupons: async (_req, res) => {
    const codes = (process.env.PUBLIC_COUPON_CODES || '').split(',').map(code => code.trim()).filter(Boolean).slice(0, 10);
    if (!codes.length) return res.json([]);
    const coupons = await database.all(`
      SELECT coupon_code, coupon_type, discount_value, min_order_value, max_discount_amount, expiration_date
      FROM coupons c WHERE promotion IS NULL AND status='active' AND coupon_code IN (${codes.map(() => '?').join(',')})
      AND (usage_limit IS NULL OR usage_limit > (SELECT count(*) FROM coupon_redemptions r WHERE r.coupon_id=c.coupon_id))
      ORDER BY coupon_id DESC`, codes);
    res.json(coupons.filter(c => !c.expiration_date || Date.parse(c.expiration_date + 'T23:59:59.999') >= Date.now()));
  },

  validateCoupon: async (req, res) => {
    try {
      const { coupon_code, cart_id } = req.body;

      if (!coupon_code || !cart_id) {
        return res.status(400).json({ valid: false, message: 'coupon_code and cart_id are required.' });
      }

      const result = await validateCouponAndCalculateDiscount(database, req.userId, cart_id, coupon_code);
      delete result.profit;delete result.net;
      res.json(result);
    } catch (err) {
      res.status(500).json({ valid: false, message: 'Unable to complete this operation. Please try again.' });
    }
  },

  // ─── GET /admin/coupons ───────────────────────────────────────────────────
  getAllCoupons: async (req, res) => {
    try {
      const coupons = await database.all(`SELECT * FROM coupons WHERE promotion IS NULL AND club_owner IS NULL ORDER BY created_at DESC`);
      if (coupons.length === 0) return res.json([]);

      const couponIds = coupons.map((coupon) => coupon.coupon_id);
      const placeholders = couponIds.map(() => '?').join(', ');
      const [redemptions, categories, products] = await Promise.all([
        database.all(`SELECT coupon_id, COUNT(*) AS count FROM coupon_redemptions WHERE coupon_id IN (${placeholders}) GROUP BY coupon_id`, couponIds),
        database.all(`SELECT cc.coupon_id, cc.category_id, c.category_name
          FROM coupon_categories cc
          LEFT JOIN categories c ON cc.category_id = c.category_id
          WHERE cc.coupon_id IN (${placeholders})`, couponIds),
        database.all(`SELECT cp.coupon_id, cp.product_id, p.product_name
          FROM coupon_products cp
          LEFT JOIN products p ON cp.product_id = p.product_id
          WHERE cp.coupon_id IN (${placeholders})`, couponIds),
      ]);
      const redemptionCounts = new Map(redemptions.map((row) => [String(row.coupon_id), Number(row.count)]));
      const categoryGroups = new Map();
      const productGroups = new Map();
      for (const category of categories) {
        const key = String(category.coupon_id);
        if (!categoryGroups.has(key)) categoryGroups.set(key, []);
        categoryGroups.get(key).push({ category_id: category.category_id, category_name: category.category_name });
      }
      for (const product of products) {
        const key = String(product.coupon_id);
        if (!productGroups.has(key)) productGroups.set(key, []);
        productGroups.get(key).push({ product_id: product.product_id, product_name: product.product_name });
      }
      for (const coupon of coupons) {
        const key = String(coupon.coupon_id);
        coupon.redemption_count = redemptionCounts.get(key) ?? 0;
        coupon.categories = categoryGroups.get(key) ?? [];
        coupon.products = productGroups.get(key) ?? [];
      }

      res.json(coupons);
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  // ─── POST /admin/coupons ──────────────────────────────────────────────────
  createCoupon: async (req, res) => {
    try {
      const {
        coupon_code, coupon_type, discount_value,
        min_order_value, max_discount_amount,
        usage_limit, per_user_limit,
        expiration_date, status,
        category_ids, product_ids
      } = req.body;

      if (!coupon_code || !coupon_type || discount_value === undefined || discount_value === null) {
        return res.status(400).json({ message: 'coupon_code, coupon_type, and discount_value are required.' });
      }

      if(typeof coupon_code!=='string'||!coupon_code.trim()||coupon_code.trim().length>64||
        !Number.isFinite(Number(discount_value))||Number(discount_value)<0||
        (coupon_type==='percentage'&&Number(discount_value)>100)){
        return res.status(400).json({message:'Check the coupon code and amount.'});
      }
      const validTypes = ['fixed', 'percentage', 'free_shipping'];
      if (!validTypes.includes(coupon_type)) {
        return res.status(400).json({ message: 'Invalid coupon_type. Must be: fixed, percentage, or free_shipping.' });
      }

      const result = await database.run(
        `INSERT INTO coupons (coupon_code, coupon_type, discount_value, min_order_value, max_discount_amount, usage_limit, per_user_limit, expiration_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          coupon_code.trim().toUpperCase(),
          coupon_type,
          discount_value,
          min_order_value || 0,
          max_discount_amount || null,
          usage_limit || null,
          per_user_limit !== undefined ? per_user_limit : 1,
          expiration_date || null,
          status || 'active'
        ]
      );

      const couponId = result.lastID;

      // Insert category restrictions
      if (category_ids && Array.isArray(category_ids)) {
        for (const catId of category_ids) {
          await database.run(
            `INSERT INTO coupon_categories (coupon_id, category_id) VALUES (?, ?)`,
            [couponId, catId]
          );
        }
      }

      // Insert product restrictions
      if (product_ids && Array.isArray(product_ids)) {
        for (const prodId of product_ids) {
          await database.run(
            `INSERT INTO coupon_products (coupon_id, product_id) VALUES (?, ?)`,
            [couponId, prodId]
          );
        }
      }

      res.status(201).json({ message: 'Coupon created successfully', coupon_id: couponId });
    } catch (err) {
      if (err.message && err.message.includes('UNIQUE constraint')) {
        return res.status(409).json({ message: 'A coupon with this code already exists.' });
      }
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  },

  // ─── PATCH /admin/coupons/:id ─────────────────────────────────────────────
  updateCoupon: async (req, res) => {
    try {
      const { id } = req.params;

      const coupon = await database.get(`SELECT * FROM coupons WHERE coupon_id = ?`, [id]);
      if (!coupon) {
        return res.status(404).json({ message: 'Coupon not found.' });
      }

      if(coupon.club_owner!=null)return res.status(403).json({message:'Private rewards cannot be edited.'});
      if(coupon.promotion)return res.status(400).json({message:'Use the promotions editor.'});
      // Check if coupon has redemptions — block coupon_type and discount_value changes
      const { count } = await database.get(
        `SELECT COUNT(*) AS count FROM coupon_redemptions WHERE coupon_id = ?`,
        [id]
      );
      const redemptionCount = Number(count) || 0;

      if (redemptionCount > 0) {
        if (req.body.coupon_type !== undefined || req.body.discount_value !== undefined) {
          return res.status(400).json({
            message: 'Cannot modify coupon_type or discount_value for a coupon that has existing redemptions.'
          });
        }
      }

      const type=req.body.coupon_type??coupon.coupon_type;
      const amount=Number(req.body.discount_value??coupon.discount_value);
      if(!Number.isFinite(amount)||amount<0||(type==='percentage'&&amount>100)){
        return res.status(400).json({message:'Check the coupon amount.'});
      }
      // Build dynamic update for allowed fields
      const allowedFields = ['status', 'expiration_date', 'usage_limit', 'per_user_limit'];
      const updates = [];
      const values = [];

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updates.push(`${field} = ?`);
          values.push(req.body[field]);
        }
      }

      // Also allow coupon_type and discount_value if no redemptions
      if (redemptionCount === 0) {
        if (req.body.coupon_type !== undefined) {
          updates.push('coupon_type = ?');
          values.push(req.body.coupon_type);
        }
        if (req.body.discount_value !== undefined) {
          updates.push('discount_value = ?');
          values.push(req.body.discount_value);
        }
      }

      if (updates.length === 0) {
        return res.status(400).json({ message: 'No valid fields to update.' });
      }

      updates.push("updated_at = datetime('now')");
      values.push(id);

      await database.run(
        `UPDATE coupons SET ${updates.join(', ')} WHERE coupon_id = ?`,
        values
      );

      res.json({ message: 'Coupon updated successfully.' });
    } catch (err) {
      res.status(500).json({ message: 'Unable to complete this operation. Please try again.' });
    }
  }
});

module.exports = { createCouponController: require('../services/controllerScope').scopeController(createCouponController) };
