import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import vm from 'node:vm';

process.env.TZ = 'Europe/Rome';

// vendor/capacitor-core.js esiste solo nella build Android: qui lo sostituisce un finto proxy,
// che come quello vero risponde anche a «then».
const fake = `export const registerPlugin = (name) => new Proxy({}, { get: (_, prop) => (...args) => {
  if (prop === 'then') return; // non chiama mai resolve: è il blocco che si vuole evitare
  return globalThis.__plugin(name, prop, ...args);
} });`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(s, c, n) {
  if (s.endsWith('vendor/capacitor-core.js')) return { url: 'data:text/javascript,' + ${JSON.stringify(encodeURIComponent(fake))}, shortCircuit: true };
  return n(s, c);
}`)}`);

let full = false;
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
globalThis.document = { addEventListener() {} };
globalThis.window = { matchMedia: () => ({ matches: false }), dispatchEvent() {}, Capacitor: { isNativePlatform: () => true } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
mem.set('fulcro.diet', '{"log":{"2026-12-01":'); // dieta troncata

const safe = await import('../safeStore.js');
const diet = await import('../diet.js');
const store = await import('../store.js');
const sheets = await import('../sheetsSync.js');
const native = await import('../native.js');
const goals = await import('../goals.js');
const backup = await import('../backup.js');
const { exKey } = await import('../training.js');

const wo = (id, day, name = 'Panca', sets = 1) => ({ id, dayName: 'A', startedAt: `${day}T18:00:00.000Z`, endedAt: `${day}T19:00:00.000Z`,
  exercises: [{ name, sets: Array.from({ length: sets }, () => ({ type: 'normal', kg: 50, reps: 8, done: true })) }] });

test('il proxy Capacitor non blocca plugin(): backup scritto e tenute 8 copie', { timeout: 3000 }, async () => {
  const files = Array.from({ length: 9 }, (_, i) => `fulcro-backup-2026120${i + 1}-100000.json`);
  const deleted = [];
  globalThis.__plugin = async (_, op, a) => {
    if (op === 'writeFile') files.push(a.path.split('/')[1]);
    if (op === 'readdir') return { files: files.map((name) => ({ name })).concat({ name: 'altro.txt' }) };
    if (op === 'deleteFile') deleted.push(a.path.split('/')[1]);
    return {};
  };
  assert.ok((await native.plugin('Filesystem')).p);
  await native.writeBackupCopy('fulcro-backup-20261228-100000.json', '{}');
  assert.deepEqual(deleted, ['fulcro-backup-20261201-100000.json', 'fulcro-backup-20261202-100000.json']);
});

test('JSON rovinato: copia conservata, nessuna sovrascrittura', () => {
  const info = safe.corruptInfo('fulcro.diet');
  assert.ok(info && info.copyKey);
  diet.patchDay('2026-12-28', (l) => { l.weight = 70; });
  assert.equal(mem.get('fulcro.diet'), '{"log":{"2026-12-01":');
  assert.equal(mem.get(info.copyKey), '{"log":{"2026-12-01":');
});

test('salvataggio fallito: addWorkout restituisce null e non lo tiene in memoria', () => {
  full = true;
  assert.equal(store.addWorkout(wo('x', '2026-12-01')), null);
  full = false;
  assert.equal(store.getWorkouts().length, 0);
});

test('coda: un solo invio per volta, niente perso, stesso id se la risposta si perde', async () => {
  mem.set('fulcro.scriptUrl', JSON.stringify('https://script.google.com/macros/s/x/exec'));
  mem.set('fulcro.weekly', 'false');
  const calls = [];
  let fail = true;
  globalThis.fetch = async (_, o) => {
    const body = JSON.parse(o.body);
    calls.push(body);
    assert.ok(o.signal, 'la richiesta ha una scadenza');
    if (fail) throw new Error('rete');
    if (calls.length === 2) sheets.enqueueWorkout('b', [['b']]); // arriva mentre si sta inviando
    return { json: async () => ({ ok: true }) };
  };
  sheets.enqueueWorkout('a', [['a']]);
  await assert.rejects(sheets.flushTraining(), { code: 'OFFLINE' });
  fail = false;
  const [r1, r2] = await Promise.all([sheets.flushTraining(), sheets.flushTraining()]);
  assert.deepEqual(r1, ['a', 'b']);
  assert.deepEqual(r2, ['a', 'b']);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].batch, calls[1].batch);
  assert.notEqual(calls[1].batch, calls[2].batch);
  assert.deepEqual(calls[2].rows, [['b']]);
  assert.deepEqual(sheets.getTrainQueue(), []);
});

