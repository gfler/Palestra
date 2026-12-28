// Schede «Studio» (esami, contatti, obiettivi dell'anno) e «Svago».
import { S, save, today, long, short, daysTo, activeYear, FIRST_YEAR, passed, credited, average, nextExam, awaiting, needed, pace, newExam, uid, isDate } from './data.js';
import { h, card, bar, link, field, check, ctx, party, toast, removeWithUndo } from './ui.js';
import { calendarLink } from './views-cal.js';
import { reschedule } from './notify.js';

const STATUS = [['todo', 'Da dare'], ['pass', 'Superato'], ['idoneo', 'Idoneità'], ['retry', 'Da ripetere']];

function setStatus(x, status) {
  const had = x.status;
  x.status = status; save(); ctx.render();
  if (status === 'idoneo' && had !== 'idoneo') party(`Idoneità: ${x.name || 'esame'}!`);
}
function setVote(x, value) {
  const graded = +value >= 18 && +value <= 30, first = graded && x.status !== 'pass';
  if (value !== '' && !graded) { toast('Il voto va da 18 a 30 (la lode si spunta a parte)'); return false; }
  x.vote = value; x.lode = x.lode && +value === 30;
  if (graded) x.status = 'pass'; else if (x.status === 'pass') x.status = 'todo';
  save();
  if (first) party(`Esame superato: ${value}!`);
  return true;
}

// Esami con la data passata e senza esito: si chiede com'è andata.
export function outcomeCard() {
  const list = awaiting();
  if (!list.length) return null;
  const x = list[0];
  const vote = h('input', { type: 'number', inputMode: 'numeric', min: 18, max: 30, placeholder: 'Voto', ariaLabel: `Voto di ${x.name || 'esame'}`, 'data-k': 'outcome' });
  return card(h('h2', {}, `Com’è andato ${x.name || 'l’esame'}?`), h('p', { className: 'mute' }, `Era il ${short(x.date)}.${list.length > 1 ? ` Poi ce ne sono altri ${list.length - 1}.` : ''}`),
    h('div', { className: 'row' }, vote, h('button', { className: 'primary', onclick: () => { if (!vote.value) return toast('Scrivi il voto'); if (setVote(x, vote.value)) ctx.render(); } }, 'Superato')),
    h('div', { className: 'row wrap' }, h('button', { onclick: () => setStatus(x, 'idoneo') }, 'Idoneità'), h('button', { onclick: () => setStatus(x, 'retry') }, 'Da ripetere'),
      h('button', { onclick: () => { const old = x.date; x.date = ''; save(); ctx.render(); toast(`Data del ${short(old)} tolta: rimettila quando la sai`); } }, 'Non l’ho dato')));
}

