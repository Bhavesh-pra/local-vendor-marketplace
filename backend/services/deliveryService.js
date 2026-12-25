const ORDER_CUTOFF_MINUTES = 10;
const TIME_ZONE = 'Asia/Kolkata';

const localDateTime = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce((result, part) => {
    result[part.type] = part.value;
    return result;
  }, {});
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    seconds: Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second),
  };
};

const nextDate = (dateText) => {
  const [year, month, day] = dateText.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
};

const timeSeconds = (time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60;
};

const visibleArea = area => process.env.NODE_ENV === 'development' || !area.village_name.startsWith('[DEV]');

async function getRules(db){
 const row=await db.get("SELECT value FROM platform_settings WHERE key='dispatch_rules'");
 return row?.value?.startsWith('{')?JSON.parse(row.value):{paused:false,holidays:[],minimum:{}};
}
async function getDeliverySetup(database) {
  const [baseFeeRow, rateRow] = await Promise.all([
    database.get("SELECT value FROM platform_settings WHERE key = 'delivery_base_fee'"),
    database.get("SELECT value FROM platform_settings WHERE key = 'delivery_extra_km_rate'"),
  ]);
  const discountCount = await database.get('SELECT COUNT(*) AS count FROM delivery_discount_tiers WHERE is_active = 1');
  const areaCount = await database.get(`SELECT COUNT(fixed_fee) AS fixed, COUNT(*) AS count FROM delivery_areas WHERE is_active = 1
    AND (? = 'development' OR village_name NOT LIKE '[DEV]%')`, [process.env.NODE_ENV || '']);
  const parseFee = (row) => row && String(row.value).trim() !== '' ? Number(row.value) : null;
  const baseFee = parseFee(baseFeeRow);
  const rate = parseFee(rateRow);
  const validBaseFee = Number.isFinite(baseFee) && baseFee >= 0;
  const validRate = Number.isFinite(rate) && rate >= 0;
  const distanceEnabled = validBaseFee && validRate && discountCount.count > 0;
  const configured = areaCount.fixed > 0 || (distanceEnabled && areaCount.count > 0);
  return {
    configured, distanceEnabled,
    base_delivery_fee: validBaseFee ? baseFee : null,
    additional_km_rate: validRate ? rate : null,
  };
}

async function getDeliveryRunOptions(database, now = new Date()) {
  const rules=await getRules(database);
  if(rules.paused)return [];
  const slots = await database.all('SELECT delivery_run_id, run_time, max_orders FROM delivery_run_slots WHERE is_active = 1 ORDER BY run_time');
  const local = localDateTime(now);
  const dates = [local.date, nextDate(local.date)];
  const results = [];

  for (const date of dates) {
    if(rules.holidays.includes(date))continue;
    for (const slot of slots) {
      const cutoffSeconds = timeSeconds(slot.run_time) - ORDER_CUTOFF_MINUTES * 60;
      let available = date !== local.date || local.seconds <= cutoffSeconds;
      if (available && slot.max_orders) {
        const count = await database.get(`SELECT COUNT(*) AS count FROM orders
          WHERE delivery_run_id = ? AND delivery_run_date = ? AND status <> 'cancelled'`, [slot.delivery_run_id, date]);
        available = count.count < slot.max_orders;
      }
      results.push({
        delivery_run_id: slot.delivery_run_id,
        date,
        time: slot.run_time,
        cutoff_minutes: ORDER_CUTOFF_MINUTES,
        available,
      });
    }
  }
  return results;
}

async function resolveDeliveryRun(database, requestedRun = {}, now = new Date()) {
  const options = await getDeliveryRunOptions(database, now);
  const requested = options.find((slot) =>
    Number(slot.delivery_run_id) === Number(requestedRun.delivery_run_id) &&
    slot.date === requestedRun.date
  );
  if (requested?.available) return { ...requested, shifted: false };

  const firstAvailable = options.find((slot) => slot.available);
  if (!firstAvailable) throw Object.assign(new Error('No delivery run is currently available.'), { code: 'NO_DELIVERY_RUN' });
  return { ...firstAvailable, shifted: true };
}

