// kokonut.js — tre componenti di Kokonut UI (kokonutui.com, licenza MIT, @dorianbaffier)
// portati da React + Motion a JavaScript puro, senza dipendenze:
//   holdToConfirm → «Hold Button»: tieni premuto per confermare, il riempimento segue la pressione
//   smoothTabs    → «Smooth Tab»: un indicatore che scorre sotto la voce attiva
//   rollStatus    → «Save Status»: puntino di stato e testo che scorre quando cambia
// Movimento solo transform/opacity/clip-path, una curva sola, rispetto di prefers-reduced-motion.

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const CHECK = '<svg class="hold-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5 6.5 11.5 12.5 4.5"/></svg>';

/**
 * Trasforma un bottone in «tieni premuto per confermare».
 * Una pressione breve non fa nulla (mostra solo l'invito a tenere), un rilascio anticipato
 * svuota il riempimento in proporzione a quanto era arrivato.
 */
export function holdToConfirm(btn, { holdingLabel = 'Tieni premuto…', doneLabel = 'Fatto', ms = 900, onDone } = {}) {
  const idle = btn.textContent.trim();
  const iconOnly = !idle;
  const idleNodes = [...btn.childNodes];
  btn.classList.add('hold');
  if (iconOnly) btn.classList.add('hold-icon');
  btn.textContent = '';
  const fill = document.createElement('span'); fill.className = 'hold-fill'; fill.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span'); label.className = 'hold-label'; label.append(...idleNodes);
  btn.append(fill, label);
  btn.setAttribute('aria-label', `${idle || btn.getAttribute('aria-label') || 'Elimina'}: tieni premuto per confermare`);

  let p = 0, raf = 0, last = 0, phase = 'idle', labelTimer = 0;
  const paint = () => { fill.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`; };
  const setLabel = (t) => {
    if (iconOnly) { if (t === idle) label.replaceChildren(...idleNodes); return; }
    if (t === idle) { label.replaceChildren(...idleNodes); return; }
    if (label.textContent !== t) label.textContent = t;
  };

  const step = (now) => {
    const dt = now - last; last = now;
    if (phase === 'holding') {
      p = Math.min(1, p + dt / ms);
      if (p >= 1) { complete(); return; }
    } else {
      p = Math.max(0, p - dt / 300); // si svuota in 300 ms da pieno
      if (p <= 0) { p = 0; paint(); raf = 0; return; }
    }
    paint();
    raf = requestAnimationFrame(step);
  };
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); } };

  function start(e) {
    if (btn.disabled || phase === 'complete') return;
    if (e && e.pointerId != null) { try { btn.setPointerCapture(e.pointerId); } catch { /* ignora */ } }
    phase = 'holding'; btn.dataset.phase = 'holding';
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => { if (phase === 'holding') setLabel(holdingLabel); }, 150);
    if (reduced()) { p = 0; }
    run();
  }
  function stop() {
    if (phase !== 'holding') return;
    phase = 'idle'; delete btn.dataset.phase;
    clearTimeout(labelTimer); setLabel(idle);
    run();
  }
  function complete() {
    cancelAnimationFrame(raf); raf = 0;
    phase = 'complete'; p = 1; paint();
    btn.dataset.phase = 'complete';
    label.innerHTML = iconOnly ? CHECK : `${CHECK}<span></span>`;
    if (!iconOnly) label.lastChild.textContent = doneLabel;
    if (navigator.vibrate) { try { navigator.vibrate(18); } catch { /* ignora */ } }
    setTimeout(() => { if (onDone) onDone(); }, 220);
    setTimeout(() => { if (btn.isConnected) { phase = 'idle'; delete btn.dataset.phase; p = 0; paint(); setLabel(idle); } }, 1600);
  }

  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', stop);
  btn.addEventListener('pointercancel', stop);
  btn.addEventListener('lostpointercapture', stop);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('click', (e) => { e.preventDefault(); if (phase === 'idle' && p === 0) { setLabel(holdingLabel); clearTimeout(labelTimer); labelTimer = setTimeout(() => setLabel(idle), 1400); } });
  btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(); } });
  btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stop(); });
  btn.addEventListener('blur', stop);
  paint();
  return btn;
}

/**
 * Indicatore che scorre sotto la voce attiva di un gruppo (barra a schede, selettori a segmenti).
 * @param {HTMLElement} host contenitore (diventa position: relative)
 * @param {string} itemSel selettore delle voci
 * @param {(el:HTMLElement)=>boolean} isActive
 */
export function smoothTabs(host, itemSel, isActive, { cls = '' } = {}) {
  if (!host || host.dataset.smooth) return;
  host.dataset.smooth = '1';
  host.classList.add('smooth-host');
  // serve un contenitore posizionato, ma senza toccare chi è già fixed/sticky/absolute (es. la barra in basso)
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  const ind = document.createElement('span');
  ind.className = `smooth-ind ${cls}`.trim(); ind.setAttribute('aria-hidden', 'true');
  host.prepend(ind);
  let first = true;
  let lastX = null;
  const place = () => {
    const items = [...host.querySelectorAll(itemSel)];
    const on = items.find(isActive);
    if (!on || !on.offsetWidth) { ind.style.opacity = '0'; return; }
    const hr = host.getBoundingClientRect(), r = on.getBoundingClientRect();
    const x = r.left - hr.left - host.clientLeft, y = r.top - hr.top - host.clientTop;
    // barra in basso: l'indicatore si allunga come una goccia verso la nuova voce e poi si ricompone (solo transform)
    const drop = cls.includes('ind-tab') && !first && !reduced() && lastX !== null && Math.abs(x - lastX) > 1 && !!ind.animate;
    ind.style.transition = first || reduced() || drop ? 'none' : `transform 300ms ${EASE}, width 0ms, opacity 160ms ${EASE}`;
    ind.style.width = `${r.width}px`; ind.style.height = `${r.height}px`;
    ind.style.transform = `translate(${x}px, ${y}px)`;
    ind.style.opacity = '1';
    if (drop) {
      const stretch = Math.min(1 + Math.abs(x - lastX) / 24, 6); // il filo ambra è largo 24 px: si allunga fino a coprire la distanza
      ind.animate([
        { transform: `translate(${lastX}px, ${y}px) scaleX(1)` },
        { transform: `translate(${(lastX + x) / 2}px, ${y}px) scaleX(${stretch})`, offset: 0.45 },
        { transform: `translate(${x}px, ${y}px) scaleX(1)` },
      ], { duration: 420, easing: EASE });
    }
    lastX = x;
    first = false;
  };
  const schedule = () => requestAnimationFrame(place);
  host.addEventListener('change', schedule);
  new MutationObserver(schedule).observe(host, { subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected', 'aria-current', 'hidden'] });
  if (window.ResizeObserver) new ResizeObserver(() => { first = true; schedule(); }).observe(host);
  schedule();
}

/** Applica smoothTabs a tutti i selettori a segmenti e gruppi di chip radio presenti e futuri. */
export function autoSmooth(root = document) {
  const radio = (el) => { const i = el.querySelector('input'); return !!(i && i.checked); };
  root.querySelectorAll('.seg-row').forEach((g) => smoothTabs(g, 'label', radio, { cls: 'ind-seg' }));
  root.querySelectorAll('.chips-row').forEach((g) => smoothTabs(g, 'label', radio, { cls: 'ind-chip' }));
  root.querySelectorAll('.pages').forEach((g) => smoothTabs(g, '.page-tab', (el) => el.getAttribute('aria-selected') === 'true', { cls: 'ind-page' }));
}

/** Badge di stato: un puntino e un testo che scorre verso l'alto quando cambia. */
export function rollStatus(el, state, text) {
  if (!el) return;
  if (!el.querySelector('.st-label')) {
    el.textContent = '';
    const dot = document.createElement('i'); dot.className = 'st-dot'; dot.setAttribute('aria-hidden', 'true');
    const lab = document.createElement('span'); lab.className = 'st-label';
    el.append(dot, lab);
  }
  el.dataset.state = state;
  const box = el.querySelector('.st-label');
  const cur = box.querySelector('span:not(.out)');
  if (cur && cur.textContent === text) return;
  const nu = document.createElement('span'); nu.textContent = text;
  if (!cur || reduced()) { box.replaceChildren(nu); return; }
  cur.classList.add('out');
  nu.classList.add('in');
  box.append(nu);
  requestAnimationFrame(() => requestAnimationFrame(() => nu.classList.remove('in')));
  setTimeout(() => cur.remove(), 260);
}