export function viewStudio() {
  // I campi aggiornano solo i testi derivati: la pagina non si ridisegna e il cursore resta dov'è.
  const head = h('div', {}), stats = h('div', {}), updates = [];
  const update = () => {
    const next = nextExam(), left = next ? daysTo(next.date) : null, avg = average(), ok = credited(), n = S.exams.length;
    head.replaceChildren(h('h2', {}, next ? (left ? `Tra ${left} ${left === 1 ? 'giorno' : 'giorni'}` : 'È oggi') : 'Prossimo esame'), h('p', {}, next ? `${next.name || 'Esame'}, ${long(next.date)}` : 'Metti la data di un esame qui sotto per vedere il conto alla rovescia.'));
    const cfu = ok.reduce((s, x) => s + x.cfu, 0), all = S.exams.reduce((s, x) => s + x.cfu, 0), lodi = passed().filter((x) => x.lode).length;
    stats.replaceChildren(h('div', { className: 'row sp' }, h('h2', {}, `${ok.length} di ${n} superati`), h('span', { className: 'badge' }, avg === null ? `Obiettivo ${S.avgTarget}` : `Media ${avg.toFixed(2)}`)),
      bar(n ? ok.length / n : 0), h('p', { className: 'mute' }, `${cfu} di ${all} CFU. ${lodi ? `Lodi: ${lodi}. ` : ''}Lode = 30, media pesata sui CFU; le idoneità contano solo per i CFU.`),
      ...[needed()].filter(Boolean).map((t) => h('p', {}, t)));
    updates.forEach((f) => f());
  };
  const exam = (x, i) => {
    const input = (key, props, after) => h('input', { ...props, value: x[key], 'data-k': `${key}-${x.id}`, onchange: (e) => { x[key] = e.target.value; after?.(e.target); save(); update(); } });
    const status = h('select', { ariaLabel: 'Stato', 'data-k': `st-${x.id}`, onchange: (e) => setStatus(x, e.target.value) }, STATUS.map(([v, t]) => h('option', { value: v, selected: v === x.status }, t)));
    const vote = h('input', { type: 'number', inputMode: 'numeric', value: x.vote, min: 18, max: 30, placeholder: '18-30', ariaLabel: 'Voto', 'data-k': `vote-${x.id}`, onchange: (e) => {
      if (!setVote(x, e.target.value)) e.target.value = x.vote;
      status.value = x.status; lode.querySelector('input').checked = x.lode; update();
    } });
    const lode = check(x.lode, 'Lode', (e) => {
      if (e.target.checked) { setVote(x, '30'); vote.value = '30'; status.value = x.status; }
      x.lode = e.target.checked; save(); update();
    }, `lode-${x.id}`);
    const summary = h('summary', {});
    const cal = link('Aggiungi al calendario', '#');
    const study = h('details', { className: 'study', open: !!(x.pages || x.rounds || x.read) || ctx.open === x.id, ontoggle: (e) => { if (e.target.open) ctx.open = x.id; } }, summary,
      h('div', { className: 'row' }, [['pages', 'Pagine'], ['rounds', 'Giri'], ['read', 'Fatte']].map(([f, t]) => field(t, input(f, { type: 'number', min: 0, inputMode: 'numeric' })))));
    updates.push(() => {
      study.hidden = !(x.date && (x.status === 'todo' || x.status === 'retry')); cal.hidden = !x.date;
      summary.textContent = pace(x) ? `Ritmo: ${pace(x)} pagine al giorno` : 'Imposta il ritmo di studio';
      if (x.date) cal.href = calendarLink(`Esame ${x.name}`.trim(), x.date);
    });
    return h('div', { className: `exam item s-${x.status}` },
      input('name', { className: 'wide-col', placeholder: `Esame ${i + 1}`, ariaLabel: 'Nome', maxLength: 100 }),
      field('CFU', h('input', { type: 'number', inputMode: 'numeric', value: x.cfu, min: 0, max: 60, 'data-k': `cfu-${x.id}`, onchange: (e) => { x.cfu = Math.min(60, Math.max(0, +e.target.value || 0)); e.target.value = x.cfu; save(); update(); } })),
      field('Voto', vote),
      field('Stato', status),
      field('Data esame', input('date', { type: 'date' }, () => { if (!isDate(x.date)) x.date = ''; else reschedule(true); })),
      lode,
      h('button', { ariaLabel: `Elimina ${x.name || `esame ${i + 1}`}`, onclick: () => removeWithUndo(S.exams, x, 'Esame') }, 'Elimina'),
      study, cal);
  };
  const rows = S.exams.map(exam);
  update();
  return [
    outcomeCard(),
    card(head),
    card(stats, field('Media che vuoi raggiungere', h('input', { type: 'number', inputMode: 'decimal', min: 18, max: 30, step: 0.5, value: S.avgTarget, 'data-k': 'avg', onchange: (e) => { S.avgTarget = Math.min(30, Math.max(18, +e.target.value || 28)); e.target.value = S.avgTarget; save(); update(); } })),
      rows, h('button', { className: 'primary wide', onclick: () => { const x = newExam(); S.exams.push(x); save(); ctx.render(); document.querySelector(`[data-k="name-${x.id}"]`)?.focus(); } }, 'Aggiungi esame')),
    contactsCard(),
    goalsCard(),
  ];
}

