// Schede «Oggi» e «Settimana», con abitudini e periodi.
import { S, save, state, today, shift, monday, at, long, daysTo, yearOf, rec, level, energyOf, done, dayHabits, plan, ratio, count, weekTargets, weekDays, habit, activeHabits, addHabit, syncCurrentWeeks, periodsOn, isPaused, progress, atRisk, nextExam, pace, needsExternalCopy, gymDays, uid, isDate, readKey } from './data.js';
import { $, h, card, bar, link, field, check, ctx, toast, party, sheet, removeWithUndo, reduced } from './ui.js';
import { saveFile, haptic } from './native.js';
import { eventsOn, calendarLink } from './views-cal.js';
import { outcomeCard } from './views-study.js';
import { exportBackup } from './settings.js';

const dayPicker = (step) => h('div', { className: 'days' },
  h('button', { ariaLabel: 'Indietro', 'data-k': 'prev', onclick: () => { ctx.day = shift(ctx.day, -step); ctx.render(); } }, '‹'),
  h('div', { className: 'daylabel' }, step === 1 ? long(ctx.day) : `Settimana dal ${at(monday(ctx.day)).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })}`, h('small', {}, ctx.day.slice(0, 4))),
  h('button', { ariaLabel: 'Avanti', 'data-k': 'next', onclick: () => { ctx.day = shift(ctx.day, step); ctx.render(); } }, '›'));

// «+ metri» che sale dal tocco: si vede che la spunta porta in alto.
function climbed(x, y, metres) {
  if (metres < 1 || reduced()) return;
  const e = h('div', { className: 'plus', style: `left:${x}px;top:${y}px` }, `+${metres} m`);
  document.body.append(e); setTimeout(() => e.remove(), 1000);
}
let just = '';
function toggle(x, ev) {
  const day = ctx.day, id = x.id, px = ev.clientX, py = ev.clientY, year = yearOf(day);
  if (id === 'gym' && gymDays.has(day)) return toast('Spuntata da Fulcro');
  const d = (S.days[day] ||= {}); d.done ||= {};
  const before = ratio(day), from = Math.round(progress(year) * 4810);
  d.done[id] = !d.done[id]; just = id; save(); ctx.render(); just = '';
  haptic('light');
  const gained = Math.round(progress(year) * 4810) - from;
  climbed(px, py, gained);
  const target = weekTargets(day)[id]?.t, wk = `${monday(day)}-${id}`;
  if (d.done[id] && target && count(day, id) >= target && !S.won[wk]) { S.won[wk] = 1; save(); party(`Traguardo della settimana: ${x.name}!`); }
  else if (before < 1 && ratio(day) >= 1) party('Piano di oggi completato!');
  else if (d.done[id]) toast(gained > 0 ? 'Un passo più in alto' : 'Segnato');
}

function alerts() {
  const day = ctx.day, now = day === today(), ex = nextExam();
  const late = S.contacts.filter((c) => c.state !== 'Chiuso' && (c.next ? c.next <= today() : c.state === 'Scritto' && c.date && daysTo(c.date) <= -14));
  const periods = periodsOn(day);
  const items = [
    state.corrupt ? h('div', { className: 'warn' }, h('p', {}, state.locked ? 'I dati salvati sono illeggibili e non vengono toccati: le modifiche di ora non saranno salvate.' : 'I dati salvati erano illeggibili: sono stati messi da parte, non cancellati. Puoi ripristinare una copia dalle impostazioni.'),
      h('button', { onclick: () => saveFile(`agenda-illeggibile-${today()}.txt`, readKey(state.corrupt) || '', 'text/plain').catch(() => {}) }, 'Salva il file illeggibile')) : null,
    periods.length ? h('p', { className: 'period-tag' }, `Periodo: ${periods.map((p) => p.name || 'senza nome').join(', ')}`) : null,
    ex ? h('p', { className: 'focus' }, h('b', {}, daysTo(ex.date) ? `${ex.name || 'Esame'} tra ${daysTo(ex.date)} ${daysTo(ex.date) === 1 ? 'giorno' : 'giorni'}` : `${ex.name || 'Esame'}: è oggi`), pace(ex) ? h('span', {}, `Oggi ${level(energyOf(day))[0] === 'low' ? Math.ceil(pace(ex) / 2) : pace(ex)} pagine`) : null) : null,
    ...(now ? atRisk() : []).map((w) => h('p', {}, w)),
    ...late.map((c) => h('p', {}, c.next ? `${c.name}: è il momento di risentirlo.` : `${c.name}: nessuna risposta da ${-daysTo(c.date)} giorni, scrivi un promemoria.`)),
    needsExternalCopy() ? h('div', { className: 'warn' }, h('p', {}, 'Da più di 30 giorni non salvi una copia fuori dall’app.'), h('button', { onclick: exportBackup }, 'Salva una copia')) : null,
  ].filter(Boolean);
  return items.length ? card(items) : null;
}

