import axiosInstance from '../lib/axios.js';

let storeCategoriesCache = null;
let storeCategoriesRequest = null;
const productRequests = new Map();
const STORE_CATEGORIES_CACHE_MS = 60_000;

/** Fetch all products */
export async function getProducts(params = {}, config = {}) {
  const response = await axiosInstance.get('/products/', { params, ...config });
  return response.data;
}

export async function getStoreCategories() {
  if (storeCategoriesCache && Date.now() - storeCategoriesCache.loadedAt < STORE_CATEGORIES_CACHE_MS) {
    return storeCategoriesCache.data;
  }
  if (!storeCategoriesRequest) {
    storeCategoriesRequest = axiosInstance.get('/store/categories')
      .then((response) => {
        if (!Array.isArray(response.data)) throw new Error('The category response was invalid.');
        storeCategoriesCache = { data: response.data, loadedAt: Date.now() };
        return storeCategoriesCache.data;
      })
      .finally(() => { storeCategoriesRequest = null; });
  }
  return storeCategoriesRequest;
}

export async function getProductSuggestions(q, config = {}) {
  const response = await axiosInstance.get('/products/suggestions', { params: { q }, ...config });
  return response.data;
}

/**
 * Fetch a single product by ID
 * @param {number|string} productId
 */
export async function getProduct(productId, { includeRelated = true } = {}) {
  const requestKey = `${productId}:${includeRelated ? 'related' : 'core'}`;
  if (!productRequests.has(requestKey)) {
    const request = axiosInstance.get(`/products/${productId}`, {
      params: includeRelated ? undefined : { include_related: 'false' },
    }).then((response) => response.data)
      .finally(() => productRequests.delete(requestKey));
    productRequests.set(requestKey, request);
  }
  return productRequests.get(requestKey);
}

/**
 * Create a new product (supplier/admin only)
 * @param {object} payload
 */
export async function addProduct(payload) {
  const response = await axiosInstance.post('/products/', payload);
  return response.data;
}
