// meso.js — logica pura (nessun DOM): massimali, mesocicli a settimane, testo delle serie, generatori.
//
// Scheda:    program.meso = { id, weeks, from, since, deload: [settimane di scarico] }
// Esercizio: exercise.plan = [ settimana 1: [gruppo, ...], settimana 2: [...], ... ]
// Gruppo:    { n, lo, hi, amrap, mode: ''|'pct'|'kg'|'rpe'|'rir', val, rest, note }
// Massimali: maxes[chiaveEsercizio] = { name, trainPct, list: [{ id, kg, date, src }] }

export const MAX_WEEKS = 16;

const num = (s) => Number(String(s).replace(',', '.'));
const it = (v) => String(Math.round(v * 100) / 100).replace('.', ',');

/* ------------------------------ testo ------------------------------ */

const REST_RE = /\b(?:rec(?:upero)?|rest)\.?\s*:?\s*(\d+\s*['’′]\s*\d*\s*["”″]?|\d+:\d{2}|\d+\s*(?:min|sec|secondi|s|["”″])?)/i;

function restSeconds(txt) {
  const s = txt.toLowerCase().replace(/[’′]/g, "'").replace(/[”″]/g, '"').replace(/\s+/g, '');
  let m;
  if ((m = s.match(/^(\d+)'(\d*)"?$/))) return +m[1] * 60 + (+m[2] || 0);
  if ((m = s.match(/^(\d+):(\d\d)$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d+)min$/))) return +m[1] * 60;
  if ((m = s.match(/^(\d+)(?:sec|secondi|s|")$/))) return +m[1];
  if ((m = s.match(/^(\d+)$/))) return +m[1] >= 10 ? +m[1] : +m[1] * 60;
  return null;
}

/** «4x6 @75%», «3×6-8 @80kg», «1xAMRAP @70%», «3x5+», «4x8 RIR2 rec 2'» → gruppo, oppure null. */
export function parseGroup(text) {
  let s = String(text || '').trim();
  let note = '';
  s = s.replace(/\(([^)]*)\)/, (_, t) => { note = t.trim().slice(0, 80); return ' '; });
  const head = /^(\d{1,2})\s*[x×*]\s*(amrap|max|\d{1,3}(?:\s*[-–—]\s*\d{1,3})?)(\s*\+)?/i.exec(s.trim());
  if (!head) return null;
  s = s.trim().slice(head[0].length);
  const g = { n: +head[1], lo: 0, hi: 0, amrap: !!head[3], mode: '', val: null, rest: null, note };
  if (/^\d/.test(head[2])) {
    const [a, b] = head[2].split(/[-–—]/).map((x) => +x.trim());
    g.lo = Math.min(a, b ?? a); g.hi = Math.max(a, b ?? a);
    if (!g.lo) return null;
  } else g.amrap = true;
  s = s.replace(/\bamrap\b/i, () => { g.amrap = true; return ' '; });
  const rest = REST_RE.exec(s);
  if (rest) {
    g.rest = restSeconds(rest[1]);
    if (g.rest == null) return null;
    s = s.slice(0, rest.index) + ' ' + s.slice(rest.index + rest[0].length);
  }
  const loads = [
    ['pct', /@?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/],
    ['kg', /@?\s*(\d{1,4}(?:[.,]\d+)?)\s*kg\b/i],
    ['rpe', /@?\s*rpe\s*(\d{1,2}(?:[.,]5)?)/i],
    ['rir', /@?\s*rir\s*(\d(?:\s*[-–]\s*\d)?)/i],
  ];
  for (const [mode, re] of loads) {
    const m = re.exec(s);
    if (!m) continue;
    g.mode = mode;
    g.val = mode === 'rir' ? m[1].replace(/\s+/g, '').replace('–', '-') : num(m[1]);
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    break;
  }
  if (s.replace(/[@,.\s]/g, '')) return null; // qualcosa che non ho capito: meglio dirlo che indovinare
  if (g.n < 1 || g.n > 20 || g.lo > 200 || g.hi > 200) return null;
  if (g.mode === 'pct' && !(g.val > 0 && g.val <= 150)) return null;
  return g;
}

/** Una settimana: gruppi separati da « + » o da una virgola. { groups, deload } oppure null. */
export function parseWeek(text) {
  let s = String(text || '').trim();
  let deload = false;
  s = s.replace(/\b(scarico|deload)\b:?/i, () => { deload = true; return ' '; }).trim();
  if (!s) return { groups: [], deload };
  const parts = s.split(/\s+\+\s+|\s*,\s+(?=\d{1,2}\s*[x×*])/);
  const groups = parts.map(parseGroup);
  return groups.every(Boolean) ? { groups, deload } : null;
}

export function formatGroup(g) {
  const reps = g.lo ? `${g.lo}${g.hi > g.lo ? `-${g.hi}` : ''}${g.amrap ? '+' : ''}` : 'AMRAP';
  const load = g.val == null || !g.mode ? '' : g.mode === 'pct' ? ` @${it(g.val)}%` : g.mode === 'kg' ? ` @${it(g.val)}kg` : g.mode === 'rpe' ? ` @RPE${it(g.val)}` : ` @RIR${g.val}`;
  const rest = g.rest == null ? '' : ` rec ${g.rest % 60 ? `${Math.floor(g.rest / 60)}'${String(g.rest % 60).padStart(2, '0')}"` : `${g.rest / 60}'`}`;
  return `${g.n}×${reps}${load}${rest}${g.note ? ` (${g.note})` : ''}`;
}
export const formatWeek = (groups) => (groups || []).map(formatGroup).join(' + ');

/** «Panca 4x6 @75%; 5x5 @80%» (una voce per settimana) → esercizio con `plan`, oppure null. */
export function parseMesoLine(raw) {
  const line = String(raw).replace(/\t+/g, ' ').replace(/\|/g, ' ').trim();
  const m = /(?:^|\s)\d{1,2}\s*[x×*]\s*(?:\d{1,3}|amrap|max)/i.exec(line);
  if (!m) return null;
  const rest = line.slice(m.index).trim();
  if (!/[@;%]|amrap|\brpe\b|[x×*]\s*\d+\+/i.test(rest)) return null; // riga «semplice»: la legge il lettore di sempre
  const name = line.slice(0, m.index).replace(/^[\s\-•*·\d]+[.)]\s*/, '').replace(/^[\s\-•*·]+/, '').replace(/\s*[:\-–]\s*$/, '').trim();
  if (name.length < 2) return null;
  const plan = [], deload = [];
  for (const part of rest.replace(/;\s*$/, '').split(';')) {
    const p = part.trim();
    const w = p === '=' && plan.length ? { groups: plan[plan.length - 1], deload: false } : parseWeek(p.replace(/^(?:s|sett\.?|settimana)\s*\d+\s*[:)\-]\s*/i, ''));
    if (!w || !w.groups.length) return null;
    plan.push(w.groups.map((g) => ({ ...g })));
    if (w.deload) deload.push(plan.length);
    if (plan.length > MAX_WEEKS) return null;
  }
  const first = plan[0];
  const g = first[0];
  return {
    name, plan, deload,
    sets: Math.min(20, first.reduce((a, x) => a + x.n, 0)), repMin: g.lo || 1, repMax: g.hi || g.lo || 1,
    rir: g.mode === 'rir' ? g.val : '', restSec: g.rest ?? 120, ref: '', refKg: null, refReps: null,
  };
}

/* ------------------------------ sanitizzazione ------------------------------ */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const n0 = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);

export function cleanPlan(plan) {
  if (!Array.isArray(plan)) return null;
  const out = plan.slice(0, MAX_WEEKS).map((w) => (Array.isArray(w) ? w : []).slice(0, 12).filter((g) => g && typeof g === 'object').map((g) => {
    const mode = ['pct', 'kg', 'rpe', 'rir'].includes(g.mode) ? g.mode : '';
    const lo = Math.round(clamp(n0(g.lo) ?? 0, 0, 200));
    return {
      n: Math.round(clamp(n0(g.n) ?? 1, 1, 20)), lo, hi: Math.round(clamp(n0(g.hi) ?? lo, lo, 200)), amrap: !!g.amrap || !lo,
      mode, val: !mode ? null : mode === 'rir' ? String(g.val ?? '').slice(0, 6) : clamp(n0(g.val) ?? 0, 0, 2000),
      rest: n0(g.rest) === null ? null : Math.round(clamp(+g.rest, 0, 1800)),
      note: typeof g.note === 'string' ? g.note.slice(0, 80) : '',
    };
  }));
  return out.some((w) => w.length) ? out : null;
}

export function cleanMeso(m) {
  if (!m || typeof m !== 'object' || !(+m.weeks >= 2)) return null;
  const weeks = Math.round(clamp(+m.weeks, 2, MAX_WEEKS));
  return {
    id: String(m.id || '').slice(0, 60) || 'blocco', weeks,
    from: Math.round(clamp(n0(m.from) ?? 1, 1, weeks)), since: typeof m.since === 'string' ? m.since.slice(0, 40) : '',
    deload: [...new Set((Array.isArray(m.deload) ? m.deload : []).map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= weeks))].sort((a, b) => a - b),
  };
}

export function cleanMaxes(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 1000)) {
    if (k === '__proto__' || k.length >= 100 || !v || typeof v !== 'object') continue;
    const list = (Array.isArray(v.list) ? v.list : []).filter((x) => x && n0(x.kg) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
      .slice(-200).map((x) => ({ id: String(x.id).slice(0, 60), kg: clamp(+x.kg, 0, 2000), date: x.date, src: ['manual', 'est', 'test'].includes(x.src) ? x.src : 'manual' }));
    const trainPct = n0(v.trainPct) === null ? null : clamp(+v.trainPct, 50, 110);
    if (list.length || trainPct != null) out[k] = { name: String(v.name || k).slice(0, 80), trainPct, list };
  }
  return out;
}

/** Unione di due raccolte di massimali: per id, senza cancellare niente. */
export function mergeMaxes(mine, other) {
  const out = cleanMaxes(mine);
  for (const [k, v] of Object.entries(cleanMaxes(other))) {
    if (!out[k]) { out[k] = v; continue; }
    const ids = new Set(out[k].list.map((x) => x.id));
    out[k].list.push(...v.list.filter((x) => !ids.has(x.id)));
    if (out[k].trainPct == null) out[k].trainPct = v.trainPct;
  }
  return out;
}

/* ------------------------------ massimali ------------------------------ */

/** Il massimale in uso: il più recente per data (a parità, l'ultimo inserito). */
export function currentMax(entry) {
  let best = null;
  for (const x of (entry && entry.list) || []) if (!best || x.date >= best.date) best = x;
  return best;
}

/** Epley su serie con al massimo 10 ripetizioni contando quelle in riserva; oltre non stimo. */
export function estimateFromSet(s) {
  if (!s || s.type === 'warmup' || !s.done || !(s.kg > 0) || !(s.reps >= 1)) return null;
  const r = s.reps + (Number.isFinite(s.rir) ? s.rir : 0);
  if (r > 10) return null;
  return r === 1 ? s.kg : s.kg * (1 + r / 30);
}

/** Miglior stima dalle sessioni (di `exerciseHistory`) a partire da `sinceIso`. */
export function estimateMax(history, sinceIso = '') {
  let best = null;
  for (const h of history) {
    if (h.date < sinceIso) continue;
    for (const s of h.sets) {
      const e = estimateFromSet(s);
      if (e && (!best || e > best.kg)) best = { kg: Math.round(e * 10) / 10, date: h.date, weight: s.kg, reps: s.reps, rir: s.rir };
    }
  }
  return best;
}

export function loadFor(group, maxKg, trainPct, inc) {
  if (group.mode === 'kg') return group.val;
  if (group.mode !== 'pct' || !(maxKg > 0)) return null;
  const raw = (maxKg * ((trainPct || 100) / 100) * group.val) / 100;
  return Math.round(Math.round(raw / inc + 1e-9) * inc * 100) / 100;
}

/* ------------------------------ settimane ------------------------------ */

/** Le serie di una settimana: oltre l'ultima scritta si ripete l'ultima. Vuoto = esercizio «normale». */
export const weekGroups = (ex, week) => (ex && ex.plan ? ex.plan[Math.min(week, ex.plan.length) - 1] || [] : []);

const daysDone = (program, workouts, week) => {
  const m = program.meso;
  return new Set(workouts.filter((w) => w.meso && w.meso.id === m.id && w.meso.week === week && w.startedAt >= (m.since || '')).map((w) => w.dayId));
};

/**
 * La settimana in corso parte da `meso.from` e va avanti solo quando tutti i giorni della settimana
 * sono stati fatti: saltare una settimana di calendario non sposta niente.
 */
export function mesoState(program, workouts) {
  const m = program && program.meso;
  if (!m) return null;
  const days = program.days.filter((d) => d.exercises.length);
  let week = m.from || 1, done = daysDone(program, workouts, week);
  while (days.length && days.every((d) => done.has(d.id))) {
    if (week >= m.weeks) return { week: m.weeks, weeks: m.weeks, complete: true, done, deload: m.deload.includes(m.weeks) };
    week++; done = daysDone(program, workouts, week);
  }
  return { week, weeks: m.weeks, complete: false, done, deload: m.deload.includes(week) };
}

/* ------------------------------ generatori ------------------------------ */

const group = (n, lo, mode, val, extra = {}) => ({ n, lo, hi: lo, amrap: false, mode, val: mode ? val : null, rest: null, note: '', ...extra });
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Riempie le settimane. base = { sets, reps, repMax, mode: 'pct'|'kg'|'rir', load, step }.
 * Ritorna { plan, deload }: ogni cella resta poi modificabile a mano.
 */
export function generate(kind, weeks, base) {
  const { sets, reps, repMax = reps, mode = 'pct', load, step = 2.5 } = base;
  const up = (k) => (mode === 'rir' || load == null ? load : r1(load + k * step));
  const plan = [], deload = [];
  let loading = 0;
  for (let i = 0; i < weeks; i++) {
    if (kind === 'wave') {
      const wave = Math.floor(i / 3), k = i % 3;
      const val = mode === 'rir' || load == null ? load : r1(load + k * step * 2 + wave * step);
      plan.push([group(sets, Math.max(1, reps - k), mode, val)]);
    } else if (kind === 'double') {
      const span = Math.max(1, repMax - reps + 1);
      plan.push([group(sets, reps + (i % span), mode, up(Math.floor(i / span)))]);
    } else if (kind === 'deload' && (i + 1) % 4 === 0) {
      deload.push(i + 1);
      plan.push([group(Math.max(1, Math.round(sets * 0.6)), reps, mode, mode === 'rir' || load == null ? load : r1(load * 0.9))]);
    } else {
      plan.push([group(sets, reps, mode, up(loading))]);
      loading++;
    }
  }
  return { plan, deload };
}
