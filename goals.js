// goals.js — obiettivo settimanale, costanza e serie per muscolo (logica pura, senza DOM).

import { norm, isWorking } from './training.js';

export const WEEK_TARGET = 4;
export const WEEK_MIN = 3;

export function mondayOf(t = Date.now()) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
/** Lunedì spostato di `n` settimane. Si usa setDate (non 7×24 ore) per non sbagliare col cambio d'ora. */
export function addWeeks(monday, n) { const d = new Date(monday); d.setDate(d.getDate() + 7 * n); return d.getTime(); }
/** Quante settimane separano due lunedì (arrotondato: col cambio d'ora la differenza non è intera). */
export const weekDiff = (a, b) => Math.round((a - b) / (7 * 86400000));

const dayKey = (t) => new Date(t).toLocaleDateString('sv-SE');

/** Giorni di allenamento per settimana (due sedute nello stesso giorno valgono uno). */
export function daysPerWeek(workouts) {
  const m = new Map();
  for (const w of workouts) {
    const k = mondayOf(w.startedAt);
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(dayKey(w.startedAt));
  }
  return new Map([...m].map(([k, s]) => [k, s.size]));
}

/** Settimane di fila con almeno `min` allenamenti. La settimana in corso conta se è già a posto, ma non interrompe mai. */
export function weekStreak(workouts, now = Date.now(), min = WEEK_MIN) {
  const per = daysPerWeek(workouts);
  const cur = mondayOf(now);
  let n = (per.get(cur) || 0) >= min ? 1 : 0;
  for (let w = addWeeks(cur, -1); (per.get(w) || 0) >= min; w = addWeeks(w, -1)) n++;
  return n;
}

/* ------------------------------ muscoli ------------------------------ */

/**
 * Muscoli di un esercizio (nomi di free-exercise-db). `ex` è la voce della libreria se riconosciuta,
 * altrimenti si usano le regole sul nome di muscles.json (funzionano anche senza rete).
 */
export function musclesFor(name, ex, table) {
  if (ex && ex.m && ex.m.length) return { primary: ex.m, secondary: ex.s || [] };
  const n = norm(name);
  for (const [re, primary, secondary] of (table && table.rules) || []) {
    if (new RegExp(re).test(n)) return { primary, secondary };
  }
  return null;
}

/** Serie utili per muscolo tra `from` (incluso) e `to` (escluso): principale 1, secondario 0,5. */
export function muscleSets(workouts, from, to, lookup) {
  const sets = new Map();
  let total = 0, known = 0;
  for (const w of workouts) {
    const t = new Date(w.startedAt).getTime();
    if (t < from || t >= to) continue;
    for (const e of w.exercises) {
      const n = e.sets.filter(isWorking).length;
      if (!n) continue;
      total++;
      const m = lookup(e);
      if (!m) continue;
      known++;
      for (const x of m.primary) sets.set(x, (sets.get(x) || 0) + n);
      for (const x of m.secondary) if (!m.primary.includes(x)) sets.set(x, (sets.get(x) || 0) + n * 0.5);
    }
  }
  return { sets, total, known };
}
