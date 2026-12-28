import { setScene } from './scene.js';
import { isNative, saveFile, sundayReminder, onBack, phoneEvents, phoneAdd, eveningReminders, autoBackup } from './native.js';
import { icon } from './icons.js';

const KEY = 'agenda2027.v1';
const HABITS = [
  // id, nome, pieno, mezza, basso (null = si può saltare), obiettivo, minimo
  ['studio', 'Studio', 'Un blocco di studio', 'Un blocco da 45 minuti', 'Solo 15 minuti di ripasso', 5],
  ['gym', 'Palestra', 'Allenamento completo', 'Versione breve, 40 minuti', null, 4, 3],
  ['sleep', 'Sonno', 'A letto in orario', 'A letto in orario', 'A letto presto', 5],
  ['love', 'Tempo con lei', 'Insieme, senza fretta', 'Insieme', 'Anche solo una chiamata', 3],
  ['eng', 'Inglese', '30 minuti', '15 minuti', null, 4],
  ['friends', 'Amici', 'Uscita o gaming insieme', 'Una partita insieme', null, 2],
  ['free', 'Tempo per me', 'Serie TV o libro', 'Un episodio o qualche pagina', 'Serie TV o libro, senza sensi di colpa', 3],
];
const GOALS = [['fr', 'Pronto a dare gli esami in Francia'], ['tesiC', 'Contattati i gruppi per la tesi'], ['tesiOk', 'Preso per la tesi nel gruppo che voglio'], ['phd', 'Primi professori contattati per il PhD'], ['love', 'Ancora felici e tranquilli insieme'], ['comp', 'Composizione corporea migliorata'], ['cost', 'Molto più costante in palestra']];

const $ = (s) => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) e[k] = v; else if (k in e) e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat().filter((x) => x !== null && x !== false && x !== undefined));
  return e;
};
const iso = (d) => d.toLocaleDateString('sv-SE');
const at = (s) => new Date(`${s}T12:00:00`);
const shift = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
const monday = (s) => shift(s, -((at(s).getDay() + 6) % 7));
const long = (s) => at(s).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } } };

const blank = () => ({ days: {}, targets: {}, exams: Array.from({ length: 8 }, () => ({ name: '', cfu: 6, vote: '', date: '' })), goals: {}, media: [], recap: {}, won: {}, prios: {}, contacts: [], evening: '', backupAt: '', sync: { url: '', key: '', dates: [], events: [], at: '' }, remind: false });
let S = blank();
try { S = { ...S, ...JSON.parse(store.get(KEY) || '{}') }; } catch { /* dati illeggibili: si riparte */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Spazio pieno: non salvato'); } };
const backupText = () => JSON.stringify({ app: 'agenda2027', data: { ...S, sync: undefined } });

let day = iso(new Date()), picked = '2027-01-01', today0 = day, tab = 'oggi', showAll = false;

/* ---------- Fulcro ---------- */
// Sul web, se l'agenda sta accanto a Fulcro, gli allenamenti si leggono direttamente.
function fulcroDates() {
  const set = new Set(S.sync.dates);
  try { for (const w of JSON.parse(store.get('fulcro.data'))?.workouts || []) set.add(iso(new Date(w.startedAt))); } catch { /* nessun dato di Fulcro */ }
  return set;
}
let gymDays = fulcroDates();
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
    S.sync.dates = [...new Set(r.values.map((v) => String(v[0]).slice(0, 10)).filter((v) => /^\d{4}-\d\d-\d\d$/.test(v)))];
    let msg = `Fulcro: ${S.sync.dates.length} giorni di allenamento`;
    try { S.sync.events = (await call({ op: 'calendar', from: iso(new Date()), to: shift(iso(new Date()), 45) })).events; msg += ' e calendario aggiornati'; }
    catch { msg += '. Per il calendario aggiorna lo script'; }
    S.sync.at = new Date().toISOString(); save(); gymDays = fulcroDates(); refresh();
    if (loud) toast(msg);
  } catch (e) { if (loud) toast(`Collegamento non riuscito: ${e.message}`); }
}
function calendarLink(title, date, weekly) {
  const p = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${date.replaceAll('-', '')}/${shift(date, 1).replaceAll('-', '')}` });
  if (weekly) p.set('recur', 'RRULE:FREQ=WEEKLY;UNTIL=20271231');
  return `https://calendar.google.com/calendar/render?${p}`;
}

