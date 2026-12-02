// viewHealth.js — «Stato di oggi»: dati Garmin della giornata, semaforo di recupero e andamento a 28 giorni.

import { h, openSheet, fmtNum, fmtDay } from './dom.js';
import { lineChart } from './charts.js';
import { countKpis, reduced } from './motion.js';
import { getCached, refresh, localISO, isGarminConfigured } from './garmin.js';
import { computeReadiness } from './readiness.js';

const STATE_LABEL = { green: 'Via libera', yellow: 'Con attenzione', red: 'Recupero', learning: 'In apprendimento' };
const sign = (n) => (n < 0 ? '−' : '+');
const fmtSleep = (secs) => { const m = Math.round(secs / 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const hhmm = (ms) => new Date(ms).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const yesterdayISO = () => localISO(new Date(Date.now() - 86400000));

function evaluate(days) {
  const result = computeReadiness(days, localISO());
  const day = days.find((d) => d.date === result.usedDate) || null;
  return { result, day };
}

/** Semaforo di oggi dai dati in cache (usato dal check-in). null se non ci sono dati. */
export function getTodayReadiness() {
  const { days } = getCached();
  return days.length ? evaluate(days) : null;
}

function kpi(value, label, delta) {
  return h('div', { class: 'kpi' }, h('b', {}, value), h('small', {}, label), delta ? h('em', { class: 'hs-delta' }, delta) : null);
}

function buildCard(cache, error) {
  if (!cache.days.length) {
    return h('section', { class: 'card health-card glass' },
      h('div', { class: 'card-head' }, h('i', { class: 'hs-orb', 'data-state': 'learning', 'aria-hidden': 'true' }), h('h2', {}, 'Stato di oggi')),
      h('p', { class: 'muted' }, error ? 'Garmin non risponde: controlla il collegamento nelle impostazioni.' : 'Nessun dato Garmin ancora. Aspetta che l\'orologio si sincronizzi.'));
  }
  const { result, day } = evaluate(cache.days);
  const sig = (k) => result.signals.find((s) => s.key === k);
  const when = result.isToday ? '' : result.usedDate === yesterdayISO() ? 'ieri' : fmtDay(result.usedDate);
  const hrvS = sig('hrv'), rhrS = sig('rhr'), slS = sig('sleep');
  const flat = 'in linea con la tua media';
  const dHrv = !hrvS ? '' : Math.round(hrvS.delta * 100) === 0 ? flat : `${sign(hrvS.delta)}${Math.abs(Math.round(hrvS.delta * 100))}% sulla tua media`;
  const dRhr = !rhrS ? '' : Math.round(rhrS.delta) === 0 ? flat : `${sign(rhrS.delta)}${Math.abs(Math.round(rhrS.delta))} bpm sulla tua media`;
  const dSl = !slS || slS.delta === null ? '' : Math.abs(slS.delta) < 300 ? flat : `${sign(slS.delta)}${fmtSleep(Math.abs(slS.delta))} sulla tua media`;
  const foot = ['Indicazione orientativa, decidi tu.'];
  if (error && cache.updatedAt) foot.push(`Ultimo aggiornamento riuscito: aggiornato alle ${hhmm(cache.updatedAt)}.`);
  const open = () => openHealthSheet(cache.days);
  // il riflesso di luce segue il dito (solo transform via variabili CSS); fermo con «riduci movimento»
  let raf = 0;
  const glint = (e) => {
    if (reduced()) return;
    const el = e.currentTarget, r = el.getBoundingClientRect(), cx = e.clientX, cy = e.clientY;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { el.style.setProperty('--gx', `${((cx - r.left) / r.width - 0.5) * 80}px`); el.style.setProperty('--gy', `${((cy - r.top) / r.height - 0.5) * 80}px`); });
  };
  const rest = (e) => { cancelAnimationFrame(raf); e.currentTarget.style.setProperty('--gx', '0px'); e.currentTarget.style.setProperty('--gy', '0px'); };
  return h('section', {
    class: 'card health-card glass', role: 'button', tabindex: '0', 'aria-label': 'Stato di oggi: apri l\'andamento dei 28 giorni',
    onpointermove: glint, onpointerleave: rest, onpointercancel: rest,
    onclick: open, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } },
  },
    h('div', { class: 'card-head hs-head' },
      h('i', { class: 'hs-orb', 'data-state': result.state, 'aria-hidden': 'true' }),
      h('div', { class: 'hs-title' }, h('h2', {}, 'Stato di oggi'), h('small', { class: 'muted' }, [STATE_LABEL[result.state], when].filter(Boolean).join(' · ')))),
    result.headline ? h('p', { class: 'hs-headline' }, result.headline) : null,
    h('p', { class: 'hs-advice' }, result.advice),
    h('div', { class: 'hs-kpis' },
      kpi(day && day.sleepSecs ? fmtSleep(day.sleepSecs) : '–', 'sonno', dSl),
      kpi(day && day.hrv ? fmtNum(day.hrv) : '–', 'HRV (ms)', dHrv),
      kpi(day && day.restingHR ? fmtNum(day.restingHR) : '–', 'battito a riposo', dRhr),
      kpi(day && day.steps !== null ? fmtNum(day.steps) : '–', 'passi', '')),
    h('p', { class: 'muted small' }, foot.join(' ')));
}

/** Disegna la scheda dalla cache e la aggiorna dopo la lettura dei dati nuovi. */
export function mountHealthCard(host) {
  if (!host) return;
  const draw = (cache, error) => {
    const card = buildCard(cache, error);
    host.replaceChildren(...(card ? [card] : []));
    countKpis(host, { delay: 80, step: 70 });
  };
  const cache = getCached();
  if (!isGarminConfigured() && !cache.days.length) return;
  draw(cache, null);
  refresh().then((r) => {
    if (!host.isConnected) return;
    if (r.error || r.updatedAt !== cache.updatedAt) draw({ days: r.days, updatedAt: r.updatedAt }, r.error);
  });
}

const CHARTS = [
  { key: 'sleepSecs', title: 'Sonno', unit: ' h', dec: 1, conv: (v) => v / 3600 },
  { key: 'hrv', title: 'HRV', unit: ' ms', dec: 0, conv: (v) => v },
  { key: 'restingHR', title: 'Battito a riposo', unit: ' bpm', dec: 0, conv: (v) => v },
  { key: 'steps', title: 'Passi', unit: '', dec: 0, conv: (v) => v },
];

/** Pannello con l'andamento degli ultimi 28 giorni. */
export function openHealthSheet(days) {
  const recent = days.slice(-28);
  const blocks = CHARTS.map((c) => {
    const pts = recent.filter((d) => d[c.key] !== null && d[c.key] !== undefined).map((d) => {
      const v = c.conv(d[c.key]);
      return { t: Date.parse(`${d.date}T12:00:00`), v, caption: `${fmtDay(d.date)} · ${fmtNum(v, c.dec)}${c.unit}` };
    });
    return h('section', { class: 'hs-chart' }, h('h3', {}, c.title),
      pts.length ? lineChart(pts, { unit: c.unit, decimals: c.dec, height: 150 }) : h('p', { class: 'muted' }, 'Nessun dato disponibile.'));
  });
  openSheet({ title: 'Salute · ultimi 28 giorni', content: h('div', { class: 'hs-charts' }, ...blocks) });
}
