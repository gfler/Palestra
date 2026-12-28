// Ponte verso Android (Capacitor). Nel browser usa le funzioni web.
export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
let core;
const plugins = {};
async function plugin(name) {
  core ||= await import('./vendor/capacitor-core.js');
  // Il proxy di Capacitor risponde anche a «then»: restituirlo nudo da una funzione async
  // blocca la promessa per sempre, quindi va sempre incartato.
  return { p: (plugins[name] ||= core.registerPlugin(name)) };
}
export async function saveFile(name, text) {
  if (isNative()) {
    const { p: fs } = await plugin('Filesystem'), { p: share } = await plugin('Share');
    const r = await fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await share.share({ title: name, files: [r.uri] });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
}
/** Promemoria della domenica alle 19. Solo nell'APK. */
export async function sundayReminder(on) {
  const { p: n } = await plugin('LocalNotifications');
  await n.cancel({ notifications: [{ id: 2027 }] });
  if (!on) return true;
  if ((await n.requestPermissions()).display !== 'granted') return false;
  await n.schedule({ notifications: [{ id: 2027, title: 'Riepilogo della settimana', body: 'Com’è andata? Scegli le tre priorità.', isExactNotification: false, schedule: { on: { weekday: 1, hour: 19, minute: 0 }, allowWhileIdle: true } }] });
  return true;
}
export async function onBack(handler) {
  if (!isNative()) return;
  const { p: app } = await plugin('App');
  app.addListener('backButton', () => { if (!handler()) app.exitApp(); });
}

/** Calendario del telefono (include gli account Google sincronizzati). Solo nell'APK. */
export async function phoneEvents(from, to, ask) {
  const { p: cal } = await plugin('CapacitorCalendar');
  let state = (await cal.checkPermission({ scope: 'readCalendar' })).result;
  if (state !== 'granted' && ask) state = (await cal.requestReadOnlyCalendarAccess()).result;
  if (state !== 'granted') return null;
  return (await cal.listEventsInRange({ from, to })).result;
}
export async function phoneAdd(title, start, allDay) {
  const { p: cal } = await plugin('CapacitorCalendar');
  await cal.createEventWithPrompt({ title, startDate: start, endDate: start + (allDay ? 864e5 : 36e5), isAllDay: allDay });
}

/** Promemoria serale: programma i prossimi giorni, saltando quelli in `skip`. */
export async function eveningReminders(time, skip, ask) {
  const { p: n } = await plugin('LocalNotifications');
  const ids = Array.from({ length: 7 }, (_, i) => ({ id: 3000 + i }));
  await n.cancel({ notifications: ids });
  if (!time) return true;
  let state = (await n.checkPermissions()).display;
  if (state !== 'granted' && ask) state = (await n.requestPermissions()).display;
  if (state !== 'granted') return false;
  const [hh, mm] = time.split(':').map(Number);
  const list = ids.map(({ id }, i) => { const at = new Date(); at.setDate(at.getDate() + i); at.setHours(hh, mm, 0, 0); return { id, at }; })
    .filter((x) => x.at > new Date() && !skip.has(x.at.toLocaleDateString('sv-SE')))
    .map((x) => ({ id: x.id, title: 'Agenda 2027', body: 'Due minuti: segna com’è andata oggi.', isExactNotification: false, schedule: { at: x.at, allowWhileIdle: true } }));
  if (list.length) await n.schedule({ notifications: list });
  return true;
}
/** Copia automatica nei Documenti dell'app, una per giorno della settimana. */
export async function autoBackup(text) {
  const { p: fs } = await plugin('Filesystem');
  await fs.writeFile({ path: `agenda-backup/giorno-${new Date().getDay()}.json`, data: text, directory: 'DATA', encoding: 'utf8', recursive: true });
}
