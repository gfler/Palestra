// Ponte verso Android (Capacitor). Nel browser usa le funzioni web.
export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
let core;
const plugins = {};
async function plugin(name) {
  core ||= await import('./vendor/capacitor-core.js');
  return (plugins[name] ||= core.registerPlugin(name));
}
export async function saveFile(name, text) {
  if (isNative()) {
    const fs = await plugin('Filesystem'), share = await plugin('Share');
    const r = await fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await share.share({ title: name, files: [r.uri] });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
}
/** Promemoria della domenica alle 19. Solo nell'APK. */
export async function sundayReminder(on) {
  const n = await plugin('LocalNotifications');
  await n.cancel({ notifications: [{ id: 2027 }] });
  if (!on) return true;
  if ((await n.requestPermissions()).display !== 'granted') return false;
  await n.schedule({ notifications: [{ id: 2027, title: 'Riepilogo della settimana', body: 'Com’è andata? Scegli una cosa da cambiare.', schedule: { on: { weekday: 1, hour: 19, minute: 0 }, allowWhileIdle: true } }] });
  return true;
}
export async function onBack(handler) {
  if (!isNative()) return;
  const app = await plugin('App');
  app.addListener('backButton', () => { if (!handler()) app.exitApp(); });
}

/** Calendario del telefono (include gli account Google sincronizzati). Solo nell'APK. */
export async function phoneEvents(from, to, ask) {
  const cal = await plugin('CapacitorCalendar');
  let state = (await cal.checkPermission({ scope: 'readCalendar' })).result;
  if (state !== 'granted' && ask) state = (await cal.requestReadOnlyCalendarAccess()).result;
  if (state !== 'granted') return null;
  return (await cal.listEventsInRange({ from, to })).result;
}
export async function phoneAdd(title, start, allDay) {
  const cal = await plugin('CapacitorCalendar');
  await cal.createEventWithPrompt({ title, startDate: start, endDate: start + (allDay ? 864e5 : 36e5), isAllDay: allDay });
}
