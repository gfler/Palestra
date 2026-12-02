// glass.js — spegne da solo il vetro (blur) se l'app va a scatti. Il resto dello stile vive in glass.css.
// «fulcro.glass» = 'on' lo forza sempre acceso, 'off' sempre spento (utile per prove e telefoni particolari).

export const SLOW_MS = 24; // sopra i 24 ms medi per frame (circa 40 fps) il vetro diventa piatto

/** True se i frame misurati sono lenti. Ignora i campioni sotto i 10 e le pause (app in secondo piano). */
export function isSlow(deltas) {
  const d = deltas.filter((x) => x > 0 && x < 250);
  if (d.length < 10) return false;
  return d.reduce((a, b) => a + b, 0) / d.length > SLOW_MS;
}

export function glassGuard() {
  const root = document.documentElement;
  let pref = '';
  try { pref = localStorage.getItem('fulcro.glass') || ''; } catch { /* ignora */ }
  if (pref === 'off') { root.dataset.glass = 'flat'; return; }
  if (pref === 'on') return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { root.dataset.glass = 'flat'; return; }
  const deltas = [];
  let last = 0;
  const t0 = performance.now();
  const step = (now) => {
    if (last) deltas.push(now - last);
    last = now;
    if (now - t0 < 3000) requestAnimationFrame(step);
    else if (isSlow(deltas)) root.dataset.glass = 'flat';
  };
  requestAnimationFrame(step);
}
