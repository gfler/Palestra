// viewMaxes.js — massimali per esercizio: a mano, stimati dai registri (sempre dichiarati come stima),
// misurati con una seduta di test. Niente si aggiorna da solo.

import { h, toast, openSheet, askConfirm, fmtDay } from './dom.js';
import * as store from './store.js';
import { exKey, exerciseHistory, fmtKg, isWorking } from './training.js';
import { currentMax, estimateMax } from './meso.js';
import { startTest } from './viewTrain.js';
import { autoBackup } from './backup.js';

const today = () => new Date().toLocaleDateString('sv-SE');
const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) && x > 0 && x <= 2000 ? x : null; };
const SRC = { manual: 'inserito a mano', est: 'stima', test: 'test' };
const day = (d) => fmtDay(`${d}T12:00:00`);
const half = (v) => Math.round(v * 2) / 2;
const estText = (e) => `${fmtKg(e.weight)} kg × ${e.reps}${e.rir ? ` + ${e.rir} di riserva` : ''}, ${fmtDay(e.date)}`;
const recent = () => new Date(Date.now() - 90 * 86400000).toISOString();
const kgInput = (label, value = '') => h('input', { type: 'text', inputmode: 'decimal', value, placeholder: 'kg', 'aria-label': label, autocomplete: 'off' });

function exerciseNames() {
  const names = new Map();
  const prog = store.activeProgram();
  for (const d of prog ? prog.days : []) for (const e of d.exercises) names.set(exKey(e.name), e.name);
  for (const [k, v] of Object.entries(store.getMaxes())) if (!names.has(k) && v.list.length) names.set(k, v.name);
  return names;
}

export function openMaxes() {
  const names = exerciseNames();
  const inTest = new Set();
  const open = new Set();
  const list = h('div', { class: 'max-list' });

  function card(key, name) {
    const entry = store.getMaxes()[key];
    const cur = currentMax(entry);
    const est = estimateMax(exerciseHistory(store.getWorkouts(), key), recent());
    const kg = kgInput(`Massimale ${name}`);
    const date = h('input', { type: 'date', value: today(), max: today(), 'aria-label': `Data del massimale ${name}` });
    const pct = h('input', { type: 'text', inputmode: 'numeric', value: entry && entry.trainPct != null ? String(entry.trainPct) : '', placeholder: '100', 'aria-label': `Massimale di allenamento in percentuale ${name}`, autocomplete: 'off' });
    pct.addEventListener('change', () => { store.setTrainPct(key, name, num(pct.value)); draw(); });
    const add = (value, when, src) => { store.addMax(key, name, value, when, src); toast(`Massimale di ${name}: ${fmtKg(value)} kg`, 'ok'); autoBackup(); draw(); };

    const box = h('details', { class: 'max-item' },
      h('summary', {}, h('b', {}, name), h('span', {}, cur ? `${fmtKg(cur.kg)} kg` : '—'),
        h('small', {}, cur ? `${SRC[cur.src]} · ${day(cur.date)}${entry.trainPct != null ? ` · si usa il ${entry.trainPct}%` : ''}` : 'nessun massimale')),
      est ? h('div', { class: 'max-est' },
        h('p', {}, `Stima dagli allenamenti: ${fmtKg(est.kg)} kg`, h('small', {}, `da ${estText(est)} (formula di Epley, non è un test)`)),
        h('button', { class: 'chip-btn', type: 'button', onclick: () => add(half(est.kg), today(), 'est') }, 'Usa la stima'))
        : h('p', { class: 'hint' }, 'Nessuna stima: serve una serie recente con al massimo 10 ripetizioni, riserva compresa.'),
      h('div', { class: 'max-add' }, kg, date,
        h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { const v = num(kg.value); if (!v || !date.value) { kg.focus(); return; } add(v, date.value, 'manual'); } }, 'Salva')),
      h('label', { class: 'field' }, h('span', {}, 'Percentuale da usare (massimale di allenamento, facoltativa)'), pct),
      entry && entry.list.length ? h('ul', { class: 'max-hist' }, [...entry.list].sort((a, b) => b.date.localeCompare(a.date)).map((x) => h('li', {},
        h('span', {}, `${day(x.date)} · ${fmtKg(x.kg)} kg · ${SRC[x.src]}`),
        h('button', { class: 'link-btn danger', type: 'button', onclick: async () => {
          if (await askConfirm({ title: 'Eliminare il massimale?', text: `${name}: ${fmtKg(x.kg)} kg del ${day(x.date)}`, ok: 'Elimina', danger: true })) { store.removeMax(key, x.id); draw(); }
        } }, 'Elimina')))) : null,
      h('button', { class: `chip-btn${inTest.has(name) ? ' on' : ''}`, type: 'button', 'aria-pressed': String(inTest.has(name)), onclick: () => { if (inTest.has(name)) inTest.delete(name); else inTest.add(name); draw(); } }, inTest.has(name) ? 'Nel test massimali ✓' : 'Metti nel test massimali'));
    box.open = open.has(key);
    box.addEventListener('toggle', () => { if (box.open) open.add(key); else open.delete(key); });
    return box;
  }

  const go = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { if (startTest([...inTest])) sheet.el.close(); } });
  function draw() {
    list.replaceChildren(...[...names].map(([k, n]) => card(k, n)));
    if (!names.size) list.append(h('p', { class: 'muted' }, 'Aggiungi qui sotto il primo esercizio.'));
    go.textContent = `Avvia il test massimali (${inTest.size})`;
    go.disabled = !inTest.size;
  }
  const other = h('input', { type: 'text', class: 'pick-q', placeholder: 'Altro esercizio…', 'aria-label': 'Altro esercizio', autocomplete: 'off' });
  const addName = () => { const n = other.value.trim().slice(0, 80); if (!exKey(n)) { other.focus(); return; } if (!names.has(exKey(n))) names.set(exKey(n), n); open.add(exKey(n)); other.value = ''; draw(); };

  const sheet = openSheet({
    title: 'Massimali',
    wide: true,
    content: [list, h('div', { class: 'edit-add' }, other, h('button', { class: 'chip-btn', type: 'button', onclick: addName }, 'Aggiungi'))],
    foot: go,
  });
  draw();
}

