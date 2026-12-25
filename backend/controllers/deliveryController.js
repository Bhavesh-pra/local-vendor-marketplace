const { safeErrorMetadata } = require('../middleware/logger');
const { visibleArea, getDeliverySetup, getDeliveryRunOptions } = require('../services/deliveryService');

const pickup = require('../services/pickupService');
function fees(body, current = {}) {
  return ['fixed_fee','free_above'].map(key => {
    const raw = body[key] === undefined ? current[key] : body[key];
    if (raw == null || raw === '') return null;
    if (!['number','string'].includes(typeof raw) || !/^\d{1,8}(\.\d{1,2})?$/.test(String(raw))) throw new Error('Invalid area fee');
    return Number(raw);
  });
}
const validPincode = (value) => /^\d{6}$/.test(String(value || ''));

const createDeliveryController = (database) => ({
  saveSlot: pickup.saveSlot(database),
  getOptions: async (_req, res) => {
    try {
      const [setup, areas, runs, pickups,rules] = await Promise.all([
        getDeliverySetup(database),
        database.all('SELECT delivery_area_id, village_name, pincode, road_distance_km, fixed_fee, free_above FROM delivery_areas WHERE is_active = 1 ORDER BY village_name'),
        getDeliveryRunOptions(database), pickup.options(database),require('../services/deliveryService').getRules(database),
      ]);
      res.json({ delivery_enabled: setup.configured&&!rules.paused,
        areas: areas.filter(a => visibleArea(a) && (a.fixed_fee != null || setup.distanceEnabled)).map(a=>({...a,minimum:rules.minimum[a.delivery_area_id]||0})), runs, pickups });
    } catch (err) {
      console.error('[delivery] getOptions:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to load delivery options.' });
    }
  },

  getAdminSettings: async (_req, res) => {
    try {
      const [setup, areas, tiers, slots] = await Promise.all([
        getDeliverySetup(database),
        database.all('SELECT * FROM delivery_areas ORDER BY village_name'),
        database.all('SELECT * FROM delivery_discount_tiers ORDER BY minimum_basket_amount'),
        database.all('SELECT * FROM delivery_run_slots ORDER BY run_time'),
      ]);
      res.json({
        base_delivery_fee: setup.base_delivery_fee,
        additional_km_rate: setup.additional_km_rate,
        delivery_enabled: setup.configured,
        areas: areas.filter(visibleArea), tiers, slots, pickups: await database.all("SELECT * FROM pickup_slots ORDER BY pickup_time"),
      });
    } catch (err) {
      console.error('[delivery] getAdminSettings:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to load delivery settings.' });
    }
  },

  updateRate: async (req, res) => {
    const value = req.body?.additional_km_rate;
    const rate = value === '' || value === undefined || value === null ? NaN : Number(value);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100000) {
      return res.status(400).json({ message: 'Enter a non-negative additional-kilometre rate.' });
    }
    try {
      await database.run("INSERT OR IGNORE INTO platform_settings (key, value) VALUES ('delivery_extra_km_rate', '')");
      await database.run("UPDATE platform_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = 'delivery_extra_km_rate'", [String(rate)]);
      res.json({ additional_km_rate: rate });
    } catch (err) {
      console.error('[delivery] updateRate:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to save delivery rate.' });
    }
  },

  updateBaseFee: async (req, res) => {
    const value = req.body?.base_delivery_fee;
    const fee = value === '' || value === undefined || value === null ? NaN : Number(value);
    if (!Number.isFinite(fee) || fee < 0 || fee > 100000) {
      return res.status(400).json({ message: 'Enter a non-negative base delivery fee.' });
    }
    try {
      await database.run("INSERT OR IGNORE INTO platform_settings (key, value) VALUES ('delivery_base_fee', '')");
      await database.run("UPDATE platform_settings SET value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = 'delivery_base_fee'", [String(fee)]);
      res.json({ base_delivery_fee: fee });
    } catch (err) {
      console.error('[delivery] updateBaseFee:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to save base delivery fee.' });
    }
  },

  createArea: async (req, res) => {
    const village_name = typeof req.body?.village_name === 'string' ? req.body.village_name.trim() : '';
    const pincode = String(req.body?.pincode || '').trim();
    const distance = Number(req.body?.road_distance_km);
    if (!village_name || village_name.length > 100 || !validPincode(pincode) || !Number.isFinite(distance) || distance <= 0 || distance > 300) {
      return res.status(400).json({ message: 'Enter a village name, valid 6-digit pincode, and road distance above 0 km.' });
    }
    try {
      const result = await database.run(`INSERT INTO delivery_areas (village_name, pincode, road_distance_km, fixed_fee, free_above)
        VALUES (?, ?, ?, ?, ?)`, [village_name, pincode, distance, ...fees(req.body)]);
      const area = await database.get('SELECT * FROM delivery_areas WHERE delivery_area_id = ?', [result.lastID]);
      res.status(201).json(area);
    } catch (err) {
      if (err.message === 'Invalid area fee') return res.status(400).json({message:'Enter non-negative amounts with up to two decimal places.'});
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'That village and pincode are already listed.' });
      console.error('[delivery] createArea:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to add delivery area.' });
    }
  },

  updateArea: async (req, res) => {
    const id = Number(req.params.id);
    const body = req.body || {};
    const current = await database.get('SELECT * FROM delivery_areas WHERE delivery_area_id = ?', [id]);
    if (!current) return res.status(404).json({ message: 'Delivery area not found.' });
    const village_name = body.village_name === undefined ? current.village_name : String(body.village_name).trim();
    const pincode = body.pincode === undefined ? current.pincode : String(body.pincode).trim();
    const distance = body.road_distance_km === undefined ? Number(current.road_distance_km) : Number(body.road_distance_km);
    const is_active = body.is_active === undefined ? current.is_active : (body.is_active ? 1 : 0);
    if (!village_name || village_name.length > 100 || !validPincode(pincode) || !Number.isFinite(distance) || distance <= 0 || distance > 300) {
      return res.status(400).json({ message: 'Enter a village name, valid 6-digit pincode, and road distance above 0 km.' });
    }
    try {
      await database.run(`UPDATE delivery_areas SET village_name = ?, pincode = ?, road_distance_km = ?, fixed_fee = ?, free_above = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
        WHERE delivery_area_id = ?`, [village_name, pincode, distance, ...fees(body,current), is_active, id]);
      res.json(await database.get('SELECT * FROM delivery_areas WHERE delivery_area_id = ?', [id]));
    } catch (err) {
      if (err.message === 'Invalid area fee') return res.status(400).json({message:'Enter non-negative amounts with up to two decimal places.'});
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'That village and pincode are already listed.' });
      console.error('[delivery] updateArea:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to update delivery area.' });
    }
  },

  createTier: async (req, res) => {
    const threshold = Number(req.body?.minimum_basket_amount);
    const amount = Number(req.body?.discount_amount);
    if (!Number.isFinite(threshold) || threshold < 0 || !Number.isFinite(amount) || amount < 0 || threshold > 10000000 || amount > 100000) {
      return res.status(400).json({ message: 'Enter valid non-negative basket and discount amounts.' });
    }
    try {
      const result = await database.run(`INSERT INTO delivery_discount_tiers (minimum_basket_amount, discount_amount)
        VALUES (?, ?)`, [threshold, amount]);
      res.status(201).json(await database.get('SELECT * FROM delivery_discount_tiers WHERE tier_id = ?', [result.lastID]));
    } catch (err) {
      if (err.message === 'Invalid area fee') return res.status(400).json({message:'Enter non-negative amounts with up to two decimal places.'});
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'A discount tier already exists for that basket amount.' });
      console.error('[delivery] createTier:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to add discount tier.' });
    }
  },

  updateTier: async (req, res) => {
    const id = Number(req.params.id);
    const current = await database.get('SELECT * FROM delivery_discount_tiers WHERE tier_id = ?', [id]);
    if (!current) return res.status(404).json({ message: 'Discount tier not found.' });
    const threshold = req.body?.minimum_basket_amount === undefined ? Number(current.minimum_basket_amount) : Number(req.body.minimum_basket_amount);
    const amount = req.body?.discount_amount === undefined ? Number(current.discount_amount) : Number(req.body.discount_amount);
    const is_active = req.body?.is_active === undefined ? current.is_active : (req.body.is_active ? 1 : 0);
    if (!Number.isFinite(threshold) || threshold < 0 || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ message: 'Enter valid non-negative basket and discount amounts.' });
    }
    try {
      await database.run(`UPDATE delivery_discount_tiers SET minimum_basket_amount = ?, discount_amount = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE tier_id = ?`, [threshold, amount, is_active, id]);
      res.json(await database.get('SELECT * FROM delivery_discount_tiers WHERE tier_id = ?', [id]));
    } catch (err) {
      if (err.message === 'Invalid area fee') return res.status(400).json({message:'Enter non-negative amounts with up to two decimal places.'});
      if (/unique|duplicate/i.test(err.message)) return res.status(409).json({ message: 'A discount tier already exists for that basket amount.' });
      console.error('[delivery] updateTier:', safeErrorMetadata(err));
      res.status(500).json({ message: 'Unable to update discount tier.' });
    }
  },

  deactivateTier: async (req, res) => {
    const result = await database.run('UPDATE delivery_discount_tiers SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE tier_id = ?', [req.params.id]);
    if (!result.changes) return res.status(404).json({ message: 'Discount tier not found.' });
    res.json({ message: 'Discount tier deactivated.' });
  },
});

module.exports = { createDeliveryController };