/* ---------- calendario del telefono ---------- */
let phone = null, month = Math.max(0, iso(new Date()).startsWith('2027') ? new Date().getMonth() : 0);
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
async function loadPhone(ask) {
  if (!isNative()) return;
  try {
    const list = await phoneEvents(new Date(2026, 11, 1).getTime(), new Date(2028, 0, 1).getTime(), ask);
    if (list) { phone = toDays(list); refresh(); } else if (ask) toast('Consenti il calendario nelle impostazioni di Android');
  } catch (e) { if (ask) toast(`Calendario non disponibile: ${e.message}`); }
}
const eventsOn = (d) => (phone || S.sync.events || []).filter((x) => x.date === d).sort((a, b) => a.time.localeCompare(b.time));
async function addEvent(date, title, time) {
  if (!isNative()) { window.open(calendarLink(title, date), '_blank', 'noopener'); return; }
  const start = time ? new Date(`${date}T${time}`).getTime() : Date.parse(`${date}T00:00:00Z`);
  try { await phoneAdd(title, start, !time); } catch { toast('Non riesco ad aprire il calendario'); }
}

/* ---------- calcoli ---------- */
const rec = (d) => S.days[d] || {};
const level = (e) => (e >= 70 ? [2, 'Giornata piena. Ci sta tutto.', '--mint'] : e >= 35 ? [3, 'Mezza giornata. Resta ciò che conta.', '--gold'] : [4, 'Basso consumo. Poche cose, poi riposo.', '--coral']);
const done = (d, id) => (id === 'gym' && gymDays.has(d)) || !!rec(d).done?.[id];
const plan = (d) => HABITS.filter((x) => x[level(rec(d).energy ?? 80)[0]] !== null);
const ratio = (d) => Math.min(1, HABITS.filter((x) => done(d, x[0])).length / plan(d).length);
const yearDays = () => [...new Set([...Object.keys(S.days), ...gymDays])].filter((d) => d.startsWith('2027'));
const weekDays = (d) => Array.from({ length: 7 }, (_, i) => shift(monday(d), i));
const goal = (x) => S.targets[x[0]] ?? x[5];
const count = (d, id) => weekDays(d).filter((w) => done(w, id)).length;
// La vetta segue gli obiettivi settimanali: 80% di 52 settimane. L'energia non gonfia il punteggio.
const weekScore = (k) => HABITS.reduce((s, x) => {
  const t = S.targets[x[0]] ?? x[5];
  const n = weekDays(k).filter((d) => d.startsWith('2027') && done(d, x[0])).length;
  return s + Math.min(1, n / t);
}, 0) / HABITS.length;
const progress = () => Math.min(1, [...new Set(yearDays().map(monday))].reduce((s, k) => s + weekScore(k), 0) / (52 * 0.8));
// Quanto serve ancora per il minimo, se i giorni rimasti bastano appena.
function atRisk() {
  const today = iso(new Date()), left = weekDays(today).filter((d) => d >= today && !done(d, 'gym')).length;
  return [['gym', 'Palestra', 3]].flatMap(([id, name, min]) => {
    const need = min - count(today, id), free = id === 'gym' ? left : weekDays(today).filter((d) => d >= today && !done(d, id)).length;
    return need > 0 && need >= free && free > 0 && need <= free ? [`${name}: ${need} per arrivare a ${min}, ${free === 1 ? 'resta oggi' : `restano ${free} giorni`}.`] : [];
  });
}
const passedExams = () => S.exams.filter((x) => +x.vote >= 18 && +x.vote <= 30);
const nextExam = () => S.exams.filter((x) => x.date >= iso(new Date()) && !x.vote).sort((a, b) => a.date.localeCompare(b.date))[0];
const daysTo = (d) => Math.round((at(d) - at(iso(new Date()))) / 864e5);
function needed() {
  const passed = passedExams(), all = S.exams.reduce((s, x) => s + +x.cfu, 0), got = passed.reduce((s, x) => s + +x.cfu, 0);
  if (!got || all <= got) return '';
  const x = (28 * all - passed.reduce((s, e) => s + e.vote * e.cfu, 0)) / (all - got);
  return x > 30 ? 'Con i CFU rimasti la media 28 non è più raggiungibile.' : `Per chiudere a 28 ti serve ${Math.max(18, x).toFixed(1)} di media sui CFU che mancano.`;
}
// Pagine di oggi: quelle rimaste divise per i giorni utili, tenendo 3 giorni di margine.
function pace(x) {
  const left = (+x.pages || 0) * (+x.rounds || 1) - (+x.read || 0);
  if (!x.date || x.vote || left <= 0) return 0;
  return Math.ceil(left / Math.max(1, daysTo(x.date) - 3));
}
const silent = () => { const d = document.activeElement; return d && d.closest?.('#view') && /^(INPUT|SELECT)$/.test(d.tagName) && d.type !== 'checkbox' && d.type !== 'range'; };
// Ridisegno chiesto da fuori (sync, calendario): non cancella quello che stai scrivendo.
const refresh = () => { if (!silent()) render(); };
const skipDays = () => new Set([iso(new Date())].filter((d) => HABITS.some((x) => done(d, x[0]))));
const remindEvening = (ask) => (isNative() ? eveningReminders(S.evening, skipDays(), ask).catch(() => false) : Promise.resolve(false));

