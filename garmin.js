// garmin.js — dati Garmin (sonno, HRV, battito a riposo, passi) letti da intervals.icu tramite lo stesso Apps Script di Google Sheets.
// La chiave di intervals.icu sta SOLO nelle Proprietà dello script: qui non c'è e non passa mai dal telefono.

import { callScript, getSettings, isScriptUrl } from './sheetsSync.js';

const CACHE_KEY = 'fulcro.health';
const DAY_MS = 86400000;
const HISTORY_DAYS = 35; // 28 di norma personale + margine

/** Giorno locale «aaaa-mm-gg». Mai toISOString(): vicino a mezzanotte darebbe il giorno sbagliato. */
export const localISO = (d = new Date()) => d.toLocaleDateString('sv-SE');

const num = (v, min) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) && n > min ? n : null; };

/** Una riga «wellness» di intervals.icu → il formato di Fulcro. I nomi dei campi sono tutti qui. */
export function normalizeDay(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const steps = typeof raw.steps === 'number' && Number.isFinite(raw.steps) && raw.steps >= 0 ? raw.steps : null;
  return { date: raw.id, hrv: num(raw.hrv, 0), restingHR: num(raw.restingHR, 0), sleepSecs: num(raw.sleepSecs, 0), steps };
}

export const isGarminConfigured = () => isScriptUrl(getSettings().scriptUrl);

export function getCached() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && Array.isArray(c.days)) return { days: c.days, updatedAt: Number.isFinite(c.updatedAt) ? c.updatedAt : null };
  } catch { /* cache rovinata: si riparte da vuoto */ }
  return { days: [], updatedAt: null };
}

/**
 * Aggiorna i dati. Non lancia mai: se qualcosa va storto restituisce la cache e l'errore.
 * Salta la rete se la cache ha meno di 3 ore e contiene oggi, o se è prima delle 07:00 e contiene ieri (salvo `force`).
 */
export async function refresh({ force = false, now = Date.now() } = {}) {
  const cache = getCached();
  if (!isGarminConfigured()) return { ...cache, error: Object.assign(new Error('Incolla prima l\'URL dello script nelle impostazioni.'), { code: 'CONFIG' }) };
  const today = localISO(new Date(now));
  const has = (iso) => cache.days.some((d) => d.date === iso);
  const fresh = cache.updatedAt !== null && now - cache.updatedAt < 3 * 3600 * 1000 && has(today);
  const early = new Date(now).getHours() < 7 && has(localISO(new Date(now - DAY_MS)));
  if (!force && (fresh || early)) return { ...cache, error: null };
  try {
    const res = await callScript({ op: 'wellness', from: localISO(new Date(now - HISTORY_DAYS * DAY_MS)), to: today });
    const days = (Array.isArray(res.days) ? res.days : []).map(normalizeDay).filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1));
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ days, updatedAt: now })); } catch { /* quota */ }
    return { days, updatedAt: now, error: null };
  } catch (e) {
    return { ...cache, error: e };
  }
}
