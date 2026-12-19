// Only handle page navigations. No customer data or API responses are stored.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || /^\/(?:api|downloads)(?:\/|$)/.test(url.pathname)) return;

  event.respondWith(fetch(request).catch(() => new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Offline · HariOm Kirana</title>
    <style>body{margin:15vh auto;padding:24px;max-width:28rem;font:18px/1.5 system-ui;color:#174f40;background:#fff8f4}
    h1{font-size:1.65rem}button{padding:12px 24px;border:0;border-radius:12px;color:white;background:#174f40;font:inherit}</style>
    <main><strong>HariOm Kirana</strong><h1>You're offline</h1>
    <p>Reconnect to check current prices and place orders.</p>
    <p lang="mr">कृपया इंटरनेटशी पुन्हा जोडा.</p><p lang="hi">कृपया इंटरनेट से फिर जुड़ें।</p>
    <button onclick="location.reload()">Try again</button></main></html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  )));
});
