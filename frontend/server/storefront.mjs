import { address, categoryPage, categoryPath, hasFilters, homePage, imageUrl, isPublicProduct,
  origin, productIdFrom, productPage, productPath, storeName } from '../src/lib/seo.js';
import { escapeHtml as esc, seoHead } from '../src/lib/seoHead.js';

import policies from '../src/policies.json' with { type: 'json' };

const api = 'https://hariom-kirana-api.vercel.app';
const link = (path, label) => `<a href="${esc(path)}">${esc(label)}</a>`;
const productLink = p => link(productPath(p.product_id, p.slug), p.product_name);
const categoryLink = c => link(categoryPath(c.category_slug), c.category_name);
const list = links => '<ul>' + links.map(item => '<li>' + item + '</li>').join('') + '</ul>';

const policyLinks = Object.entries(policies.pages).map(([slug, copy]) => link('/' + slug, copy.en[0]));

async function catalog(get) {
  const products = [];
  for (let page = 1; page <= 1000; page++) {
    const batch = await get('/products/?storefront=kirana&limit=50&page=' + page);
    if (!Array.isArray(batch.items)) throw new Error('Missing product list');
    products.push(...batch.items.filter(isPublicProduct));
    if (!batch.has_next) return products;
  }
  throw new Error('Catalog exceeds sitemap capacity');
}

function sitemap(categories, products) {
  const ids = new Set(products.map(p => p.category_id));
  const paths = new Set(['/', ...Object.keys(policies.pages).map(slug => '/' + slug), ...categories.filter(c => ids.has(c.category_id)).map(c => categoryPath(c.category_slug)),
    ...products.map(p => productPath(p.product_id, p.slug))]);
  if (paths.size > 50000) throw new Error('Sitemap needs splitting');
  const urls = [...paths].map(path => '<url><loc>' + esc(origin + path) + '</loc></url>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    urls.join('\n') + '</urlset>';
}

function html(shell, page, content, status = 200) {
  const title = esc(page?.title || storeName);
  const body = shell.replace('<title>HariOm Kirana Store</title>', () => '<title>' + title + '</title>')
    .replace(/<meta data-seo name="robots"[^>]*>/, () => seoHead(page))
    .replace('<div id="root"></div>', () => `<div id="root"><main style="max-width:68rem;margin:auto;padding:2rem">
      ${content}<footer><address>${esc(address)}</address>${list(policyLinks)}</footer></main></div>`);
  return { status, body, type: 'text/html' };
}

export async function render(shell, path, params, request = fetch, phone) {
  // Only fetch public endpoints. Never forward account cookies or arbitrary request URLs.
  const signal = AbortSignal.timeout(8000);
  async function get(resource) {
    const response = await request(api + resource, { signal });
    if (response.status === 404 && resource.startsWith('/products/')) return null;
    if (!response.ok) throw new Error('Store API unavailable');
    return response.json();
  }
  const missing = () => html(shell, null, '<h1>Page not found</h1>' + link('/', storeName), 404);
  const redirect = location => ({ status: 308, location });
  const filtered = hasFilters(params);
  if (Object.hasOwn(policies.pages, path.slice(1))) {
    const [title, ...lines] = policies.pages[path.slice(1)].en;
    const page = { title, path, index: true, description: lines[1], image: imageUrl(),
      data: { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: origin + path } };
    const body = lines.map((line,i) => i % 2 ? '<p>' + esc(line) + '</p>' : '<h2>' + esc(line) + '</h2>').join('');
    return html(shell, page, link('/', storeName) + '<h1>' + esc(title) + '</h1>' + body +
      link('tel:' + policies.phone, policies.phone) + ' · ' + link('mailto:' + policies.email, policies.email));
  }
  if (path === '/sitemap.xml') {
    const [categories, products] = await Promise.all([get('/store/categories'), catalog(get)]);
    return { status: 200, type: 'application/xml', body: sitemap(categories, products) };
  }
  if (path.startsWith('/products/')) {
    const id = productIdFrom(path.slice(10));
    if (!id) return missing();
    const product = await get('/products/' + id + '?include_related=false');
    if (!product || product.product_status !== 'active' || String(product.product_id) !== id) return missing();
    const page = productPage(product);
    if (page.path !== path) return redirect(page.path);
    const category = product.category_slug ? ' / ' + categoryLink(product) : '';
    return html(shell, page, `<nav>${link('/', storeName)}${category}</nav>
      <h1>${esc(product.product_name)}</h1>
      <img src="${esc(imageUrl(product.image_url))}" alt="${esc(product.product_name)}" width="240" height="240">
      <p>${esc(product.size_or_quantity || '')} · ₹${esc(product.selling_price)}</p>
      <p>${esc(page.description)}</p>`);
  }
  const slug = path.startsWith('/categories/') ? path.slice(12) : params.get('category');
  if (slug && slug !== 'all') {
    const categories = await get('/store/categories');
    const category = categories.find(c => c.category_slug === slug);
    if (!category) return missing();
    if (path === '/' && !filtered) return redirect(categoryPath(slug));
    const result = await get('/products/?storefront=kirana&limit=50&category=' + encodeURIComponent(slug));
    const items = result.items.filter(isPublicProduct);
    const page = categoryPage(category, items.length > 0 && !filtered);
    return html(shell, page, `<nav>${link('/', storeName)}</nav><h1>${esc(category.category_name)}</h1>
      <p>${esc(page.description)}</p>${list(items.map(productLink))}`);
  }
  if (path !== '/') return missing();
  const [categories, result] = await Promise.all([get('/store/categories'), get('/products/?storefront=kirana&limit=50')]);
  const page = homePage(phone);
  if (filtered) page.index = false;
  return html(shell, page, `<h1>${storeName} in Kashele</h1><p>${esc(page.description)}</p>
    <nav aria-label="Shop by category">${list(categories.map(categoryLink))}</nav>
    ${list(result.items.filter(isPublicProduct).map(productLink))}`);
}
