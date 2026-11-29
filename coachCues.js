// coachCues.js — trasforma gli errori trovati dall'analisi video in istruzioni da personal trainer.
// Niente rete, niente AI: una tabella di correzioni concrete (cosa fare, cosa sentire, un esercizio per
// sistemarlo) scelte in base al movimento e agli errori ricorrenti nella serie. Nessuna dipendenza dal DOM.

const NAME_KEY = 'fulcro.coachName';
export function getCoachName() {
  try { const v = localStorage.getItem(NAME_KEY); return v == null ? 'Giuseppe' : v; } catch { return 'Giuseppe'; }
}
export function setCoachName(v) { try { localStorage.setItem(NAME_KEY, String(v || '').trim()); } catch { /* storage pieno o bloccato */ } }

/* ------------------------------------------------------------------ */
/* Correzioni per codice di errore                                      */
/* seg = segmenti da colorare di rosso nell'HUD                         */
/* prio = più alto = da correggere prima (sicurezza > range > estetica) */
/* ------------------------------------------------------------------ */

const C = (o) => o;

const BASE = {
  hip_rom: C({ prio: 7, seg: ['torso', 'thigh'], title: 'Non scendi abbastanza con la cerniera',
    fix: 'Spingi il sedere indietro come per chiudere una porta con i glutei. Lascia scivolare il peso lungo le cosce fino a metà tibia.',
    feel: 'Devi sentire tirare i femorali dietro la coscia: quello è il segnale che sei al fondo giusto.',
    live: 'Sedere indietro, scendi fino a sentire i femorali',
    drill: 'Hip hinge al muro: talloni a 20 cm dal muro, tocca il muro con i glutei senza piegare di più le ginocchia. 2×10 prima della serie.' }),
  hip_deep: C({ prio: 9, seg: ['torso'], title: 'Scendi troppo e perdi la schiena',
    fix: 'Fermati quando senti il massimo allungamento dei femorali, anche se il peso è solo a metà tibia. Non inseguire il pavimento.',
    feel: 'Schiena piatta come un tavolo: se senti che il bacino "si arrotola", sei già sceso troppo.',
    live: 'Fermati prima: schiena piatta',
    drill: 'Fai 3 rep con un bastone sulla schiena (testa, dorso e osso sacro sempre a contatto).' }),
  hip_close: C({ prio: 5, seg: ['torso', 'thigh'], title: 'Non chiudi l\'anca in alto',
    fix: 'In cima porta il bacino in avanti e stringi forte i glutei per un secondo: finisci dritto, spalle sopra l\'anca.',
    feel: 'Glutei contratti come se dovessi tenere una moneta.',
    live: 'Chiudi: glutei stretti in alto' }),
  hyperext: C({ prio: 8, seg: ['torso'], title: 'Ti inclini indietro in cima',
    fix: 'Arrivato dritto ti fermi. Non buttare le spalle all\'indietro: addome contratto, costole giù.',
    feel: 'In alto sei una colonna dritta, non un arco.',
    live: 'Stop quando sei dritto, niente arco' }),
  knee_bend: C({ prio: 6, seg: ['thigh', 'shin'], title: 'Pieghi troppo le ginocchia (diventa uno squat)',
    fix: 'Blocca le ginocchia appena sbloccate (piegate di poco, circa 15–20°) all\'inizio e non toccarle più: si muove solo l\'anca.',
    feel: 'Le tibie restano quasi verticali, il lavoro lo senti dietro la coscia, non nei quadricipiti.',
    live: 'Ginocchia ferme, muovi solo l\'anca',
    drill: 'Prova con le punte dei piedi su un disco: ti obbliga a tenere le ginocchia ferme.' }),
  knee_var: C({ prio: 4, seg: ['thigh', 'shin'], title: 'Le ginocchia si muovono durante la rep',
    fix: 'Decidi la piega delle ginocchia prima di scendere e tienila uguale per tutta la rep.',
    feel: 'Gambe come due molle già caricate: non si allungano né si accorciano.',
    live: 'Ginocchia sempre uguali' }),
  path: C({ prio: 7, seg: ['arm'], title: 'Il peso si allontana dal corpo',
    fix: 'Tieni il peso a contatto con le cosce per tutta la discesa e la risalita. Gomiti dritti, spalle tirate indietro e giù.',
    feel: 'Pensa a "radere" le gambe con il bilanciere/manubri: deve quasi strisciare.',
    live: 'Peso attaccato alle gambe',
    drill: 'Attiva i dorsali prima di partire: immagina di spremere un\'arancia sotto le ascelle.' }),
  depth: C({ prio: 6, seg: ['thigh'], title: 'Non arrivi alla parallela',
    fix: 'Scendi finché l\'anca arriva almeno all\'altezza del ginocchio. Se non ci arrivi con la schiena dritta, allarga un po\' i piedi e ruota le punte in fuori di 15–30°.',
    feel: 'Ginocchia che vanno in fuori sopra le punte dei piedi, peso su tutto il piede.',
    live: 'Più giù: anca al livello del ginocchio',
    drill: 'Goblet squat con pausa di 3 s al fondo: 2×5 per prendere confidenza con la profondità.' }),
  trunk: C({ prio: 6, seg: ['torso'], title: 'Il busto si piega troppo in avanti',
    fix: 'Petto alto e sguardo avanti a 2–3 metri. Prima di scendere fai un respiro profondo nella pancia e bloccalo.',
    feel: 'Addome "duro" come se qualcuno stesse per darti un pugno.',
    live: 'Petto alto, addome duro',
    drill: 'Se succede sempre: lavora la mobilità delle caviglie (ginocchio al muro, 2×10 per lato) o metti un piccolo rialzo sotto i talloni.' }),
  lockout: C({ prio: 3, seg: ['thigh', 'shin'], title: 'Non completi la spinta',
    fix: 'Finisci ogni rep fino in fondo, senza fretta di ripartire.',
    feel: 'Un attimo di pausa in alto prima della rep successiva.',
    live: 'Chiudi la rep fino in fondo' }),
  elbow_rom: C({ prio: 5, seg: ['arm'], title: 'Non scendi fino in fondo',
    fix: 'Porta il bilanciere a toccare il petto (sulla linea dei capezzoli/sterno basso) con controllo.',
    feel: 'Senti il petto allungarsi al fondo.',
    live: 'Tocca il petto' }),
  elbow_deep: C({ prio: 6, seg: ['arm'], title: 'Il gomito si chiude troppo al fondo',
    fix: 'Fermati al contatto col petto e non sprofondare: scapole strette, petto alto verso il bilanciere.',
    feel: 'Spalle "in tasca" dietro, mai avanti.',
    live: 'Scapole strette, non sprofondare' }),
  forearm: C({ prio: 5, seg: ['arm'], title: 'Avambracci inclinati al fondo',
    fix: 'Sistema la presa: se il polso è dietro al gomito allarga la presa, se è davanti stringila. Al fondo l\'avambraccio deve essere verticale.',
    feel: 'Il bilanciere sta sopra al gomito, non davanti né dietro.',
    live: 'Avambracci verticali: rivedi la presa' }),
  arch: C({ prio: 7, seg: ['torso'], title: 'Inarchi la schiena per spingere',
    fix: 'Stringi glutei e addome prima di spingere, costole giù. Se serve riduci un po\' il carico.',
    feel: 'Il bacino è "infilato" sotto di te.',
    live: 'Glutei e addome stretti, costole giù' }),
  pull_short: C({ prio: 5, seg: ['arm'], title: 'Tiri troppo poco',
    fix: 'Porta i gomiti indietro e verso i fianchi finché le scapole si toccano. Prima muovi le scapole, poi le braccia.',
    feel: 'Senti stringere in mezzo alle scapole, non solo nei bicipiti.',
    live: 'Gomiti indietro, scapole strette' }),
  stretch: C({ prio: 3, seg: ['arm'], title: 'Non allunghi del tutto',
    fix: 'Lascia tornare le braccia quasi distese tra una rep e l\'altra, controllando il peso.',
    feel: 'Senti allungare il muscolo prima di ripartire.',
    live: 'Allunga fino in fondo' }),
  swing: C({ prio: 6, seg: ['torso'], title: 'Usi lo slancio del busto',
    fix: 'Busto fermo: se ti serve dondolare per alzare il peso, il carico è troppo alto. Scala del 10% e rallenta.',
    feel: 'Solo il braccio si muove, il resto del corpo è una statua.',
    live: 'Busto fermo, niente slancio' }),
  drift: C({ prio: 4, seg: ['arm'], title: 'Il gomito si sposta',
    fix: 'Incolla il gomito al fianco e tienilo lì per tutta la rep.',
    feel: 'Il gomito è un perno fisso.',
    live: 'Gomito incollato al fianco' }),
  curl_short: C({ prio: 3, seg: ['arm'], title: 'Curl incompleto',
    fix: 'Porta il peso fino all\'altezza delle spalle e stringi il bicipite un secondo in alto.',
    feel: 'Contrazione piena in alto.',
    live: 'Su fino alla spalla, stringi' }),
  raise_low: C({ prio: 3, seg: ['arm'], title: 'Alzata troppo bassa',
    fix: 'Sali fino a braccia parallele al pavimento, gomiti leggermente piegati.',
    feel: 'Le mani arrivano all\'altezza delle spalle.',
    live: 'Su fino alle spalle' }),
  raise_high: C({ prio: 4, seg: ['arm'], title: 'Sali troppo (entrano i trapezi)',
    fix: 'Fermati all\'altezza delle spalle e tieni le spalle basse, lontane dalle orecchie.',
    feel: 'Il lavoro lo senti sul lato della spalla, non sul collo.',
    live: 'Stop alle spalle, spalle basse' }),
  knee_pos: C({ prio: 4, seg: ['shin'], title: 'Posizione dei piedi da sistemare',
    fix: 'Sposta i piedi finché in cima la tibia è verticale: se il ginocchio è troppo chiuso allontanali, se è troppo aperto avvicinali.',
    feel: 'In alto la spinta la senti nei glutei, non nei quadricipiti né nei femorali.',
    live: 'Sposta i piedi: tibia verticale in alto' }),
  rom_short: C({ prio: 4, seg: [], title: 'Alcune rep sono più corte delle altre',
    fix: 'Ogni rep deve avere la stessa escursione: se le ultime si accorciano, ti stai stancando, fermati una rep prima.',
    feel: 'Stesso punto di arrivo a ogni rep.',
    live: 'Stessa escursione di prima' }),
  slow: C({ prio: 2, seg: [], title: 'Una rep si è piantata',
    fix: 'Una rep molto più lenta indica che eri al limite: tieni 1–2 rep di riserva per lavorare pulito.',
    feel: 'Ti fermi quando la velocità cala nettamente.',
    live: 'Sei vicino al limite' }),
};

