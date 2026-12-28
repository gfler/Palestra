// Impostazioni: collegamento, notifiche, copie, esportazioni.
import { S, save, today, short, backupText, restore, listSnapshots, state, hasContent } from './data.js';
import { h, field, check, ctx, toast, sheet } from './ui.js';
import { isNative, saveFile, listBackups } from './native.js';
import { reschedule } from './notify.js';
import { daysCsv, examsCsv, contactsCsv, examsIcs } from './export.js';

export async function exportBackup() {
  try {
    await saveFile(`agenda-${today()}.json`, backupText(), 'application/json');
    S.extCopyAt = today(); save(); ctx.refresh();
  } catch { toast('Copia non salvata'); }
}
const exportFile = (name, text, mime) => saveFile(name, text, mime).catch(() => toast('Esportazione annullata'));

function apply(text) {
  if (!confirm('Sostituire i dati attuali con questa copia?')) return false;
  restore(text);
  state.corrupt = '';
  reschedule(); ctx.render(); toast('Backup ripristinato');
  return true;
}
const fulcro = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || '""'); return typeof v === 'string' ? v : ''; } catch { return ''; } };

export function settings(sync) {
  let copies = null, showCopies = false;
  sheet((draw) => {
    const url = h('input', { value: S.sync.url || fulcro('fulcro.scriptUrl'), placeholder: 'https://script.google.com/…/exec', inputMode: 'url', 'data-k': 'url' });
    const key = h('input', { type: 'password', value: S.sync.key || fulcro('fulcro.scriptKey'), 'data-k': 'key' });
    const file = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { if (apply(await f.text())) { copies = null; draw(); } } catch { toast('Questo file non è un backup dell’agenda'); }
      e.target.value = '';
    } });
    const ask = async () => { if (isNative() && !(await reschedule(true))) toast('Consenti le notifiche nelle impostazioni di Android'); };
    const evening = h('input', { type: 'time', value: S.evening, 'data-k': 'evening', onchange: (e) => { S.evening = e.target.value; save(); if (S.evening) ask(); } });
    if (!copies) {
      copies = listSnapshots();
      listBackups().then((files) => { if (files.length) { copies = [...files, ...copies].sort((a, b) => b.saved.localeCompare(a.saved)); draw(); } }).catch(() => {});
    }
    return [h('h2', {}, 'Impostazioni'),
      h('h3', {}, 'Collega Fulcro e calendario'),
      h('p', { className: 'mute' }, 'Usa lo stesso indirizzo e la stessa parola segreta del foglio di Fulcro (⚙ in Fulcro).'),
      field('Indirizzo dello script', url), field('Parola segreta', key),
      h('button', { className: 'primary wide', onclick: async () => { S.sync.url = url.value.trim(); S.sync.key = key.value; save(); await sync(true); } }, 'Collega e aggiorna'),
      isNative() ? [h('h3', {}, 'Notifiche'),
        check(S.remind, 'Riepilogo la domenica alle 19', (e) => { S.remind = e.target.checked; save(); if (S.remind) ask(); }, 'remind'),
        check(S.alerts, 'Esami (14, 3 e 1 giorno prima) e contatti', (e) => { S.alerts = e.target.checked; save(); if (S.alerts) ask(); }, 'alerts'),
        field('Promemoria serale, solo se non hai segnato nulla (vuoto = spento)', evening)] : null,
      h('h3', {}, 'Copie dei dati'),
      h('p', { className: 'mute' }, `${S.extCopyAt ? `Ultima copia salvata fuori: ${short(S.extCopyAt)}.` : 'Non hai ancora salvato una copia fuori dall’app.'} Disinstallando l’app o svuotando il browser le copie automatiche si perdono.`),
      h('button', { className: 'primary wide', onclick: async () => { await exportBackup(); draw(); } }, 'Salva una copia'),
      field('Ripristina da un file', file),
      h('details', { className: 'item', open: showCopies, ontoggle: (e) => { showCopies = e.target.open; } }, h('summary', {}, `Copie automatiche (${copies.length})`),
        copies.length ? copies.map((c) => h('div', { className: 'row sp item' }, h('span', { className: 'grow' }, h('b', { className: 'cap' }, c.label), h('small', { className: 'mute block' }, `${c.saved ? new Date(c.saved).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' }) : ''} · ${c.days} giorni`)),
          h('button', { className: 'auto', onclick: async () => { try { if (apply(await c.read())) { copies = null; draw(); } } catch { toast('Questa copia è illeggibile'); } } }, 'Ripristina'))) : h('p', { className: 'mute' }, hasContent() ? 'La prima copia si crea alla prossima apertura.' : 'Ancora nessuna copia.')),
      h('h3', {}, 'Esporta'),
      h('div', { className: 'row wrap' },
        h('button', { onclick: () => exportFile(`agenda-giorni-${today()}.csv`, daysCsv(), 'text/csv') }, 'Giorni (CSV)'),
        h('button', { onclick: () => exportFile(`agenda-esami-${today()}.csv`, examsCsv(), 'text/csv') }, 'Esami (CSV)'),
        h('button', { onclick: () => exportFile(`agenda-contatti-${today()}.csv`, contactsCsv(), 'text/csv') }, 'Contatti (CSV)'),
        h('button', { onclick: () => (S.exams.some((x) => x.date) ? exportFile('agenda-esami.ics', examsIcs(), 'text/calendar') : toast('Nessun esame con una data')) }, 'Esami (.ics)')),
      h('p', { className: 'mute' }, `Versione dei dati ${S.v}.`),
    ].flat();
  });
}
