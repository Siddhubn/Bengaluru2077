// Do not precache or save protected game, maps, credentials, or responses.
// Only top-level navigations fall back to a generic message when offline.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>Offline | namooru-RCB</title><style>body{margin:10vh auto;max-width:34rem;padding:1.5rem;font:1.05rem system-ui;background:#101818;color:#f0f5ed}a{color:#bef398}</style><h1>You’re offline</h1><p>namooru-RCB needs a connection to sign in, load Bengaluru’s map and get live conditions.</p><p><a href="/play">Try again</a></p></html>',
    {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"}}
  )));
});
