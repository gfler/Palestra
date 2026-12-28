const CACHE = 'agenda-v4';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'ui.js', 'views-day.js', 'views-study.js', 'views-cal.js', 'settings.js', 'notify.js', 'export.js', 'scene.js', 'native.js', 'icons.js', 'vendor/confetti.js', 'manifest.json', 'fonts/display.woff2', 'fonts/body.woff2', 'fonts/body-600.woff2', 'icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
// Toglie solo le vecchie cache dell'agenda: sullo stesso sito c'è anche Fulcro.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('agenda-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { cacheName: CACHE })));
});