/* ---------- festa ---------- */
let toastT, just = '';
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200); }
function party(msg) {
  toast(msg);
  navigator.vibrate?.([30, 50, 60]);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('#party'), g = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const bits = Array.from({ length: 150 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.65, vx: (Math.random() - 0.5) * 13, vy: -Math.random() * 16 - 3, c: ['#ff8a68', '#ffd36e', '#63e6b4', '#f4f1ff'][Math.floor(Math.random() * 4)] }));
  let n = 0;
  (function step() {
    g.clearRect(0, 0, c.width, c.height);
    for (const b of bits) { b.x += b.vx; b.y += b.vy; b.vy += 0.38; g.fillStyle = b.c; g.fillRect(b.x, b.y, 7, 4 + Math.abs(Math.sin((n + b.x) / 8)) * 6); }
    if (++n < 110) requestAnimationFrame(step); else g.clearRect(0, 0, c.width, c.height);
  })();
}

/* ---------- viste ---------- */
const card = (...k) => h('section', { className: 'card' }, ...k);
const bar = (v) => h('div', { className: 'bar' }, h('b', { style: `width:${Math.min(100, v * 100)}%` }));
const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener', style: 'color:var(--gold)' }, text);
const dayPicker = (step) => h('div', { className: 'days' },
  h('button', { ariaLabel: 'Indietro', onclick: () => { day = shift(day, -step); render(); } }, '‹'),
  h('div', {}, step === 1 ? long(day) : `Settimana dal ${at(monday(day)).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`),
  h('button', { ariaLabel: 'Avanti', onclick: () => { day = shift(day, step); render(); } }, '›'));

