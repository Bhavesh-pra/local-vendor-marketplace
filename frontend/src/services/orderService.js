import axiosInstance from '../lib/axios.js';
import { getOnce } from './inFlightGet.js';

/** Reject partial or mismatched payloads before customer pages render an order summary. */
export function isUsableCustomerOrder(order, requestedOrderId) {
  if (!order || typeof order !== 'object' || String(order.order_id) !== String(requestedOrderId)) return false;
  if (!Array.isArray(order.items) || order.items.length === 0) return false;
  if (!Number.isFinite(Number(order.subtotal_amount)) || Number(order.subtotal_amount) < 0) return false;
  if (!Number.isFinite(Number(order.total_amount)) || Number(order.total_amount) <= 0) return false;
  return order.items.every((item) => item && typeof item === 'object'
    && Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0
    && Number.isFinite(Number(item.unit_price)) && Number(item.unit_price) >= 0
    && (typeof item.product_name === 'string' || typeof item.product_name_mr === 'string'));
}

/** Fetch all orders for the authenticated user */
export async function getMyOrders() {
  return getOnce('orders:mine', () => axiosInstance.get('/orders/my-orders').then((response) => response.data));
}

/**
 * Fetch a single order by ID
 * @param {number|string} orderId
 */
export async function getOrder(orderId) {
  const response = await axiosInstance.get(`/orders/${orderId}`);
  return response.data;
}

/**
 * Place a new order
 * @param {object} payload
 */
export async function placeOrder(payload) {
  const response = await axiosInstance.post('/orders', payload);
  return response.data;
}

/**
 * Direct order cancellation
 * @param {number|string} orderId
 */
export async function cancelOrder(orderId) {
  const response = await axiosInstance.post(`/orders/${orderId}/cancel`);
  return response.data;
}

/**
 * Fetch all events for an order
 * @param {number|string} orderId
 */
export async function getOrderEvents(orderId) {
  const response = await axiosInstance.get(`/orders/${orderId}/events`);
  return response.data;
}

/**
 * Submit a return/replacement request for an item in an order
 * @param {number|string} orderId
 * @param {number|string} variantId
 * @param {object} payload
 */
export async function submitReturnRequest(orderId, variantId, payload) {
  const response = await axiosInstance.post(`/orders/${orderId}/items/${variantId}/returns`, payload);
  return response.data;
}

/**
 * Fetch detailed state and events of a return request
 * @param {number|string} returnId
 */
export async function getReturnDetails(returnId) {
  const response = await axiosInstance.get(`/returns/${returnId}`);
  return response.data;
}
