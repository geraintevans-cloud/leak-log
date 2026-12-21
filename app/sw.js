const V = 'leak-log-v1.0.0';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/theme.js', 'js/app.js', 'js/calc.js', 'js/data.js', 'js/stats.js', 'js/db.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('leak-log-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(c => (e.request.mode === 'navigate' ? c.match('index.html') : c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))));
});