function viewOggi() {
  const r = rec(day), e = r.energy ?? 80, [col, msg] = level(e);
  const hidden = HABITS.length - plan(day).length;
  const events = eventsOn(day);
  const toggle = (id, ev) => {
    const px = ev.clientX, py = ev.clientY, from = progress();
    if (id === 'gym' && gymDays.has(day)) return toast('Spuntata da Fulcro');
    const d = (S.days[day] ||= {}); d.done ||= {}; const before = ratio(day);
    d.done[id] = !d.done[id]; just = id; save(); render(); just = ''; remindEvening(false);
    climbed(px, py, Math.round((progress() - from) * 4810));
    const x = HABITS.find((y) => y[0] === id), wk = `${monday(day)}-${id}`;
    if (d.done[id] && count(day, id) >= goal(x) && !S.won[wk]) { S.won[wk] = 1; save(); party(`Traguardo della settimana: ${x[1]}!`); }
    else if (before < 1 && ratio(day) >= 1) party('Piano di oggi completato!');
    else if (d.done[id]) toast('Un passo più in alto');
  };
  const now = day === iso(new Date()), ex = nextExam(), warn = now ? atRisk() : [];
  const prios = S.prios[monday(day)] || [];
  const late = S.contacts.filter((c) => c.state === 'Scritto' && c.date && daysTo(c.date) <= -14);
  const head = [
    ex ? h('p', { className: 'focus' }, h('b', {}, daysTo(ex.date) ? `${ex.name || 'Esame'} tra ${daysTo(ex.date)} ${daysTo(ex.date) === 1 ? 'giorno' : 'giorni'}` : `${ex.name || 'Esame'}: è oggi`), pace(ex) ? h('span', {}, `Oggi ${level(e)[0] === 4 ? Math.ceil(pace(ex) / 2) : pace(ex)} pagine`) : null) : null,
    ...warn.map((w) => h('p', {}, w)),
    ...late.map((c) => h('p', {}, `${c.name}: nessuna risposta da ${-daysTo(c.date)} giorni, scrivi un promemoria.`)),
  ].filter(Boolean);
  return [
    dayPicker(1),
    head.length ? card(head) : null,
    card(h('div', { className: 'power' },
      h('div', { className: 'ring', id: 'ring', style: `--p:${e}` }, h('b', { id: 'pct' }, `${e}%`)),
      h('div', { className: 'grow' }, h('h2', {}, 'Energia'), h('div', { className: 'mute', id: 'mode' }, msg),
        h('input', { type: 'range', min: 5, max: 100, step: 5, value: e, ariaLabel: 'Energia di oggi',
          oninput: (ev) => { const v = +ev.target.value; (S.days[day] ||= {}).energy = v; $('#ring').style.setProperty('--p', v); $('#pct').textContent = `${v}%`; $('#mode').textContent = level(v)[1]; paint(); },
          onchange: () => { save(); render(); } })))),
    card(h('div', { className: 'row sp' }, h('h2', {}, 'Oggi'), h('span', { className: 'mute' }, `${Math.round(ratio(day) * 100)}% del piano`)),
      HABITS.filter((x) => x[col] !== null || showAll || done(day, x[0])).map((x) => h('button', { className: `hab${just === x[0] ? ' just' : ''}`, 'data-k': x[0], ariaPressed: String(done(day, x[0])), onclick: (ev) => toggle(x[0], ev) },
        h('i', { ariaHidden: 'true' }, '✓'), h('span', {}, h('b', {}, x[1]), h('small', {}, x[0] === 'gym' && gymDays.has(day) ? 'Fatto, registrato in Fulcro' : x[col] || 'Oggi puoi saltarla')))),
      hidden ? h('p', { className: 'mute' }, 'Quello che salti oggi non è un fallimento.') : null,
      hidden ? h('button', { onclick: () => { showAll = !showAll; render(); } }, showAll ? 'Nascondi le extra' : 'Mostra tutte') : null),
    prios.length ? card(h('h2', {}, 'Priorità della settimana'), prios.map((p) => h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: p.done, onchange: (ev) => { p.done = ev.target.checked; save(); if (p.done) party(`Fatto: ${p.text}`); } }), h('span', {}, p.text)))) : null,
    events.length ? card(h('h2', {}, 'In calendario'), events.map((x) => h('p', {}, `${x.time ? `${x.time}  ` : ''}${x.title}`))) : null,
  ];
}
function viewSettimana() {
  const rows = HABITS.map((x) => {
    const n = count(day, x[0]), t = goal(x);
    const step = (d) => () => { S.targets[x[0]] = Math.max(x[6] || 1, Math.min(7, t + d)); save(); render(); };
    return [h('div', { className: 'row' }, h('div', { className: 'grow' }, h('b', {}, x[1]), h('div', { className: 'mute' }, `${n} di ${t}${x[6] ? `, minimo ${x[6]}${n >= x[6] ? ' raggiunto' : ''}` : ''}`)),
      h('button', { ariaLabel: `Abbassa obiettivo ${x[1]}`, onclick: step(-1) }, '−'), h('button', { ariaLabel: `Alza obiettivo ${x[1]}`, onclick: step(1) }, '+')), bar(n / t)];
  });
  const hits = HABITS.filter((x) => count(day, x[0]) >= goal(x)).map((x) => x[1]);
  const low = [...HABITS].sort((a, b) => count(day, a[0]) / goal(a) - count(day, b[0]) / goal(b))[0];
  const k = monday(day), energies = weekDays(day).map((d) => rec(d).energy).filter(Boolean);
  return [dayPicker(7), card(...rows.flat()),
    card(h('h2', {}, 'Riepilogo della domenica'),
      h('p', {}, hits.length ? `Obiettivi raggiunti: ${hits.join(', ')}.` : 'Nessun obiettivo ancora chiuso, la settimana è aperta.'),
      h('p', { className: 'mute' }, `Più indietro: ${low[1]}.${energies.length ? ` Energia media ${Math.round(energies.reduce((a, b) => a + b, 0) / energies.length)}%.` : ''}`),
      h('p', {}, 'Le tre priorità della prossima settimana'),
      [0, 1, 2].map((i) => h('input', { className: 'item', value: S.prios[shift(k, 7)]?.[i]?.text || '', placeholder: `Priorità ${i + 1}`, ariaLabel: `Priorità ${i + 1}`, onchange: (ev) => {
        const list = [0, 1, 2].map((j) => S.prios[shift(k, 7)]?.[j] || { text: '', done: false });
        list[i] = { text: ev.target.value.trim(), done: false }; S.prios[shift(k, 7)] = list.filter((p) => p.text); save();
      } })),
      (S.prios[k] || []).some((p) => !p.done) ? h('p', { className: 'mute' }, `Ancora aperte: ${S.prios[k].filter((p) => !p.done).map((p) => p.text).join(', ')}.`) : null),
    card(h('h2', {}, 'In calendario'), h('p', {}, link('Aggiungi la palestra di ogni settimana', calendarLink('Palestra', day, true))), h('p', {}, link('Aggiungi il riepilogo della domenica', calendarLink('Riepilogo della settimana', shift(k, 6), true))))];
}
function viewStudio() {
  const passed = passedExams();
  const cfu = passed.reduce((s, x) => s + +x.cfu, 0);
  const next = nextExam();
  const left = next ? daysTo(next.date) : null;
  const set = (i, k) => (e) => {
    const was = S.exams[i].vote; S.exams[i][k] = e.target.value; save(); render();
    if (k === 'vote' && !was && +e.target.value >= 18 && +e.target.value <= 30) party(`Esame superato: ${e.target.value}!`);
  };
  return [
    card(h('h2', {}, next ? (left ? `Tra ${left} ${left === 1 ? 'giorno' : 'giorni'}` : 'È oggi') : 'Prossimo esame'), h('p', {}, next ? `${next.name || 'Esame'}, ${long(next.date)}` : 'Metti la data di un esame qui sotto per vedere il conto alla rovescia.')),
    card(h('div', { className: 'row sp' }, h('h2', {}, `${passed.length} di 8 superati`), h('span', {}, cfu ? `Media ${(passed.reduce((s, x) => s + x.vote * x.cfu, 0) / cfu).toFixed(2)}` : 'Obiettivo 28')), bar(passed.length / 8),
      h('p', { className: 'mute' }, 'Nome, CFU, voto e data. Lode = 30, media pesata sui CFU, obiettivo 28.'),
      needed() ? h('p', {}, needed()) : null,
      S.exams.map((x, i) => h('div', { className: 'exam item' },
        h('input', { value: x.name, placeholder: `Esame ${i + 1}`, ariaLabel: 'Nome', onchange: set(i, 'name') }),
        h('input', { type: 'number', value: x.cfu, min: 1, max: 30, ariaLabel: 'CFU', onchange: set(i, 'cfu') }),
        h('input', { type: 'number', value: x.vote, min: 18, max: 30, placeholder: 'Voto', ariaLabel: 'Voto', onchange: set(i, 'vote') }),
        h('input', { className: 'date', type: 'date', value: x.date, ariaLabel: 'Data esame', onchange: set(i, 'date') }),
        x.date && !x.vote ? h('details', { className: 'study', open: !!x.pages }, h('summary', {}, pace(x) ? `Ritmo: ${pace(x)} pagine al giorno` : 'Imposta il ritmo di studio'),
          h('div', { className: 'row' }, [['pages', 'Pagine'], ['rounds', 'Giri'], ['read', 'Fatte']].map(([f, t]) => h('label', {}, t, h('input', { type: 'number', min: 0, inputMode: 'numeric', value: x[f] ?? '', onchange: set(i, f) }))))) : null,
        x.date ? link('Aggiungi al calendario', calendarLink(`Esame ${x.name}`.trim(), x.date)) : null))),
    contactsCard(),
    card(h('h2', {}, 'Obiettivi 2027'), GOALS.map(([k, t]) => h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: !!S.goals[k], onchange: (e) => { S.goals[k] = e.target.checked; save(); if (e.target.checked) party(t); } }), h('span', {}, t)))),
  ];
}
function contactsCard() {
  const name = h('input', { placeholder: 'Professore e gruppo', ariaLabel: 'Professore e gruppo' });
  return card(h('h2', {}, 'Tesi e PhD'),
    S.contacts.map((c, i) => h('div', { className: 'item' }, h('b', {}, c.name), h('div', { className: 'row' },
      h('select', { ariaLabel: `Stato di ${c.name}`, onchange: (e) => { c.state = e.target.value; c.date = iso(new Date()); save(); render(); if (c.state === 'Colloquio') party('Colloquio fissato!'); } },
        ['Da contattare', 'Scritto', 'Risposta', 'Colloquio', 'Chiuso'].map((s) => h('option', { selected: s === c.state }, s))),
      h('button', { ariaLabel: `Elimina ${c.name}`, onclick: () => { if (confirm(`Eliminare ${c.name}?`)) { S.contacts.splice(i, 1); save(); render(); } } }, '✕')),
      c.date ? h('small', { className: 'mute' }, `Aggiornato il ${at(c.date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`) : null)),
    h('div', { className: 'item' }, name),
    h('button', { className: 'primary', onclick: () => { if (!name.value.trim()) return toast('Scrivi un nome'); S.contacts.push({ name: name.value.trim(), state: 'Da contattare', date: '' }); save(); render(); } }, 'Aggiungi'));
}
function viewSvago() {
  const name = h('input', { placeholder: 'Titolo', ariaLabel: 'Titolo' });
  const kind = h('select', { ariaLabel: 'Tipo' }, h('option', {}, 'Serie'), h('option', {}, 'Libro'), h('option', {}, 'Gioco'));
  const add = () => { if (!name.value.trim()) return toast('Scrivi un titolo'); S.media.unshift({ name: name.value.trim(), kind: kind.value, at: '', done: false }); save(); render(); };
  return [
    card(h('h2', {}, 'Aggiungi'), name, h('div', { className: 'row item' }, kind, h('button', { className: 'primary', onclick: add }, 'Aggiungi'))),
    card(h('h2', {}, 'La tua libreria'), S.media.length ? S.media.map((m, i) => h('div', { className: 'item' },
      h('div', { className: 'row sp' }, h('b', { style: m.done ? 'text-decoration:line-through' : '' }, m.name), h('span', { className: 'mute' }, m.kind)),
      h('div', { className: 'row' }, h('input', { value: m.at, ariaLabel: `A che punto sei con ${m.name}`, placeholder: m.kind === 'Serie' ? 'Stagione ed episodio' : m.kind === 'Libro' ? 'Pagina' : 'Dove sei arrivato', onchange: (e) => { m.at = e.target.value; save(); } }),
        h('button', { onclick: () => { m.done = !m.done; save(); render(); if (m.done) party(`Finito: ${m.name}`); } }, m.done ? 'Riprendi' : 'Finito'),
        h('button', { ariaLabel: `Elimina ${m.name}`, onclick: () => { if (confirm(`Eliminare ${m.name}?`)) { S.media.splice(i, 1); save(); render(); } } }, '✕'))))
      : h('p', { className: 'mute' }, 'Aggiungi la serie, il libro o il gioco che hai in corso.')),
  ];
}
function viewCalendario() {
  const first = iso(new Date(2027, month, 1, 12)), len = new Date(2027, month + 1, 0).getDate();
  const today = iso(new Date());
  if (!picked.startsWith(first.slice(0, 7))) picked = today.startsWith(first.slice(0, 7)) ? today : first;
  const move = (n) => () => { month = (month + n + 12) % 12; render(); };
  const cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((x) => h('span', { className: 'wd' }, x));
  for (let i = 0; i < (at(first).getDay() + 6) % 7; i++) cells.push(h('span'));
  for (let n = 0; n < len; n++) {
    const d = shift(first, n), q = S.days[d] || gymDays.has(d) ? ratio(d) : 0, ev = eventsOn(d), exam = S.exams.some((x) => x.date === d);
    cells.push(h('button', { className: `cell${d === picked ? ' sel' : ''}${d === today ? ' now' : ''}${exam ? ' exam-day' : ''}`, style: `--q:${q * 100}`, ariaLabel: `${long(d)}, ${ev.length} eventi, ${Math.round(q * 100)}% completato${exam ? ', esame' : ''}`, ariaPressed: String(d === picked), onclick: () => { picked = d; render(); } },
      h('b', {}, n + 1), h('span', { className: 'dots' }, ev.slice(0, 3).map(() => h('i')), gymDays.has(d) || rec(d).done?.gym ? h('i', { className: 'g' }) : null)));
  }
  const title = h('input', { placeholder: 'Nuovo evento', ariaLabel: 'Titolo del nuovo evento' });
  const time = h('input', { type: 'time', ariaLabel: 'Ora, facoltativa' });
  const events = eventsOn(picked), exams = S.exams.filter((x) => x.date === picked), ok = HABITS.filter((x) => done(picked, x[0])).map((x) => x[1]);
  return [
    card(h('div', { className: 'row sp' }, h('button', { ariaLabel: 'Mese precedente', onclick: move(-1) }, '‹'), h('h2', { style: 'margin:0;text-transform:capitalize' }, at(first).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })), h('button', { ariaLabel: 'Mese successivo', onclick: move(1) }, '›')),
      h('div', { className: 'month' }, cells), h('p', { className: 'mute' }, 'L’anello verde è quanto hai completato. Punti oro: eventi. Punto verde: palestra. Bordo corallo: esame.')),
    isNative() && !phone ? card(h('h2', {}, 'Il tuo calendario'), h('p', {}, 'Consenti la lettura per vedere qui gli eventi del telefono, compresi quelli del tuo account Google.'), h('button', { className: 'primary', onclick: () => loadPhone(true) }, 'Collega il calendario')) : null,
    card(h('h2', { style: 'text-transform:capitalize' }, long(picked)),
      events.length ? events.map((x) => h('p', { className: 'event' }, h('b', {}, x.time || 'Giorno'), h('span', {}, x.title))) : h('p', { className: 'mute' }, 'Nessun evento.'),
      exams.map((x) => h('p', { className: 'event' }, h('b', {}, 'Esame'), h('span', {}, x.name || 'Da nominare'))),
      ok.length ? h('p', { className: 'mute' }, `Fatto: ${ok.join(', ')}.`) : null,
      h('div', { className: 'item' }, title), h('div', { className: 'row item' }, time, h('button', { className: 'primary', onclick: () => (title.value.trim() ? addEvent(picked, title.value.trim(), time.value) : toast('Scrivi il titolo dell’evento')) }, 'Aggiungi')),
      h('p', {}, h('button', { onclick: () => { day = picked; go('oggi'); } }, 'Apri la giornata'))),
    ...viewAnno(),
  ];
}
function viewAnno() {
  const lit = yearDays().filter((d) => ratio(d) > 0);
  const cells = [];
  for (let d = '2027-01-01'; d < '2028-01-01'; d = shift(d, 1)) {
    const q = S.days[d] || gymDays.has(d) ? ratio(d) : 0, date = d;
    cells.push(h('i', { title: date, style: q ? `background:rgba(99,230,180,${0.3 + q * 0.7})` : '' }));
  }
  return [card(h('h2', {}, `${lit.length} giorni accesi`), h('p', { className: 'mute' }, 'Ogni giorno con una spunta accende un quadretto.'), h('div', { id: 'year', role: 'img', ariaLabel: `${lit.length} giorni accesi su 365` }, cells)),
    card(h('h2', {}, 'La salita'), h('p', {}, `Allenamenti registrati nel 2027: ${yearDays().filter((d) => done(d, 'gym')).length}.`), h('p', { className: 'mute' }, 'Arrivi in vetta centrando circa l’80% degli obiettivi settimanali. Le settimane storte sono previste.'))];
}

