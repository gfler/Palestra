// Fulcro → Google Sheets (metodo «Apps Script», non scade mai).
//
// Installazione (una volta sola, 3 minuti):
//  1. Apri il tuo Foglio Google → menu Estensioni → Apps Script.
//  2. Cancella tutto e incolla questo file. Cambia la CHIAVE qui sotto con una parola segreta tua.
//  3. Salva (icona disco) → Esegui il deployment → Nuovo deployment → tipo «App web».
//     - Esegui come: «Me»
//     - Chi ha accesso: «Chiunque»
//  4. Autorizza (Avanzate → Vai al progetto → Consenti). Copia l'URL che finisce con /exec.
//  5. In Fulcro: Impostazioni → Google Sheets → incolla URL e chiave → «Prova collegamento».
//
// Garmin (opzionale, Fulcro 4.1): Impostazioni progetto (ingranaggio) → Proprietà dello script → aggiungi
//  INTERVALS_KEY = la tua API key di intervals.icu (Impostazioni → Developer Settings). Poi ripubblica (riga sotto).
//
// Se modifichi lo script: Esegui il deployment → Gestisci deployment → matita → Versione: «Nuova versione».
// L'URL resta lo stesso.
const CHIAVE = 'cambiami';

// Gli unici fogli che lo script può leggere o scrivere.
const TABS = ['Log_Allenamenti', 'Riepilogo_Settimanale', 'Serie_Dettaglio', 'Schede', 'Dieta_Log', 'Dieta_Piano'];

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const req = JSON.parse(e.postData.contents);
    if (CHIAVE === 'cambiami' || !CHIAVE) throw new Error('La chiave nello script è ancora quella predefinita: cambia CHIAVE e ripubblica');
    if (String(req.key || '') !== CHIAVE) throw new Error('Chiave segreta errata: deve essere uguale a quella nello script');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = ss.getSpreadsheetTimeZone();
    if (['ensure', 'append', 'read', 'overwrite'].indexOf(req.op) >= 0 && TABS.indexOf(req.tab) < 0) throw new Error('Foglio non consentito: ' + req.tab);
    const tab = (name) => ss.getSheetByName(name) || ss.insertSheet(name);

    switch (req.op) {
      case 'ping':
        out = { ok: true, name: ss.getName() };
        break;
      case 'ensure':
        ensureHeader_(tab(req.tab), req.header);
        out = { ok: true };
        break;
      case 'append': {
        // un invio ripetuto (risposta persa per strada) non va scritto due volte
        const props = PropertiesService.getScriptProperties();
        const seen = JSON.parse(props.getProperty('BATCHES') || '[]');
        if (req.batch && seen.indexOf(req.batch) >= 0) { out = { ok: true, n: 0, duplicate: true }; break; }
        const sh = tab(req.tab);
        if (req.header) ensureHeader_(sh, req.header);
        const rows = req.rows || [];
        if (rows.length) {
          const w = Math.max.apply(null, rows.map((r) => r.length));
          const padded = rows.map((r) => r.concat(new Array(w - r.length).fill('')));
          sh.getRange(sh.getLastRow() + 1, 1, padded.length, w).setValues(safeRows_(padded));
          SpreadsheetApp.flush();
        }
        if (req.batch) props.setProperty('BATCHES', JSON.stringify(seen.concat([String(req.batch).slice(0, 40)]).slice(-150)));
        out = { ok: true, n: rows.length };
        break;
      }
      case 'read': {
        const sh = ss.getSheetByName(req.tab);
        if (!sh || sh.getLastRow() < 2) { out = { ok: true, values: [] }; break; }
        const values = sh.getRange(req.range || 'A2:Z').getValues()
          .filter((r) => r.some((c) => c !== ''))
          .map((r) => r.map((c) => (c && typeof c.getFullYear === 'function'
            ? Utilities.formatDate(c, tz, c.getFullYear() < 1901 ? 'HH:mm' : 'yyyy-MM-dd')
            : c)));
        out = { ok: true, values };
        break;
      }
      case 'overwrite': {
        const sh = tab(req.tab);
        sh.clearContents();
        const rows = req.rows || [];
        if (rows.length) {
          const w = Math.max.apply(null, rows.map((r) => r.length));
          sh.getRange(1, 1, rows.length, w).setValues(safeRows_(rows.map((r) => r.concat(new Array(w - r.length).fill('')))));
        }
        out = { ok: true };
        break;
      }
      case 'wellness': {
        // Garmin → intervals.icu → qui → Fulcro. La chiave di intervals.icu sta solo nelle Proprietà dello script.
        const ik = PropertiesService.getScriptProperties().getProperty('INTERVALS_KEY');
        if (!ik) throw new Error('Chiave intervals.icu mancante: Proprietà dello script → INTERVALS_KEY');
        const url = 'https://intervals.icu/api/v1/athlete/0/wellness?oldest=' + encodeURIComponent(req.from) + '&newest=' + encodeURIComponent(req.to);
        const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Basic ' + Utilities.base64Encode('API_KEY:' + ik) }, muteHttpExceptions: true });
        if (resp.getResponseCode() !== 200) throw new Error('intervals.icu ha risposto ' + resp.getResponseCode());
        out = { ok: true, days: JSON.parse(resp.getContentText()) };
        break;
      }
      case 'calendar': {
        // Usata dall'Agenda 2027: sola lettura degli eventi del calendario principale.
        const from = new Date(req.from + 'T00:00:00'), to = new Date(req.to + 'T23:59:59');
        const zone = Session.getScriptTimeZone(), events = [];
        CalendarApp.getDefaultCalendar().getEvents(from, to).slice(0, 300).forEach((ev) => {
          const all = ev.isAllDayEvent();
          const d = new Date((all ? ev.getAllDayStartDate() : ev.getStartTime()).getTime());
          const end = all ? ev.getAllDayEndDate() : new Date(ev.getEndTime().getTime() - 1);
          // un evento di più giorni compare in ognuno (massimo 60)
          for (let n = 0; n < 60; n++, d.setDate(d.getDate() + 1)) {
            const date = Utilities.formatDate(d, zone, 'yyyy-MM-dd');
            if (n && date > Utilities.formatDate(end, zone, 'yyyy-MM-dd')) break;
            if (all && n && d >= end) break;
            events.push({ title: ev.getTitle(), date, time: all || n ? '' : Utilities.formatDate(d, zone, 'HH:mm') });
          }
        });
        out = { ok: true, events };
        break;
      }
      default:
        throw new Error('Operazione sconosciuta: ' + req.op);
    }
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  } finally {
    try { lock.releaseLock(); } catch (e2) { /* niente */ }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, app: 'fulcro' })).setMimeType(ContentService.MimeType.JSON);
}

// Un testo che inizia con = + - @ diventerebbe una formula: l'apostrofo lo tiene testo (e non si vede).
function safeRows_(rows) {
  return rows.map((r) => r.map((c) => (typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? "'" + c : c)));
}

function ensureHeader_(sh, header) {
  if (!header || !header.length) return;
  const first = sh.getRange(1, 1, 1, header.length).getValues()[0];
  if (!first.some((c) => String(c).trim() !== '')) {
    sh.getRange(1, 1, 1, header.length).setValues(safeRows_([header])).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
}
