/* HostelCare service worker: makes the app installable and keeps the page shell available offline.
   API calls are never cached, so you never see stale health or emergency data. */
const CACHE = 'hostelcare-v6';
const SHELL = ['/pages/login.html', '/css/app.css', '/css/auth.css', '/js/api.js', '/js/live.js', '/icons/icon-192.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return; // let the network handle it
  e.respondWith(
    fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(r, copy)); } return res; })
      .catch(() => caches.match(r).then((hit) => hit || (r.mode === 'navigate' ? caches.match('/pages/login.html') : Response.error())))
  );
});