/* ---------- impostazioni ---------- */
function settings() {
  const d = $('#sheet');
  const url = h('input', { value: S.sync.url || JSON.parse(store.get('fulcro.scriptUrl') || '""'), placeholder: 'https://script.google.com/…/exec' });
  const key = h('input', { type: 'password', value: S.sync.key || JSON.parse(store.get('fulcro.scriptKey') || '""') });
  const file = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    try {
      const j = JSON.parse(await e.target.files[0].text()), x = j.data, base = blank();
      // ogni campo deve avere la stessa forma di quello vuoto, altrimenti si rifiuta
      if (j.app !== 'agenda2027' || !x?.days || Object.keys(base).some((k) => k !== 'sync' && k in x && (Array.isArray(base[k]) !== Array.isArray(x[k]) || typeof base[k] !== typeof x[k]))) throw new Error();
      if (!confirm('Sostituire i dati attuali con questa copia?')) return;
      S = { ...base, ...x, sync: S.sync }; save(); d.close(); render(); toast('Backup ripristinato');
      if (isNative()) { sundayReminder(S.remind).catch(() => {}); remindEvening(false); }
    }
    catch { toast('Questo file non è un backup dell’agenda'); } } });
  const evening = h('input', { type: 'time', value: S.evening, onchange: async (e) => {
    S.evening = e.target.value; save();
    if (S.evening && !(await remindEvening(true))) toast('Consenti le notifiche nelle impostazioni di Android');
  } });
  d.replaceChildren(...[h('h2', {}, 'Collega Fulcro e calendario'),
    h('p', { className: 'mute' }, 'Usa lo stesso indirizzo e la stessa parola segreta del foglio di Fulcro (⚙ in Fulcro).'),
    h('label', {}, 'Indirizzo dello script', url), h('label', {}, 'Parola segreta', key),
    h('p', {}, h('button', { className: 'primary', onclick: async () => { S.sync.url = url.value.trim(); S.sync.key = key.value; save(); await sync(true); } }, 'Collega e aggiorna')),
    isNative() ? h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: S.remind, onchange: async (e) => { try { const ok = await sundayReminder(e.target.checked); S.remind = ok && e.target.checked; e.target.checked = S.remind; save(); if (!ok) toast('Consenti le notifiche nelle impostazioni di Android'); } catch { toast('Promemoria non disponibile'); } } }), h('span', {}, 'Promemoria la domenica alle 19')) : null,
    isNative() ? h('label', {}, 'Promemoria serale, solo se non hai segnato nulla (vuoto = spento)', evening) : null,
    h('h2', { style: 'margin-top:18px' }, 'Backup'),
    h('p', { className: 'mute' }, S.backupAt ? `Copia automatica nell’app: ${long(S.backupAt)}. Disinstallando l’app si perde, quindi ogni tanto salvane una fuori.` : 'I dati restano su questo dispositivo. Ogni tanto salva una copia.'),
    h('button', { onclick: () => saveFile(`agenda-2027-${iso(new Date())}.json`, backupText()).catch(() => {}) }, 'Salva una copia'),
    h('label', {}, 'Ripristina da una copia', file),
    h('p', {}, h('button', { onclick: () => d.close() }, 'Chiudi'))].filter(Boolean));
  d.showModal();
}