export function viewOggi() {
  const day = ctx.day, e = energyOf(day), [lv, msg] = level(e);
  const all = dayHabits(day), planned = plan(day), hidden = all.length - planned.length;
  // le archiviate restano visibili solo nei giorni in cui erano state spuntate
  const extra = S.habits.filter((x) => done(day, x.id) && !all.includes(x));
  const rows = [...all.filter((x) => x[lv] !== '' || ctx.showAll || done(day, x.id)), ...extra];
  const events = eventsOn(day);
  const prios = (S.prios[monday(day)] || []).map((p, i) => [p, i]).filter(([p]) => p.text);
  const pct = Math.round(ratio(day) * 100);
  return [
    dayPicker(1),
    outcomeCard(),
    alerts(),
    card(h('div', { className: 'power' },
      h('div', { className: 'ring', id: 'ring', style: `--p:${e}` }, h('b', { id: 'pct' }, `${e}%`)),
      h('div', { className: 'grow' }, h('h2', {}, 'Energia'), h('div', { className: 'mute', id: 'mode' }, msg),
        h('input', { type: 'range', min: 5, max: 100, step: 5, value: e, ariaLabel: 'Energia di oggi', 'data-k': 'energy',
          oninput: (ev) => { const v = +ev.target.value; (S.days[day] ||= {}).energy = v; $('#ring').style.setProperty('--p', v); $('#pct').textContent = `${v}%`; $('#mode').textContent = level(v)[1]; ctx.paint(); },
          onchange: () => { save(); ctx.render(); } })))),
    card(h('div', { className: 'row sp' }, h('h2', {}, day === today() ? 'Oggi' : 'La giornata'), h('span', { className: 'mute' }, `${pct}% del piano`)), bar(pct / 100),
      rows.length ? rows.map((x) => h('button', { className: `hab${just === x.id ? ' just' : ''}`, 'data-k': x.id, ariaPressed: String(done(day, x.id)), onclick: (ev) => toggle(x, ev) },
        h('i', { ariaHidden: 'true' }, '✓'), h('span', {}, h('b', {}, x.name), h('small', {}, x.id === 'gym' && gymDays.has(day) ? 'Fatto, registrato in Fulcro' : x[lv] || 'Oggi puoi saltarla'))))
        : h('p', { className: 'mute' }, activeHabits().length ? 'Giornata di pausa: niente in programma.' : 'Nessuna abitudine: aggiungine una dalla scheda Settimana.'),
      hidden ? h('p', { className: 'mute' }, 'Quello che salti oggi non è un fallimento.') : null,
      hidden ? h('button', { 'data-k': 'all', onclick: () => { ctx.showAll = !ctx.showAll; ctx.render(); } }, ctx.showAll ? 'Nascondi le extra' : 'Mostra tutte') : null),
    prios.length ? card(h('h2', {}, 'Priorità della settimana'), prios.map(([p, i]) => check(p.done, p.text, (ev) => { p.done = ev.target.checked; save(); if (p.done) party(`Fatto: ${p.text}`); }, `prio-${i}`))) : null,
    events.length ? card(h('h2', {}, 'In calendario'), events.map((x) => h('p', {}, `${x.time ? `${x.time}  ` : ''}${x.title}`))) : null,
  ];
}

// Tre caselle fisse: compilarne una non sposta le altre.
function prioInputs(k, prefix) {
  return [0, 1, 2].map((i) => h('input', { className: 'item', value: S.prios[k]?.[i]?.text || '', placeholder: `Priorità ${i + 1}`, ariaLabel: `${prefix}, priorità ${i + 1}`, 'data-k': `p-${k}-${i}`, maxLength: 120, onchange: (ev) => {
    const slots = [0, 1, 2].map((j) => S.prios[k]?.[j] || { text: '', done: false });
    const text = ev.target.value.trim();
    if (text !== slots[i].text) slots[i] = { text, done: false };
    if (slots.some((p) => p.text)) S.prios[k] = slots; else delete S.prios[k];
    save();
  } }));
}

