# Fulcro 4.1 «Salute» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portare in Fulcro i dati Garmin (via intervals.icu), mostrare «Stato di oggi», un semaforo di recupero che precompila il check-in, e uno stile "fluid glass" leggero.

**Architecture:** Apps Script (già collegato al foglio) fa da ponte verso intervals.icu e tiene la chiave; `garmin.js` scarica e mette in cache i giorni; `readiness.js` (funzioni pure) calcola il semaforo; `viewHealth.js` lo disegna; `checkin.js` lo usa come proposta. Il vetro è solo CSS (`glass.css`) su tre superfici, con degrado automatico.

**Tech Stack:** JavaScript ES Modules senza build, CSS, Google Apps Script, Capacitor (APK). Test con `node --test` (Node 22) per la logica pura e Playwright (Python) per la prova a schermo.

**Spec:** `docs/superpowers/specs/2026-12-02-fulcro-salute-garmin-design.md`

## Global Constraints

- App 100% client-side, ES Modules, nessun build, nessuna dipendenza nuova a runtime.
- **Nessuna chiave** di intervals.icu nel codice né nel `localStorage`: sta solo nelle Proprietà dello script (`INTERVALS_KEY`).
- Il semaforo non cambia mai carichi, serie o scheda da solo: solo una proposta confermata con un tocco.
- Soglie: HRV −10% giallo / −20% rosso vs mediana 28 giorni; battito a riposo +4 bpm giallo / +7 rosso; sonno sotto 6 h giallo / sotto 5 h rosso. Rosso se ≥1 segnale rosso o ≥2 gialli; giallo se 1 giallo; con meno di 2 segnali disponibili al massimo giallo. Servono almeno 10 giorni di dati nei 28 precedenti, altrimenti stato «learning».
- Movimento: solo transform/opacity; `backdrop-filter` ammesso **solo** su scheda «Stato di oggi», barra in basso, pannelli `.sheet`. Con «riduci movimento» niente animazioni nuove e vetro piatto.
- Non modificare `motion.js` né l'aspetto della base 4.0.
- Ogni file JS nuovo va in `SHELL` di `sw.js` e `VERSION` sale a `'v13'`; `APP_VERSION` in `nav.js` diventa `'4.1'`.
- Testi in italiano, segno meno `−` (U+2212) nei delta.
- Ogni commit finisce con le due righe di attribuzione richieste dalla sessione (Co-Authored-By e Claude-Session). Lavorare su un ramo `fulcro-4.1-salute`; il repository non è pushabile da qui, la consegna è uno zip.

## Review Focus

- Nessun dato / array vuoto → stato «learning», mai eccezioni (test in Task 1).
- Campi `null` (orologio non indossato di notte) → quel segnale è ignorato, non conta come 0 (Task 1).
- Dati di oggi non ancora arrivati → si usa l'ultimo giorno e la scheda dice «ieri» (Task 1, Task 4).
- Mediana HRV = 0 o assente → nessuna divisione per zero (Task 1).
- Giorno in formato `aaaa-mm-gg` locale, mai da `toISOString()`: vicino a mezzanotte non deve scegliere il giorno sbagliato (Task 2).
- Script non raggiungibile / chiave errata → si mostra la cache con «aggiornato alle hh:mm» e nessun blocco dell'app (Task 2, Task 4).

---

### Task 1: Semaforo (logica pura) — `readiness.js`

**Files:**
- Create: `readiness.js`, `tests/readiness.test.mjs`

**Interfaces:**
- Produces:
  - `type Day = { date: string /* 'aaaa-mm-gg' */, sleepSecs: number|null, hrv: number|null, restingHR: number|null, steps: number|null }`
  - `median(values: number[]): number|null`
  - `computeReadiness(days: Day[], todayISO: string): { state: 'learning'|'green'|'yellow'|'red', isToday: boolean, usedDate: string|null, daysOfData: number, signals: {key:'hrv'|'rhr'|'sleep', label:string, value:number, base:number|null, delta:number|null, level:'ok'|'yellow'|'red'}[], headline: string, advice: string }`
  - `sleepSuggestion(day: Day|null): 'bad'|'ok'|'good'|null` — sotto 6 h `bad`, da 7,5 h `good`, altrimenti `ok` (scelta del piano)
  - `THRESH` esportato con le soglie dei Global Constraints.

