// Scheda «Calendario»: mese, giorno scelto, anno a quadretti.
import { S, iso, at, shift, today, long, FIRST_YEAR, ratio, anyDone, done, yearDays, periodsOn, pausedWeeks, progress } from './data.js';
import { h, card, ctx, toast } from './ui.js';
import { isNative, phoneEvents, phoneAdd } from './native.js';

export function calendarLink(title, date, weeklyYear) {
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${date.replaceAll('-', '')}/${shift(date, 1).replaceAll('-', '')}` });
  if (weeklyYear) p.set('recur', `RRULE:FREQ=WEEKLY;UNTIL=${Math.max(weeklyYear, +date.slice(0, 4))}1231`);
  return `https://calendar.google.com/calendar/render?${p}`;
}

/* ---------- calendario del telefono ---------- */
let phone = null, loadedYear = 0;
function toDays(list) {
  const out = [];
  for (const ev of list) {
    // Gli eventi di un giorno intero sono salvati a mezzanotte UTC e finiscono il giorno dopo.
    const fmt = (t) => (ev.isAllDay ? new Date(t).toISOString().slice(0, 10) : iso(new Date(t)));
    const first = fmt(ev.startDate), last = fmt(Math.max(ev.startDate, ev.endDate - 1));
    const time = ev.isAllDay ? '' : new Date(ev.startDate).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    for (let d = first, n = 0; d <= last && n < 60; d = shift(d, 1), n++) out.push({ date: d, time: n ? '' : time, title: ev.title || 'Senza titolo' });
  }
  return out;
}
const viewedYear = () => +(ctx.picked || today()).slice(0, 4);
export async function loadPhone(ask, year = viewedYear()) {
  if (!isNative()) return;
  loadedYear = year;
  try {
    // da dicembre dell'anno prima a tutto gennaio di quello dopo
    const list = await phoneEvents(new Date(year - 1, 11, 1).getTime(), new Date(year + 1, 1, 1).getTime(), ask);
    if (list) { phone = toDays(list); ctx.refresh(); } else if (ask) toast('Consenti il calendario nelle impostazioni di Android');
  } catch (e) { if (ask) toast(`Calendario non disponibile: ${e.message}`); }
}
export const eventsOn = (d) => (phone || S.sync.events).filter((x) => x.date === d).sort((a, b) => a.time.localeCompare(b.time));
async function addEvent(date, title, time) {
  if (!isNative()) { window.open(calendarLink(title, date), '_blank', 'noopener'); return; }
  const start = time ? new Date(`${date}T${time}`).getTime() : Date.parse(`${date}T00:00:00Z`);
  try { await phoneAdd(title, start, !time); } catch { toast('Non riesco ad aprire il calendario'); }
}
const phoneCard = () => (isNative() && !phone ? card(h('h2', {}, 'Il tuo calendario'), h('p', {}, 'Consenti la lettura per vedere qui gli eventi del telefono, compresi quelli del tuo account Google.'), h('button', { className: 'primary', onclick: () => loadPhone(true) }, 'Collega il calendario')) : null);