test('serie video rimessa in coda dopo un errore di rete: una sola riga nel foglio', async () => {
  const sent = [];
  let fail = true;
  globalThis.fetch = async (_, o) => { if (fail) throw new Error('rete'); sent.push(...JSON.parse(o.body).rows || []); return { json: async () => ({ ok: true }) }; };
  const rec = { id: 'v1', exercise: 'Squat', sync: 'none' };
  sheets.enqueue({ ...rec });
  await assert.rejects(sheets.flush());
  sheets.enqueue({ ...rec, sync: 'queued' });
  fail = false;
  assert.deepEqual(await sheets.flush(), ['v1']);
  assert.equal(sent.length, 1);
  assert.deepEqual(sheets.getQueue(), []);
});

test('telefono nuovo: dieta e schede del foglio restano', () => {
  const rows = sheets.mergeDietRows([['Data', 'G', 'F', 'P'], ['2026-12-28', 'Lun', 'sera', '1/5']],
    [['2026-12-01', 'Mar', 'sera', '2026-05-03'], ['2026-12-28', 'vecchio', '', '']]);
  assert.deepEqual(rows.slice(1), [['2026-12-01', 'Mar', 'sera', '3/5'], ['2026-12-28', 'Lun', 'sera', '1/5']]);
  const p = sheets.mergeProgramRows([['Nuova', 'x']], [['Vecchia', 'y'], ['Nuova', 'z'], ['Cancellata', 'w']], new Set(['Nuova', 'Cancellata']));
  assert.deepEqual(p.slice(1), [['Vecchia', 'y'], ['Nuova', 'x']]);
});

test('obiettivo e serie di settimane: la settimana in corso non interrompe, cambio d\'ora compreso', () => {
  const week = (monday, n) => Array.from({ length: n }, (_, i) => { const d = new Date(`${monday}T12:00:00`); d.setDate(d.getDate() + i); return { startedAt: d.toISOString() }; });
  const past = [...week('2026-10-12', 3), ...week('2026-10-19', 4), ...week('2026-10-26', 3)]; // il 25/10 finisce l'ora legale
  const now = +new Date('2026-11-03T12:00:00');
  assert.equal(goals.weekStreak(past, now), 3);
  assert.equal(goals.weekStreak([...past, ...week('2026-11-02', 1)], now), 3);
  assert.equal(goals.weekStreak([...past, ...week('2026-11-02', 3)], now), 4);
  assert.equal(goals.weekDiff(goals.mondayOf(+new Date('2026-11-03T12:00')), goals.mondayOf(+new Date('2026-10-13T12:00'))), 3);
  assert.equal(new Date(goals.addWeeks(goals.mondayOf(+new Date('2026-10-20T12:00')), 1)).getHours(), 0);
});

test('serie per muscolo: principale 1, secondario 0,5, regole sul nome senza rete', () => {
  const table = JSON.parse(readFileSync(new URL('../muscles.json', import.meta.url)));
  const w = wo('m', '2026-12-28', 'Panca piana', 4);
  w.exercises[0].sets.push({ type: 'warmup', kg: 20, reps: 10, done: true });
  const { sets } = goals.muscleSets([w], 0, Infinity, (e) => goals.musclesFor(e.name, null, table));
  assert.deepEqual(Object.fromEntries(sets), { chest: 4, triceps: 2, shoulders: 2 });
  assert.deepEqual(goals.musclesFor('Close grip narrow bench press', null, table).primary, ['chest']);
  assert.deepEqual(goals.musclesFor('Leg curl', null, table).primary, ['hamstrings']);
  for (const [, p, s] of table.rules) for (const m of [...p, ...s]) assert.ok(table.body[m], m);
});