export function viewSettimana() {
  const day = ctx.day, k = monday(day), targets = weekTargets(day), now = monday(today());
  const ids = Object.keys(targets).filter(habit);
  const rows = ids.map((id) => {
    const x = habit(id), n = count(day, id), { t, m } = targets[id];
    const inPeriod = weekDays(day).some((d) => periodsOn(d).some((p) => id in p.targets));
    const step = (delta) => () => { x.target = Math.max(x.min || 1, Math.min(7, x.target + delta)); S.targets[id] = x.target; syncCurrentWeeks(id); save(); ctx.render(); };
    return h('div', { className: 'week-row' }, h('div', { className: 'row' }, h('div', { className: 'grow' }, h('b', {}, x.name),
      h('div', { className: 'mute' }, t ? `${n} di ${t}${m ? `, minimo ${m}${n >= m ? ' raggiunto' : ''}` : ''}${inPeriod ? ' (periodo)' : ''}` : `In pausa${n ? `, fatte ${n}` : ''}`)),
    k >= now && !inPeriod && !x.archived ? [h('button', { ariaLabel: `Abbassa obiettivo ${x.name}`, 'data-k': `down-${id}`, onclick: step(-1) }, '−'), h('button', { ariaLabel: `Alza obiettivo ${x.name}`, 'data-k': `up-${id}`, onclick: step(1) }, '+')] : null),
    h('div', { className: 'dotsweek', ariaHidden: 'true' }, weekDays(day).map((d) => h('i', { className: done(d, id) ? 'on' : d === today() ? 'now' : '' }))), bar(t ? n / t : 0));
  });
  const scored = ids.filter((id) => targets[id].t > 0);
  const hits = scored.filter((id) => count(day, id) >= targets[id].t).map((id) => habit(id).name);
  const low = scored.filter((id) => count(day, id) < targets[id].t).sort((a, b) => count(day, a) / targets[a].t - count(day, b) / targets[b].t)[0];
  const energies = weekDays(day).map((d) => rec(d).energy).filter(Boolean);
  const year = yearOf(today());
  return [dayPicker(7),
    card(isPaused(day) ? h('p', { className: 'period-tag' }, 'Settimana in pausa: non conta per la salita.') : null,
      rows.length ? rows : h('p', { className: 'mute' }, 'Nessuna abitudine in questa settimana.'),
      h('div', { className: 'row wrap' }, h('button', { onclick: editHabits }, 'Modifica abitudini'), h('button', { onclick: editPeriods }, 'Pause e periodi'))),
    card(h('h2', {}, 'Priorità di questa settimana'), prioInputs(k, 'Questa settimana')),
    card(h('h2', {}, 'Riepilogo della domenica'),
      h('p', {}, hits.length ? `Obiettivi raggiunti: ${hits.join(', ')}.` : 'Nessun obiettivo ancora chiuso, la settimana è aperta.'),
      h('p', { className: 'mute' }, `${low ? `Più indietro: ${habit(low).name}.` : ''}${energies.length ? ` Energia media ${Math.round(energies.reduce((a, b) => a + b, 0) / energies.length)}%.` : ''}`),
      h('h3', {}, 'Le tre priorità della prossima settimana'),
      prioInputs(shift(k, 7), 'Prossima settimana')),
    card(h('h2', {}, 'In calendario'), h('p', {}, link('Aggiungi la palestra di ogni settimana', calendarLink('Palestra', day, year))), h('p', {}, link('Aggiungi il riepilogo della domenica', calendarLink('Riepilogo della settimana', shift(k, 6), year)))),
  ];
}

