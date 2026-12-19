const assert = require('node:assert/strict');
const { calculateDeliveryCharge } = require('../services/deliveryService');

function createDatabase({ baseFee = 20, rate = 5, area = { delivery_area_id: 1, village_name: 'Sample Village', pincode: '123456', road_distance_km: 3.2 }, tiers = [{ tier_id: 2, minimum_basket_amount: 500, discount_amount: 10 }, { tier_id: 1, minimum_basket_amount: 0, discount_amount: 0 }], slots = ['10:00', '13:00', '16:00', '19:00', '21:00'] } = {}) {
  return {
    get: async (sql, params = []) => {
      if (sql.includes("key = 'delivery_base_fee'")) return baseFee == null ? null : { value: String(baseFee) };
      if (sql.includes("key = 'delivery_extra_km_rate'")) return rate == null ? null : { value: String(rate) };
      if (sql.includes('COUNT(*) AS count FROM delivery_discount_tiers')) return { count: tiers.length };
      if (sql.includes('COUNT(*) AS count FROM delivery_areas')) return { count: area ? 1 : 0, fixed: area?.fixed_fee != null ? 1 : 0 };
      if (sql.includes('FROM delivery_areas WHERE')) return area && Number(params[0]) === Number(area.delivery_area_id) ? area : null;
      if (sql.includes('FROM delivery_discount_tiers')) {
        return tiers.filter((tier) => Number(tier.minimum_basket_amount) <= Number(params[0]))
          .sort((a, b) => Number(b.minimum_basket_amount) - Number(a.minimum_basket_amount))[0] || null;
      }
      if (sql.includes('FROM orders')) return { count: 0 };
      throw new Error(`Unexpected query: ${sql}`);
    },
    all: async (sql) => {
      if (sql.includes('FROM delivery_run_slots')) return slots.map((run_time, index) => ({ delivery_run_id: index + 1, run_time, max_orders: null }));
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
}

async function run() {
  const database = createDatabase();
  const at920 = new Date('2026-11-29T03:50:00.000Z'); // 09:20 in Asia/Kolkata
  const quote = await calculateDeliveryCharge(database, {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '123456', subtotal: 600,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: at920,
  });
  assert.equal(quote.delivery_extra_km, 3);
  assert.equal(quote.delivery_extra_fee, 15);
  assert.equal(quote.delivery_fee_before_discount, 35);
  assert.equal(quote.delivery_base_fee, 20);
  assert.equal(quote.delivery_discount_tier_id, 2);
  assert.equal(quote.delivery_discount_amount, 10);
  assert.equal(quote.shipping_fee, 25);
  assert.equal(quote.run_shifted, false);

  const belowThreshold = await calculateDeliveryCharge(database, {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '123456', subtotal: 499,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: at920,
  });
  assert.equal(belowThreshold.delivery_discount_tier_id, 1);
  assert.equal(belowThreshold.delivery_discount_amount, 0);

  const shifted = await calculateDeliveryCharge(database, {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '123456', subtotal: 600,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: new Date('2026-11-29T04:51:00.000Z'), // 10:21 IST, past cutoff
  });
  assert.equal(shifted.delivery_run_id, 2);
  assert.equal(shifted.delivery_run_time, '13:00');
  assert.equal(shifted.run_shifted, true);

  const pickup = await calculateDeliveryCharge(database, { fulfillment_method: 'pickup', subtotal: 600 });
  assert.equal(pickup.shipping_fee, 0);
  assert.equal(pickup.delivery_run_id, null);

  await assert.rejects(() => calculateDeliveryCharge(database, {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '999999', subtotal: 600,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: at920,
  }), { code: 'INVALID_DELIVERY_PINCODE' });

  await assert.rejects(() => calculateDeliveryCharge(createDatabase({ baseFee: null }), {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '123456', subtotal: 600,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: at920,
  }), { code: 'DELIVERY_NOT_CONFIGURED' });

  await assert.rejects(() => calculateDeliveryCharge(createDatabase({ rate: null }), {
    fulfillment_method: 'delivery', delivery_area_id: 1, pincode: '123456', subtotal: 600,
    delivery_run: { delivery_run_id: 1, date: '2026-11-29' }, now: at920,
  }), { code: 'DELIVERY_NOT_CONFIGURED' });

  const local = createDatabase({baseFee:null,rate:null,tiers:[],area:{delivery_area_id:1,village_name:'Test',road_distance_km:8,pincode:'123456',fixed_fee:'35.50',free_above:'650'}});
  const price = subtotal => calculateDeliveryCharge(local,{fulfillment_method:'delivery',delivery_area_id:1,subtotal,now:at920});
  assert.equal((await price(649.99)).shipping_fee,35.5);
  assert.equal((await price(650)).shipping_fee,0);
  console.log('delivery pricing tests passed');
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