test('rinomina e unione: stesso esercizio in un allenamento diventa uno solo', () => {
  const w = wo('r', '2026-12-02', 'Panca');
  w.exercises.push({ name: 'Bench', sets: [{ type: 'normal', kg: 60, reps: 5, done: true }] });
  store.addWorkout(w);
  assert.ok(store.renameExercise('Bench', 'Panca', exKey));
  const ex = store.getWorkouts().find((x) => x.id === 'r').exercises;
  assert.equal(ex.length, 1);
  assert.deepEqual(ex[0].sets.map((s) => s.kg), [50, 60]);
});

test('backup completo senza segreti, ripristino per unione', () => {
  mem.set('fulcro.scriptKey', '"segreta"');
  mem.set('fulcro.geminiKey', '"AIza"');
  const text = backup.buildBackup();
  assert.ok(!text.includes('segreta') && !text.includes('AIza') && !text.includes('corrupt'));
  store.deleteWorkout('r');
  store.addWorkout(wo('nuovo', '2026-12-20'));
  const res = backup.restoreBackup(text);
  assert.equal(res.workouts, 1);
  assert.deepEqual(store.getWorkouts().map((x) => x.id).sort(), ['nuovo', 'r']);
  assert.throws(() => backup.restoreBackup('{"app":"fulcro-backup","v":2,"keys":{"fulcro.data":"{rotto"}}'), /danneggiato/);
  assert.throws(() => backup.restoreBackup('{"app":"altro"}'));
  // formato vecchio ancora accettato
  assert.equal(backup.restoreBackup(store.exportBackup()).workouts, 0);
});

test('Code.gs: chiave predefinita rifiutata, fogli consentiti, formule neutralizzate, niente doppioni', () => {
  const src = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
  const run = (code) => {
    const written = [], props = new Map();
    const sheet = { getLastRow: () => 1, getRange: () => ({ getValues: () => [['h']], setValues(v) { written.push(...v); return this; }, setFontWeight() {} }) };
    const ctx = {
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSpreadsheetTimeZone: () => 'x', getSheetByName: () => sheet, getName: () => 'n' }), flush() {} },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
      ContentService: { createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }), MimeType: {} },
    };
    vm.createContext(ctx);
    vm.runInContext(code, ctx);
    return { post: (body) => ctx.doPost({ postData: { contents: JSON.stringify(body) } }), written };
  };
  assert.match(run(src).post({ key: 'cambiami', op: 'ping' }).error, /predefinita/);
  const { post, written } = run(src.replace("const CHIAVE = 'cambiami';", "const CHIAVE = 'k';"));
  assert.equal(post({ key: 'k', op: 'ping' }).ok, true);
  assert.match(post({ key: 'k', op: 'overwrite', tab: 'Privato', rows: [] }).error, /non consentito/);
  const req = { key: 'k', op: 'append', tab: 'Serie_Dettaglio', rows: [['=1+1', -3, '+x', 'ok']], batch: 'b1' };
  assert.equal(post(req).n, 1);
  assert.equal(post(req).duplicate, true);
  assert.deepEqual(JSON.parse(JSON.stringify(written)), [["'=1+1", -3, "'+x", 'ok']]);
});

test('sw.js cancella solo le cache di Fulcro', async () => {
  const on = {}, deleted = [];
  vm.runInNewContext(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), {
    self: { addEventListener: (k, f) => { on[k] = f; }, clients: { claim() {} }, location: {} },
    caches: { keys: async () => ['fulcro-shell-v15', 'fulcro-runtime-v16', 'agenda-v3'], delete: async (k) => deleted.push(k) },
  });
  let p; on.activate({ waitUntil: (x) => { p = x; } }); await p;
  assert.deepEqual(deleted, ['fulcro-shell-v15']);
});

test('allenamento passato: data rispettata, serie senza rep scartate', async () => {
  const { buildWorkout } = await import('../editWorkout.js');
  const ex = [{ name: 'Squat', sets: [{ reps: 5, kg: null }, { reps: null, kg: 80 }] }];
  const w = buildWorkout({ id: 'p' }, { name: 'Gambe', date: '2026-12-10', time: '19:30', minutes: '50' }, ex);
  assert.equal(new Date(w.endedAt) - new Date(w.startedAt), 3000000);
  assert.equal(w.exercises[0].sets.length, 1);
  assert.equal(w.exercises[0].sets[0].kg, 0);
  assert.throws(() => buildWorkout({}, { date: '2099-01-01', time: '10:00' }, ex), /futuro/);
});