async function calculateDeliveryCharge(database, { fulfillment_method, delivery_area_id, pincode, subtotal, delivery_run = {}, revision=false, now = new Date() }) {
  if (fulfillment_method === 'pickup') {
    return {
      fulfillment_method: 'pickup', delivery_area_id: null, delivery_village: null,
      delivery_distance_km: null, delivery_extra_km_rate: null, delivery_base_fee: 0,
      delivery_extra_km: 0, delivery_extra_fee: 0, delivery_fee_before_discount: 0,
      delivery_discount_amount: 0, delivery_discount_tier_id: null, shipping_fee: 0,
      delivery_run_id: null, delivery_run_date: null, delivery_run_time: null, run_shifted: false,
    };
  }
  if (fulfillment_method !== 'delivery') throw Object.assign(new Error('Choose delivery or store pickup.'), { code: 'INVALID_FULFILLMENT' });

  const setup = await getDeliverySetup(database);
  if (!setup.configured) throw Object.assign(new Error('Delivery is not configured yet. Choose free store pickup or contact the store.'), { code: 'DELIVERY_NOT_CONFIGURED' });

  const area = await database.get('SELECT delivery_area_id, village_name, pincode, road_distance_km, fixed_fee, free_above FROM delivery_areas WHERE delivery_area_id = ? AND is_active = 1', [delivery_area_id]);
  if (!area || !visibleArea(area) || (area.fixed_fee == null && !setup.distanceEnabled)) throw Object.assign(new Error('That delivery village is not available. Choose a listed village or store pickup.'), { code: 'INVALID_DELIVERY_AREA' });

  const rules=await getRules(database);
  if(subtotal < Number(rules.minimum[area.delivery_area_id]||0))throw Object.assign(new Error('Minimum order ₹'+rules.minimum[area.delivery_area_id]),{code:'INVALID_DELIVERY_AREA'});
  const distance = Number(area.road_distance_km);
  const fixed = area.fixed_fee != null;
  const extraKm = fixed ? 0 : Math.max(0, Math.ceil(distance - 1));
  const extraFee = Math.round(extraKm * setup.additional_km_rate * 100) / 100;
  const feeBeforeDiscount = fixed ? Number(area.fixed_fee) : Math.round((setup.base_delivery_fee + extraFee)*100)/100;
  const tier = fixed ? null : await database.get(`SELECT tier_id, minimum_basket_amount, discount_amount
    FROM delivery_discount_tiers
    WHERE is_active = 1 AND minimum_basket_amount <= ?
    ORDER BY minimum_basket_amount DESC LIMIT 1`, [subtotal]);
  const free = area.free_above != null && subtotal >= Number(area.free_above);
  const discount = free ? feeBeforeDiscount : fixed ? 0 : tier ? Math.min(Number(tier.discount_amount), feeBeforeDiscount) : 0;
  if (pincode && String(pincode) !== String(area.pincode)) {
    throw Object.assign(new Error('Pincode does not match the selected delivery village.'), { code: 'INVALID_DELIVERY_PINCODE' });
  }
  const run = revision ? delivery_run : await resolveDeliveryRun(database, delivery_run, now);

  return {
    fulfillment_method: 'delivery',
    delivery_area_id: area.delivery_area_id,
    delivery_village: area.village_name,
    delivery_pincode: area.pincode,
    delivery_distance_km: distance,
    delivery_extra_km_rate: fixed ? 0 : setup.additional_km_rate,
    delivery_base_fee: fixed ? feeBeforeDiscount : setup.base_delivery_fee,
    delivery_extra_km: extraKm,
    delivery_extra_fee: extraFee,
    delivery_fee_before_discount: feeBeforeDiscount,
    delivery_discount_amount: discount,
    delivery_discount_tier_id: free || fixed ? null : tier?.tier_id ?? null,
    shipping_fee: Math.max(0, feeBeforeDiscount - discount),
    delivery_run_id: run.delivery_run_id,
    delivery_run_date: run.date,
    delivery_run_time: run.time,
    run_shifted: run.shifted,
  };
}

module.exports = {
  visibleArea,getRules,
  ORDER_CUTOFF_MINUTES,
  TIME_ZONE,
  getDeliverySetup,
  getDeliveryRunOptions,
  calculateDeliveryCharge,
};
