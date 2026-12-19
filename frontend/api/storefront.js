import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { render } from '../server/storefront.mjs';

export default async function handler(req, res) {
  const shell = await readFile(new URL('../server/app.generated.html', import.meta.url), 'utf8');
  const params = new URL(req.url, 'https://localhost').searchParams;
  const path = String(req.query.pagePath || '/');
  try {
    const result = await render(shell, path, params, fetch, process.env.VITE_STORE_PHONE);
    if (result.location) {
      res.setHeader('Location', result.location);
      return res.status(308).end();
    }
    res.setHeader('Content-Type', result.type + '; charset=utf-8');
    if (result.status === 200) res.setHeader('Vercel-CDN-Cache-Control', 's-maxage=120, stale-while-revalidate=300');
    return res.status(result.status).end(result.body);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '60');
    if (path === '/sitemap.xml') return res.status(503).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(503).end(shell);
  }
}
