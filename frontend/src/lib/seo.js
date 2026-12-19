export const storeName = 'HariOm Kirana Store';
export const address = 'Shop No 2, Neral Rd, opp. Nr Gayatri Clinic, Kashele, Maharashtra 410201';
export const origin = 'https://hariom-kirana.vercel.app';
export const categoryPath = slug => '/categories/' + encodeURIComponent(slug);

export function productPath(id, slug = '') {
  const safe = String(slug || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return '/products/' + (safe ? safe + '-' : '') + id;
}

export const productIdFrom = value => /^(?:[a-z0-9]+-)*([1-9]\d*)$/.exec(value)?.[1];
export const isPublicProduct = product => product?.product_status === 'active'
  && Boolean(product.product_name && product.product_id)
  && !/^(test|demo)(?:[-_ ]|$)/i.test(String(product.sku || '').trim());

export function imageUrl(value) {
  try {
    const url = new URL(value || '/hariom-basket.png', origin);
    if (url.protocol === 'https:') return url.href;
  } catch { /* Fall back to the store logo. */ }
  return origin + '/hariom-basket.png';
}

const homeTitle = storeName + ' | Groceries in Kashele, Karjat';
const homeDescription = 'Shop rice, atta, pulses and household essentials at HariOm Kirana Store on Neral Road, opposite Gayatri Clinic in Kashele. Order online for store pickup.';
const home = { title: homeTitle, description: homeDescription, path: '/', image: imageUrl(), index: true };
const absolute = path => origin + path;

export function homePage(phone) {
  return { ...home, data: [{
    '@context': 'https://schema.org', '@type': 'GroceryStore', '@id': origin + '/#store',
    name: storeName, url: origin + '/', image: home.image, logo: home.image,
    ...(phone ? { telephone: phone } : {}),
    address: { '@type': 'PostalAddress', streetAddress: address.split(', Kashele')[0],
      addressLocality: 'Kashele', addressRegion: 'Maharashtra', postalCode: '410201', addressCountry: 'IN' },
  }, { '@context': 'https://schema.org', '@type': 'WebSite', name: storeName, url: origin + '/' }] };
}

function breadcrumbs(entries) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [['Home', '/'], ...entries].map(([name, path], i) => ({
      '@type': 'ListItem', position: i + 1, name, item: absolute(path),
    })) };
}

export function categoryPage(category, index) {
  const name = category.category_name;
  const path = categoryPath(category.category_slug);
  return { title: name + ' in Kashele | ' + storeName, path, index,
    description: 'Browse ' + name + ' at ' + storeName + ' in Kashele. Check pack sizes, prices and availability for store pickup.',
    image: imageUrl(category.image_url), data: [breadcrumbs([[name, path]])] };
}

export function productPage(product) {
  const path = productPath(product.product_id, product.slug);
  const name = [product.product_name, product.size_or_quantity].filter(Boolean).join(' ');
  const image = imageUrl(product.image_url);
  const description = String(product.short_description || product.description || name + ' at ' + storeName + ', Kashele.').trim().slice(0, 180);
  const index = isPublicProduct(product);
  const entries = product.category_slug && product.category_name
    ? [[product.category_name, categoryPath(product.category_slug)]] : [];
  const item = {
    '@context': 'https://schema.org', '@type': 'Product', name, description, url: absolute(path),
    ...(product.image_url ? { image } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    ...(product.brand ? { brand: { '@type': 'Brand', name: product.brand } } : {}),
  };
  const variants = product.variants?.filter(v => v.status === 'active') || [];
  const stock = product.total_stock ?? product.available_stock ?? (variants.length
    ? variants.reduce((sum, v) => sum + Number(v.available_stock || 0), 0) : null);
  if (index && Number(product.selling_price) > 0 && Number.isFinite(Number(product.selling_price))) {
    item.offers = { '@type': 'Offer', priceCurrency: 'INR', price: Number(product.selling_price).toFixed(2),
      url: item.url, seller: { '@id': origin + '/#store' },
      ...(stock != null ? { availability: 'https://schema.org/' + (Number(stock) > 0 ? 'InStock' : 'OutOfStock') } : {}),
    };
  }
  return { path, image, description, index, title: name + ' in Kashele | ' + storeName,
    data: index ? [item, breadcrumbs([...entries, [name, path]])] : [] };
}

export const hasFilters = params => ['q','sort','priceRange','rating','stock','brand','page'].some(key => params.has(key));
