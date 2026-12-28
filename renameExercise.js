// renameExercise.js — rinomina un esercizio o ne unisce due, portandosi dietro tutto lo storico.

import { h, toast, openSheet, askConfirm } from './dom.js';
import * as store from './store.js';
import * as idb from './idb.js';
import { exKey } from './training.js';
import { autoBackup } from './backup.js';

const json = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

/** Allinea anche storico video, registro di oggi, calibrazioni e tracce. */
async function renameExtras(from, to) {
  const a = exKey(from), b = exKey(to);
  const hst = json('fulcro.history');
  if (Array.isArray(hst)) { hst.forEach((x) => { if (exKey(x.exercise) === a) x.exercise = to; }); localStorage.setItem('fulcro.history', JSON.stringify(hst)); }
  const s = json('fulcro.session');
  if (s && Array.isArray(s.items)) { s.items.forEach((x) => { if (exKey(x.exercise) === a) x.exercise = to; }); localStorage.setItem('fulcro.session', JSON.stringify(s)); }
  const m = json('fulcro.profMap');
  if (m && a !== b && m[a]) { if (!m[b]) m[b] = m[a]; delete m[a]; localStorage.setItem('fulcro.profMap', JSON.stringify(m)); }
  try {
    for (const t of await idb.all('traces')) if (t.key === a) await idb.put('traces', { ...t, key: b, name: to });
  } catch { /* le tracce servono solo al confronto video */ }
}

export function openRename(from, onDone) {
  const names = new Map();
  for (const w of store.getWorkouts()) for (const e of w.exercises) names.set(exKey(e.name), e.name);
  for (const p of store.getPrograms()) for (const d of p.days) for (const e of d.exercises) if (!names.has(exKey(e.name))) names.set(exKey(e.name), e.name);
  const input = h('input', { type: 'text', class: 'pick-q', value: from, maxlength: '80', list: 'fulcroRename', 'aria-label': 'Nuovo nome', autocomplete: 'off' });
  const apply = async () => {
    let to = input.value.trim();
    if (!exKey(to) || to === from) { input.focus(); return; }
    const other = exKey(to) !== exKey(from) ? names.get(exKey(to)) : null;
    if (other) {
      to = other;
      if (!(await askConfirm({ title: 'Unire i due esercizi?', text: `«${from}» e «${other}» diventeranno un solo esercizio con il nome «${other}». Gli storici si sommano; non si può separare di nuovo.`, ok: 'Unisci' }))) return;
    }
    await autoBackup(); // nell'APK resta una copia di com'era prima
    if (!store.renameExercise(from, to, exKey)) { toast('Non riesco a salvare', 'error'); return; }
    await renameExtras(from, to);
    sheet.el.close();
    toast(other ? 'Esercizi uniti' : 'Esercizio rinominato', 'ok');
    if (onDone) onDone(to);
  };
  const sheet = openSheet({
    title: 'Rinomina o unisci',
    content: [h('p', { class: 'muted' }, `Scrivi il nuovo nome di «${from}», oppure scegli un esercizio che hai già per unirli. Le righe già sul foglio Google non cambiano.`), input,
      h('datalist', { id: 'fulcroRename' }, [...names.values()].filter((n) => n !== from).sort().map((n) => h('option', { value: n })))],
    foot: h('button', { class: 'btn btn-primary', type: 'button', onclick: apply }, 'Salva'),
  });
}
