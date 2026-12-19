import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import handler from '../api/storefront.js';

test('Vercel handler serves the built assets, metadata and XML with correct response types', async t => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const bundled = config.functions['api/storefront.js'].includeFiles;
  assert.equal(readFileSync(bundled, 'utf8'), readFileSync('dist/app.html', 'utf8'));
  const server = createServer((req, res) => {
    req.query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
    res.status = code => { res.statusCode = code; return res; };
    handler(req, res).catch(error => res.status(500).end(error.message));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const request = fetch;
  t.mock.method(globalThis, 'fetch', async url =>
    Response.json(url.endsWith('/store/categories') ? [] : { items: [], has_next: false }));
  const get = path => {
    const route = config.rewrites.find(r => r.source === path);
    return request('http://127.0.0.1:' + server.address().port + route.destination);
  };
  const home = await get('/');
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /GroceryStore/);
  assert.match(html, /src="\/assets\/[^"]+\.js"/);
  assert.doesNotMatch(html, /noindex/);
  const xml = await get('/sitemap.xml');
  assert.match(xml.headers.get('content-type'), /application\/xml/);
  assert.match(await xml.text(), /<urlset /);
});
