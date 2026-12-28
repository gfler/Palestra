import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};

globalThis.document = { addEventListener() {} };
globalThis.window = { matchMedia: () => ({ matches: false }), dispatchEvent() {} };

const M = await import('../meso.js');
const T = await import('../training.js');
const store = await import('../store.js');
const sheets = await import('../sheetsSync.js');

test('testo di una settimana: andata e ritorno', () => {
  for (const s of ['4×6 @75%', '5×5 @80kg + 1×AMRAP @70%', '3×5+ @82,5% rec 3\'', '3×8-10 @RIR2 rec 2\'30"', '4×6 @RPE8 (fermo 2 s)']) {
    const w = M.parseWeek(s);
    assert.ok(w, s);
    assert.equal(M.formatWeek(w.groups), s);
  }
  assert.equal(M.parseWeek('scarico 2x5 @60%').deload, true);
  assert.equal(M.parseWeek('4x6 @banana'), null);
  assert.equal(M.parseWeek('4x6 @300%'), null);
});

test('incolla: una voce per settimana; le righe semplici restano come prima', () => {
  const out = T.parseProgramText('Giorno A\nPanca 4x6 @75%; 5x5 @80%; scarico 3x5 @60%\nLat machine 3 × 8-12 1-2 2\'');
  const [a, b] = out.days[0].exercises;
  assert.equal(a.name, 'Panca');
  assert.equal(a.plan.length, 3);
  assert.equal(a.sets, 4);
  assert.deepEqual(out.deload, [3]);
  assert.equal(out.weeks, 3);
  assert.equal(b.plan, undefined);
  assert.equal(b.restSec, 120);
  assert.equal(b.rir, '1-2');
});

test('massimali: stima solo fino a 10 rep con la riserva; kg arrotondati al disco', () => {
  const s = (kg, reps, rir = null) => ({ type: 'normal', done: true, kg, reps, rir });
  assert.equal(M.estimateFromSet(s(100, 1)), 100);
  assert.equal(M.estimateFromSet(s(90, 8, 2)), 90 * (1 + 10 / 30));
  assert.equal(M.estimateFromSet(s(60, 9, 2)), null);
  assert.equal(M.estimateFromSet({ ...s(100, 3), type: 'warmup' }), null);
  assert.equal(M.loadFor({ mode: 'pct', val: 75 }, 102.5, 90, 2.5), 70);
  assert.equal(M.loadFor({ mode: 'pct', val: 75 }, null, null, 2.5), null);
  assert.equal(M.currentMax({ list: [{ kg: 90, date: '2026-12-01' }, { kg: 95, date: '2026-12-20' }, { kg: 80, date: '2026-11-01' }] }).kg, 95);
});

const prog = () => ({
  id: 'p', name: 'Forza', createdAt: '2026-12-01T10:00:00.000Z', meso: { id: 'b', weeks: 3, from: 1, since: '', deload: [3] },
  days: ['a', 'c'].map((id) => ({ id, name: id, exercises: [{ id: `e${id}`, name: 'Panca', sets: 4, repMin: 6, repMax: 6, plan: [M.parseWeek('4x6 @75%').groups, M.parseWeek('5x5 @80%').groups] }] })),
});
const done = (dayId, week, startedAt = '2026-12-10T10:00:00.000Z') => ({ dayId, startedAt, meso: { id: 'b', week } });

test('la settimana avanza solo quando le sue sedute sono fatte', () => {
  const p = prog();
  assert.equal(M.mesoState(p, []).week, 1);
  assert.equal(M.mesoState(p, [done('a', 1)]).week, 1);
  assert.equal(M.mesoState(p, [done('a', 1), done('c', 1)]).week, 2);
  const all = [1, 2, 3].flatMap((w) => [done('a', w), done('c', w)]);
  assert.equal(M.mesoState(p, all).complete, true);
  p.meso.from = 2; p.meso.since = '2026-12-20T00:00:00.000Z'; // scelta a mano: le sedute di prima non contano
  assert.deepEqual([M.mesoState(p, all).week, M.mesoState(p, all).complete], [2, false]);
  assert.equal(M.weekGroups(p.days[0].exercises[0], 3)[0].n, 5); // oltre l'ultima scritta si ripete
});

