// motion.js — il sistema di movimento di Fulcro 4.0.
// Una sola "fisica" per tutta l'app: stesse curve, stesse durate, stessa molla.
// Regole: solo transform/opacity (e stroke-dashoffset negli SVG), 60 fps, niente cicli infiniti senza motivo,
// e con «riduci movimento» attivo ogni funzione salta direttamente allo stato finale.

export const EASE = {
  out: 'cubic-bezier(0.22, 1, 0.36, 1)',        // entrate: parte veloce, si posa morbida
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',      // spostamenti tra due stati
  // molla leggermente elastica (overshoot ~6%) generata come curva lineare a punti
  spring: 'linear(0, 0.009, 0.035 2.1%, 0.141, 0.281 6.7%, 0.723 12.9%, 0.938 16.7%, 1.017 19.4%, 1.077, 1.121 24%, 1.149 26.4%, 1.159 28.4%, 1.152 31.4%, 1.093 38.2%, 1.04 45.1%, 1.011 51.5%, 0.996 58.3%, 0.993 66.1%, 1.002 84.6%, 1)',
};
export const DUR = { xs: 120, s: 200, m: 320, l: 520, xl: 900 };

export const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** element.animate con le regole di Fulcro; ritorna l'Animation (o null se il movimento è ridotto). */
export function anim(el, frames, opts = {}) {
  if (!el || !el.animate || reduced()) return null;
  try { return el.animate(frames, { duration: DUR.m, easing: EASE.out, fill: 'both', ...opts }); } catch { return null; }
}

/* ------------------------------------------------------------------ */
/* Ingressi                                                             */
/* ------------------------------------------------------------------ */

/** Gli elementi entrano uno dopo l'altro (dal basso, leggermente rimpiccioliti). */
export function stagger(nodes, { step = 45, delay = 0, y = 12, scale = 0.985, max = 14 } = {}) {
  const list = [...nodes].filter(Boolean);
  list.forEach((n, i) => {
    const a = anim(n, [
      { opacity: 0, transform: `translateY(${y}px) scale(${scale})` },
      { opacity: 1, transform: 'none' },
    ], { duration: DUR.l, delay: delay + Math.min(i, max) * step, fill: 'backwards' });
    if (a) a.onfinish = () => { try { a.cancel(); } catch { /* ignora */ } };
  });
}

/** Ingresso di una sezione: scivola dal lato da cui arriva (dir = 1 da destra, -1 da sinistra, 0 dal basso). */
export function viewIn(el, dir = 0) {
  if (!el) return;
  const from = dir ? `translateX(${dir * 28}px)` : 'translateY(10px)';
  const a = anim(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: DUR.m + 60, fill: 'backwards' });
  if (a) a.onfinish = () => { try { a.cancel(); } catch { /* ignora */ } };
  // le card della vista seguono con un piccolo ritardo a cascata
  stagger(el.querySelectorAll(':scope > section, :scope > .card, :scope > div > .card'), { delay: 40, step: 35, y: 10, max: 6 });
  countKpis(el, { delay: 120, step: 70 });
}

/* ------------------------------------------------------------------ */
/* Numeri che salgono                                                   */
/* ------------------------------------------------------------------ */

/**
 * Fa salire un numero dal valore di partenza a quello finale.
 * format(v) costruisce il testo; il testo finale è sempre quello esatto passato in `finalText` (se dato).
 */
