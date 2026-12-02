import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReadiness, sleepSuggestion, median } from '../readiness.js';

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
/** n giorni consecutivi che finiscono a `end`; `all` vale per tutti, `last` solo per l'ultimo. */
function mk(n, last = {}, all = {}, end = '2026-12-01') {
  const e = Date.parse(`${end}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => {
    const base = { date: iso(e - (n - 1 - i) * 86400000), hrv: 60, restingHR: 50, sleepSecs: 27000, steps: 8000, ...all };
    return i === n - 1 ? { ...base, ...last } : base;
  });
}
const T = '2026-12-01';

test('median di numeri e di lista vuota', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([]), null);
});

test('learning con 9 giorni', () => {
  const r = computeReadiness(mk(9), T);
  assert.equal(r.state, 'learning');
  assert.equal(r.daysOfData, 8);
  assert.match(r.advice, /Sto imparando la tua norma \(8\/10 giorni\)/);
});
test('array vuoto non lancia', () => {
  const r = computeReadiness([], T);
  assert.equal(r.state, 'learning');
  assert.equal(r.usedDate, null);
});
test('verde stabile', () => assert.equal(computeReadiness(mk(14), T).state, 'green'));
test('giallo HRV −11,7%', () => assert.equal(computeReadiness(mk(14, { hrv: 53 }), T).state, 'yellow'));
test('giallo HRV −18% con testo', () => {
  const r = computeReadiness(mk(14, { hrv: 49 }), T);
  assert.equal(r.state, 'yellow');
  assert.ok(r.headline.includes('HRV −18%'), r.headline);
});
test('rosso HRV −21,7%', () => assert.equal(computeReadiness(mk(14, { hrv: 47 }), T).state, 'red'));
test('due gialli fanno rosso', () => assert.equal(computeReadiness(mk(14, { hrv: 53, restingHR: 55 }), T).state, 'red'));
test('sonno 5 h 30 giallo, 4 h 30 rosso, testo 5 h 40', () => {
  assert.equal(computeReadiness(mk(14, { sleepSecs: 19800 }), T).state, 'yellow');
  assert.equal(computeReadiness(mk(14, { sleepSecs: 16200 }), T).state, 'red');
  assert.ok(computeReadiness(mk(14, { sleepSecs: 20400 }), T).headline.includes('5 h 40'));
});
test('battito +4 giallo, +7 rosso', () => {
  assert.equal(computeReadiness(mk(14, { restingHR: 54 }), T).state, 'yellow');
  assert.equal(computeReadiness(mk(14, { restingHR: 57 }), T).state, 'red');
});
test('un solo segnale disponibile: mai rosso', () => {
  const r = computeReadiness(mk(14, { restingHR: 58 }, { hrv: null, sleepSecs: null }), T);
  assert.equal(r.state, 'yellow');
});
test('oggi mancante: usa l\'ultimo giorno', () => {
  const r = computeReadiness(mk(14, {}, {}, '2026-11-30'), T);
  assert.equal(r.isToday, false);
  assert.equal(r.usedDate, '2026-11-30');
});
test('campo null oggi: segnale ignorato', () => {
  const r = computeReadiness(mk(14, { hrv: null }), T);
  assert.ok(!r.signals.some((s) => s.key === 'hrv'));
});
test('HRV sempre 0: niente NaN o Infinity', () => {
  const r = computeReadiness(mk(14, {}, { hrv: 0 }), T);
  assert.ok(r.signals.every((s) => Number.isFinite(s.value) && (s.base === null || Number.isFinite(s.base)) && (s.delta === null || Number.isFinite(s.delta))));
});
test('sleepSuggestion', () => {
  assert.equal(sleepSuggestion({ sleepSecs: 21600 }), 'ok');
  assert.equal(sleepSuggestion({ sleepSecs: 19800 }), 'bad');
  assert.equal(sleepSuggestion({ sleepSecs: 28800 }), 'good');
  assert.equal(sleepSuggestion({ sleepSecs: null }), null);
  assert.equal(sleepSuggestion(null), null);
});
test('verde: la frase non elenca valori a zero', () => {
  assert.equal(computeReadiness(mk(14), T).headline, 'Tutto in linea con la tua media.');
});
