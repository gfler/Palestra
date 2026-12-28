// Esportazioni: CSV per i fogli di calcolo e .ics per i calendari.
import { S, shift, gymDays, done, ratio, rec } from './data.js';

const cell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // un foglio non deve eseguirlo come formula
  return /[";\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csv = (rows) => `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
const STATUS = { todo: 'da dare', pass: 'superato', idoneo: 'idoneità', retry: 'da ripetere' };

export function daysCsv() {
  const days = [...new Set([...Object.keys(S.days), ...gymDays])].sort();
  return csv([['Data', 'Energia', ...S.habits.map((x) => x.name), 'Piano %'],
    ...days.map((d) => [d, rec(d).energy ?? '', ...S.habits.map((x) => (done(d, x.id) ? 1 : 0)), Math.round(ratio(d) * 100)])]);
}
export const examsCsv = () => csv([['Esame', 'CFU', 'Stato', 'Voto', 'Lode', 'Data'], ...S.exams.map((x) => [x.name, x.cfu, STATUS[x.status], x.status === 'pass' ? x.vote : '', x.lode ? 'sì' : '', x.date])]);
export const contactsCsv = () => csv([['Nome', 'Email', 'Stato', 'Aggiornato', 'Da ricontattare', 'Note'], ...S.contacts.map((c) => [c.name, c.email, c.state, c.date, c.next, c.note])]);

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// Le righe .ics non superano 75 byte: si spezzano con uno spazio a capo.
const fold = (line) => {
  let out = '', n = 0;
  for (const ch of line) { const b = new TextEncoder().encode(ch).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += ch; n += b; }
  return out;
};
export function examsIcs(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const events = S.exams.filter((x) => x.date).flatMap((x) => ['BEGIN:VEVENT', `UID:${x.id}@agenda`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${x.date.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${shift(x.date, 1).replaceAll('-', '')}`,
    `SUMMARY:${esc(`Esame ${x.name}`.trim())}`, 'END:VEVENT']);
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//agenda//IT', ...events, 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
}
