// Guscio dell'app: schede, testata, avvio e ripresa.
import { S, save, load, state, today, shift, yearOf, energyOf, level, progress, hasContent, backupText, snapshot, refreshGym, ensureWeeks, isDate, KEY } from './data.js';
import { $, h, ctx, toast, reduced, rehost } from './ui.js';
import { setScene } from './scene.js';
import { isNative, onBack, autoBackup } from './native.js';
import { icon } from './icons.js';
import { viewOggi, viewSettimana } from './views-day.js';
import { viewStudio, viewSvago } from './views-study.js';
import { viewCalendario, loadPhone } from './views-cal.js';
import { settings } from './settings.js';
import { reschedule, rescheduleSoon } from './notify.js';

const VIEWS = { oggi: ['Oggi', 'sun', viewOggi], settimana: ['Settimana', 'week', viewSettimana], studio: ['Studio', 'study', viewStudio], svago: ['Svago', 'play', viewSvago], calendario: ['Calendario', 'calendar', viewCalendario] };
let tab = 'oggi', shown = 0, counting = 0;

/* ---------- collegamento a Fulcro ---------- */
const scriptOk = (u) => /^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u);
async function call(payload) {
  const res = await fetch(S.sync.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: S.sync.key, ...payload }) });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'Errore dello script');
  return j;
}
async function sync(loud) {
  if (!scriptOk(S.sync.url)) { if (loud) toast('Incolla prima l’indirizzo dello script'); return; }
  try {
    const r = await call({ op: 'read', tab: 'Serie_Dettaglio', range: 'A2:A' });
    S.sync.dates = [...new Set(r.values.map((v) => String(v[0]).slice(0, 10)).filter(isDate))];
    let msg = `Fulcro: ${S.sync.dates.length} giorni di allenamento`;
    try { S.sync.events = (await call({ op: 'calendar', from: today(), to: shift(today(), 45) })).events.filter((e) => e && isDate(e.date)).map((e) => ({ ...e, time: String(e.time || ''), title: String(e.title || '') })); msg += ' e calendario aggiornati'; }
    catch { msg += '. Per il calendario aggiorna lo script'; }
    S.sync.at = new Date().toISOString(); refreshGym(); save(); ctx.refresh();
    reschedule(); // i promemoria dipendono anche dagli allenamenti appena arrivati
    if (loud) toast(msg);
  } catch (e) { if (loud) toast(`Collegamento non riuscito: ${e.message}`); }
}

/* ---------- disegno ---------- */
function countTo(to) {
  cancelAnimationFrame(counting);
  if (reduced()) { shown = to; $('#metres').textContent = to; return; }
  const from = shown, t0 = performance.now();
  const step = (now) => { const t = Math.max(0, Math.min(1, (now - t0) / 700)); shown = Math.round(from + (to - from) * (1 - (1 - t) ** 3)); $('#metres').textContent = shown; if (t < 1) counting = requestAnimationFrame(step); };
  counting = requestAnimationFrame(step);
}
function paint() {
  const year = yearOf(ctx.day), e = energyOf(ctx.day), p = progress(year);
  document.body.style.setProperty('--e', `var(${level(e)[2]})`);
  $('#title').textContent = document.title = `Agenda ${year}`;
  setScene(e, p);
  countTo(Math.round(p * 4810));
  const camp = Math.floor(p * 12);
  $('#camp').textContent = p >= 1 ? 'Sei in vetta.' : `Prossima lanterna tra ${Math.max(1, Math.round(((camp + 1) / 12 - p) * 4810))} m`;
}
function render() {
  $('#hero').classList.toggle('small', tab !== 'oggi');
  const active = document.activeElement, focus = $('#view').contains(active) ? active.dataset?.k : null;
  const y = scrollY;
  $('#view').replaceChildren(...VIEWS[tab][2]().flat().filter(Boolean));
  scrollTo(0, y);
  if (focus) $(`#view [data-k="${focus}"]`)?.focus({ preventScroll: true });
  if (!$('#tabs button')) $('#tabs').append(h('i', { className: 'pill', ariaHidden: 'true' }), ...Object.entries(VIEWS).map(([k, [label, glyph]]) => h('button', { 'data-tab': k, onclick: () => { if (k === 'oggi') ctx.day = today(); go(k); } }, icon(glyph), label)));
  $('#tabs').style.setProperty('--i', Object.keys(VIEWS).indexOf(tab));
  for (const b of $('#tabs').querySelectorAll('button')) b.ariaCurrent = b.dataset.tab === tab ? 'page' : 'false';
  rehost();
  paint();
}
function go(k) {
  const order = Object.keys(VIEWS), dir = Math.sign(order.indexOf(k) - order.indexOf(tab));
  const swap = () => { tab = k; ctx.open = ''; render(); scrollTo(0, 0); };
  if (reduced()) return swap();
  if (document.startViewTransition && dir) {
    document.documentElement.dataset.dir = dir > 0 ? 'next' : 'prev';
    const t = document.startViewTransition(swap);
    t.finished.catch(() => {}); t.ready.catch(() => {});
    return;
  }
  swap();
  [...$('#view').children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: Math.min(i, 4) * 50, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
}
// Ridisegno chiesto da fuori (sync, calendario): non cancella quello che stai scrivendo.
function refresh() {
  const d = document.activeElement;
  if (d && d.closest?.('#view') && /^(INPUT|SELECT|TEXTAREA)$/.test(d.tagName) && d.type !== 'checkbox' && d.type !== 'range') return;
  render();
}

/* ---------- avvio ---------- */
let copied = '';
function daily() {
  snapshot();
  rescheduleSoon();
  if (isNative() && copied !== today() && !state.locked && hasContent()) autoBackup(backupText()).then(() => { copied = S.backupAt = today(); save(); }).catch(() => {});
}
Object.assign(ctx, { render, refresh, go, paint, day: today() });
state.onSave = rescheduleSoon;
state.onError = () => toast('Spazio pieno: non salvato');
load();
$('#gear').onclick = () => settings(sync);
$('#gear').replaceChildren(icon('gear'));
render();
daily();
sync(false);
loadPhone(false);
navigator.storage?.persist?.().catch(() => {});
$('#sheet').addEventListener('close', () => { ctx.redrawSheet = null; rehost(); refresh(); });
let seen = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const now = today();
  if (ctx.day === seen) ctx.day = now;
  seen = now; refreshGym(); ensureWeeks(); refresh(); sync(false); loadPhone(false); daily();
});
// Un'altra scheda del browser ha salvato: si riparte dai suoi dati.
addEventListener('storage', (e) => { if (e.key === KEY) { load(); refresh(); } });
onBack(() => { if ($('#sheet').open) { $('#sheet').close(); return true; } if (tab !== 'oggi') { go('oggi'); return true; } return false; });
if ('serviceWorker' in navigator && !isNative() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