export function viewCalendario() {
  const now = today();
  if (!ctx.picked) ctx.picked = +now.slice(0, 4) < FIRST_YEAR ? `${FIRST_YEAR}-01-01` : now;
  const [year, month] = ctx.picked.split('-').map(Number);
  if (loadedYear && year !== loadedYear) loadPhone(false, year);
  const first = iso(new Date(year, month - 1, 1, 12)), len = new Date(year, month, 0).getDate();
  const move = (n) => () => {
    const target = iso(new Date(year, month - 1 + n, 1, 12));
    ctx.picked = now.startsWith(target.slice(0, 7)) ? now : target;
    ctx.render();
  };
  const cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => h('span', { className: 'wd' }, x));
  for (let i = 0; i < (at(first).getDay() + 6) % 7; i++) cells.push(h('span'));
  for (let n = 0; n < len; n++) {
    const d = shift(first, n), q = ratio(d), ev = eventsOn(d), exam = S.exams.some((x) => x.date === d), pause = periodsOn(d).length > 0;
    cells.push(h('button', { className: `cell${d === ctx.picked ? ' sel' : ''}${d === now ? ' now' : ''}${exam ? ' exam-day' : ''}${pause ? ' paused' : ''}`, style: `--q:${q * 100}`, 'data-k': `d-${d}`, ariaLabel: `${long(d)}, ${ev.length} eventi, ${Math.round(q * 100)}% completato${exam ? ', esame' : ''}${pause ? ', periodo speciale' : ''}`, ariaPressed: String(d === ctx.picked), onclick: () => { ctx.picked = d; ctx.render(); } },
      h('b', {}, n + 1), h('span', { className: 'dots' }, ev.slice(0, 3).map(() => h('i')), done(d, 'gym') ? h('i', { className: 'g' }) : null)));
  }
  const picked = ctx.picked;
  const title = h('input', { placeholder: 'Nuovo evento', ariaLabel: 'Titolo del nuovo evento', 'data-k': 'evtitle' });
  const time = h('input', { type: 'time', ariaLabel: 'Ora, facoltativa', 'data-k': 'evtime' });
  const events = eventsOn(picked), exams = S.exams.filter((x) => x.date === picked), ok = S.habits.filter((x) => done(picked, x.id)).map((x) => x.name);
  return [
    card(h('div', { className: 'row sp' }, h('button', { ariaLabel: 'Mese precedente', 'data-k': 'mprev', onclick: move(-1) }, '‹'), h('h2', { className: 'flat cap' }, at(first).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })), h('button', { ariaLabel: 'Mese successivo', 'data-k': 'mnext', onclick: move(1) }, '›')),
      h('div', { className: 'month' }, cells), h('p', { className: 'mute' }, 'L’anello verde è quanto hai completato. Punti oro: eventi. Punto verde: palestra. Bordo corallo: esame. Righe: periodo speciale.')),
    phoneCard(),
    card(h('h2', { className: 'cap' }, long(picked)),
      periodsOn(picked).map((p) => h('p', { className: 'period-tag' }, `Periodo: ${p.name || 'senza nome'}`)),
      events.length ? events.map((x) => h('p', { className: 'event' }, h('b', {}, x.time || 'Giorno'), h('span', {}, x.title))) : h('p', { className: 'mute' }, 'Nessun evento.'),
      exams.map((x) => h('p', { className: 'event' }, h('b', {}, 'Esame'), h('span', {}, x.name || 'Da nominare'))),
      ok.length ? h('p', { className: 'mute' }, `Fatto: ${ok.join(', ')}.`) : null,
      h('div', { className: 'item' }, title), h('div', { className: 'row item' }, time, h('button', { className: 'primary', onclick: () => (title.value.trim() ? addEvent(picked, title.value.trim(), time.value) : toast('Scrivi il titolo dell’evento')) }, 'Aggiungi')),
      h('p', {}, h('button', { onclick: () => { ctx.day = picked; ctx.go('oggi'); } }, 'Apri la giornata'))),
    ...viewAnno(Math.max(year, FIRST_YEAR)),
  ];
}
function viewAnno(year) {
  const lit = yearDays(year).filter(anyDone);
  const cells = [];
  let total = 0;
  for (let d = `${year}-01-01`; d.startsWith(`${year}-`); d = shift(d, 1), total++) {
    const on = anyDone(d);
    cells.push(h('i', { title: d, className: d === today() ? 'now' : '', style: on ? `background:rgba(99,230,180,${0.3 + ratio(d) * 0.7})` : '' }));
  }
  const paused = pausedWeeks(year);
  return [card(h('h2', {}, `${lit.length} giorni accesi nel ${year}`), h('p', { className: 'mute' }, 'Ogni giorno con una spunta accende un quadretto.'), h('div', { id: 'year', role: 'img', ariaLabel: `${lit.length} giorni accesi su ${total}` }, cells)),
    card(h('h2', {}, `La salita ${year}`), h('p', {}, `${Math.round(progress(year) * 4810)} m di 4810. Allenamenti registrati: ${yearDays(year).filter((d) => done(d, 'gym')).length}.`), h('p', { className: 'mute' }, `Arrivi in vetta centrando circa l’80% degli obiettivi settimanali. Le settimane storte sono previste${paused ? `, e quelle in pausa (${paused}) non contano` : ''}.`))];
}
