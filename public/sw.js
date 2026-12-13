// AgroSot: ilova fayllarini telefonda saqlaydi, internet bo'lmasa ham ochiladi. /api/ hech qachon saqlanmaydi.
const CACHE = 'agrosot-v3';
const SHELL = ['/', '/app.css', '/app.js', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  const key = u.pathname === '/index.html' ? '/' : u.pathname;
  e.respondWith(fetch(e.request).then(r => { if (r.ok && SHELL.includes(key)) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(key, c)); } return r; })
    .catch(() => caches.match(key).then(r => r || caches.match('/'))));
});