/** Dopo un test o alla fine di un blocco: propone i nuovi massimali, l'utente sceglie. */
export function offerMaxes({ program, workout }) {
  const rows = [];
  const consider = (name, history, src) => {
    const e = estimateMax(history);
    if (e) rows.push({ key: exKey(name), name, e, src });
  };
  if (workout) {
    for (const ex of workout.exercises) consider(ex.name, [{ date: workout.startedAt, sets: ex.sets.filter(isWorking) }], 'test');
  } else {
    const block = store.getWorkouts().filter((w) => w.meso && w.meso.id === program.meso.id && w.startedAt >= (program.meso.since || ''));
    const names = new Map(program.days.flatMap((d) => d.exercises.filter((x) => x.plan).map((x) => [exKey(x.name), x.name])));
    for (const [key, name] of names) consider(name, exerciseHistory(block, key), 'est');
  }
  if (!rows.length) { toast('Non ci sono serie abbastanza pesanti (10 ripetizioni o meno) per proporre un massimale', 'info', 6000); return; }

  const items = rows.map((r) => {
    const cur = currentMax(store.getMaxes()[r.key]);
    const value = half(r.e.kg);
    const pick = h('input', { type: 'checkbox', checked: !cur || value > cur.kg, 'aria-label': `Aggiorna ${r.name}` });
    const kg = kgInput(`Nuovo massimale ${r.name}`, fmtKg(value));
    return { ...r, pick, kg, el: h('div', { class: 'max-offer' }, pick,
      h('span', {}, h('b', {}, r.name), h('small', {}, `${cur ? `ora ${fmtKg(cur.kg)} kg` : 'ora nessuno'} · ${r.src === 'test' ? 'dal test' : 'stima'}: ${estText(r.e)}`)), kg) };
  });
  const sheet = openSheet({
    title: 'Aggiornare i massimali?',
    content: [h('p', { class: 'muted' }, 'Scegli tu quali salvare: puoi correggere i numeri. Senza conferma non cambia niente.'), ...items.map((x) => x.el)],
    foot: [h('button', { class: 'btn btn-primary max-save', type: 'button', onclick: () => {
      let n = 0;
      for (const x of items) { const v = num(x.kg.value); if (x.pick.checked && v) { store.addMax(x.key, x.name, v, today(), x.src); n++; } }
      sheet.el.close();
      toast(n ? `${n} ${n === 1 ? 'massimale salvato' : 'massimali salvati'}` : 'Nessun massimale cambiato', 'ok');
      if (n) autoBackup();
    } }, 'Salva i selezionati'), h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => sheet.el.close() }, 'Non ora')],
  });
}
