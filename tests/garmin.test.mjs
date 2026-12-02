import test from 'node:test';
import assert from 'node:assert/strict';

// Stub minimi del browser: localStorage e fetch (garmin.js e sheetsSync.js non toccano il DOM all'import).
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
let calls = [];
let reply = () => ({ ok: true, days: [] });
globalThis.fetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); const r = reply(); if (r instanceof Error) throw r; return { json: async () => r }; };

const { normalizeDay, localISO, getCached, refresh, isGarminConfigured } = await import('../garmin.js');
const NOW = new Date(2026, 11, 1, 12, 0).getTime(); // 1 dic 2026, 12:00 locale
const reset = () => { mem.clear(); calls = []; mem.set('fulcro.scriptUrl', JSON.stringify('https://script.google.com/macros/s/x/exec')); mem.set('fulcro.scriptKey', JSON.stringify('k')); };

test('normalizeDay: giorno completo', () => {
  assert.deepEqual(normalizeDay({ id: '2026-12-01', hrv: 61.2, restingHR: 49, sleepSecs: 25000, steps: 8000 }),
    { date: '2026-12-01', hrv: 61.2, restingHR: 49, sleepSecs: 25000, steps: 8000 });
});
test('normalizeDay: valori non validi diventano null', () => {
  assert.deepEqual(normalizeDay({ id: '2026-12-01', hrv: 0, restingHR: null, sleepSecs: 'x', steps: -1 }),
    { date: '2026-12-01', hrv: null, restingHR: null, sleepSecs: null, steps: null });
});
test('normalizeDay: senza data è null', () => assert.equal(normalizeDay({}), null));
test('localISO: mezzanotte locale non scivola al giorno prima', () => assert.equal(localISO(new Date(2026, 11, 1, 0, 5)), '2026-12-01'));

test('isGarminConfigured segue l\'URL dello script', () => {
  mem.clear(); assert.equal(isGarminConfigured(), false);
  reset(); assert.equal(isGarminConfigured(), true);
});
test('refresh: scarica 35 giorni, normalizza, ordina e mette in cache', async () => {
  reset();
  reply = () => ({ ok: true, days: [{ id: '2026-12-01', hrv: 60 }, { nodate: 1 }, { id: '2026-11-30', hrv: 58 }] });
  const r = await refresh({ now: NOW });
  assert.equal(r.error, null);
  assert.deepEqual(r.days.map((d) => d.date), ['2026-11-30', '2026-12-01']);
  assert.deepEqual(calls[0].body, { key: 'k', op: 'wellness', from: '2026-10-27', to: '2026-12-01' });
  assert.equal(getCached().days.length, 2);
  assert.ok(getCached().updatedAt);
});
test('refresh: errore di rete → cache intatta e errore restituito, mai eccezione', async () => {
  reset();
  reply = () => ({ ok: true, days: [{ id: '2026-11-30', hrv: 58 }] });
  await refresh({ now: NOW - 5 * 3600 * 1000 });
  reply = () => new Error('offline');
  const r = await refresh({ now: NOW });
  assert.ok(r.error);
  assert.deepEqual(r.days.map((d) => d.date), ['2026-11-30']);
});
test('refresh: chiave errata dallo script → errore, cache intatta', async () => {
  reset();
  reply = () => ({ ok: false, error: 'Chiave segreta errata' });
  const r = await refresh({ now: NOW });
  assert.match(r.error.message, /Chiave/);
  assert.deepEqual(r.days, []);
});
test('refresh: cache fresca con oggi → nessuna chiamata, salvo force', async () => {
  reset();
  reply = () => ({ ok: true, days: [{ id: '2026-12-01', hrv: 60 }] });
  await refresh({ now: NOW - 3600 * 1000 });
  calls = [];
  await refresh({ now: NOW });
  assert.equal(calls.length, 0);
  await refresh({ now: NOW, force: true });
  assert.equal(calls.length, 1);
});
test('refresh: non configurato → errore CONFIG senza rete', async () => {
  mem.clear(); calls = [];
  const r = await refresh({ now: NOW });
  assert.equal(r.error.code, 'CONFIG');
  assert.equal(calls.length, 0);
});
