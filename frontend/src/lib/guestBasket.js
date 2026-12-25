const key = 'hariom.basket.v1';
export function readBasket() {
  try {
    const rows = JSON.parse(localStorage.getItem(key));
    return Array.isArray(rows) ? rows.filter(row => row && Number.isSafeInteger(row.variant_id) &&
      Number.isSafeInteger(row.product_id) && Number.isInteger(row.quantity) && row.quantity > 0 && row.quantity <= 99 &&
      typeof row.name === 'string' && Number.isFinite(row.price)) : [];
  } catch { return []; }
}

export function saveBasket(rows) {
  localStorage.setItem(key, JSON.stringify(rows));
  window.dispatchEvent(new Event('basket-change'));
}

export function addGuest(product, variant, quantity) {
  if (!variant || product.product_status !== 'active' || variant.status !== 'active' ||
      product.sku?.startsWith('DEMO-GROCERY-')) throw new Error('This item is unavailable.');
  const rows = readBasket();
  const next = (rows.find(r => r.variant_id === variant.variant_id)?.quantity || 0) + quantity;
  const limit = Math.min(99, Number(variant.available_stock));
  if (!Number.isSafeInteger(next) || next < 1 || !(next <= limit)) throw new Error('Available quantity: ' + limit);
  saveBasket([...rows.filter(r => r.variant_id !== variant.variant_id), {
    variant_id: variant.variant_id, product_id: product.product_id, name: product.product_name, hi: product.product_name_hi, mr: product.product_name_mr,
    pack: variant.size || variant.weight || variant.sku, price: Number(variant.selling_price),
    quantity: next, limit,
  }]);
}