- [ ] **Step 1: Ramo e test che falliscono.** `git checkout -b fulcro-4.1-salute`. In `tests/readiness.test.mjs` (usa `node:test` e `node:assert/strict`, import da `../readiness.js`) scrivi un helper `mk(n, over)` che crea `n` giorni consecutivi finiti il 2026-12-01 con `{hrv:60, restingHR:50, sleepSecs:27000}` e `over` applicabile all'ultimo giorno. Test, con queste asserzioni:
  - `learning con 9 giorni`: `computeReadiness(mk(9), '2026-12-01').state === 'learning'`, `daysOfData === 8`, nessun colore.
  - `array vuoto`: `computeReadiness([], '2026-12-01').state === 'learning'` senza eccezioni.
  - `verde stabile`: 14 giorni identici → `'green'`.
  - `giallo HRV`: ultimo giorno `hrv:53` → `'yellow'`; `hrv:49` → `'yellow'` e `headline` contiene `HRV −18%`.
  - `rosso HRV`: `hrv:47` → `'red'`.
  - `due gialli = rosso`: `hrv:53, restingHR:55` → `'red'`.
  - `sonno`: `sleepSecs:19800` (5 h 30) → `'yellow'`; `16200` (4 h 30) → `'red'`; `headline` per `20400` contiene `5 h 40`.
  - `battito`: `restingHR:54` → giallo, `restingHR:57` → rosso.
  - `un solo segnale disponibile` (hrv e sleepSecs `null` in tutti i giorni, restingHR 58 oggi) → `'yellow'` (mai rosso).
  - `oggi mancante`: ultimo giorno è `2026-11-30` e `todayISO='2026-12-01'` → `isToday === false`, `usedDate === '2026-11-30'`.
  - `campi null`: `hrv:null` oggi → segnale `hrv` assente da `signals`, nessuna eccezione.
  - `mediana HRV 0`: tutti i giorni `hrv:0` → nessun `NaN`/`Infinity` in `signals`.
  - `sleepSuggestion`: `21600→'ok'` (6 h), `19800→'bad'`, `28800→'good'`, `null→null`.

- [ ] **Step 2: Verifica che falliscano.** Run: `node --test tests/` → FAIL (modulo mancante).

- [ ] **Step 3: Implementa `readiness.js`.** Mediana sui 28 giorni precedenti al giorno usato, escludendo i `null`; i giorni con `0` per `hrv`/`restingHR`/`sleepSecs` sono trattati come `null`. `daysOfData` = giorni distinti dei 28 precedenti con almeno un segnale tra hrv, restingHR, sleepSecs. Giorno usato: quello di `todayISO` se presente, altrimenti l'ultimo con `date < todayISO`. `headline` elenca i segnali non ok (altrimenti tutti), es. `HRV −18% sulla tua media · sonno 5 h 40`; formato sonno `${h} h ${mm}` con minuti a due cifre. `advice`: verde `Oggi vai pure normale.`, giallo `Meglio un RIR in più, senza forzare.`, rosso `Oggi meglio una seduta leggera o recupero.`, learning `Sto imparando la tua norma (${n}/10 giorni).`. Aggiungi in cima la nota di costante `THRESH`.

- [ ] **Step 4: Verifica che passino.** Run: `node --test tests/` → tutti PASS.

- [ ] **Step 5: Commit.** `git add readiness.js tests/readiness.test.mjs && git commit -m "feat: semaforo di recupero (logica pura)"` (con le righe di attribuzione).

---

### Task 2: Ponte dati — Apps Script + `garmin.js`

**Files:**
- Modify: `apps-script/Code.gs` (nuovo `case 'wellness'` nello `switch`), `sheetsSync.js` (esporta `scall`)
- Create: `garmin.js`, `tests/garmin.test.mjs`

