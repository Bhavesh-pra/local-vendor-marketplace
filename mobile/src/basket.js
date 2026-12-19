import * as SecureStore from 'expo-secure-store';
import { api, getSession } from './api';

const key = 'guest-basket-v1';
export async function basket() {
  const rows = JSON.parse(await SecureStore.getItemAsync(key) || '[]');
  return Array.isArray(rows) ? rows : [];
}
export const clearBasket = () => SecureStore.deleteItemAsync(key);
let pending = Promise.resolve();
export function updateBasket(productId, variantId, quantity, limit, increment = false) {
  const operation = pending.then(async () => {
    const rows = await basket();
    const existing = rows.find(r => r.variant_id === variantId);
    const next = increment ? (existing?.quantity || 0) + quantity : quantity;
    if (!Number.isSafeInteger(next) || next < 0 || !(next <= Math.min(limit, 99))) throw new Error('Check available stock.');
    const updated = rows.filter(r => r.variant_id !== variantId);
    if (next) updated.push({product_id: productId, variant_id: variantId, quantity: next});
    if (updated.length > 25) throw new Error('Your basket is full.');
    await SecureStore.setItemAsync(key, JSON.stringify(updated));
  });
  pending = operation.catch(() => {});
  return operation;
}
export async function addPack(product, variant, quantity) {
  if (!variant || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > Number(variant.available_stock) ||
      product.sku?.startsWith('DEMO-GROCERY-') || variant.status !== 'active' || product.product_status !== 'active') {
    throw new Error('Unavailable');
  }
  if (!await getSession()) return updateBasket(product.product_id, variant.variant_id, quantity, variant.available_stock, true);
  const {data} = await api.post('/carts/');
  await api.post('/cart-items/', {cart_id:data.cart_id,product_id:product.product_id,variant_id:variant.variant_id,quantity});
}
