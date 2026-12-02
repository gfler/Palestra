// readiness.js — semaforo di recupero (Fulcro 4.1). Funzioni pure: nessun accesso a DOM, rete o storage.
// Confronta oggi con la TUA mediana degli ultimi 28 giorni. È un'indicazione orientativa, non una diagnosi.

/** Soglie (Global Constraints della specifica 4.1). */
export const THRESH = {
  hrv: { yellow: -0.10, red: -0.20 }, // variazione relativa rispetto alla mediana
  rhr: { yellow: 4, red: 7 },         // bpm sopra la mediana
  sleepH: { yellow: 6, red: 5 },      // ore: sotto la soglia
};
const WINDOW_DAYS = 28;
const MIN_DAYS = 10;
const DAY_MS = 86400000;

const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
const dayMs = (iso) => Date.parse(`${iso}T00:00:00Z`);

export function median(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

const fmtSleep = (secs) => {
  const min = Math.round(secs / 60);
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};
const sign = (n) => (n < 0 ? '−' : '+');

function learning(daysOfData, used, advice) {
  return {
    state: 'learning', isToday: false, usedDate: used ? used.date : null, daysOfData, signals: [],
    headline: '', advice: advice || `Sto imparando la tua norma (${daysOfData}/${MIN_DAYS} giorni).`,
  };
}

/**
 * @param {{date:string, sleepSecs:number|null, hrv:number|null, restingHR:number|null, steps:number|null}[]} days
 * @param {string} todayISO 'aaaa-mm-gg' locale
 */
export function computeReadiness(days, todayISO) {
  const list = (Array.isArray(days) ? days : []).filter((d) => d && typeof d.date === 'string').sort((a, b) => (a.date < b.date ? -1 : 1));
  const used = list.find((d) => d.date === todayISO) || [...list].reverse().find((d) => d.date < todayISO) || null;
  if (!used) return learning(0, null);

  const from = dayMs(used.date) - WINDOW_DAYS * DAY_MS;
  const win = list.filter((d) => d.date < used.date && dayMs(d.date) >= from);
  const daysOfData = win.filter((d) => pos(d.hrv) || pos(d.restingHR) || pos(d.sleepSecs)).length;
  if (daysOfData < MIN_DAYS) return { ...learning(daysOfData, used), isToday: used.date === todayISO };

  const base = (key) => median(win.map((d) => pos(d[key])).filter((x) => x !== null));
  const signals = [];

  const hrv = pos(used.hrv), hrvBase = base('hrv');
  if (hrv !== null && hrvBase) {
    const delta = (hrv - hrvBase) / hrvBase;
    signals.push({ key: 'hrv', label: 'HRV', value: hrv, base: hrvBase, delta, level: delta <= THRESH.hrv.red ? 'red' : delta <= THRESH.hrv.yellow ? 'yellow' : 'ok' });
  }
  const rhr = pos(used.restingHR), rhrBase = base('restingHR');
  if (rhr !== null && rhrBase) {
    const delta = rhr - rhrBase;
    signals.push({ key: 'rhr', label: 'Battito a riposo', value: rhr, base: rhrBase, delta, level: delta >= THRESH.rhr.red ? 'red' : delta >= THRESH.rhr.yellow ? 'yellow' : 'ok' });
  }
  const sleep = pos(used.sleepSecs), sleepBase = base('sleepSecs');
  if (sleep !== null) {
    const h = sleep / 3600;
    signals.push({ key: 'sleep', label: 'Sonno', value: sleep, base: sleepBase, delta: sleepBase === null ? null : sleep - sleepBase, level: h < THRESH.sleepH.red ? 'red' : h < THRESH.sleepH.yellow ? 'yellow' : 'ok' });
  }
  const isToday = used.date === todayISO;
  if (!signals.length) return { ...learning(daysOfData, used, 'Ancora nessun dato di recupero per oggi.'), isToday };

  const reds = signals.filter((s) => s.level === 'red').length;
  const yellows = signals.filter((s) => s.level === 'yellow').length;
  let state = reds >= 1 || yellows >= 2 ? 'red' : yellows === 1 ? 'yellow' : 'green';
  if (signals.length < 2 && state === 'red') state = 'yellow'; // con un solo segnale al massimo giallo

  const text = (s) => {
    if (s.key === 'hrv') return `HRV ${sign(s.delta)}${Math.abs(Math.round(s.delta * 100))}% sulla tua media`;
    if (s.key === 'rhr') return `battito a riposo ${sign(s.delta)}${Math.abs(Math.round(s.delta))} bpm`;
    return `sonno ${fmtSleep(s.value)}`;
  };
  const shown = signals.filter((s) => s.level !== 'ok');
  const headline = shown.length ? shown.map(text).join(' · ') : 'Tutto in linea con la tua media.';
  const advice = state === 'green' ? 'Oggi vai pure normale.' : state === 'yellow' ? 'Meglio un RIR in più, senza forzare.' : 'Oggi meglio una seduta leggera o recupero.';
  return { state, isToday, usedDate: used.date, daysOfData, signals, headline, advice };
}

/** Sonno suggerito per il check-in: sotto 6 h «bad», da 7,5 h «good», altrimenti «ok». */
export function sleepSuggestion(day) {
  const s = day ? pos(day.sleepSecs) : null;
  if (s === null) return null;
  return s < 6 * 3600 ? 'bad' : s >= 7.5 * 3600 ? 'good' : 'ok';
}
