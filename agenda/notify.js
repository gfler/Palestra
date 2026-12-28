// Cosa va notificato e quando. La programmazione vera sta in native.js.
import { S, shift, today, at, anyDone, short } from './data.js';
import { isNative, scheduleAll } from './native.js';

export function reminders(now = new Date()) {
  const out = [];
  const when = (d, h, m = 0) => { const x = at(d); x.setHours(h, m, 0, 0); return x; };
  const add = (id, date, title, body) => { if (date > now) out.push({ id, title, body, schedule: { at: date, allowWhileIdle: true } }); };
  if (S.remind) out.push({ id: 2027, title: 'Riepilogo della settimana', body: 'Com’è andata? Scegli le tre priorità.', schedule: { on: { weekday: 1, hour: 19, minute: 0 }, allowWhileIdle: true } });
  if (S.evening) {
    const [h, m] = S.evening.split(':').map(Number);
    for (let i = 0; i < 60; i++) {
      const d = shift(today(), i);
      if (!anyDone(d)) add(3000 + i, when(d, h, m), 'Agenda', 'Due minuti: segna com’è andata oggi.');
    }
  }
  if (S.alerts) {
    S.exams.filter((x) => x.date >= today() && (x.status === 'todo' || x.status === 'retry')).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 60)
      .forEach((x, i) => [14, 3, 1].forEach((n, j) => add(4000 + i * 3 + j, when(shift(x.date, -n), 9), `${x.name || 'Esame'}: ${n === 1 ? 'domani' : `tra ${n} giorni`}`, short(x.date))));
    S.contacts.map((c) => ({ c, d: c.state === 'Chiuso' ? '' : c.next || (c.state === 'Scritto' && c.date ? shift(c.date, 14) : '') }))
      .filter((x) => x.d && x.d >= today()).slice(0, 100)
      .forEach(({ c, d }, i) => add(5000 + i, when(d, 10), `Ricontatta ${c.name}`, c.next ? 'Hai segnato di risentirlo oggi.' : 'Due settimane senza risposta.'));
  }
  return out.map((x) => ({ ...x, isExactNotification: false }));
}

let chain = Promise.resolve(true), timer;
export function reschedule(ask = false) {
  if (!isNative()) return Promise.resolve(false);
  chain = chain.then(() => scheduleAll(reminders(), ask)).catch(() => false);
  return chain;
}
export function rescheduleSoon() { clearTimeout(timer); timer = setTimeout(() => reschedule(), 600); }
