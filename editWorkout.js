// editWorkout.js — correggere un allenamento passato o aggiungerne uno dimenticato.

import { h, icon, toast, openSheet, askConfirm, uid } from './dom.js';
import * as store from './store.js';
import * as sheets from './sheetsSync.js';
import { exKey, exerciseHistory, fmtKg } from './training.js';
import { rowsFor } from './viewTrain.js';
import { autoBackup } from './backup.js';
import { mesoState } from './meso.js';

const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) && x >= 0 ? x : null; };
const pad = (n) => String(n).padStart(2, '0');
const dateOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const emptySet = (prev) => ({ type: 'normal', kg: prev ? prev.kg : null, reps: prev ? prev.reps : null, rir: null, done: true, ts: null });
function newExercise(name, sets = 3, restSec = 120, target = null) {
  const last = exerciseHistory(store.getWorkouts(), exKey(name)).at(-1);
  return {
    name, dbId: null, restSec, note: '', target: target || { sets, repMin: 8, repMax: 12, rir: '' },
    sets: Array.from({ length: sets }, (_, i) => ({ ...emptySet(), kg: last ? (last.sets[i] || last.sets.at(-1)).kg : null })),
  };
}

/** Dai campi dell'editor all'allenamento da salvare. Lancia un Error con un messaggio in italiano. */
export function buildWorkout(base, { name, date, time, minutes }, exercises, now = Date.now()) {
  const start = new Date(`${date}T${time || '18:00'}`);
  if (!date || Number.isNaN(+start)) throw new Error('Scegli la data');
  if (start.getTime() > now) throw new Error('La data è nel futuro');
  const same = base.startedAt && dateOf(new Date(base.startedAt)) === date && timeOf(new Date(base.startedAt)) === time;
  const startedAt = same ? base.startedAt : start.toISOString();
  const oldMin = base.endedAt && base.startedAt ? Math.round((new Date(base.endedAt) - new Date(base.startedAt)) / 60000) : null;
  const mins = num(minutes) ?? 60;
  const endedAt = same && oldMin === mins ? base.endedAt : new Date(new Date(startedAt).getTime() + mins * 60000).toISOString();
  const done = exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.reps > 0).map((s) => ({ ...s, kg: s.kg ?? 0, done: true, ts: same && s.ts ? s.ts : startedAt })) })).filter((e) => e.sets.length);
  if (!done.length) throw new Error('Serve almeno una serie con le ripetizioni');
  const w = { ...base, dayName: String(name || '').trim() || 'Allenamento', startedAt, endedAt, exercises: done };
  delete w.rest;
  return w;
}