/** Varianti per movimento: stesso codice, istruzione diversa. */
const BY_PROFILE = {
  squat: {
    path: { title: 'Il peso non resta sul mesopiede', fix: 'Tieni il peso a metà piede (né sulle punte né sui talloni): spalle sopra il mesopiede per tutta la rep. Piedi alla larghezza delle spalle, punte un po\' in fuori.', feel: 'Tre punti a terra: tallone, base dell\'alluce, base del mignolo.', live: 'Peso a metà piede', seg: ['torso'] },
    lockout: { title: 'Non chiudi la risalita', fix: 'Risali fino a ginocchia distese e anca chiusa prima di ripartire.', live: 'Su fino in fondo' },
  },
  bench: {
    path: { title: 'Traiettoria del bilanciere instabile', fix: 'Scendi sullo sterno basso e risali leggermente verso le spalle (una piccola J). Piedi ben piantati a terra, scapole strette e basse.', feel: 'Il bilanciere sale sempre sulla stessa linea.', live: 'Stessa linea ogni rep' },
    lockout: { title: 'Non distendi le braccia', fix: 'Distendi le braccia fino in fondo in alto, senza perdere le scapole strette.', live: 'Distendi in alto' },
  },
  deadlift: {
    path: { title: 'Il bilanciere si allontana', fix: 'Parti con il bilanciere sopra la metà del piede (a 2–3 cm dalle tibie) e fallo salire strisciando su tibie e cosce. Spalle leggermente davanti al bilanciere.', feel: 'Spingi il pavimento via con i piedi invece di tirare con la schiena.', live: 'Bilanciere attaccato alle gambe' },
    lockout: { title: 'Non chiudi l\'anca in alto', fix: 'Finisci in piedi con i glutei contratti, spalle sopra l\'anca.', live: 'Chiudi coi glutei' },
  },
  press_v: {
    elbow_rom: { title: 'Non scendi abbastanza', fix: 'Scendi fino a portare i manubri o il bilanciere all\'altezza delle orecchie/mento.', live: 'Giù fino alle orecchie' },
    lockout: { title: 'Non distendi sopra la testa', fix: 'Distendi del tutto le braccia, il peso finisce sopra la testa, non davanti.', live: 'Braccia distese sopra la testa' },
  },
  triceps: {
    lockout: { title: 'Non distendi il gomito', fix: 'Distendi completamente e stringi il tricipite un secondo in fondo, gomiti fermi ai fianchi.', live: 'Distendi e stringi' },
  },
  knee_press: {
    depth: { title: 'Discesa troppo corta', fix: 'Scendi fino a ginocchio a circa 90°, tenendo la zona lombare appoggiata (o il busto dritto negli affondi).', live: 'Più giù, a 90°' },
    trunk: { title: 'Busto troppo inclinato', fix: 'Petto alto e sguardo avanti; negli affondi il busto resta quasi verticale.', live: 'Petto alto' },
    lockout: { title: 'Non completi la spinta', fix: 'Spingi fino a gamba quasi distesa, senza bloccare di scatto il ginocchio.', live: 'Spingi fino in fondo' },
  },
  hip_ext: {
    lockout: { title: 'Non arrivi in estensione', fix: 'Spingi il bacino fino ad allineare spalle, anca e ginocchia, mento verso il petto, e tieni 1 secondo in alto.', feel: 'Glutei che bruciano in alto, non la zona lombare.', live: 'Bacino su, tieni 1 s' },
  },
};

