// viewMuscles.js — serie settimanali per muscolo (principale 1, secondario 0,5) con la figura davanti e dietro.

import { h, icon, fmtDay, fmtNum } from './dom.js';
import { createBodyHighlighter } from './bodyHighlighter.js';
import { loadDb, getDb, resolve } from './exdb.js';
import { muscleIt } from './training.js';
import { hBars } from './charts.js';
import { mondayOf, addWeeks, muscleSets, musclesFor } from './goals.js';

// sotto 5 serie, da 5 a 9, da 10 in su
const COLORS = ['#6E5226', '#B98434', '#FFB547'];
const level = (v) => (v >= 10 ? 3 : v >= 5 ? 2 : 1);

let table = null;
let offset = 0;

async function loadTable() {
  if (!table) { const r = await fetch('muscles.json'); table = await r.json(); }
  return table;
}

function figure(type, label, values) {
  const host = h('div', { class: 'body-fig' });
  const data = [];
  for (const [muscle, v] of values) data.push({ name: muscle, muscles: [muscle], frequency: level(v) });
  createBodyHighlighter({ container: host, type, data, bodyColor: '#34382F', highlightedColors: COLORS, style: { width: '100%' } });
  return h('figure', {}, host, h('figcaption', {}, label));
}

export function muscleCard(workouts) {
  const body = h('div', { class: 'muscle-body' });
  const paint = () => {
    const from = addWeeks(mondayOf(), offset), to = addWeeks(from, 1);
    const { sets, total, known } = muscleSets(workouts, from, to, (e) => {
      return musclesFor(e.name, getDb() ? resolve(e.name, e.dbId).ex : null, table);
    });
    const mapped = new Map();
    for (const [m, v] of sets) for (const b of (table && table.body[m]) || []) mapped.set(b, Math.max(mapped.get(b) || 0, v));
    const items = [...sets.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => ({ label: muscleIt(m), v }));
    const title = offset === 0 ? 'Questa settimana' : offset === -1 ? 'Settimana scorsa' : `Settimana dal ${fmtDay(from)}`;
    body.replaceChildren(...[
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Settimana precedente', onclick: () => { offset--; paint(); } }, icon('up', 20)),
        h('b', {}, title),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Settimana successiva', disabled: offset >= 0, onclick: () => { offset++; paint(); } }, icon('down', 20))),
      h('div', { class: 'body-map' }, figure('anterior', 'Davanti', mapped), figure('posterior', 'Dietro', mapped)),
      h('div', { class: 'body-legend' }, ['1–4', '5–9', '10+'].map((t, i) => h('span', {}, h('i', { style: `background:${COLORS[i]}` }), `${t} serie`))),
      items.length ? hBars(items, { unit: '' }) : h('p', { class: 'muted' }, total ? 'Nessun esercizio riconosciuto in questa settimana.' : 'Nessuna serie in questa settimana.'),
      total ? h('p', { class: 'hint' }, `Riconosciuti ${known} esercizi su ${total}. Il muscolo principale conta 1 serie, quelli di supporto ${fmtNum(0.5, 1)}. Le serie di riscaldamento non contano.`) : null,
    ].filter(Boolean));
  };
  const card = h('section', { class: 'card' }, h('h2', {}, 'Serie per muscolo'), body);
  loadTable().catch(() => {}).then(() => {
    paint();
    if (!getDb()) loadDb().then(paint).catch(() => {}); // senza rete restano le regole sul nome
  });
  return card;
}
