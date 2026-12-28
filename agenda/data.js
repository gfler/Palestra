// Dati, migrazione e calcoli. Nessun accesso al DOM.
export const KEY = 'agenda2027.v1'; // la chiave resta questa: i dati esistenti non si spostano
export const VERSION = 2;
export const FIRST_YEAR = 2027;
export const BAK = 'agenda2027.bak.';

export const iso = (d) => d.toLocaleDateString('sv-SE');
export const at = (s) => new Date(`${s}T12:00:00`);
export const shift = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
export const monday = (s) => shift(s, -((at(s).getDay() + 6) % 7));
export const today = () => iso(new Date());
export const daysTo = (d) => Math.round((at(d) - at(today())) / 864e5);
export const long = (s) => at(s).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
export const short = (s) => at(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
export const yearOf = (s) => Math.max(FIRST_YEAR, +s.slice(0, 4));
export const activeYear = () => yearOf(today());
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const isDate = (s) => typeof s === 'string' && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
export const weekDays = (d) => { const m = monday(d); return Array.from({ length: 7 }, (_, i) => shift(m, i)); };

const HABITS = [
  // id, nome, pieno, mezza, basso ('' = si può saltare), obiettivo, minimo
  ['studio', 'Studio', 'Un blocco di studio', 'Un blocco da 45 minuti', 'Solo 15 minuti di ripasso', 5, 0],
  ['gym', 'Palestra', 'Allenamento completo', 'Versione breve, 40 minuti', '', 4, 3],
  ['sleep', 'Sonno', 'A letto in orario', 'A letto in orario', 'A letto presto', 5, 0],
  ['love', 'Tempo con lei', 'Insieme, senza fretta', 'Insieme', 'Anche solo una chiamata', 3, 0],
  ['eng', 'Inglese', '30 minuti', '15 minuti', '', 4, 0],
  ['friends', 'Amici', 'Uscita o gaming insieme', 'Una partita insieme', '', 2, 0],
  ['free', 'Tempo per me', 'Serie TV o libro', 'Un episodio o qualche pagina', 'Serie TV o libro, senza sensi di colpa', 3, 0],
].map(([id, name, full, half, low, target, min]) => ({ id, name, full, half, low, target, min, archived: false }));
const GOALS = [['fr', 'Pronto a dare gli esami in Francia'], ['tesiC', 'Contattati i gruppi per la tesi'], ['tesiOk', 'Preso per la tesi nel gruppo che voglio'], ['phd', 'Primi professori contattati per il PhD'], ['love', 'Ancora felici e tranquilli insieme'], ['comp', 'Composizione corporea migliorata'], ['cost', 'Molto più costante in palestra']];

export const newExam = () => ({ id: uid(), name: '', cfu: 6, vote: '', date: '', status: 'todo', lode: false, pages: '', rounds: '', read: '' });
export const blank = () => ({
  v: VERSION, since: today(), days: {}, targets: {}, habits: HABITS.map((x) => ({ ...x })), weeks: {}, periods: [],
  exams: Array.from({ length: 8 }, newExam), avgTarget: 28, goals: {}, goalList: { [FIRST_YEAR]: GOALS.map(([id, text]) => ({ id, text })) },
  media: [], recap: {}, won: {}, prios: {}, contacts: [], evening: '', backupAt: '', extCopyAt: '', sync: { url: '', key: '', dates: [], events: [], at: '' }, remind: false, alerts: true,
});

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) : []);
const str = (v, d = '') => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : d);
const num = (v, d, a, b) => (v !== '' && v !== null && v !== undefined && typeof v !== 'boolean' && Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
const dateOr = (v) => (isDate(v) ? v : '');
const mapValues = (o, f, keep = () => true) => Object.fromEntries(Object.entries(obj(o)).filter(([k]) => keep(k)).map(([k, v]) => [k, f(v, k)]).filter(([, v]) => v !== undefined));
const unique = (arr) => { const seen = new Set(); return arr.map((x) => { let id = str(x.id) || uid(); while (seen.has(id)) id = uid(); seen.add(id); return { ...x, id }; }); };

// Porta qualunque oggetto (dati vecchi, copie, valori rovinati) alla forma attuale.
// Aggiunge soltanto: i campi sconosciuti restano dove sono.
export function normalize(raw) {
  const x = obj(raw), base = blank();
  const targets = mapValues(x.targets, (v) => num(v, undefined, 0, 7));
  const habits = list(x.habits).length ? unique(list(x.habits)).map((h) => {
    const d = base.habits.find((b) => b.id === h.id) || { name: 'Abitudine', full: 'Fatto', half: 'Fatto', low: '', target: 3, min: 0 };
    return { ...h, name: str(h.name, d.name) || d.name, full: str(h.full, d.full), half: str(h.half, d.half), low: str(h.low, d.low), target: num(h.target, d.target, 1, 7), min: num(h.min, 0, 0, 7), archived: !!h.archived };
  }) : base.habits.map((h) => ({ ...h, target: num(targets[h.id], h.target, 1, 7) }));
  const exams = Array.isArray(x.exams) ? unique(list(x.exams)).map((e) => {
    const vote = str(e.vote), graded = +vote >= 18 && +vote <= 30;
    const status = ['todo', 'pass', 'idoneo', 'retry'].includes(e.status) ? e.status : graded ? 'pass' : 'todo';
    return { ...e, name: str(e.name), cfu: num(e.cfu, 6, 0, 60), vote, date: dateOr(e.date), status, lode: !!e.lode, pages: str(e.pages), rounds: str(e.rounds), read: str(e.read) };
  }) : base.exams;
  const goalList = x.goalList ? mapValues(x.goalList, (v) => unique(list(v)).map((g) => ({ ...g, text: str(g.text) })), (k) => /^20\d\d$/.test(k)) : base.goalList;
  const sync = obj(x.sync);
  return {
    ...base, ...x, v: VERSION,
    since: dateOr(x.since) || base.since,
    days: mapValues(x.days, (v) => {
      if (!v || typeof v !== 'object') return undefined;
      const d = { ...v, done: mapValues(v.done, (b) => !!b) };
      if ('energy' in v) { const e = num(v.energy, undefined, 0, 100); if (e === undefined) delete d.energy; else d.energy = e; }
      return d;
    }, isDate),
    targets, habits, exams,
    weeks: mapValues(x.weeks, (w) => ({ h: mapValues(obj(w).h, (v) => ({ t: num(obj(v).t, 0, 0, 7), m: num(obj(v).m, 0, 0, 7) })) }), isDate),
    periods: unique(list(x.periods)).filter((p) => isDate(p.from) && isDate(p.to)).map((p) => ({ ...p, name: str(p.name), targets: mapValues(p.targets, (v) => num(v, undefined, 0, 7)) })),
    avgTarget: num(x.avgTarget, 28, 18, 30),
    goals: mapValues(x.goals, (v) => !!v), goalList,
    media: list(x.media).map((m) => ({ ...m, name: str(m.name), kind: str(m.kind, 'Serie'), at: str(m.at), done: !!m.done, archived: !!m.archived })),
    recap: obj(x.recap), won: obj(x.won),
    prios: mapValues(x.prios, (v) => (Array.isArray(v) ? v.slice(0, 3).map((p) => ({ text: str(obj(p).text), done: !!obj(p).done })) : undefined), isDate),
    contacts: unique(list(x.contacts)).map((c) => ({ ...c, name: str(c.name), state: str(c.state, 'Da contattare'), date: dateOr(c.date), email: str(c.email), note: str(c.note), next: dateOr(c.next) })),
    evening: /^\d\d:\d\d$/.test(x.evening) ? x.evening : '', backupAt: dateOr(x.backupAt), extCopyAt: dateOr(x.extCopyAt),
    sync: { url: str(sync.url), key: str(sync.key), dates: Array.isArray(sync.dates) ? sync.dates.filter(isDate) : [], events: list(sync.events).filter((e) => isDate(e.date)).map((e) => ({ ...e, time: str(e.time), title: str(e.title) })), at: str(sync.at) },
    remind: !!x.remind, alerts: x.alerts !== false,
  };
}

/* ---------- archivio ---------- */
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  keys: () => { try { return Object.keys(localStorage); } catch { return []; } },
};
export const readKey = ls.get;
export let S = blank();
// corrupt = chiave in cui è stato messo da parte un salvataggio illeggibile
export const state = { corrupt: '', locked: false, onSave: () => {}, onError: () => {} };