/** Checklist di partenza per movimento: piedi, presa, respiro, sguardo. */
const SETUP = {
  rdl: ['Piedi alla larghezza delle anche, punte dritte avanti.', 'Presa appena fuori dalle cosce, braccia distese come corde.', 'Ginocchia sbloccate (15–20°) e poi ferme.', 'Respiro nella pancia e blocca prima di scendere, sguardo a terra 1–2 m avanti (collo neutro).'],
  deadlift: ['Piedi alla larghezza delle anche, bilanciere sopra metà piede.', 'Presa appena fuori dalle ginocchia, tibie che toccano il bilanciere.', 'Petto su, dorsali attivi ("spremi le ascelle"), togli il gioco dal bilanciere prima di tirare.', 'Respiro nella pancia e blocca, poi spingi il pavimento con i piedi.'],
  squat: ['Piedi alla larghezza delle spalle, punte in fuori di 15–30°.', 'Bilanciere sui trapezi (o goblet al petto), gomiti sotto il bilanciere.', 'Respiro profondo nella pancia e blocca prima di scendere.', 'Ginocchia in fuori sopra le punte, peso su tutto il piede.'],
  bench: ['Occhi sotto il bilanciere, piedi piantati a terra sotto le ginocchia.', 'Scapole strette e basse, leggero arco naturale.', 'Presa: avambracci verticali al fondo (di solito poco più larga delle spalle).', 'Inspira scendendo, spingi espirando a metà salita.'],
  press_v: ['Piedi alla larghezza delle anche, glutei e addome contratti.', 'Gomiti leggermente davanti al bilanciere/manubri.', 'Costole giù: il busto non si inarca.'],
  pull_h: ['Busto fermo, schiena neutra.', 'Prima avvicina le scapole, poi tira con i gomiti.', 'Gomiti verso i fianchi, non verso l\'esterno.'],
  pull_v: ['Petto alto verso la barra, leggero arco.', 'Prima abbassa le spalle, poi tira i gomiti ai fianchi.', 'Risali controllando fino a braccia quasi distese.'],
  curl: ['Gomiti incollati ai fianchi.', 'Busto fermo: niente slancio.', 'Scendi lento, 2–3 secondi.'],
  triceps: ['Gomiti fermi ai fianchi.', 'Busto leggermente inclinato in avanti, stabile.', 'Distendi completamente e stringi.'],
  lateral: ['Gomiti leggermente piegati e fissi.', 'Sali fino alle spalle, non oltre.', 'Spalle basse, lontane dalle orecchie.'],
  knee_press: ['Piedi alla larghezza delle anche, al centro della pedana.', 'Zona lombare sempre appoggiata.', 'Ginocchia nella direzione delle punte.'],
  knee_iso: ['Allinea il ginocchio al perno della macchina.', 'Movimento completo e controllato.', 'Nessuno scatto in fondo.'],
  hip_ext: ['Panca sotto le scapole, piedi in modo che in alto la tibia sia verticale.', 'Mento verso il petto, sguardo avanti.', 'Spingi con i talloni, tieni 1 s in alto.'],
};

