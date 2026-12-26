// Ricerca degli argomenti, la stessa nella Home e nel menu dell'app: parole che si cercano e che nei titoli non ci sono,
// senza accenti, maiuscole, plurali e parolette.
export const ALIAS = {
  board: 'disegno appunti penna scrivere annotare', builder: 'sandbox simulatore costruire',
  uniform: 'mru mrua velocita accelerazione cinematica frenata sorpasso incontro inseguimento caduta libera grafico orario',
  projectile: 'proiettile gittata caduta lancio traiettoria parabola luna gravita cinematica',
  incline: 'attrito statico dinamico forze blocco rampa scivola scivolare discesa peso normale dinamica newton secondo principio',
  circular: 'centripeta centrifuga giostra curva periodo frequenza velocita angolare cinematica',
  relative: 'galilei relativita barca fiume treno sistema di riferimento composizione velocita',
  collision1d: 'urto elastico anelastico quantita di moto impulso conservazione energia cinetica pendolo balistico',
  collision2d: 'urto elastico anelastico biliardo quantita di moto impulso conservazione energia',
  masscenter: 'baricentro quantita di moto esplosione sistema barca koenig', pulleys: 'carrucola puleggia atwood fune tensione corda forze dinamica',
  lever: 'leva equilibrio torcente momento di una forza statica altalena bilancia fulcro', rolling: 'rotolare ruota cilindro sfera puro rotolamento attrito',
  inertia: 'inerzia rotazione volano steiner yo-yo energia rotazionale', angmom: 'rotazione ballerina giroscopio conservazione keplero',
  spring: 'hooke elastica elastico armonico oscillazione oscillatore energia potenziale conservazione forza elastica periodo smorzamento risonanza',
  pendulum: 'oscillazione periodo filo energia potenziale cinetica conservazione luna armonico galilei',
  string: 'stazionarie stazionaria suono armonica armoniche nodi ventri frequenza lunghezza d onda chitarra', sources: 'doppler suono onde interferenza sirena battimenti',
  slit1: 'diffrazione luce onde', slit2: 'young interferenza luce onde frange',
  orbits: 'pianeta pianeti satellite satelliti gravita sole terra luna ellisse energia', cannon: 'fuga satellite satelliti gravita velocita di fuga orbita terra',
  gfield: 'gravita spazio peso forza gravitazionale newton terra luna buco nero', threebody: 'gravita caos stelle', stars: 'sole stella supernova buco nero nana bianca',
  archimedes: 'galleggia galleggiamento galleggiare acqua densita affonda nave ghiaccio', stevin: 'pressione acqua idrostatica profondita liquido serbatoio', bernoulli: 'venturi portata tubo pressione acqua fluido continuita energia',
  gas: 'temperatura calore pressione volume isoterma isobara isocora adiabatica lavoro pistone molecole energia interna primo principio', cycles: 'entropia motore frigorifero rendimento calore lavoro macchina termica secondo principio',
  charges: 'carica coulomb elettrico elettrica elettricita elettrostatica forza dipolo linee di campo', potential: 'tensione volt condensatore elettrico elettrica elettricita lavoro energia potenziale',
  bfield: 'magnete calamita magnetismo magnetico filo fili spira solenoide bobina ampere biot savart corrente', lorentz: 'magnetico magnetismo elettrico ciclotrone spettrometro forza carica elica',
  emwave: 'luce maxwell onda elettromagnetica radio antenna campo elettrico magnetico', circuits: 'circuito ohm resistenza resistenze kirchhoff corrente elettrica elettricita rc carica scarica capacita alternata serie parallelo batteria tensione potenza',
  refraction: 'snell luce prisma angolo limite riflessione totale vetro acqua arcobaleno raggio ottica', lenses: 'lente immagine occhiali fuoco convergente divergente ingrandimento occhio', mirrors: 'specchio immagine fuoco concavo convesso',
  numbers: 'reali razionali irrazionali naturali interi radice frazioni', functions: 'parabola retta grafico dominio inversa composizione composta', explog: 'esponenziale logaritmo ln potenze',
  trig: 'seno coseno tangente trigonometria angolo radianti', sequences: 'successione limite convergenza serie numero di nepero', limits: 'limite epsilon delta asintoto bolzano weierstrass',
  derivatives: 'derivata tangente pendenza rolle lagrange massimo minimo concavita rapporto incrementale', expderiv: 'derivata esponenziale logaritmo seno coseno', integrals: 'integrale area primitiva somme teorema fondamentale calcolo',
  odemeth: 'ode differenziale differenziali variabili separabili', odes: 'differenziale differenziali ode decadimento crescita', odes2: 'differenziale differenziali ode molla smorzata risonanza oscillatore',
  taylor: 'sviluppo polinomio mclaurin maclaurin approssimazione', complex: 'complesso immaginario immaginaria eulero gauss radici', surfaces: 'superficie gradiente due variabili derivate parziali curve di livello',
};

export const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const SKIP = new Set('a ad al all alla allo ai alle con da dal dall dalla d de dei del dell della delle dello di e ed i il in l la le lo nel nell nella per su sul sull sulla un una uno'.split(' '));

// Testo in cui cercare: titolo, area, sottotitolo e parole in più.
export const searchKey = (id, ...txt) => norm(` ${txt.join(' ')} ${ALIAS[id] ?? ''}`).replace(/[^a-z0-9 ]+/g, ' ');
// Parole della domanda: «derivate» trova «derivata», «il moto del proiettile» vale «moto proiettile». Se ci sono solo parolette valgono loro.
export function searchWords(raw) {
  const all = norm(raw).split(/[^a-z0-9]+/).filter(Boolean), some = all.filter(w => !SKIP.has(w));
  return (some.length ? some : all).map(w => (w.length > 4 ? w.replace(/(?:he|hi|[aeio])$/, '') : w));
}
export const searchHit = (key, words) => words.every(w => key.includes(' ' + w));
