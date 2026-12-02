# Fulcro 4.1 — «Salute»: dati Garmin, semaforo di recupero, vetro fluido

Data: 2 dicembre 2026 · Stato: **da approvare** · Dimensione: progetto (extra 4.1, la base 4.0 non cambia)

## 1. Intenzione
Giuseppe si allena solo con Fulcro. Ha un Garmin che registra il resto della giornata. Vuole che Fulcro:
1. **mostri** i dati di salute (sonno, HRV, battito a riposo, passi) come "Stato di oggi" e come andamento;
2. **dica se oggi ha senso allenarsi** normale, più leggero o recuperare (semaforo);
3. **adatti la seduta** in base a quei dati;
4. abbia **animazioni curate in stile "fluid glass"**.

Perché: decidere con dati reali, non a sensazione, quando spingere e quando alleggerire, dentro la stessa app che usa per allenarsi.

## 2. Obiettivi, non-obiettivi, anti-obiettivi
**Obiettivi**
- Dati Garmin letti in automatico, senza lavoro manuale dopo la configurazione iniziale.
- Un semaforo semplice, spiegabile ("HRV −18% sulla tua media") e prudente.
- Adattamento solo come **proposta** confermata con un tocco.
- Vetro fluido bello ma leggero: 60 fps su telefono medio.

**Non-obiettivi**
- Nessun allenamento registrato dal Garmin; nessun invio di schede all'orologio.
- Nessuna lettura di serie/ripetizioni dal Garmin.
- Nessun server nuovo, nessun account a pagamento.
- Niente tappa «Corpo» (peso, misure, foto), già scartata.

**Anti-obiettivi (sarebbe un fallimento anche se funziona)**
- Cambiare carichi, serie o scheda **senza** che lui tocchi nulla (contraddice la sua regola «niente aumenti automatici»).
- Dare al semaforo un tono da diagnosi medica.
- Rallentare l'app o scaricare la batteria con il vetro.
- Toccare l'aspetto o il comportamento della base 4.0 (animazioni di `motion.js` incluse).

## 3. Vincoli (dal codice attuale)
- App 100% client-side, ES Modules, nessun build; GitHub Pages + APK Capacitor (`android-app/`).
- Google Sheets via Apps Script (`apps-script/Code.gs`, `sheetsSync.js`), URL `/exec` + chiave segreta.
- Check-in già presente: `checkin.js` (`openCheckin`, `applyCheckin`), chiamato da `viewTrain.js` quando si sceglie il giorno.
- Regole di movimento (`motion.js`): solo transform/opacity, rispetto di «riduci movimento». Il vetro usa `backdrop-filter`: **eccezione dichiarata e limitata a tre superfici**.
- File nuovi vanno aggiunti a `SHELL` in `sw.js` (e alzata `VERSION`); `android-app/build-web.sh` copia già `*.js` e `*.css` dalla radice, quindi non serve toccarlo.
- Il repository è pubblico: **nessuna chiave** di intervals.icu nel codice o nel `localStorage`.

## 4. Approcci considerati
**Dove avviene la lettura dei dati**
- A. Fulcro chiama intervals.icu direttamente. Semplice, ma la chiave starebbe nel telefono e nel browser possono esserci blocchi (CORS) non verificabili da qui.
- **B. Apps Script come ponte (scelto, scelta mia).** Una nuova operazione `wellness` in `Code.gs` chiama intervals.icu con la chiave salvata nelle Proprietà dello script, e restituisce i giorni a Fulcro; opzionalmente li archivia nel tab `Salute_Garmin`. Riusa il collegamento che non scade, niente CORS, la chiave non lascia Google.
- C. Import manuale di file da Garmin. Scartato: lavoro a mano ogni giorno.
Dietro tutto c'è il percorso Garmin Connect → intervals.icu (integrazione ufficiale, gratuita), da attivare una volta con «Attività», «Salute/wellness» attivi.

**Come si calcola il semaforo**
- **Baseline personale a 28 giorni (scelta mia):** si confronta oggi con la **mediana** degli ultimi 28 giorni di Giuseppe. Si adatta a lui, non a medie di popolazione.
- Soglie fisse di popolazione: scartato, valori Garmin molto individuali.
- Usare l'indice di prontezza di Garmin: scartato, non è detto che arrivi via intervals.icu e non sarebbe spiegabile.

**Stile del vetro**
- **CSS (blur + saturazione + bordo luminoso + riflesso) con goccia liquida sull'indicatore (scelta mia).**
- Filtro SVG di rifrazione (`feDisplacementMap`) su tutto: scartato, pesante e non uniforme tra dispositivi. Resta come possibile extra solo sulla scheda "Stato di oggi" se i test su telefono lo permettono.

## 5. Design

### 5.1 Dati (livello 1)
- `Code.gs`: nuova op `wellness` `{ key, from, to }` → chiama `GET https://intervals.icu/api/v1/athlete/0/wellness?oldest=…&newest=…` con autenticazione Basic (utente `API_KEY`, password = chiave intervals salvata in `PropertiesService.getScriptProperties()` come `INTERVALS_KEY`). Restituisce un array di giorni con i campi disponibili tra: sonno (secondi), HRV, battito a riposo, passi. Campi mancanti = `null`.
- `garmin.js` (nuovo): `fetchWellness(days)` via lo stesso URL `/exec` già configurato; cache in `localStorage` (`fulcro.health`) con data dell'ultimo aggiornamento; riaggiorna all'apertura dell'app e dopo le 07:00 se i dati di oggi mancano; funziona offline con la cache.
- Impostazioni → nuova voce «Garmin (via intervals.icu)»: guida in 4 passi, pulsante «Prova collegamento», stato con `rollStatus`.