test('generatori: tante settimane quante richieste, scarico ogni quarta', () => {
  const base = { sets: 4, reps: 6, repMax: 8, mode: 'pct', load: 70, step: 2.5 };
  for (const k of ['linear', 'wave', 'double', 'deload']) assert.equal(M.generate(k, 8, base).plan.length, 8, k);
  assert.equal(M.generate('linear', 4, base).plan[3][0].val, 77.5);
  const d = M.generate('deload', 8, base);
  assert.deepEqual(d.deload, [4, 8]);
  assert.equal(d.plan[3][0].n, 2);
  assert.equal(d.plan[4][0].val, 77.5);
  assert.deepEqual(M.generate('double', 4, base).plan.map((w) => w[0].lo), [6, 7, 8, 6]);
});

test('salvataggio: schede di sempre invariate, mesociclo e massimali conservati', () => {
  const old = { v: 1, programs: [{ id: 'x', name: 'S', createdAt: 't', days: [{ id: 'd', name: 'A', exercises: [{ id: 'e', name: 'Panca', sets: 3 }] }] }], workouts: [], links: {}, prefs: { inc: 2.5 } };
  const a = store.sanitize(old);
  assert.ok(!('meso' in a.programs[0]) && !('plan' in a.programs[0].days[0].exercises[0]) && !('maxes' in a));
  const b = store.sanitize(JSON.parse(JSON.stringify(store.sanitize({ ...old, programs: [prog()], maxes: { panca: { name: 'Panca', trainPct: 90, list: [{ id: '1', kg: 100, date: '2026-12-01', src: 'test' }] } } }))));
  assert.equal(b.programs[0].meso.weeks, 3);
  assert.equal(b.programs[0].days[0].exercises[0].plan[1][0].val, 80);
  assert.equal(b.maxes.panca.list[0].kg, 100);
  const w = store.cleanWorkout({ endedAt: 'x', test: true, meso: { id: 'b', week: 2, weeks: 3 }, exercises: [{ name: 'Panca', scheme: 's', sets: [{ kg: 70, reps: 6, amrap: true, pct: 75, rest: 180 }] }] });
  assert.equal(w.meso.week, 2);
  assert.equal(w.test, true);
  assert.deepEqual([w.exercises[0].scheme, w.exercises[0].sets[0].amrap, w.exercises[0].sets[0].pct, w.exercises[0].sets[0].rest], ['s', true, 75, 180]);
});

test('backup: i massimali si uniscono senza cancellare', () => {
  store.addMax('panca', 'Panca', 100, '2026-12-01');
  const other = { app: 'fulcro-allenamento', data: { programs: [], workouts: [], maxes: { panca: { name: 'Panca', list: [{ id: 'z', kg: 105, date: '2026-12-20', src: 'test' }] }, squat: { name: 'Squat', list: [{ id: 'q', kg: 140, date: '2026-12-02' }] } } } };
  store.importBackup(JSON.stringify(other));
  store.importBackup(JSON.stringify(other));
  assert.equal(store.getMaxes().panca.list.length, 2);
  assert.equal(store.getMaxes().squat.list[0].kg, 140);
});

test('rinominare un esercizio porta con sé i massimali', () => {
  store.saveProgram(prog());
  assert.ok(store.renameExercise('Panca', 'Panca piana', T.exKey));
  assert.equal(store.getMaxes()['panca piana'].list.length, 2);
  assert.equal(store.getMaxes().panca, undefined);
});

test('foglio Schede: colonna in più solo con un mesociclo', () => {
  const plain = store.sanitize({ programs: [{ name: 'S', days: [{ name: 'A', exercises: [{ name: 'Panca' }] }] }], workouts: [] }).programs;
  assert.equal(sheets.programRows(plain)[0].length, 12);
  assert.equal(sheets.mergeProgramRows(sheets.programRows(plain), [], new Set())[0].length, 12);
  const rows = sheets.programRows([store.sanitize({ programs: [prog()], workouts: [] }).programs[0], ...plain]);
  assert.equal(rows[0][12], 'S1: 4×6 @75%; S2: 5×5 @80%');
  assert.equal(rows.at(-1).length, 13);
  assert.equal(sheets.mergeProgramRows(rows, [], new Set())[0][12], 'Progressione');
});