**Interfaces:**
- Consumes: `isScriptUrl`, `getSettings` da `sheetsSync.js`.
- Produces:
  - `sheetsSync.js`: `export { scall as callScript }` (stessa funzione, firma `callScript(payload): Promise<object>`).
  - `garmin.js`:
    - `localISO(d?: Date): string` — `aaaa-mm-gg` locale (formato `sv-SE`, mai `toISOString`).
    - `normalizeDay(raw: object): Day | null` (tipo `Day` del Task 1) — `id`→`date`; null se manca la data; `hrv`, `restingHR`, `sleepSecs` null se non finiti o ≤ 0; `steps` null se non finito o < 0.
    - `isGarminConfigured(): boolean` — vero se `isScriptUrl(getSettings().scriptUrl)`.
    - `getCached(): { days: Day[], updatedAt: number|null }` (chiave `localStorage` `fulcro.health`).
    - `refresh({ force?: boolean }): Promise<{ days: Day[], updatedAt: number|null, error: Error|null }>` — non lancia mai; chiama `callScript({ op:'wellness', from, to })` con `from` = 35 giorni fa; aggiorna la cache solo a successo; salta la chiamata se la cache ha meno di 3 ore e contiene oggi, oppure se prima delle 07:00 e contiene ieri, salvo `force`.

- [ ] **Step 1: Test che falliscono (`tests/garmin.test.mjs`).** `normalizeDay({id:'2026-12-01',hrv:61.2,restingHR:49,sleepSecs:25000,steps:8000})` → `{date:'2026-12-01',hrv:61.2,restingHR:49,sleepSecs:25000,steps:8000}`; `normalizeDay({id:'2026-12-01',hrv:0,restingHR:null,sleepSecs:'x',steps:-1})` → hrv/restingHR/sleepSecs/steps tutti `null`; `normalizeDay({})` → `null`; `localISO(new Date(2026,11,1,0,5))` → `'2026-12-01'` (mezzanotte locale, anche con `TZ=Pacific/Kiritimati`). `garmin.js` non deve toccare `document`/`window` all'import (può importare `sheetsSync.js` staticamente: non ha import né accessi al DOM a livello di modulo) così i test girano in Node.

- [ ] **Step 2: Verifica che falliscano.** Run: `node --test tests/` → FAIL.

- [ ] **Step 3: Implementa `garmin.js`** come da interfacce. Mappa dei campi di intervals.icu: `id→date, sleepSecs, hrv, restingHR, steps` (nomi da confermare con la chiave vera: se sono diversi si cambia solo `normalizeDay`).

- [ ] **Step 4: Verifica.** Run: `node --test tests/` e `TZ=Pacific/Kiritimati node --test tests/garmin.test.mjs` → PASS.

- [ ] **Step 5: Apps Script.** In `Code.gs` aggiungi `case 'wellness'`: legge `INTERVALS_KEY` da `PropertiesService.getScriptProperties()` (se manca: errore `Chiave intervals.icu mancante: Proprietà dello script → INTERVALS_KEY`); `UrlFetchApp.fetch('https://intervals.icu/api/v1/athlete/0/wellness?oldest=' + req.from + '&newest=' + req.to, { headers: { Authorization: 'Basic ' + Utilities.base64Encode('API_KEY:' + key) }, muteHttpExceptions: true })`; se il codice non è 200 → errore `intervals.icu ha risposto <codice>`; altrimenti `out = { ok: true, days: JSON.parse(body) }`. Nessuna scrittura sul foglio (scelta del piano: il tab `Salute_Garmin` è rimandato). Aggiorna il commento in testa a `Code.gs` con il passo «Proprietà dello script → `INTERVALS_KEY`» e ricorda di ripubblicare come nuova versione.

- [ ] **Step 6: `sheetsSync.js`:** aggiungi `export { scall as callScript };` sotto la definizione di `scall`. `refresh` mappa `res.days` con `normalizeDay`, scarta i `null`, ordina per `date`.

- [ ] **Step 7: Commit.** `git add garmin.js tests/garmin.test.mjs sheetsSync.js apps-script/Code.gs && git commit -m "feat: ponte Garmin via Apps Script e cache dei dati"`.

---

### Task 3: Impostazioni — collegamento Garmin

**Files:**
- Modify: `index.html` (nuova sezione nel `<dialog id="settings">`, dopo il blocco Google Sheets), `app.js` o `nav.js` (chiamata a `bindGarminSettings()` in `bindSettings`)
- Modify: `garmin.js` (aggiunge `bindGarminSettings`)

**Interfaces:**
- Consumes: `refresh`, `isGarminConfigured` (Task 2); `rollStatus` da `kokonut.js`.
- Produces: `bindGarminSettings(): void` in `garmin.js` (importa `dom.js`/`kokonut.js` dentro la funzione, così i test Node non si rompono).