### 5.2 Stato di oggi (livello 1)
- Scheda in cima ad **Allenamento**: sonno (h e min), HRV, battito a riposo, passi, ognuno con la freccia rispetto alla mediana 28 giorni.
- Toccandola si apre un pannello con 4 grafici a linee di 28 giorni (usa `charts.js`).
- Se mancano i dati di oggi (orologio non ancora sincronizzato): mostra l'ultimo giorno disponibile con l'etichetta «ieri».

### 5.3 Semaforo (livello 2) — `readiness.js` (nuovo, funzioni pure, testabili)
- Entrate: ultimi giorni di wellness. Serve **almeno 10 giorni** di dati nei 28, altrimenti stato «Sto imparando la tua norma (x/10 giorni)», senza colore.
- Segnali (ognuno opzionale; se manca viene ignorato):
  - HRV oggi vs mediana: −10% giallo, −20% rosso.
  - Battito a riposo oggi vs mediana: +4 bpm giallo, +7 rosso.
  - Sonno: sotto 6 h giallo, sotto 5 h rosso.
- Esito: rosso se almeno un segnale rosso **oppure** due gialli; giallo se un giallo; altrimenti verde. Con meno di 2 segnali disponibili al massimo giallo.
- Testo sempre con i numeri ("HRV −18% sulla tua media, sonno 5 h 40") e una frase di consiglio. Nota fissa: «Indicazione orientativa, decidi tu».
- Soglie in costanti in cima al file, facili da cambiare.

### 5.4 Adattamento (livello 3)
- Il pannello del check-in si apre già precompilato: **Sonno** suggerito (Scarso/Ok/Buono) dal dato Garmin e **Energia** invariata (resta sua). Lui può cambiare tutto.
- Se il semaforo è rosso, il check-in mostra una riga "Oggi ti consiglio la seduta leggera" con un bottone **«Usa seduta leggera»**: applica la logica già esistente di `applyCheckin` (base del range, RIR 2, stesso carico, nessun aumento). Senza tocco non cambia nulla.
- Il semaforo del giorno viene salvato nell'allenamento (`W.readiness`) per poterlo confrontare in seguito con com'è andata la seduta.
- **Extra successivo (non in 4.1):** pallino del semaforo nel calendario dei Progressi.

### 5.5 Fluid glass (livello 4)
- File `glass.css` (nuovo, caricato dopo `styles.css`), classe `.glass` con: sfondo `rgba` a due toni, `backdrop-filter: blur(18px) saturate(160%)`, bordo da 1 px chiaro in alto, riflesso interno in alto a sinistra, ombra morbida.
- Applicato **solo** a: (1) scheda «Stato di oggi», (2) barra in basso, (3) pannelli/dialog (`.sheet`).
- **Goccia liquida:** l'indicatore di `smoothTabs` si allunga nella direzione del movimento e poi si ricompone (solo `transform`, curva molla di `motion.js`).
- **Respiro del semaforo:** la sfera di colore (verde/giallo/rosso) pulsa lentamente (scala 1 → 1,04), una sola animazione, ferma con «riduci movimento».
- **Riflesso che segue il dito** sulla scheda «Stato di oggi» (spostamento di un gradiente via `transform`), solo mentre è toccata.
- Degrado: con `prefers-reduced-motion`, senza supporto a `backdrop-filter`, o se l'app misura frame lenti nei primi secondi, il vetro diventa un fondo pieno semi-opaco senza blur.

## 6. File
Nuovi: `garmin.js`, `readiness.js`, `viewHealth.js`, `glass.css`, questa specifica.
Modificati: `apps-script/Code.gs` (op `wellness`), `checkin.js` (precompilazione + riga semaforo), `viewTrain.js` (scheda Stato di oggi in cima), `nav.js`/`kokonut.js` (goccia sull'indicatore), `index.html` (link a `glass.css`), `sw.js` (SHELL + `VERSION`), `README.md` (sezione 4.1), Impostazioni in `app.js`.

## 7. Come si prova
- `readiness.js`: test con serie finte (stabile, HRV in calo, dati mancanti, meno di 10 giorni).
- Apps Script: verifica con la chiave reale di Giuseppe e controllo dei nomi dei campi restituiti da intervals.icu (**da confermare con una chiamata vera**: i nomi esatti non sono verificati).
- Visivo: provare l'APK su Android reale per fluidità del vetro.

## 8. Lasciato al costruttore
Nomi esatti dei campi di intervals.icu; colori precisi del vetro nel tema scuro; testi dei consigli; dettagli grafici del pannello trend.

## 9. Rischi
- Garmin → intervals.icu può ritardare di ore: il semaforo mostra sempre l'ora dell'ultimo aggiornamento.
- L'HRV da orologio è un segnale indicativo, non misura clinica.
- Il blur può pesare su telefoni economici: per questo è limitato a tre superfici con degrado automatico.
- La chiave intervals va inserita nelle Proprietà dello script a mano (una volta).

## 10. Chiamate mie (da controllare)
Ponte via Apps Script; baseline a 28 giorni con minimo 10; soglie del semaforo; sonno suggerito ma energia lasciata a lui; vetro su sole tre superfici; rifrazione SVG rimandata; pallino nel calendario come extra.
