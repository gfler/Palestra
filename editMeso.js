// editMeso.js — le settimane di un esercizio: una riga di testo per settimana, con generatori per riempirle.

import { h, toast, openSheet } from './dom.js';
import * as store from './store.js';
import { exKey, fmtKg } from './training.js';
import { parseWeek, formatWeek, generate, loadFor, currentMax } from './meso.js';

const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : null; };
const KINDS = [['linear', 'Lineare (carico che sale)'], ['wave', 'A onde (3 settimane)'], ['double', 'Doppia progressione'], ['deload', '3 settimane + 1 di scarico']];
const MODES = [['pct', '% del massimale'], ['kg', 'kg'], ['rir', 'RIR']];

/** Modifica `ex.plan` (dentro il programma `P` aperto nell'editor). */
export function openProgression(P, ex, onDone) {
  const weeks = P.meso.weeks;
  const deload = new Set(P.meso.deload);
  const entry = store.getMaxes()[exKey(ex.name)];
  const max = currentMax(entry);

  const rows = Array.from({ length: weeks }, (_, i) => {
    const groups = ex.plan ? ex.plan[Math.min(i, ex.plan.length - 1)] || [] : [];
    const input = h('input', { type: 'text', value: formatWeek(groups), placeholder: '4x6 @75%', 'aria-label': `Settimana ${i + 1}`, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const preview = h('small', {});
    const show = () => {
      const w = parseWeek(input.value);
      input.classList.toggle('bad', !w);
      if (!w) { preview.textContent = 'Non capisco: prova «4x6 @75%», «5x5 @80kg + 1xAMRAP @70%», «3x8 RIR2 rec 2\'».'; return; }
      const kg = w.groups.map((g) => loadFor(g, max && max.kg, entry && entry.trainPct, store.getInc()));
      preview.textContent = !w.groups.length ? 'Serie e rep di base dell\'esercizio'
        : w.groups.some((g) => g.mode === 'pct') && !max ? 'Senza massimale non calcolo i kg'
          : kg.some((x) => x != null) ? kg.map((x) => (x == null ? '—' : `${fmtKg(x)} kg`)).join(' + ') : '';
    };
    input.addEventListener('input', show);
    show();
    const tag = h('span', {}, `Sett. ${i + 1}${deload.has(i + 1) ? ' · scarico' : ''}`);
    return { input, show, tag, el: h('label', { class: 'week-row' }, tag, input, preview) };
  });

  const field = (label, el) => h('label', { class: 'field' }, h('span', {}, label), el);
  const numIn = (value, label) => h('input', { type: 'text', inputmode: 'decimal', value: String(value).replace('.', ','), 'aria-label': label, autocomplete: 'off' });
  const kind = h('select', { 'aria-label': 'Tipo di progressione' }, KINDS.map(([v, t]) => h('option', { value: v }, t)));
  const mode = h('select', { 'aria-label': 'Come si indica il carico' }, MODES.map(([v, t]) => h('option', { value: v }, t)));
  const sets = numIn(ex.sets, 'Serie di partenza'), reps = numIn(ex.repMin, 'Ripetizioni di partenza'), repMax = numIn(ex.repMax, 'Ripetizioni massime');
  const load = numIn(70, 'Carico di partenza'), step = numIn(2.5, 'Aumento a settimana');
  mode.addEventListener('change', () => { load.value = mode.value === 'kg' ? String(ex.refKg ?? 40).replace('.', ',') : mode.value === 'rir' ? '2' : '70'; });
  const fill = () => {
    const out = generate(kind.value, weeks, {
      sets: Math.min(20, Math.max(1, Math.round(num(sets.value) || 3))), reps: Math.max(1, Math.round(num(reps.value) || 8)), repMax: Math.max(1, Math.round(num(repMax.value) || 8)),
      mode: mode.value, load: mode.value === 'rir' ? String(Math.round(num(load.value) ?? 2)) : num(load.value), step: num(step.value) ?? 0,
    });
    out.plan.forEach((g, i) => { rows[i].input.value = formatWeek(g); rows[i].show(); });
    if (kind.value === 'deload') { deload.clear(); out.deload.forEach((w) => deload.add(w)); rows.forEach((r, i) => { r.tag.textContent = `Sett. ${i + 1}${deload.has(i + 1) ? ' · scarico' : ''}`; }); }
    toast('Settimane riempite: correggi quello che vuoi', 'ok');
  };

  const save = () => {
    const parsed = rows.map((r) => parseWeek(r.input.value));
    const bad = parsed.findIndex((w) => !w);
    if (bad >= 0) { rows[bad].input.focus(); toast(`Controlla la settimana ${bad + 1}`, 'error'); return; }
    if (parsed.some((w) => w.groups.length)) ex.plan = parsed.map((w) => w.groups); else delete ex.plan;
    parsed.forEach((w, i) => { if (w.deload) deload.add(i + 1); });
    P.meso.deload = [...deload].sort((a, b) => a - b);
    sheet.el.close();
    onDone();
  };

  const sheet = openSheet({
    title: `Settimane · ${ex.name || 'esercizio'}`,
    wide: true,
    content: [
      h('p', { class: 'muted small' }, max ? `Massimale: ${fmtKg(max.kg)} kg${entry.trainPct != null ? ` (si usa il ${entry.trainPct}%)` : ''}. I kg sono arrotondati a ${fmtKg(store.getInc())} kg.` : 'Nessun massimale salvato per questo esercizio: lo aggiungi da Schede, «Massimali».'),
      h('details', { class: 'gen-box' }, h('summary', {}, 'Riempi le settimane in automatico'),
        h('div', { class: 'fields' }, h('label', { class: 'field field-wide' }, h('span', {}, 'Progressione'), kind), field('Carico in', mode), field('Serie', sets), field('Rep', reps), field('Rep max (doppia)', repMax), field('Carico iniziale', load), field('Aumento', step)),
        h('button', { class: 'btn btn-ghost gen-go', type: 'button', onclick: fill }, 'Riempi')),
      ...rows.map((r) => r.el),
      h('p', { class: 'hint' }, 'Una riga per settimana. Più gruppi con « + ». «+» dopo le rep = AMRAP. Riga vuota = serie e rep di base.')],
    foot: h('button', { class: 'btn btn-primary meso-ok', type: 'button', onclick: save }, 'Fatto'),
  });
}
