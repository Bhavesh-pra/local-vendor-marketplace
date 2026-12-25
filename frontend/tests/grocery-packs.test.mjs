import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as web from '../src/packs.mjs';
import * as android from '../../mobile/src/packs.mjs';

const rice = {
  selling_price: 120, mrp: 140,
  packs: [
    { variant_id: 1, is_default: 1, size: '1 kg', available_stock: 6 },
    { variant_id: 2, is_default: 0, size: '2 kg', price_override: '230.00', available_stock: 3 },
  ],
};

for (const [platform, {choosePack, unitPrice}] of Object.entries({web, android})) {
  test(platform + ' uses the selected pack for display, stock and checkout', () => {
    const pack = choosePack(rice, 2);
    assert.equal(pack.variant_id, 2);
    assert.equal(pack.total_stock, 3);
    assert.equal(pack.selling_price, 230);
    assert.equal(pack.mrp, null);
    assert.equal(unitPrice(pack.size_or_quantity, pack.selling_price), '₹115/kg');
    assert.equal(unitPrice('500 g', 25), '₹50/kg');
    assert.equal(unitPrice('500 ml', 95), '₹190/L');
    assert.equal(unitPrice('1 box', 55), '');
    assert.equal(choosePack(rice).mrp, 140);
    assert.equal(choosePack({...rice, packs:[{...rice.packs[0],available_stock:0},rice.packs[1]]}).variant_id, 2);
  });
}
