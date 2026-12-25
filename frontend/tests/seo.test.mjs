import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../server/storefront.mjs';
import { origin, productIdFrom, productPath } from '../src/lib/seo.js';

const shell = readFileSync('index.html', 'utf8');
const category = { category_id: 2, category_name: 'Rice & Grains', category_slug: 'kirana-rice-grains' };
const product = { ...category, product_id: 17, product_name: 'Basmati Rice', slug: 'basmati-rice',
  product_status: 'active', size_or_quantity: '1 kg', selling_price: '120', sku: 'R-1',
  variants: [{ status: 'active', available_stock: 5 }], image_url: 'https://example.org/rice.jpg' };
const example = { ...product, product_id: 18, sku: 'TEST-GROCERY-18' };
const path = '/products/basmati-rice-17';
const categoryUrl = '/categories/kirana-rice-grains';
function page(url, products = [product, example]) {
  const { pathname, searchParams } = new URL(url, origin);
  return render(shell, pathname, searchParams, async target => {
    const api = new URL(target);
    assert.equal(api.origin, 'https://hariom-kirana-api.vercel.app');
    if (api.pathname === '/store/categories') return Response.json([category]);
    if (api.pathname === '/products/') {
      const paginated = api.searchParams.has('page');
      const index = Number(api.searchParams.get('page')) - 1;
      return Response.json({ items: paginated ? products.slice(index, index + 1) : products,
        has_next: paginated && index + 1 < products.length });
    }
    const found = products.find(p => api.pathname === '/products/' + p.product_id);
    return found ? Response.json(found) : new Response(null, { status: 404 });
  });
}
const data = html => JSON.parse(html.match(/application\/ld\+json">([^<]+)<\/script>/)[1]);

test('store HTML includes local information and links before JavaScript runs', async () => {
  const { body } = await page('/');
  assert.match(body, /<h1>HariOm Kirana Store in Kashele/);
  assert.match(body, /href="\/categories\/kirana-rice-grains"/);
  assert.ok(body.includes('href="' + path + '"'));
  assert.equal(data(body)[0].address.postalCode, '410201');
  assert.match(body, /property="og:url"/);
  assert.doesNotMatch(body, /noindex/);
  assert.ok(readFileSync('public/robots.txt', 'utf8').includes('Sitemap: ' + origin + '/sitemap.xml'));
});

test('product identity, canonical redirect, prices, availability and breadcrumbs', async () => {
  assert.equal(productPath(17, product.slug), path);
  assert.equal(productIdFrom('basmati-rice-17'), '17');
  assert.equal(productIdFrom('17'), '17');
  assert.deepEqual(await page('/products/17'), { status: 308, location: path });
  assert.equal((await page('/products/old-name-17')).location, path);
  const { body } = await page(path);
  assert.ok(body.includes('rel="canonical" href="' + origin + path + '"'));
  const [item, trail] = data(body);
  assert.equal(item.offers.price, '120.00');
  assert.equal(item.offers.priceCurrency, 'INR');
  assert.equal(item.offers.availability, 'https://schema.org/InStock');
  assert.equal(trail.itemListElement[1].item, origin + categoryUrl);
  assert.equal((await page('/products/999')).status, 404);
  assert.equal((await page('/products/abc')).status, 404);
});

test('sitemap follows pagination and excludes test, demo, inactive and private URLs', async () => {
  const { type, body } = await page('/sitemap.xml', [example, product, { ...product, sku: 'DEMO-1', product_id: 19 },
    { ...product, product_status: 'inactive', product_id: 20 }]);
  assert.equal(type, 'application/xml');
  assert.equal(body.match(/<loc>/g).length, 3 + 6);
  assert.ok(body.includes(origin + categoryUrl));
  assert.ok(body.includes(origin + path));
  assert.doesNotMatch(body, /-18|-19|-20|admin|cart/);
  assert.equal((await page('/sitemap.xml', [example])).body.match(/<loc>/g).length, 1 + 6);
});

test('private shell, filters, and illustrative listings stay out of search', async () => {
  assert.match(shell, /noindex,follow/);
  for (const url of ['/?q=rice', categoryUrl, '/products/basmati-rice-18']) {
    const { body } = await page(url, [example]);
    assert.match(body, /noindex,follow/);
    assert.doesNotMatch(body, /application\/ld\+json/);
  }
  assert.equal((await page('/?category=kirana-rice-grains')).location, categoryUrl);
  assert.match((await page(categoryUrl)).body, /Rice &amp; Grains/);
  assert.equal((await page('/categories/missing')).status, 404);
});

test('untrusted catalog text cannot inject HTML, scripts or metadata', async () => {
  const input = '</script><script>alert(1)</script>$&';
  const { body } = await page(path, [{ ...product, product_name: input, description: input }]);
  assert.doesNotMatch(body, /<script>alert/);
  assert.equal(data(body)[0].description, input);
  await assert.rejects(render(shell, '/', new URLSearchParams(), async () => new Response('', { status: 500 })));
});

test('all public policies render with support details before JavaScript and match Android', async () => {
  const policies = JSON.parse(readFileSync('src/policies.json','utf8'));
  assert.deepEqual(policies, JSON.parse(readFileSync('../mobile/src/policies.json','utf8')));
  const home = await page('/');
  const sitemap = await page('/sitemap.xml');
  for (const [slug, translations] of Object.entries(policies.pages)) {
    assert.ok(home.body.includes('href="/' + slug + '"'));
    assert.ok(sitemap.body.includes(origin + '/' + slug));
    const result = await page('/' + slug);
    assert.equal(result.status, 200);
    assert.ok(result.body.includes('mailto:' + policies.email));
    assert.ok(result.body.includes('tel:' + policies.phone));
    for (const lang of ['en','mr','hi']) {
      assert.ok(translations[lang].length >= 3 && translations[lang].length % 2 === 1);
    }
  }
});
