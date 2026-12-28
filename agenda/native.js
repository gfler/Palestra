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
export async function saveFile(name, text, mime = 'application/json') {
  if (isNative()) {
    const { p: fs } = await plugin('Filesystem'), { p: share } = await plugin('Share');
    const r = await fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
    await share.share({ title: name, files: [r.uri] });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export async function onBack(handler) {
  if (!isNative()) return;
  const { p: app } = await plugin('App');
  app.addListener('backButton', () => { if (!handler()) app.exitApp(); });
}
/** Vibrazione breve: 'light' per un tocco, 'success' per un traguardo. */
export async function haptic(kind) {
  try {
    if (!isNative()) { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(kind === 'success' ? [30, 50, 60] : 12); return; }
    const { p } = await plugin('Haptics');
    if (kind === 'success') await p.notification({ type: 'SUCCESS' }); else await p.impact({ style: 'LIGHT' });
  } catch { /* senza vibrazione */ }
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

const ours = (id) => id === 2027 || (id >= 3000 && id < 6000);
/** Sostituisce tutte le notifiche dell'agenda con `list`. false = permesso mancante. */
export async function scheduleAll(list, ask) {
  const { p: n } = await plugin('LocalNotifications');
  let state = (await n.checkPermissions()).display;
  if (state !== 'granted' && ask) state = (await n.requestPermissions()).display;
  const pending = (await n.getPending()).notifications.filter((x) => ours(+x.id)).map((x) => ({ id: +x.id }));
  if (pending.length) await n.cancel({ notifications: pending });
  if (state !== 'granted') return false;
  if (list.length) await n.schedule({ notifications: list });
  return true;
}

/** Copia automatica nei Documenti dell'app, una per giorno della settimana. */
export async function autoBackup(text) {
  const { p: fs } = await plugin('Filesystem');
  await fs.writeFile({ path: `agenda-backup/giorno-${new Date().getDay()}.json`, data: text, directory: 'DATA', encoding: 'utf8', recursive: true });
}
export async function listBackups() {
  if (!isNative()) return [];
  const { p: fs } = await plugin('Filesystem');
  let files;
  try { files = (await fs.readdir({ path: 'agenda-backup', directory: 'DATA' })).files; } catch { return []; }
  const out = [];
  for (const f of files) {
    try {
      const text = (await fs.readFile({ path: `agenda-backup/${f.name}`, directory: 'DATA', encoding: 'utf8' })).data;
      const j = JSON.parse(text);
      out.push({ label: `file ${f.name.replace('.json', '').replace('-', ' ')}`, saved: j.saved || (f.mtime ? new Date(f.mtime).toISOString() : ''), days: Object.keys(j.data.days || {}).length, read: async () => text });
    } catch { /* copia illeggibile: si salta */ }
  }
  return out;
}