function contactsCard() {
  const name = h('input', { placeholder: 'Professore e gruppo', ariaLabel: 'Nuovo contatto', 'data-k': 'newcontact', maxLength: 120 });
  const add = () => { if (!name.value.trim()) return toast('Scrivi un nome'); const c = { id: uid(), name: name.value.trim(), state: 'Da contattare', date: '', email: '', note: '', next: '' }; S.contacts.push(c); name.value = ''; save(); ctx.render(); };
  return card(h('h2', {}, 'Tesi e PhD'),
    S.contacts.map((c) => {
      const title = h('b', { className: 'grow' }, c.name);
      const input = (key, label, props = {}) => field(label, h(key === 'note' ? 'textarea' : 'input', { ...props, value: c[key], 'data-k': `${key}-${c.id}`, onchange: (e) => {
        const v = e.target.value.trim();
        if (key === 'name' && !v) { e.target.value = c.name; return; }
        c[key] = v; if (key === 'name') title.textContent = v; save(); if (key === 'next' && v) reschedule(true);
      } }));
      return h('div', { className: 'item' },
        h('div', { className: 'row contact-head' }, title,
          h('select', { className: 'auto', ariaLabel: `Stato di ${c.name}`, 'data-k': `state-${c.id}`, onchange: (e) => { c.state = e.target.value; c.date = today(); save(); ctx.render(); if (c.state === 'Colloquio') party('Colloquio fissato!'); } },
            ['Da contattare', 'Scritto', 'Risposta', 'Colloquio', 'Chiuso'].map((s) => h('option', { selected: s === c.state }, s)))),
        h('details', { open: ctx.open === c.id, ontoggle: (e) => { if (e.target.open) ctx.open = c.id; else if (ctx.open === c.id) ctx.open = ''; } },
          h('summary', { 'data-k': `sum-${c.id}` }, c.date ? `Dettagli · aggiornato il ${short(c.date)}` : 'Dettagli'),
          input('name', 'Nome'), input('email', 'Email', { type: 'email', inputMode: 'email' }),
          c.email ? link('Scrivi un’email', `mailto:${c.email}`) : null,
          input('note', 'Note', { rows: 3 }),
          input('date', 'Ultimo aggiornamento', { type: 'date' }), input('next', 'Da ricontattare il', { type: 'date' }),
          h('button', { className: 'wide', onclick: () => removeWithUndo(S.contacts, c, 'Contatto') }, 'Elimina')));
    }),
    h('div', { className: 'item row' }, name, h('button', { className: 'primary', onclick: add }, 'Aggiungi')));
}

function goalsCard() {
  const year = ctx.year ||= activeYear();
  const goals = S.goalList[year] || [], prev = S.goalList[year - 1] || [];
  const move = (n) => () => { ctx.year = Math.max(FIRST_YEAR, year + n); ctx.render(); };
  const write = (list) => { S.goalList[year] = list; save(); ctx.render(); };
  const add = h('input', { placeholder: 'Nuovo obiettivo', ariaLabel: 'Nuovo obiettivo', 'data-k': 'newgoal', maxLength: 160 });
  return card(h('div', { className: 'row sp' }, h('button', { ariaLabel: 'Anno precedente', disabled: year <= FIRST_YEAR, 'data-k': 'gprev', onclick: move(-1) }, '‹'), h('h2', { className: 'flat' }, `Obiettivi ${year}`), h('button', { ariaLabel: 'Anno successivo', 'data-k': 'gnext', onclick: move(1) }, '›')),
    goals.length ? goals.map((g) => (ctx.editGoals
      ? h('div', { className: 'row item' }, h('input', { value: g.text, ariaLabel: 'Testo dell’obiettivo', maxLength: 160, 'data-k': `goal-${g.id}`, onchange: (e) => { if (e.target.value.trim()) { g.text = e.target.value.trim(); save(); } else e.target.value = g.text; } }),
        h('button', { ariaLabel: `Elimina ${g.text}`, onclick: () => removeWithUndo(S.goalList[year], g, 'Obiettivo') }, '✕'))
      : check(!!S.goals[g.id], g.text, (e) => { S.goals[g.id] = e.target.checked; save(); if (e.target.checked) party(g.text); }, `g-${g.id}`)))
      : h('p', { className: 'mute' }, `Nessun obiettivo per il ${year}.`),
    !goals.length && prev.length ? h('button', { onclick: () => write(prev.map((g) => ({ id: uid(), text: g.text }))) }, `Copia quelli del ${year - 1}`) : null,
    h('div', { className: 'row item' }, add, h('button', { onclick: () => { if (add.value.trim()) write([...goals, { id: uid(), text: add.value.trim() }]); else toast('Scrivi l’obiettivo'); } }, 'Aggiungi')),
    goals.length ? h('button', { className: 'wide', 'data-k': 'gedit', onclick: () => { ctx.editGoals = !ctx.editGoals; ctx.render(); } }, ctx.editGoals ? 'Fine modifiche' : 'Modifica obiettivi') : null);
}

