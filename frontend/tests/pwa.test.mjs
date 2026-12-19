import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { appPlatform } from '../src/lib/appPlatform.js';

test('Android phones and tablets get the APK', () => {
  for (const userAgent of ['Linux; Android 15; Pixel Mobile', 'Linux; Android 14; Tablet']) {
    assert.equal(appPlatform({ userAgent }), 'android');
  }
});

test('iPhone, iPad and desktop-mode iPad get installation steps', () => {
  for (const userAgent of ['iPhone; CPU iPhone OS', 'iPad; CPU OS', 'Macintosh; Intel Mac OS X']) {
    assert.equal(appPlatform({ userAgent, maxTouchPoints: 5 }), 'ios');
  }
  assert.equal(appPlatform({ userAgent: 'Macintosh; Intel Mac OS X' }), 'desktop');
  assert.equal(appPlatform({ userAgent: 'Windows NT 10.0', maxTouchPoints: 10 }), 'desktop');
});

const asset = name => readFileSync(new URL('../public/' + name, import.meta.url));

test('standalone manifest uses real square icons of the advertised sizes', () => {
  const manifest = JSON.parse(asset('manifest.webmanifest'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(i => i.sizes === size + 'x' + size && !i.purpose);
    const png = asset(new URL(icon.src, origin).pathname.slice(1));
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
});

const origin = 'https://hariom-kirana.vercel.app';
function dispatch(path, { method = 'GET', mode = 'navigate', online = false } = {}) {
  let listener, response;
  runInNewContext(asset('sw.js').toString(), {
    URL, Response,
    self: { location: { origin }, addEventListener: (_, handler) => { listener = handler; } },
    fetch: async () => {
      if (online) return new Response('live');
      throw new Error('offline');
    },
  });
  listener({
    request: { url: new URL(path, origin).href, mode, method },
    respondWith: result => { response = result; },
  });
  return response;
}

test('offline fallback bypasses API, external requests, POST and non-navigation traffic', () => {
  assert.equal(dispatch('/api/orders'), undefined);
  assert.equal(dispatch('/downloads/hariom-kirana.apk'), undefined);
  assert.equal(dispatch('https://example.org/'), undefined);
  assert.equal(dispatch('/checkout', { method: 'POST' }), undefined);
  assert.equal(dispatch('/cart', { mode: 'cors' }), undefined);
});

test('online navigations stay live and offline pages offer a fresh retry', async () => {
  assert.equal(await (await dispatch('/', { online: true })).text(), 'live');
  const offline = await dispatch('/orders');
  assert.equal(offline.status, 503);
  assert.equal(offline.headers.get('cache-control'), 'no-store');
  assert.match(await offline.text(), /Try again/);
});
