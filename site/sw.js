const CACHE = 'staywith-v80';
const SHELL = ['/', '/manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});


/* ---- shared from another app (the manifest's share_target): the form stays on this device ----
   The worker takes the files and text itself, keeps them in a cache of their own until the page reads them, and sends the
   visitor back to the page. Nothing of it goes to the network. A new share replaces one that was never read. */
const SHARE = 'ror-share', SHARE_IN = '/share-in', SHARE_AT = '/__share/', SHARE_HELD = 10;
function keepShare(request) {
  const back = () => Response.redirect(new URL('/?shared=1', self.location.origin).href, 303);
  return request.formData().then((fd) => caches.delete(SHARE).then(() => caches.open(SHARE)).then((c) => {
    const files = fd.getAll('files').filter((f) => f && typeof f !== 'string').slice(0, SHARE_HELD);
    const text = ['title', 'text', 'url'].map((k) => fd.get(k)).filter((v) => typeof v === 'string' && v.trim()).join('\n');
    const puts = files.map((f, i) => c.put(SHARE_AT + 'f' + i, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'shared'), 'content-type': f.type || 'application/octet-stream' } })));
    if (text) puts.push(c.put(SHARE_AT + 'text', new Response(text, { headers: { 'content-type': 'text/plain;charset=utf-8' } })));
    return Promise.all(puts);
  })).then(back, back);
}

self.addEventListener('fetch', (e) => {
  const at = new URL(e.request.url);
  if (e.request.method === 'POST' && at.origin === self.location.origin && at.pathname === SHARE_IN) { e.respondWith(keepShare(e.request)); return; }
  if (e.request.method !== 'GET') return;
  if (at.origin === self.location.origin && at.pathname.startsWith(SHARE_AT)) { e.respondWith(new Response('', { status: 404 })); return; }
  /* API answers (scores, the engine model, places…) go straight to the network and are never cached here */
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        /* only a good answer is kept: an error page must never replace the copy used when offline */
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});

/* ---- push: {t: title, b: body, u: url to open, tag} ---- */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { b: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.t || 'ROR Labs', {
    body: d.b || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag || 'ror', renotify: !!d.tag, data: { url: d.u || '/' }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url.split('#')[0] === url.split('#')[0] && 'focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