/* ---------- editor delle abitudini ---------- */
function editHabits() {
  let open = '';
  sheet((draw) => {
    const commit = () => { save(); ctx.render(); };
    const text = (x, key, label, placeholder) => field(label, h('input', { value: x[key], placeholder: placeholder || '', maxLength: 80, 'data-k': `${key}-${x.id}`, onchange: (e) => {
      const v = e.target.value.trim();
      if ((key === 'name' || key === 'full') && !v) { e.target.value = x[key]; return toast('Questo campo non può restare vuoto'); }
      x[key] = v; commit();
    } }));
    const number = (x, key, label, min) => field(label, h('input', { type: 'number', inputMode: 'numeric', min, max: 7, value: x[key], 'data-k': `${key}-${x.id}`, onchange: (e) => {
      x[key] = Math.round(Math.min(7, Math.max(min, +e.target.value || min)));
      if (key === 'min') x.target = Math.max(x.target, x.min); else x.min = Math.min(x.min, x.target);
      S.targets[x.id] = x.target; syncCurrentWeeks(x.id); commit(); draw();
    } }));
    const move = (x, delta) => {
      const act = activeHabits(), other = act[act.indexOf(x) + delta];
      if (!other) return;
      const a = S.habits.indexOf(x), b = S.habits.indexOf(other);
      [S.habits[a], S.habits[b]] = [other, x];
      syncCurrentWeeks(x.id); // l'ordine vale da questa settimana in poi
      commit(); draw();
    };
    const archive = (x, value) => { x.archived = value; syncCurrentWeeks(x.id); commit(); draw(); };
    const archived = S.habits.filter((x) => x.archived);
    return [h('h2', {}, 'Abitudini'), h('p', { className: 'mute' }, 'Le modifiche agli obiettivi valgono da questa settimana. Le settimane passate restano come erano.'),
      ...activeHabits().map((x, i, arr) => h('details', { className: 'item', open: open === x.id, ontoggle: (e) => { if (e.target.open) open = x.id; else if (open === x.id) open = ''; } },
        h('summary', { 'data-k': `sum-${x.id}` }, `${x.name} · ${x.target} a settimana`),
        text(x, 'name', 'Nome'), text(x, 'full', 'Giornata piena'), text(x, 'half', 'Mezza giornata', 'vuoto = si può saltare'), text(x, 'low', 'Poca energia', 'vuoto = si può saltare'),
        h('div', { className: 'row' }, number(x, 'target', 'Obiettivo', 1), number(x, 'min', 'Minimo', 0)),
        h('div', { className: 'row wrap' }, h('button', { disabled: i === 0, ariaLabel: `Sposta su ${x.name}`, 'data-k': `mu-${x.id}`, onclick: () => move(x, -1) }, '↑ Su'), h('button', { disabled: i === arr.length - 1, ariaLabel: `Sposta giù ${x.name}`, 'data-k': `md-${x.id}`, onclick: () => move(x, 1) }, '↓ Giù'), h('button', { onclick: () => archive(x, true) }, 'Archivia')))),
      h('button', { className: 'primary wide', onclick: () => { open = addHabit().id; commit(); draw(); } }, 'Aggiungi abitudine'),
      archived.length ? h('h3', {}, 'Archiviate') : null,
      ...archived.map((x) => h('div', { className: 'row sp item' }, h('span', {}, x.name), h('button', { onclick: () => archive(x, false) }, 'Riattiva'))),
    ];
  });
}

/* ---------- pause e periodi speciali ---------- */
function editPeriods() {
  sheet((draw) => {
    const commit = () => { save(); ctx.render(); };
    const periodBox = (p) => {
      const date = (key, label) => field(label, h('input', { type: 'date', value: p[key], 'data-k': `${key}-${p.id}`, onchange: (e) => {
        if (!isDate(e.target.value)) return;
        p[key] = e.target.value;
        if (p.to < p.from) p[key === 'from' ? 'to' : 'from'] = p[key];
        e.target.value = p[key];
        const other = e.target.closest('.item').querySelector(`[data-k="${key === 'from' ? 'to' : 'from'}-${p.id}"]`);
        other.value = p[key === 'from' ? 'to' : 'from'];
        commit();
      } }));
      return h('div', { className: 'item' },
        field('Nome', h('input', { value: p.name, maxLength: 60, placeholder: 'Sessione d’esami, vacanze…', 'data-k': `pn-${p.id}`, onchange: (e) => { p.name = e.target.value.trim(); commit(); } })),
        h('div', { className: 'row wrap' }, date('from', 'Dal'), date('to', 'Al')),
        h('p', { className: 'mute' }, 'Obiettivi a settimana nel periodo. 0 = sospesa, vuoto = come sempre.'),
        h('div', { className: 'targets' }, activeHabits().map((x) => field(x.name, h('input', { type: 'number', inputMode: 'numeric', min: 0, max: 7, value: p.targets[x.id] ?? '', placeholder: String(x.target), 'data-k': `pt-${p.id}-${x.id}`, onchange: (e) => {
          if (e.target.value === '') delete p.targets[x.id]; else p.targets[x.id] = Math.round(Math.min(7, Math.max(0, +e.target.value)));
          commit();
        } })))),
        h('div', { className: 'row wrap' },
          h('button', { onclick: () => { p.targets = Object.fromEntries(activeHabits().map((x) => [x.id, 0])); commit(); draw(); } }, 'Sospendi tutto'),
          h('button', { onclick: () => { removeWithUndo(S.periods, p, 'Periodo'); draw(); } }, 'Elimina')));
    };
    return [h('h2', {}, 'Pause e periodi'), h('p', { className: 'mute' }, 'Le settimane completamente in pausa non contano per la salita.'),
      ...[...S.periods].sort((a, b) => b.from.localeCompare(a.from)).map(periodBox),
      h('button', { className: 'primary wide', onclick: () => { S.periods.push({ id: uid(), name: '', from: today(), to: shift(today(), 6), targets: {} }); commit(); draw(); } }, 'Nuovo periodo'),
    ];
  });
}