/** Cosa guardare per il carico in base alla qualità della serie e alla perdita di velocità. */
function loadAdvice(s, profile) {
  const total = s.total || 0;
  if (!total) return null;
  const ratio = s.valid / total;
  const loss = Number.isFinite(s.velLoss) ? s.velLoss : s.loss;
  const big = ['squat', 'deadlift', 'rdl', 'bench', 'knee_press', 'hip_ext'].includes(profile);
  const step = big ? '2,5–5 kg' : '1–2,5 kg';
  if (ratio < 0.5) return { kind: 'down', text: `Scendi del 10% con il carico: oggi più della metà delle rep ha errori di tecnica. Prima la tecnica, poi il peso.` };
  if (Number.isFinite(loss) && loss >= 40) return { kind: 'down', text: 'Sei arrivato molto vicino al cedimento: la prossima serie togli 1–2 rep o il 5% del carico.' };
  if (ratio >= 0.85 && (!Number.isFinite(loss) || loss < 20)) return { kind: 'up', text: `Tecnica pulita e avevi rep in riserva: la prossima volta aggiungi ${step}.` };
  if (ratio >= 0.85) return { kind: 'keep', text: 'Tecnica buona e sforzo giusto: resta su questo carico e prova ad aggiungere una rep.' };
  return { kind: 'keep', text: 'Resta su questo carico finché tutte le rep non escono pulite, poi sali.' };
}

