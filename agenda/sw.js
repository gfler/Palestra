const CACHE = 'agenda-v3';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'scene.js', 'native.js', 'icons.js', 'manifest.json', 'fonts/display.woff2', 'fonts/body.woff2', 'fonts/body-600.woff2', 'icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request)));
});