export function countUp(el, to, { from = 0, ms = DUR.xl, delay = 0, format = (v) => String(Math.round(v)), finalText = null } = {}) {
  if (!el) return;
  const end = finalText ?? format(to);
  if (reduced() || !Number.isFinite(to) || to === from) { el.textContent = end; return; }
  el.textContent = format(from);
  const t0 = performance.now() + delay;
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - t0) / ms));
    const e = 1 - Math.pow(1 - k, 4);
    el.textContent = k >= 1 ? end : format(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Legge un numero all'italiana da un testo ("1.240", "12,5", "1h 05'") per contarlo; null se non è un numero semplice. */
export function parseNum(text) {
  const t = String(text || '').trim();
  if (!/^[\d.,\s]+$/.test(t)) return null;
  const n = Number(t.replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Conta tutti i `.kpi b` dentro root che contengono un numero semplice. */
export function countKpis(root, { delay = 0, step = 90 } = {}) {
  if (!root) return;
  [...root.querySelectorAll('.kpi b')].forEach((b, i) => {
    const txt = b.textContent;
    const v = parseNum(txt);
    if (v == null) return;
    const dec = /,\d/.test(txt) ? (txt.split(',')[1] || '').length : 0;
    const fmt = (x) => x.toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    countUp(b, v, { delay: delay + i * step, format: fmt, finalText: txt });
  });
}

/* ------------------------------------------------------------------ */
/* Celebrazioni                                                         */
/* ------------------------------------------------------------------ */

const BURST_COLORS = ['#FFB547', '#45D483', '#3FD0E0', '#F2F0E9'];

/** Esplosione di particelle attorno a un elemento (record, fine allenamento). */
export function burst(target, { count = 18, spread = 90, colors = BURST_COLORS } = {}) {
  if (!target || reduced()) return;
  const r = target.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const layer = document.createElement('div');
  layer.className = 'fx-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  let left = count;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = i % 3 === 0 ? 'fx-p fx-bar' : 'fx-p';
    p.style.background = colors[i % colors.length];
    p.style.left = `${cx}px`; p.style.top = `${cy}px`;
    layer.append(p);
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const dist = spread * (0.55 + Math.random() * 0.6);
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - 18;
    const rot = (Math.random() * 2 - 1) * 260;
    const a = p.animate([
      { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.8}px), calc(-50% + ${dy * 0.8}px)) rotate(${rot * 0.7}deg) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 34}px)) rotate(${rot}deg) scale(0.6)`, opacity: 0 },
    ], { duration: 760 + Math.random() * 320, easing: EASE.out, fill: 'forwards' });
    a.onfinish = () => { p.remove(); if (--left === 0) layer.remove(); };
  }
}

/** Piccolo "salto" con molla (badge, spunte, valori che cambiano). */
export function pop(el, { scale = 1.14, ms = DUR.l } = {}) {
  return anim(el, [{ transform: 'scale(1)' }, { transform: `scale(${scale})`, offset: 0.35 }, { transform: 'scale(1)' }], { duration: ms, easing: EASE.out, fill: 'none' });
}

/** Lampo di colore su una riga (serie fatta). */
export function flash(el, color = 'rgba(69, 212, 131, 0.22)') {
  return anim(el, [{ backgroundColor: color }, { backgroundColor: 'transparent' }], { duration: DUR.xl, easing: EASE.out, fill: 'none' });
}

/* ------------------------------------------------------------------ */
/* Grafici SVG                                                          */
/* ------------------------------------------------------------------ */

/** Disegna linee e barre di un grafico quando entra nello schermo (una volta sola). */
export function drawChart(svgEl) {
  if (!svgEl || reduced()) return;
  const go = () => {
    svgEl.querySelectorAll('.g-line').forEach((p, i) => {
      let len = 0; try { len = p.getTotalLength(); } catch { /* ignora */ }
      if (!len) return;
      p.style.strokeDasharray = `${len}`;
      const a = p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 1000, delay: 80 + i * 120, easing: EASE.inOut, fill: 'backwards' });
      a.onfinish = () => { p.style.strokeDasharray = ''; };
    });
    svgEl.querySelectorAll('.g-area').forEach((p) => anim(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: 400, fill: 'backwards' }));
    svgEl.querySelectorAll('.g-dot').forEach((d, i, all) => anim(d, [{ opacity: 0, transform: 'scale(0)' }, { opacity: 1, transform: 'none' }], {
      duration: DUR.m, delay: 200 + (i / Math.max(1, all.length - 1)) * 900, easing: EASE.spring, fill: 'backwards',
    }));
    svgEl.querySelectorAll('.g-bar').forEach((b, i) => anim(b, [{ transform: 'scaleY(0)' }, { transform: 'none' }], {
      duration: 620, delay: 60 + Math.min(i, 20) * 28, easing: EASE.spring, fill: 'backwards',
    }));
  };
  onVisible(svgEl, go);
}

/** Chiama fn la prima volta che el è visibile. */
export function onVisible(el, fn) {
  if (!('IntersectionObserver' in window)) { fn(); return; }
  const io = new IntersectionObserver((ents) => {
    if (ents.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
  }, { threshold: 0.2 });
  io.observe(el);
}

/* ------------------------------------------------------------------ */
/* Pannelli che si aprono da dove tocchi                                */
/* ------------------------------------------------------------------ */

let lastTap = null;
document.addEventListener('pointerdown', (e) => { lastTap = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);

/** Apre un pannello (dialog) facendolo crescere dal punto toccato; dal basso se il tocco è vecchio. */
export function sheetIn(dlg) {
  if (!dlg || reduced()) return;
  const recent = lastTap && performance.now() - lastTap.t < 900;
  const r = dlg.getBoundingClientRect();
  if (recent && r.width) {
    const ox = Math.max(0, Math.min(r.width, lastTap.x - r.left));
    const oy = Math.max(0, Math.min(r.height, lastTap.y - r.top));
    dlg.style.transformOrigin = `${ox}px ${oy}px`;
    anim(dlg, [{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE.spring, fill: 'none' });
  } else {
    anim(dlg, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE.out, fill: 'none' });
  }
  const body = dlg.querySelector('.sheet-body');
  if (body) stagger(body.children, { delay: 90, step: 40, y: 8, max: 8 });
}

/** Chiusura morbida: ritorna una Promise che si risolve a fine animazione. */
export function sheetOut(dlg) {
  if (!dlg || reduced() || !dlg.animate) return Promise.resolve();
  const a = dlg.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(24px) scale(0.98)' }], { duration: 200, easing: EASE.inOut, fill: 'forwards' });
  return a.finished.catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Splash: la leva che trova l'equilibrio sul fulcro                    */
/* ------------------------------------------------------------------ */

export function splash() {
  let seen = false;
  try { seen = sessionStorage.getItem('fulcro.splash') === '1'; sessionStorage.setItem('fulcro.splash', '1'); } catch { /* ignora */ }
  if (seen || reduced()) return;
  const el = document.createElement('div');
  el.className = 'splash';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <svg viewBox="0 0 200 140" class="splash-svg">
      <g class="sp-beam"><rect x="20" y="58" width="160" height="8" rx="4" fill="#F2F0E9"/>
        <rect x="22" y="38" width="16" height="28" rx="5" fill="#FFB547"/><rect x="162" y="38" width="16" height="28" rx="5" fill="#FFB547"/></g>
      <path class="sp-pivot" d="M84 112 L100 70 L116 112 Z" fill="#FFB547"/>
      <circle cx="100" cy="66" r="5" fill="#0E0F0D" stroke="#F2F0E9" stroke-width="2"/>
    </svg>
    <b class="splash-name">Fulcro</b>`;
  document.body.append(el);
  const beam = el.querySelector('.sp-beam');
  beam.style.transformOrigin = '100px 62px';
  beam.animate([
    { transform: 'rotate(-14deg)' }, { transform: 'rotate(9deg)', offset: 0.32 }, { transform: 'rotate(-5deg)', offset: 0.55 },
    { transform: 'rotate(2deg)', offset: 0.75 }, { transform: 'rotate(0deg)' },
  ], { duration: 1100, easing: EASE.inOut, fill: 'both' });
  el.querySelector('.sp-pivot').animate([{ transform: 'translateY(20px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE.out, fill: 'both' });
  el.querySelector('.splash-name').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 450, easing: EASE.out, fill: 'both' });
  const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 1250, easing: EASE.inOut, fill: 'forwards' });
  out.onfinish = () => el.remove();
  el.addEventListener('pointerdown', () => el.remove(), { once: true });
}
