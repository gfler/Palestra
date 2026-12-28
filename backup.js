// backup.js — backup completo (tutte le chiavi fulcro.* tranne i segreti) e ripristino per unione.

import * as store from './store.js';
import * as diet from './diet.js';
import { isObj, isBlocked } from './safeStore.js';
import { isNative, writeBackupCopy } from './native.js';

const SECRET = ['fulcro.scriptKey', 'fulcro.geminiKey', 'fulcro.clientId'];
const LAST_KEY = 'fulcro.lastAutoBackup';
// stato di invio: ripristinarlo rispedirebbe al foglio righe già arrivate
const NO_RESTORE = /^fulcro\.(queue|tqueue|progSent|progOwned|dietDirty|lastAutoBackup)(\.batch)?$/;
const KEY_RE = /^fulcro\.[\w.-]+$/;
const included = (k) => KEY_RE.test(k) && !SECRET.includes(k) && !k.includes('.corrupt-') && k !== LAST_KEY;

export function backupName(d = new Date()) {
  const s = d.toLocaleString('sv-SE').replace(/[-:]/g, '').replace(' ', '-');
  return `fulcro-backup-${s}.json`;
}

export function buildBackup() {
  const keys = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && included(k) && !isBlocked(k)) keys[k] = localStorage.getItem(k); // un dato illeggibile non entra nel backup
  }
  return JSON.stringify({ app: 'fulcro-backup', v: 2, exportedAt: new Date().toISOString(), keys });
}

const parse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };

/** Unisce un backup (nuovo o del vecchio tipo «solo allenamenti»). Prima controlla tutto, poi scrive. */
export function restoreBackup(text) {
  const raw = parse(text);
  if (raw === undefined) throw new Error('File non valido: non è un JSON.');
  if (raw && raw.app === 'fulcro-allenamento') return { ...store.importBackup(text), days: 0 };
  if (!raw || raw.app !== 'fulcro-backup' || raw.v !== 2 || !isObj(raw.keys)) throw new Error('Questo non sembra un backup di Fulcro.');
  const entries = Object.entries(raw.keys).filter(([k, v]) => included(k) && typeof v === 'string');
  const get = (k) => entries.find(([x]) => x === k)?.[1];
  const data = get('fulcro.data') === undefined ? null : parse(get('fulcro.data'));
  const food = get('fulcro.diet') === undefined ? null : parse(get('fulcro.diet'));
  if (data === undefined || food === undefined || (data && (!Array.isArray(data.workouts) || !Array.isArray(data.programs))) || (food && !isObj(food))) {
    throw new Error('Il backup è danneggiato: non ho modificato niente.');
  }

  let out = { programs: 0, workouts: 0, days: 0 };
  if (data) out = { ...out, ...store.importBackup(JSON.stringify({ app: 'fulcro-allenamento', data })) };
  if (food) out.days = diet.mergeBackup(food);

  for (const [k, v] of entries) {
    if (k === 'fulcro.data' || k === 'fulcro.diet' || NO_RESTORE.test(k)) continue;
    const mine = localStorage.getItem(k);
    if (k === 'fulcro.active') {
      const w = parse(v);
      if (!store.getActive() && isObj(w) && Array.isArray(w.exercises) && !store.getWorkouts().some((x) => x.id === w.id)) store.setActive(store.cleanWorkout(w));
    } else if (k === 'fulcro.history') {
      const a = parse(mine || '[]'), b = parse(v);
      if (!Array.isArray(a) || !Array.isArray(b)) continue;
      const ids = new Set(a.map((x) => x.id));
      localStorage.setItem(k, JSON.stringify([...a, ...b.filter((x) => isObj(x) && x.id && !ids.has(x.id) && typeof x.exercise === 'string')].sort((x, y) => String(x.ts).localeCompare(String(y.ts))).slice(-400)));
    } else if (k === 'fulcro.profMap') {
      const a = parse(mine || '{}'), b = parse(v);
      if (isObj(a) && isObj(b)) localStorage.setItem(k, JSON.stringify({ ...b, ...a }));
    } else if (mine === null || mine === '""') {
      localStorage.setItem(k, v);
    }
  }
  return out;
}

export const lastAutoBackup = () => Number(localStorage.getItem(LAST_KEY)) || 0;

/** Copia automatica nell'APK (ultime 8). Non lancia mai. */
export async function autoBackup() {
  if (!isNative()) return false;
  try {
    await writeBackupCopy(backupName(), buildBackup());
    localStorage.setItem(LAST_KEY, String(Date.now()));
    return true;
  } catch (e) { console.warn('Copia automatica non riuscita', e); return false; }
}
