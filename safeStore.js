// safeStore.js — lettura/scrittura di JSON in localStorage che non sovrascrive mai un dato illeggibile.
// Se un valore è rovinato ne tiene una copia («<chiave>.corrupt-<ora>»), blocca le scritture su quella chiave
// e avvisa l'app, che chiede all'utente cosa fare.

const blocked = new Map(); // chiave → { raw, copyKey }
const subs = new Set();

export function onCorrupt(fn) { subs.add(fn); blocked.forEach((info, key) => fn(key, info)); return () => subs.delete(fn); }
export const isBlocked = (key) => blocked.has(key);
export const corruptInfo = (key) => blocked.get(key) || null;

function markCorrupt(key, raw) {
  if (blocked.has(key)) return;
  let copyKey = null;
  try {
    // una sola copia per contenuto: non riempie la memoria a ogni avvio
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(`${key}.corrupt-`) && localStorage.getItem(k) === raw) { copyKey = k; break; }
    }
    if (!copyKey) { copyKey = `${key}.corrupt-${Date.now()}`; localStorage.setItem(copyKey, raw); }
  } catch { copyKey = null; /* memoria piena: l'originale resta comunque dov'è */ }
  blocked.set(key, { raw, copyKey });
  subs.forEach((f) => { try { f(key, blocked.get(key)); } catch (e) { console.error(e); } });
}

/** Valore salvato, oppure `def` se manca o è rovinato. `ok` controlla la forma (oggetto, elenco…). */
export function load(key, def, ok = () => true) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch { return def; }
  if (raw === null || raw === '') return def;
  try { const v = JSON.parse(raw); if (v === null) return def; if (ok(v)) return v; } catch { /* rovinato */ }
  markCorrupt(key, raw);
  return def;
}

/** true se scritto davvero. */
export function save(key, value) {
  if (blocked.has(key)) return false;
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

/** L'utente ha scelto di ripartire (o ha ripristinato un backup): la copia rovinata resta. */
export function unblock(key) {
  const info = blocked.get(key);
  if (!info) return;
  if (!info.copyKey) return; // senza copia non si sblocca: si perderebbe l'unico esemplare
  blocked.delete(key);
  try { localStorage.removeItem(key); } catch { /* ignora */ }
}

export const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
export const isArr = Array.isArray;