export function openEditWorkout(original) {
  const isNew = !original;
  const prog = store.activeProgram();
  const base = original ? JSON.parse(JSON.stringify(original)) : { id: uid(), programId: null, programName: '', dayId: null, dayName: '', startedAt: '', endedAt: null, note: '', exercises: [], prep: { warm: [], cool: [] } };
  let exercises = base.exercises;
  const start = original ? new Date(original.startedAt) : (() => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(18, 0, 0, 0); return d; })();

  const field = (label, attrs) => { const input = h('input', attrs); return { input, el: h('label', { class: 'field' }, h('span', {}, label), input) }; };
  const name = field('Nome', { type: 'text', value: base.dayName, placeholder: 'Allenamento', maxlength: '60' });
  const date = field('Data', { type: 'date', value: dateOf(start), max: dateOf(new Date()) });
  const time = field('Ora', { type: 'time', value: timeOf(start) });
  const mins = field('Durata (min)', { type: 'number', inputmode: 'numeric', min: '1', max: '600', value: original && original.endedAt ? String(Math.round((new Date(original.endedAt) - new Date(original.startedAt)) / 60000)) : '60' });

  const list = h('div', { class: 'edit-list' });
  const draw = () => list.replaceChildren(...exercises.map((ex, ei) => h('div', { class: 'edit-ex' },
    h('div', { class: 'edit-head' }, h('b', {}, ex.name),
      h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
        if (await askConfirm({ title: 'Togliere l\'esercizio?', text: `${ex.name} e le sue serie escono da questo allenamento.`, ok: 'Togli', danger: true })) { exercises.splice(ei, 1); draw(); }
      } }, 'Togli')),
    h('div', { class: 'edit-row edit-th' }, h('span', {}, '#'), h('span', {}, 'kg'), h('span', {}, 'Rep'), h('span', {}, 'RIR'), h('span', {})),
    ...ex.sets.map((s, si) => {
      const inp = (key, mode, label) => { const e = h('input', { class: 'in', type: 'text', inputmode: mode, value: s[key] ?? '', 'aria-label': `${label} serie ${si + 1} ${ex.name}`, autocomplete: 'off' }); e.addEventListener('input', () => { s[key] = num(e.value); }); return e; };
      return h('div', { class: 'edit-row' }, h('span', { class: 'muted' }, s.type === 'warmup' ? 'A' : String(si + 1)), inp('kg', 'decimal', 'Kg'), inp('reps', 'numeric', 'Rep'), inp('rir', 'numeric', 'RIR'),
        h('button', { class: 'edit-x', type: 'button', 'aria-label': `Elimina serie ${si + 1}`, onclick: async () => {
          if (s.reps > 0 && !(await askConfirm({ title: 'Eliminare la serie?', text: `${ex.name}: ${fmtKg(s.kg)} kg × ${s.reps}`, ok: 'Elimina', danger: true }))) return;
          ex.sets.splice(ex.sets.indexOf(s), 1); draw();
        } }, icon('close', 16)));
    }),
    h('button', { class: 'chip-btn', type: 'button', onclick: () => { ex.sets.push(emptySet(ex.sets.at(-1))); draw(); } }, icon('plus', 16), ' Serie'))));
  draw();

  const addName = h('input', { type: 'text', class: 'pick-q', placeholder: 'Aggiungi esercizio…', 'aria-label': 'Aggiungi esercizio', list: 'fulcroExNames', autocomplete: 'off' });
  const known = [...new Set([...store.getWorkouts().flatMap((w) => w.exercises.map((e) => e.name)), ...store.getPrograms().flatMap((p) => p.days.flatMap((d) => d.exercises.map((e) => e.name)))])].sort();
  const add = () => { const n = addName.value.trim().slice(0, 80); if (!n) { addName.focus(); return; } exercises.push(newExercise(n)); addName.value = ''; draw(); };

  let fromDay = null;
  if (isNew && prog && prog.days.length) {
    fromDay = h('label', { class: 'field field-wide' }, h('span', {}, 'Parti da un giorno della scheda'),
      h('select', { class: 'in-wide', onchange: (ev) => {
        const d = prog.days.find((x) => x.id === ev.target.value);
        const meso = d ? mesoState(prog, store.getWorkouts()) : null; // conta per la settimana in corso
        if (meso) base.meso = { id: prog.meso.id, week: meso.week, weeks: meso.weeks, deload: meso.deload }; else delete base.meso;
        base.programId = d ? prog.id : null; base.programName = d ? prog.name : ''; base.dayId = d ? d.id : null;
        exercises = d ? d.exercises.map((e) => ({ ...newExercise(e.name, e.sets, e.restSec, { sets: e.sets, repMin: e.repMin, repMax: e.repMax, rir: e.rir }), dbId: e.dbId })) : [];
        name.input.value = d ? d.name : '';
        draw();
      } }, h('option', { value: '' }, 'Nessuno (libero)'), prog.days.map((d) => h('option', { value: d.id }, d.name))));
  }

  const save = () => {
    let w;
    try { w = buildWorkout(base, { name: name.input.value, date: date.input.value, time: time.input.value, minutes: mins.input.value }, exercises); } catch (e) { toast(e.message, 'error'); return; }
    const saved = isNew ? store.addWorkout(w) : store.replaceWorkout(base.id, w);
    if (!saved) { toast('Salvataggio non riuscito: memoria piena?', 'error', 6000); return; }
    sheet.el.close();
    let msg = isNew ? 'Allenamento aggiunto' : 'Allenamento aggiornato';
    if (sheets.isConfigured()) {
      if (isNew) { sheets.enqueueWorkout(saved.id, rowsFor(saved)); sheets.flushTraining({ interactive: true }).catch((e) => console.warn('In coda', e)); }
      else if (!sheets.updateQueuedWorkout(saved.id, rowsFor(saved))) msg += '. Le righe già inviate al foglio non cambiano';
    }
    toast(msg, 'ok', 5000);
    autoBackup();
  };

  const sheet = openSheet({
    title: isNew ? 'Allenamento passato' : 'Modifica allenamento',
    wide: true,
    content: [h('div', { class: 'fields' }, name.el, date.el, time.el, mins.el, fromDay), list,
      h('div', { class: 'edit-add' }, addName, h('button', { class: 'chip-btn', type: 'button', onclick: add }, 'Aggiungi')),
      h('datalist', { id: 'fulcroExNames' }, known.map((n) => h('option', { value: n })))],
    foot: h('button', { class: 'btn btn-primary edit-save', type: 'button', onclick: save }, 'Salva'),
  });
}