/* ---------- guscio ---------- */
const VIEWS = { oggi: ['Oggi', 'sun', viewOggi], settimana: ['Settimana', 'week', viewSettimana], studio: ['Studio', 'study', viewStudio], svago: ['Svago', 'play', viewSvago], calendario: ['Calendario', 'calendar', viewCalendario] };
let shown = 0, counting = 0;
function countTo(to) {
  cancelAnimationFrame(counting);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { shown = to; $('#metres').textContent = to; return; }
  const from = shown, t0 = performance.now();
  const step = (now) => { const t = Math.min(1, (now - t0) / 600); shown = Math.round(from + (to - from) * (1 - (1 - t) ** 3)); $('#metres').textContent = shown; if (t < 1) counting = requestAnimationFrame(step); };
  counting = requestAnimationFrame(step);
}
function paint() {
  const e = rec(day).energy ?? 80, p = progress();
  document.body.style.setProperty('--e', `var(${level(e)[2]})`);
  setScene(e, p);
  countTo(Math.round(p * 4810));
  const camp = Math.floor(p * 12);
  $('#camp').textContent = p >= 1 ? 'Sei in vetta.' : `Prossima lanterna tra ${Math.max(1, Math.round(((camp + 1) / 12 - p) * 4810))} m`;
}
function render() {
  $('#hero').classList.toggle('small', tab !== 'oggi');
  const focus = document.activeElement?.dataset?.k;
  $('#view').replaceChildren(...VIEWS[tab][2]().flat().filter(Boolean));
  if (focus) $(`#view [data-k="${focus}"]`)?.focus({ preventScroll: true });
  $('#tabs').replaceChildren(...Object.entries(VIEWS).map(([k, [label, glyph]]) => h('button', { ariaCurrent: k === tab ? 'page' : 'false', onclick: () => { if (k === 'oggi') day = iso(new Date()); go(k); } }, icon(glyph), label)));
  paint();
}
function go(k) {
  tab = k; scrollTo(0, 0); render();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) [...$('#view').children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 350, delay: Math.min(i, 4) * 50, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }));
}
// «+ metri» che sale dal tocco: si vede che la spunta porta in alto.
function climbed(x, y, metres) {
  if (metres < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const e = h('div', { className: 'plus', style: `left:${x}px;top:${y}px` }, `+${metres} m`);
  document.body.append(e); setTimeout(() => e.remove(), 1000);
}
$('#gear').onclick = settings;
$('#gear').replaceChildren(icon('gear'));
render();
sync(false);
loadPhone(false);
function daily() {
  remindEvening(false);
  if (isNative() && S.backupAt !== iso(new Date())) autoBackup(backupText()).then(() => { S.backupAt = iso(new Date()); save(); }).catch(() => {});
}
daily();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const now = iso(new Date());
  if (day === today0) day = now;
  today0 = now; gymDays = fulcroDates(); refresh(); sync(false); loadPhone(false); daily();
});
onBack(() => { if ($('#sheet').open) { $('#sheet').close(); return true; } if (tab !== 'oggi') { go('oggi'); return true; } return false; });
if ('serviceWorker' in navigator && !isNative() && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
