// Mattoni dell'interfaccia: elementi, avvisi, annulla, festa, finestra.
import confetti from './vendor/confetti.js';
import { haptic } from './native.js';
import { save } from './data.js';

export const $ = (s) => document.querySelector(s);
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.startsWith('on')) e[k] = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat().filter((x) => x !== null && x !== false && x !== undefined));
  return e;
};
export const card = (...k) => h('section', { className: 'card' }, ...k);
export const bar = (v) => h('div', { className: 'bar' }, h('b', { style: `width:${Math.min(100, v * 100)}%` }));
export const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener', className: 'link' }, text);
export const field = (label, input) => h('label', { className: 'field' }, h('span', {}, label), input);
export const check = (checked, text, onchange, key) => h('label', { className: 'row check' }, h('input', { type: 'checkbox', checked, onchange, 'data-k': key || `c-${text}` }), h('span', {}, text));

// Stato dell'interfaccia condiviso tra le schede.
export const ctx = { render: () => {}, refresh: () => {}, paint: () => {}, go: () => {}, day: '', open: '', showAll: false, year: 0, picked: '', editGoals: false, showArchived: false };

// Con una finestra modale aperta il resto è coperto e inerte: gli avvisi vanno dentro la finestra.
function host() {
  const box = $('#toasts'), parent = $('#sheet').open ? $('#sheet') : document.body;
  if (box.parentNode !== parent) parent.append(box);
  return box;
}
export const rehost = () => host();
let toastT;
export function toast(msg) {
  host();
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
}
export function undoable(message, undo) {
  const row = h('div', { className: 'undo' }, h('span', {}, message), h('button', { onclick: () => { clearTimeout(timer); row.remove(); undo(); save(); ctx.render(); ctx.redrawSheet?.(); } }, 'Annulla'));
  host().prepend(row);
  const timer = setTimeout(() => row.remove(), 10000);
}
/** Toglie un elemento da un elenco e offre «Annulla» per 10 secondi. */
export function removeWithUndo(arr, item, label) {
  const i = arr.indexOf(item);
  if (i < 0) return;
  arr.splice(i, 1); save(); ctx.render();
  undoable(`${label}: eliminato`, () => arr.splice(Math.min(i, arr.length), 0, item));
}

let fire;
export function party(msg) {
  toast(msg); haptic('success');
  if (reduced()) return;
  fire ||= confetti.create($('#party'), { resize: true, useWorker: false, disableForReducedMotion: true });
  const colors = ['#ff8a68', '#ffd36e', '#63e6b4', '#f4f1ff', '#a78bfa'];
  fire({ particleCount: 90, spread: 75, startVelocity: 42, origin: { y: 0.72 }, colors });
  setTimeout(() => fire({ particleCount: 40, angle: 60, spread: 60, origin: { x: 0, y: 0.8 }, colors }), 160);
  setTimeout(() => fire({ particleCount: 40, angle: 120, spread: 60, origin: { x: 1, y: 0.8 }, colors }), 260);
}

/** Finestra dal basso; `build` restituisce il contenuto e viene richiamata per ridisegnare. */
export function sheet(build) {
  const d = $('#sheet');
  const draw = () => {
    const key = d.contains(document.activeElement) ? document.activeElement.dataset?.k : null, top = d.scrollTop, box = $('#toasts');
    d.replaceChildren(...[build(draw), h('button', { className: 'wide', onclick: () => d.close() }, 'Chiudi')].flat().filter(Boolean));
    if (d.open) d.append(box);
    d.scrollTop = top;
    if (key) d.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
  };
  ctx.redrawSheet = () => { if (d.open) draw(); };
  if ($('#toasts').parentNode === d) document.body.append($('#toasts'));
  draw();
  if (!d.open) { d.tabIndex = -1; d.autofocus = true; d.showModal(); d.focus(); d.scrollTop = 0; host(); }
}