- [ ] **Step 1: Markup.** In `index.html`, `<h3>Garmin (via intervals.icu)</h3>` con `ol.steps` di 4 passi: (1) su intervals.icu collega Garmin con «Attività», «Salute» e «Allenamenti pianificati» attivi; (2) Impostazioni di intervals.icu → Developer Settings → copia la API key; (3) nello script del foglio: Impostazioni progetto → Proprietà dello script → aggiungi `INTERVALS_KEY`; (4) ripubblica lo script come nuova versione. Poi un bottone `#btnGarmin` «Prova collegamento Garmin» e un badge `#garminStatus` (classe del badge di Sheets).

- [ ] **Step 2: Logica.** `bindGarminSettings()` collega `#btnGarmin` a `refresh({force:true})` e mostra con `rollStatus` «Collegato · n giorni, ultimo aggiornamento hh:mm» oppure il messaggio d'errore dello script (chiave errata, chiave Garmin mancante, offline). Se `isGarminConfigured()` è falso il bottone spiega di compilare prima l'URL dello script.

- [ ] **Step 3: Verifica a schermo** (Playwright, vedi Task 4 Step 1 per l'ambiente): apri Impostazioni, intercetta la POST allo script con `page.route` e rispondi `{ok:true,days:[{id:'2026-12-01',hrv:60,restingHR:50,sleepSecs:27000,steps:9000}]}` → il badge dice «Collegato · 1 giorno». Poi rispondi `{ok:false,error:'Chiave intervals.icu mancante: …'}` → il badge mostra quel testo.

- [ ] **Step 4: Commit.** `git commit -m "feat: impostazioni Garmin con prova collegamento"`.

---

### Task 4: «Stato di oggi» — `viewHealth.js`

**Files:**
- Create: `viewHealth.js`, `tests/e2e/salute.py`
- Modify: `viewTrain.js` (`renderHome`, riga ~260), `styles.css` (stili della scheda, senza vetro)

**Interfaces:**
- Consumes: `getCached`, `refresh`, `localISO`, `isGarminConfigured` (Task 2); `computeReadiness` (Task 1); `lineChart` (`charts.js`); `openSheet`, `h`, `fmtNum` (`dom.js`); `countKpis` (`motion.js`).
- Produces:
  - `mountHealthCard(host: HTMLElement): void` — disegna subito dalla cache, poi chiama `refresh()` e ridisegna sullo stesso `host`; non disegna nulla se `!isGarminConfigured()` e la cache è vuota.
  - `openHealthSheet(days: Day[]): void` — pannello con 4 `lineChart` (sonno in ore, HRV, battito a riposo, passi) sugli ultimi 28 giorni; punti `{t, v, caption}`.
  - `getTodayReadiness(): { result: ReturnType<typeof computeReadiness>, day: Day|null } | null` — per il Task 5.

- [ ] **Step 1: Ambiente e test a schermo che falliscono.** `tests/e2e/salute.py`: server `python3 -m http.server 8123` dalla radice; Playwright Chromium viewport 390×844; imposta in `localStorage` l'URL dello script (chiave `fulcro.scriptUrl`, valore JSON-stringificato) a `https://script.google.com/macros/s/test/exec`; `page.route` sulla POST allo script risponde con 30 giorni finti (ultimi: hrv 49, restingHR 54, sleepSecs 19800, steps 7000). Asserzioni: nella vista Allenamento esiste `.health-card` con il testo `Stato di oggi`, una sfera `.hs-orb[data-state="yellow"]`, e il testo `HRV −18%`. Secondo scenario: la route risponde `{ok:false,error:'x'}` con cache già piena → la scheda resta visibile e mostra `aggiornato alle`. Terzo: giorni solo fino a ieri → la scheda contiene `ieri`. Salva screenshot in `/tmp/salute-*.png`.

- [ ] **Step 2: Verifica che falliscano.** Run: `python3 tests/e2e/salute.py` → FAIL (`.health-card` assente). Se Playwright o Chromium mancano: `pip install playwright --break-system-packages && playwright install chromium`.

- [ ] **Step 3: Implementa `viewHealth.js`.** Scheda `section.card.health-card.glass` (la classe `glass` la stilizza il Task 6; qui resta una card normale): in alto sfera `.hs-orb[data-state]` + titolo `Stato di oggi` + `headline` e `advice` + riga «Indicazione orientativa, decidi tu»; sotto 4 `.kpi` (sonno, HRV, battito a riposo, passi) con freccia verso la mediana. Etichetta `ieri` se `!isToday`, `aggiornato alle hh:mm` se l'ultimo `refresh` ha dato errore, `Sto imparando la tua norma (n/10 giorni)` se `learning` (senza colore). Un tocco sulla scheda apre `openHealthSheet`.

- [ ] **Step 4: Inserisci in `viewTrain.js`.** In `renderHome`, aggiungi come primo elemento di `nodes` un `h('div', { class: 'health-host' })` e chiama `mountHealthCard(host)` dopo che i nodi sono nel DOM (stesso punto in cui `renderHome` li appende). `render()` non deve rifare la chiamata di rete a ogni ridisegno: usa `refresh()` senza `force`.

- [ ] **Step 5: Verifica.** Run: `python3 tests/e2e/salute.py` → PASS; guarda gli screenshot per controllare layout a 390 px.

- [ ] **Step 6: Commit.** `git commit -m "feat: scheda Stato di oggi e pannello andamento"`.

---

### Task 5: Check-in e allenamento adattato

**Files:**
- Modify: `checkin.js`, `viewTrain.js` (chiamata a `openCheckin`, riga ~282, e `startWorkout`, riga ~190), `store.js` (`cleanWorkout`, riga ~57)

**Interfaces:**
- Consumes: `getTodayReadiness` (Task 4); `sleepSuggestion` (Task 1).
- Produces:
  - `openCheckin(dayName: string, opts?: { readiness?: ReturnType<typeof getTodayReadiness> }): Promise<{energy,sleep,pain,light:boolean}|null|false>`
  - `applyCheckin(W, c)`: `tired` è vero anche quando `c.light === true`.
  - `startWorkout(program, day, { deload, checkin, readiness })`: salva `W.readiness = { state, date }` quando `readiness` è dato.
  - `cleanWorkout`: conserva `readiness: { state: str(…,10), date: str(…,10) }` e `checkin.light: !!…`.

- [ ] **Step 1: Test a schermo che falliscono** (estendi `tests/e2e/salute.py`). Scenario rosso (hrv 47): tocca un giorno della scheda → il pannello check-in mostra il sonno preselezionato «Scarso» (sleepSecs 19800) e la riga `Oggi ti consiglio la seduta leggera` con il bottone `Usa seduta leggera`. Tocca «Inizia» **senza** il bottone → nessun esercizio contiene `Oggi energia bassa` (nessuna modifica automatica). Ripeti toccando il bottone → compare `Oggi energia bassa: fermati alla base del range`. Dopo aver terminato/salvato l'allenamento e ricaricato la pagina, `localStorage` (dati allenamenti) contiene `"readiness":{"state":"red"`. Scenario verde: nessuna riga di consiglio.

- [ ] **Step 2: Verifica che falliscano.** Run: `python3 tests/e2e/salute.py` → FAIL sui nuovi punti.

- [ ] **Step 3: Implementa.** In `checkin.js`: precompila `val.sleep` con `sleepSuggestion(day)` se non null; se `readiness.result.state === 'red'` aggiungi sotto i gruppi una riga con `headline` e un bottone `Usa seduta leggera` che imposta `val.light = true` e lo evidenzia (`aria-pressed`); `val.light` parte `false`. In `applyCheckin` aggiungi `c.light ||` alla condizione `tired`. In `viewTrain.js` passa `{ readiness: getTodayReadiness() }` a `openCheckin` e `readiness` a `startWorkout`. In `store.js` conserva i due campi.

- [ ] **Step 4: Verifica.** Run: `python3 tests/e2e/salute.py` → PASS; `node --test tests/` → PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat: il semaforo precompila il check-in e propone la seduta leggera"`.

---

### Task 6: Fluid glass

**Files:**
- Create: `glass.css`, `glass.js`
- Modify: `index.html` (link a `glass.css` dopo `styles.css`), `kokonut.js` (`smoothTabs`, goccia), `nav.js` (chiama `glassGuard()` in `init`), `viewHealth.js` (riflesso che segue il dito)

**Interfaces:**
- Produces: `glassGuard(): void` in `glass.js` — per 3 secondi dopo il primo ridisegno misura i frame con `requestAnimationFrame`; se la media supera 24 ms imposta `document.documentElement.dataset.glass = 'flat'`. Non fa nulla se `prefers-reduced-motion` (in quel caso imposta subito `flat`).

- [ ] **Step 1: Verifica che oggi non ci sia vetro.** Run: `grep -c "glass" styles.css` → 0.

- [ ] **Step 2: `glass.css`.** Classe `.glass`: sfondo `linear-gradient(135deg, rgba(255,255,255,.10), rgba(255,255,255,.03))` su `rgba(24,26,22,.55)`, `backdrop-filter: blur(18px) saturate(160%)` (con prefisso `-webkit-`), bordo 1 px `rgba(255,255,255,.14)` con lato alto `.28`, `box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 10px 30px rgba(0,0,0,.35)`. Applicata **solo** a: `.health-card`, `.tabbar`, `dialog.sheet` (con selettori che sovrascrivono il fondo opaco esistente di `.tabbar`). Degrado: `[data-glass="flat"] .glass, @media (prefers-reduced-motion: reduce), @supports not (backdrop-filter: blur(1px))` → `backdrop-filter: none` e fondo pieno `rgba(24,26,22,.96)`. Respiro: `.hs-orb { animation: hs-breathe 4s ease-in-out infinite }` con keyframe `scale(1)→scale(1.04)`, disattivato con «riduci movimento». Riflesso: `.health-card::after` è un blob chiaro posizionato con `transform: translate3d(var(--gx,0), var(--gy,0), 0)`.

- [ ] **Step 3: Goccia liquida in `kokonut.js`.** In `smoothTabs.place()`, quando non è il primo posizionamento e il movimento non è ridotto, sostituisci la transizione CSS con `ind.animate([...])`: dal `translate` vecchio al nuovo passando per `scaleX(1.35)` a metà (`offset: .45`), durata 420 ms, easing `EASE` già definito nel file, solo `transform`. Gli indicatori `.ind-seg`/`.ind-chip`/`.ind-page` non cambiano comportamento: la goccia vale solo per `.ind-tab`.

- [ ] **Step 4: Riflesso in `viewHealth.js`.** Su `pointermove` della scheda imposta `--gx/--gy` (relativi al centro, max ±40 px) con `requestAnimationFrame`; torna a 0 al rilascio.

- [ ] **Step 5: `glass.js` + `nav.js`.** Implementa `glassGuard()` e chiamalo in `init()` dopo `splash()`.

- [ ] **Step 6: Verifica.** `grep -c "backdrop-filter" glass.css` conta solo le tre superfici più la regola di degrado; `python3 tests/e2e/salute.py` ancora PASS; aggiungi nel test uno screenshot con `emulate_media(reduced_motion='reduce')` e asserisci `getComputedStyle(.health-card).backdropFilter === 'none'`.

- [ ] **Step 7: Commit.** `git commit -m "feat: fluid glass leggero con degrado automatico"`.

---

### Task 7: Rilascio 4.1

**Files:**
- Modify: `sw.js`, `nav.js`, `README.md`

- [ ] **Step 1:** In `sw.js` aggiungi a `SHELL` `'garmin.js', 'readiness.js', 'viewHealth.js', 'glass.js', 'glass.css'` e porta `VERSION` a `'v13'`; in `nav.js` `APP_VERSION = '4.1'`.
- [ ] **Step 2:** In `README.md` aggiungi «Novità 4.1 — Salute»: come collegare Garmin (i 4 passi del Task 3), come si legge il semaforo, soglie, che la chiave resta nello script, e che il vetro si disattiva da solo se l'app va a scatti. Nota che `android-app/build-web.sh` copia già i nuovi file.
- [ ] **Step 3: Verifica finale.** Run: `node --test tests/` → PASS; `python3 tests/e2e/salute.py` → PASS; `node --check` su ogni `*.js` nuovo → nessun errore.
- [ ] **Step 4: Commit** `git commit -m "chore: Fulcro 4.1 (cache offline, versione, README)"`, poi crea `Fulcro-4.1-Salute.zip` con tutto il progetto (senza `.git` e `node_modules`) in `/home/claude/outputs/` e consegnalo con `SendUserFile`.
