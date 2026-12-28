// sw.js — cache offline dell'app (shell) e dei file pesanti di MediaPipe (WASM + modello).
const VERSION = 'v17';
const SHELL_CACHE = `fulcro-shell-${VERSION}`;
const RUNTIME_CACHE = `fulcro-runtime-${VERSION}`;
const SHELL = [
  './', 'index.html', 'styles.css', 'app.js', 'biomechanics.js', 'movements.js', 'poseEngine.js', 'hudRenderer.js',
  'sheetsSync.js', 'training.js', 'dom.js', 'store.js', 'exdb.js', 'charts.js', 'exDetail.js', 'viewTrain.js', 'viewPrograms.js', 'viewStats.js', 'viewCoach.js', 'coach.js', 'nav.js', 'native.js', 'recorder.js', 'shareCard.js', 'diet.js', 'viewDiet.js', 'photoCheck.js', 'idb.js', 'ghost.js', 'aiSummary.js', 'checkin.js', 'kokonut.js', 'coachCues.js', 'motion.js', 'garmin.js', 'readiness.js', 'viewHealth.js', 'glass.js', 'glass.css', 'safeStore.js', 'goals.js', 'backup.js', 'editWorkout.js', 'renameExercise.js', 'viewMuscles.js', 'bodyHighlighter.js', 'meso.js', 'viewMaxes.js', 'editMeso.js', 'muscles.json', 'fonts/instrument-sans-latin-400-normal.woff2', 'fonts/instrument-sans-latin-500-normal.woff2', 'fonts/instrument-sans-latin-600-normal.woff2', 'fonts/geist-mono-latin-400-normal.woff2', 'fonts/geist-mono-latin-500-normal.woff2', 'apps-script/Code.gs', 'manifest.json', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
// Solo risorse statiche: mai le API di Google (Sheets, Gemini, login), che devono passare sempre dalla rete.
const CDN_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com', 'raw.githubusercontent.com'];
const isModel = (url) => url.hostname === 'storage.googleapis.com' && url.pathname.startsWith('/mediapipe-models/');

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fulcro-') && ![SHELL_CACHE, RUNTIME_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// File dell'app: prima la rete (sempre aggiornati, niente miscugli di versioni), cache solo se offline o lenta.
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const res = await fetch(new Request(request, { cache: 'no-cache' }), { signal: ctl.signal });
    clearTimeout(timer);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    clearTimeout(timer);
    return (await cache.match(request)) || Response.error();
  }
}

// Apertura dell'app: con una rete che non risponde (palestra) dopo 4 s si usa la copia in cache.
async function navigate(request) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    return await fetch(new Request(request.url, { cache: 'no-cache' }), { signal: ctl.signal });
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match('index.html')) || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') {
      event.respondWith(navigate(req));
      return;
    }
    event.respondWith(networkFirst(req, SHELL_CACHE));
    return;
  }
  if (isModel(url) || CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(req, RUNTIME_CACHE));
  }
});