export function load() {
  const raw = ls.get(KEY);
  state.corrupt = ''; state.locked = false;
  if (raw === null) { S = blank(); refreshGym(); ensureWeeks(); return; }
  let parsed;
  try { parsed = JSON.parse(raw); } catch { /* sotto */ }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const k = `agenda2027.illeggibile.${Date.now()}`;
    // se non riesco a metterlo da parte, non scrivo più sopra l'originale
    if (ls.set(k, raw)) { state.corrupt = k; S = blank(); ls.set(KEY, JSON.stringify(S)); }
    else { state.corrupt = KEY; state.locked = true; S = blank(); }
  } else {
    const old = parsed.v !== VERSION;
    if (old && ls.get(`${BAK}prima-v2`) === null) ls.set(`${BAK}prima-v2`, JSON.stringify({ app: 'agenda2027', saved: new Date().toISOString(), data: { ...parsed, sync: undefined } }));
    S = normalize(parsed);
  }
  refreshGym(); ensureWeeks();
}
export function save() {
  if (state.locked) return false;
  ensureWeeks();
  const ok = ls.set(KEY, JSON.stringify(S));
  if (!ok) state.onError();
  state.onSave();
  return ok;
}
export const backupText = () => JSON.stringify({ app: 'agenda2027', version: VERSION, saved: new Date().toISOString(), data: { ...S, sync: undefined } });
export const hasContent = () => Object.keys(S.days).length > 0 || S.contacts.length > 0 || S.media.length > 0 || S.periods.length > 0 || Object.keys(S.prios).length > 0 || Object.values(S.goals).some(Boolean) || S.exams.some((e) => e.name || e.date || e.vote);
export function parseBackup(text) {
  const j = JSON.parse(text);
  if (j?.app !== 'agenda2027' || !j.data?.days || typeof j.data.days !== 'object' || Array.isArray(j.data.days)) throw new Error('non è una copia dell’agenda');
  return j.data;
}
export function restore(text) {
  const data = parseBackup(text);
  if (hasContent()) ls.set(`${BAK}prima-del-ripristino`, backupText());
  S = normalize({ ...data, sync: S.sync });
  state.locked = false; refreshGym(); save();
}
// Copia giornaliera nel browser, una per giorno della settimana.
export function snapshot() {
  if (hasContent()) ls.set(`${BAK}giorno-${new Date().getDay()}`, backupText());
}
export function listSnapshots() {
  return ls.keys().filter((k) => k.startsWith(BAK)).map((k) => {
    try { const j = JSON.parse(ls.get(k)); return { key: k, label: k.slice(BAK.length).replaceAll('-', ' '), saved: j.saved || '', days: Object.keys(j.data.days || {}).length, read: async () => ls.get(k) }; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.saved.localeCompare(a.saved));
}
export const needsExternalCopy = () => hasContent() && -daysTo(S.extCopyAt || S.since) >= 30;

/* ---------- Fulcro ---------- */
export let gymDays = new Set();
// Sul web, se l'agenda sta accanto a Fulcro, gli allenamenti si leggono direttamente.
export function refreshGym() {
  const set = new Set(S.sync.dates);
  try { for (const w of JSON.parse(ls.get('fulcro.data'))?.workouts || []) { const d = iso(new Date(w.startedAt)); if (isDate(d)) set.add(d); } } catch { /* nessun dato di Fulcro */ }
  gymDays = set;
}

/* ---------- abitudini e settimane ---------- */
export const habit = (id) => S.habits.find((x) => x.id === id);
export const activeHabits = () => S.habits.filter((x) => !x.archived);
const current = () => Object.fromEntries(activeHabits().map((x) => [x.id, { t: x.target, m: x.min }]));
// Ogni settimana conserva gli obiettivi che valevano allora: cambiarli oggi non riscrive il passato.
export function ensureWeeks() {
  const used = [...Object.keys(S.days), ...gymDays].map(monday);
  const now = monday(today());
  const first = used.reduce((a, b) => (b < a ? b : a), now);
  for (let k = first; k <= now; k = shift(k, 7)) S.weeks[k] ||= { h: current() };
  for (const k of used) S.weeks[k] ||= { h: current() };
}
// Applica una modifica alle abitudini solo alla settimana in corso e alle successive.
export function syncCurrentWeeks(id) {
  const now = monday(today()), x = habit(id);
  for (const k of Object.keys(S.weeks)) if (k >= now) {
    if (!x || x.archived) delete S.weeks[k].h[id]; else S.weeks[k].h[id] = { t: x.target, m: x.min };
    S.weeks[k].h = Object.fromEntries(S.habits.filter((y) => S.weeks[k].h[y.id]).map((y) => [y.id, S.weeks[k].h[y.id]]));
  }
}
export function addHabit() {
  const x = { id: `h${uid()}`, name: 'Nuova abitudine', full: 'Fatto', half: 'Versione breve', low: '', target: 3, min: 0, archived: false };
  S.habits.push(x); syncCurrentWeeks(x.id); return x;
}

/* ---------- periodi ---------- */
export const periodsOn = (d) => S.periods.filter((p) => p.from <= d && d <= p.to);
const periodTarget = (d, id) => periodsOn(d).find((p) => id in p.targets)?.targets[id];
export const weekBase = (k) => S.weeks[monday(k)]?.h || current();
export function weekTargets(k) {
  const days = weekDays(k), out = {};
  for (const [id, { t, m }] of Object.entries(weekBase(k))) {
    if (!habit(id)) continue;
    const eff = S.periods.length ? Math.round(days.reduce((s, d) => s + (periodTarget(d, id) ?? t), 0) / 7) : t;
    out[id] = { t: eff, m: Math.min(m, eff) };
  }
  return out;
}
export const isPaused = (k) => { const v = Object.values(weekTargets(k)); return v.length > 0 && v.every((x) => x.t === 0); };

/* ---------- giornate ---------- */
export const rec = (d) => S.days[d] || {};
export const energyOf = (d) => rec(d).energy ?? 80;
export const level = (e) => (e >= 70 ? ['full', 'Giornata piena. Ci sta tutto.', '--mint'] : e >= 35 ? ['half', 'Mezza giornata. Resta ciò che conta.', '--gold'] : ['low', 'Basso consumo. Poche cose, poi riposo.', '--coral']);
export const done = (d, id) => (id === 'gym' && gymDays.has(d)) || !!rec(d).done?.[id];
// Abitudini di quel giorno (anche quelle che con poca energia si possono saltare).
export const dayHabits = (d) => Object.keys(weekBase(d)).map(habit).filter((x) => x && periodTarget(d, x.id) !== 0);
export const plan = (d) => dayHabits(d).filter((x) => x[level(energyOf(d))[0]] !== '');
// Solo le voci in programma: le extra non coprono quelle mancanti.
export const ratio = (d) => { const p = plan(d); return p.length ? p.filter((x) => done(d, x.id)).length / p.length : 0; };
export const anyDone = (d) => S.habits.some((x) => done(d, x.id));
export const count = (d, id) => weekDays(d).filter((w) => done(w, id)).length;

/* ---------- salita ---------- */
export const yearDays = (y) => [...new Set([...Object.keys(S.days), ...gymDays])].filter((d) => d.startsWith(`${y}-`));
export function weekScore(k, y) {
  const list = Object.entries(weekTargets(k)).filter(([, v]) => v.t > 0);
  if (!list.length) return 0;
  return list.reduce((s, [id, { t }]) => s + Math.min(1, weekDays(k).filter((d) => d.startsWith(`${y}-`) && done(d, id)).length / t), 0) / list.length;
}
export function pausedWeeks(y) {
  if (!S.periods.length) return 0;
  let n = 0;
  for (let k = monday(`${y}-01-04`); +shift(k, 3).slice(0, 4) === y; k = shift(k, 7)) if (isPaused(k)) n++;
  return n;
}
// La vetta segue gli obiettivi settimanali: 80% delle settimane non in pausa. L'energia non gonfia il punteggio.
export function progress(y) {
  const sum = [...new Set(yearDays(y).map(monday))].reduce((s, k) => s + weekScore(k, y), 0);
  return Math.min(1, sum / (Math.max(1, 52 - pausedWeeks(y)) * 0.8));
}
export function atRisk() {
  const t = today(), targets = weekTargets(t);
  return activeHabits().flatMap(({ id, name }) => {
    const min = targets[id]?.m || 0, need = min - count(t, id);
    const free = weekDays(t).filter((d) => d >= t && !done(d, id)).length;
    return need > 0 && need === free ? [`${name}: ${need} per arrivare a ${min}, ${free === 1 ? 'resta oggi' : `restano ${free} giorni`}.`] : [];
  });
}

/* ---------- esami ---------- */
export const passed = () => S.exams.filter((x) => x.status === 'pass' && +x.vote >= 18 && +x.vote <= 30);
export const credited = () => S.exams.filter((x) => x.status === 'idoneo' || (x.status === 'pass' && +x.vote >= 18));
export const average = () => { const p = passed(), c = p.reduce((s, x) => s + x.cfu, 0); return c ? p.reduce((s, x) => s + x.vote * x.cfu, 0) / c : null; };
const open = (x) => x.status === 'todo' || x.status === 'retry';
export const nextExam = () => S.exams.filter((x) => x.date >= today() && open(x)).sort((a, b) => a.date.localeCompare(b.date))[0];
export const awaiting = () => S.exams.filter((x) => x.date && x.date < today() && x.status === 'todo');
export function needed() {
  const p = passed(), got = p.reduce((s, x) => s + x.cfu, 0);
  const rest = S.exams.filter(open).reduce((s, x) => s + x.cfu, 0);
  if (!got || !rest) return '';
  const want = S.avgTarget, v = (want * (got + rest) - p.reduce((s, e) => s + e.vote * e.cfu, 0)) / rest;
  return v > 30 ? `Con i CFU rimasti la media ${want} non è più raggiungibile.` : `Per chiudere a ${want} ti serve ${Math.max(18, v).toFixed(1)} di media sui CFU che mancano.`;
}
// Pagine di oggi: quelle rimaste divise per i giorni utili, tenendo 3 giorni di margine.
export function pace(x) {
  const left = (+x.pages || 0) * (+x.rounds || 1) - (+x.read || 0);
  if (!x.date || x.date < today() || !open(x) || left <= 0) return 0;
  return Math.ceil(left / Math.max(1, daysTo(x.date) - 3));
}
