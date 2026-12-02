import test from 'node:test';
import assert from 'node:assert/strict';

// Stub minimi del browser (store.js legge localStorage all'import; dom.js → motion.js ascolta document).
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.document = { addEventListener() {} };
globalThis.window = { matchMedia: () => ({ matches: false }) };
const { cleanWorkout } = await import('../store.js');

const base = { id: 'w1', dayName: 'Upper A', startedAt: '2026-12-01T10:00:00.000Z', exercises: [] };

test('cleanWorkout conserva semaforo e seduta leggera', () => {
  const w = cleanWorkout({ ...base, readiness: { state: 'red', date: '2026-12-01' }, checkin: { energy: 'ok', sleep: 'bad', pain: 'none', light: true } });
  assert.deepEqual(w.readiness, { state: 'red', date: '2026-12-01' });
  assert.equal(w.checkin.light, true);
});
test('cleanWorkout ignora un semaforo malformato', () => {
  assert.equal(cleanWorkout({ ...base, readiness: 'rosso' }).readiness, undefined);
  assert.equal(cleanWorkout({ ...base, readiness: { state: 'blu', date: '2026-12-01' } }).readiness, undefined);
});
test('cleanWorkout senza readiness resta uguale a prima', () => {
  const w = cleanWorkout({ ...base, checkin: { energy: 'ok', sleep: 'ok', pain: 'none' } });
  assert.equal(w.readiness, undefined);
  assert.equal(w.checkin.light, false);
});