const merge = (code, profile) => ({ code, ...(BASE[code] || { prio: 1, seg: [], title: code, fix: '', live: '' }), ...((BY_PROFILE[profile] || {})[code] || {}) });

/** Correzione principale per una singola rep (per l'HUD). */
export function repCue(rep, profile) {
  if (!rep || !rep.flags || !rep.flags.length) return null;
  const list = rep.flags.map((f) => merge(f.code, profile)).sort((a, b) => b.prio - a.prio);
  const top = list[0];
  return { text: top.live || top.title, seg: [...new Set(list.flatMap((x) => x.seg || []))] };
}

/**
 * Piano del coach per l'intera serie.
 * @returns { opener, fixes:[{title, seen, fix, feel, drill}], setup:[], focus, load, praise:[] }
 */
export function coachPlan(analysis, { name = getCoachName(), exercise = '' } = {}) {
  const a = analysis, s = a.summary, profile = a.meta.profile;
  const total = s.total || 0;
  const N = name ? `${name}, ` : '';
  if (!total) {
    return {
      opener: `${N}non sono riuscito a contare le ripetizioni. Rifilmati di lato, con tutto il corpo nell'inquadratura e il telefono fermo all'altezza dell'anca.`,
      fixes: [], setup: SETUP[profile] || [], focus: null, load: null, praise: [],
    };
  }
  const counts = {};
  a.reps.forEach((r) => r.flags.forEach((f) => { (counts[f.code] ||= []).push(r.n); }));
  const fixes = Object.entries(counts)
    .map(([code, reps]) => ({ ...merge(code, profile), reps }))
    .sort((x, y) => (y.prio * 10 + y.reps.length) - (x.prio * 10 + x.reps.length))
    .slice(0, 3)
    .map((x) => ({
      code: x.code, title: x.title, fix: x.fix, feel: x.feel || '', drill: x.drill || '',
      seen: x.reps.length === total ? `In tutte le ${total} rep.` : `In ${x.reps.length} rep su ${total} (rep ${x.reps.join(', ')}).`,
    }));

  // Tempo: discesa troppo veloce è il consiglio più utile in assoluto
  if (Number.isFinite(s.avgEcc) && s.avgEcc < 1.5 && fixes.length < 3) {
    fixes.push({ code: 'tempo', title: 'Scendi troppo veloce', seen: `Discesa media ${s.avgEcc.toFixed(1).replace('.', ',')} s.`,
      fix: 'Conta "uno-e-due" mentre scendi: 2–3 secondi di discesa controllata, poi risali deciso.', feel: 'Sei tu a portare giù il peso, non il peso a portare giù te.', drill: '' });
  }

  const praise = [];
  s.rows.filter((r) => r.status === 'ok').slice(0, 3).forEach((r) => praise.push(r.label.toLowerCase()));

  let opener;
  const ex = exercise ? ` di ${exercise}` : '';
  if (!fixes.length) opener = `${N}bella serie${ex}! ${s.valid} rep su ${total} pulite. Continua così e lavora sul carico.`;
  else if (s.valid / total >= 0.6) opener = `${N}buona base${ex}: ${s.valid} rep su ${total} pulite. Sistemiamo ${fixes.length === 1 ? 'una cosa' : 'un paio di cose'} e diventa una serie da manuale.`;
  else opener = `${N}qui c'è da lavorare${ex}: solo ${s.valid} rep su ${total} pulite. Niente panico, partiamo dalla cosa più importante.`;

  const focus = fixes.length ? (merge(fixes[0].code, profile).live || fixes[0].title) : 'Stessa tecnica, prova a muovere il peso più veloce in salita';
  return { opener, fixes, setup: SETUP[profile] || [], focus, load: loadAdvice(s, profile), praise };
}

export const SEGMENT_KEYS = ['torso', 'thigh', 'shin', 'arm'];