export function viewSvago() {
  const name = h('input', { placeholder: 'Titolo', ariaLabel: 'Titolo', 'data-k': 'newmedia', maxLength: 120 });
  const kind = h('select', { ariaLabel: 'Tipo' }, h('option', {}, 'Serie'), h('option', {}, 'Libro'), h('option', {}, 'Gioco'));
  const add = () => { if (!name.value.trim()) return toast('Scrivi un titolo'); S.media.unshift({ name: name.value.trim(), kind: kind.value, at: '', done: false, archived: false }); name.value = ''; save(); ctx.render(); };
  const visible = S.media.filter((m) => !!m.archived === ctx.showArchived);
  const archivedCount = S.media.filter((m) => m.archived).length;
  return [
    card(h('h2', {}, 'Aggiungi'), name, h('div', { className: 'row item' }, kind, h('button', { className: 'primary', onclick: add }, 'Aggiungi'))),
    card(h('h2', {}, ctx.showArchived ? 'Archivio' : 'La tua libreria'), visible.length ? visible.map((m) => {
      const i = S.media.indexOf(m);
      return h('div', { className: `item media${m.done ? ' finished' : ''}` },
        h('div', { className: 'row' }, h('input', { className: 'title', value: m.name, ariaLabel: 'Titolo', 'data-k': `mn-${i}`, maxLength: 120, onchange: (e) => { if (e.target.value.trim()) { m.name = e.target.value.trim(); save(); } else e.target.value = m.name; } }), h('span', { className: 'badge' }, m.kind)),
        h('input', { value: m.at, ariaLabel: `A che punto sei con ${m.name}`, 'data-k': `ma-${i}`, placeholder: m.kind === 'Serie' ? 'Stagione ed episodio' : m.kind === 'Libro' ? 'Pagina' : 'Dove sei arrivato', onchange: (e) => { m.at = e.target.value; save(); } }),
        h('div', { className: 'row wrap' },
          h('button', { onclick: () => { m.done = !m.done; save(); ctx.render(); if (m.done) party(`Finito: ${m.name}`); } }, m.done ? 'Riprendi' : 'Finito'),
          h('button', { onclick: () => { m.archived = !m.archived; save(); ctx.render(); } }, m.archived ? 'Ripristina' : 'Archivia'),
          h('button', { ariaLabel: `Elimina ${m.name}`, onclick: () => removeWithUndo(S.media, m, m.name) }, 'Elimina')));
    }) : h('p', { className: 'mute' }, ctx.showArchived ? 'Niente in archivio.' : 'Aggiungi la serie, il libro o il gioco che hai in corso.'),
    archivedCount || ctx.showArchived ? h('button', { className: 'wide', onclick: () => { ctx.showArchived = !ctx.showArchived; ctx.render(); } }, ctx.showArchived ? 'Torna alla libreria' : `Archivio (${archivedCount})`) : null),
  ];
}
