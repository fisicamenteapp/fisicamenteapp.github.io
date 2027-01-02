import { Camera } from './core/camera.js';
import { Painter, readColors, drawGrid } from './core/render.js';
import { Ink } from './core/ink.js';
import { Panel } from './core/panels.js';
import { Inspector, INSPECTOR_W } from './core/inspector.js';
import { drawPlot, seriesColor } from './core/plot.js';
import { palette as manimPalette } from './core/manim.js';
import { UNITS, unit, setUnit, onUnitsChange, ut, unitLabel } from './core/units.js';
import { icons, applyIcons } from './core/icons.js';
import { store } from './core/store.js';
import { fmt } from './core/math.js';
import { paramControl, touchSlider } from './core/ui.js';
import { look, updateLook, drawParticles } from './core/look.js';
import { toast } from './core/pwa.js';
import { phoneNote } from './core/phone.js';
import { packParams, unpackParams, packScene, unpackScene, copyText } from './core/link.js';
import { Lasso } from './core/lasso.js';
import { drawVel, drawTrail, fbdFormulas, pickState, autoPicks, drawPicks } from './core/fbd.js';
import { buildQuickbar } from './core/quickbar.js';
import { RegimeNote } from './core/regime.js';
import { Law, lawState } from './core/law.js';
import { Traces } from './core/traces.js';
import { KeyFormulas, extractKeyLines } from './core/keyformulas.js';
import { DerivationOverlay } from './core/derive.js';
import { derivations, toggleDeriveMenu, closeDeriveMenu } from './core/derivemenu.js';
import { Guide, lessonIndex } from './core/guide.js';
import { pickKeyParams, pickTextParams, buildKeyParams, openParamPopover, closeParamPopover, collapseKeyParams, shortParamName } from './core/keyparams.js';
import { QuickNav, ScenarioMenu } from './core/navpop.js';
import { CasesBar, casesHeight } from './core/cases.js';
import { mathHTML } from './core/mathlabel.js';
import { InkBar } from './core/inkbar.js';
import { resize3d, begin3dFrame, end3dFrame, hide3d } from './core/manim3d.js';
import { isLattice3d, setLattice3d } from './core/space3d.js';
import { isGrid2d, setGrid2d, isAxesShown, setAxesShown } from './core/manim.js';
import { ViewMenu } from './core/viewmenu.js';
import { Tour } from './core/tour.js';
import { AREAS, findExperiment } from './experiments/registry.js';

const H = 1 / 480;            // passo di integrazione predefinito (s); un esperimento può dichiarare il suo (exp.dt)
const SAMPLE_DT = 1 / 60;     // intervallo di campionamento per grafici e moviola (s)
const MAX_T = 300;            // oltre questo tempo la simulazione si ferma
const SWEEP_PERIOD = 6;       // durata di un'andata e ritorno dell'animazione di un parametro (s)
const HIT_PX = 26;            // tolleranza per afferrare una maniglia

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const cam = new Camera();
// Margini dell'inquadratura: barra in alto, ispettore a destra (se occupa spazio), moviola in basso.
// La barra degli interruttori può andare a capo (schermi stretti, molti interruttori): conta la sua altezza vera.
const quickExtra = () => innerWidth > 680 ? 0 : Math.max(0, (document.getElementById('quickbar')?.offsetHeight ?? 40) - 40);
const isClean = new URLSearchParams(location.search).has('clean');
if (isClean) {
  document.body.classList.add('clean-capture');
  setGrid2d(false);
  setAxesShown(false);
  setLattice3d(false);
}

const LAW_ROOM = 84;   // px in alto per la formula trascinabile, così la scena non ci passa sotto
cam.padFn = () => {
  if (isClean) return { top: 16, right: 16, bottom: 16, left: 16 };
  const b = document.body.classList;
  const mobileSheet = innerWidth <= 680 && b.contains('insp-open') && !b.contains('lesson') && !b.contains('guided');   // in lezione guidata il foglio è nascosto
  const right = 24 + (mobileSheet ? 0 : (insp?.reserved || deriveKeyRes()));
  const left = 24 + (b.contains('has-rail') && !b.contains('lesson') ? 76 : 0);
  // Lezione guidata: in basso c'è la didascalia al posto di moviola e interruttori.
  // Su smartphone con bottom sheet aperto riserva lo spazio in basso (58%) così la scena resta centrata nella metà superiore.
  const bottom = mobileSheet
    ? Math.round(innerHeight * 0.58) + 12
    : (guideRes() || (b.contains('has-quick') ? quickExtra() : 0) + (b.contains('no-sim') ? (b.contains('has-quick') ? (innerWidth > 680 ? 48 : 96) : 24) : b.contains('has-quick') ? (innerWidth > 680 ? 116 : 124) : 72));
  // Deriva: spazio riservato accanto agli oggetti (o colonna a sinistra senza anchor), la scena si sposta di lato.
  const rv = deriveRes(cam.w - left - right);
  return { top: (mobileSheet ? 64 : 76) + casesHeight() + (lawState.room ? LAW_ROOM : 0) + rv.top, right: right + rv.right, bottom: bottom + rv.bottom, left: left + rv.left };
};
const ink = new Ink();
const lasso = new Lasso(ink);
const regimeNote = new RegimeNote();
let regimeExp = null;
let colors = readColors();
const $ = id => document.getElementById(id);

const app = {
  exp: null, area: null, params: {}, sim: null,
  running: false, speed: 1, acc: 0,
  samples: [], history: [], lastSampleT: -Infinity,
  view: null, viewCache: null,      // moviola: indice del campione mostrato (null = istante corrente)
  camUser: false, _followSettle: false, _followRefit: false,
  sweep: null,                      // animazione di un parametro in corso
  syncs: [],                        // funzioni che riallineano i controlli ai valori
  tool: store.get('tool', 'hand'), inkColor: store.get('inkColor', 'ink'), penSeen: store.get('penSeen', false),
  eraserMode: store.get('eraserMode', 'stroke'),
  penType: store.get('penType', 'pen'),                                       // 'pen' (penna) o 'brush' (pennello)
  penSizes: { pen: 2.6, brush: 7, ...store.get('penSizes', {}) },             // spessore base in px allo zoom corrente   // 'stroke' = tratti interi, 'part' = gomma precisa
  graphIdx: 0, formulasDirty: true, activeHandle: null,
  sizes: {}, sizeSel: null,
  bodyVel: new Set(), bodyTrail: new Set(), trails: {}, lit: {},   // velocità e scie a richiesta dei corpi (exp.bodies)
          // scala solo estetica degli oggetti disegnati negli esperimenti pronti
};

/* ---------------- Pannelli ---------------- */

// Ispettore in alto a destra: formule chiave sopra la scena, sotto le tendine Parametri · Formule · Grafici · Teoria.
const insp = new Inspector();
const graphBody = insp.pages.graphs, formulaBody = insp.pages.formulas, theoryBody = insp.pages.theory;
graphBody.innerHTML = '<div class="tabs"></div><canvas class="plot"></canvas><div class="legend"></div>';
const plotCanvas = graphBody.querySelector('.plot');
formulaBody.innerHTML = '<div class="formulas"></div>';
theoryBody.innerHTML = '<div class="theory"></div>';
// Aprendo o chiudendo l'ispettore la scena scorre morbida di metà della sua larghezza: resta centrata nello spazio libero.
insp.onChange = (before, after) => cam.flyTo({ scale: cam.scale, cx: cam.cx - ((before - after) / 2) / cam.scale, cy: cam.cy }, 0.35);
insp.onSection = sec => { app.formulasDirty = true; if (sec === 'formulas') { renderFormulas(); app.formulasDirty = false; } };
// Dalla barra la lezione riparte dal passo lasciato, come dalla scheda Teoria; se era finita, dall'inizio.
insp.onLesson = () => {
  const l = app.exp?.lesson;
  if (l) { const at = store.get('guide.' + app.exp.id, 0); guide.open(app.exp.id, l, at < l.steps.length ? at : 0); }
};
const keyFormulas = new KeyFormulas();
const derive = new DerivationOverlay();
// Spazio riservato dalla derivazione ai lati della scena (zero se chiusa); protetta perché padFn può servire prima che derive esista.
function deriveRes(freeW) { try { return derive.reserve(freeW); } catch { return { left: 0, right: 0, top: 0, bottom: 0 }; } }
// In Spiega e nelle lezioni l'ispettore non riserva spazio, ma una dimostrazione non deve coprire le formule chiave.
function deriveKeyRes() { try { return derive.active && insp.lesson && !insp.narrow ? INSPECTOR_W + 12 : 0; } catch { return 0; } }
function guideRes() { try { return guide.reserved; } catch { return 0; } }
const quickNav = new QuickNav({ areas: AREAS, onPickExp: id => loadExperiment(id), onPickPreset: pr => applyPreset(pr) });
const scenarioMenu = new ScenarioMenu({
  btn: $('scenarioBtn'),
  pop: $('scenarioPop'),
  onPickScene: (def, v) => setParam(def, v),
  onPickPreset: pr => applyPreset(pr),
});
const casesBar = new CasesBar({ el: $('casesBar'), onPickScene: (def, v) => { setParam(def, v); tour.notify('case'); }, onPickPreset: pr => { applyPreset(pr); tour.notify('case'); } });
const inkBar = new InkBar($('inkDock'));
// Formula trascinabile (exp.law) e prove precedenti in trasparenza (exp.traces).
const law = new Law(insp.keyBody.parentNode, {
  params: () => app.params, view: () => viewSim(), tEnd: () => (app.history.length > 1 ? app.sim.t : 0),
  // Nel moto parabolico si cambia il lancio e il moto riparte, perché le leggi scritte sono quelle da t = 0; altrove vale come un cursore.
  set(k, v) {
    if (!app.exp.law) { setParam(app.exp.params.find(d => d.key === k), v); return; }
    stopSweep();
    const user = app.camUser;
    app.params[k] = v;
    guide.hold(app.params);
    resetSim({ autoFit: false }); app.camUser = user;
    syncParams();
    if (typeof app.exp.graphs === 'function') buildGraphTabs();
    app.formulasDirty = true;
    tour.notify('param');
  },
  scrub: u => scrubTo(Math.round(u * (app.history.length - 1))),
  fit: () => { if (app.exp.law && !app.camUser) fitView(); },
  reshaped: () => { app.formulasDirty = true; refreshKeyParams(); },
  key(f) { traces.begin(); f(); traces.finish(); },
  dirty: () => { app.formulasDirty = true; },
  busy: () => derive.active || isClean,
  quiet: () => guide.active || tour.isOpen || app.running,
  goalKeys: () => (guide.active ? guide.step?.goal?.only : null),
  toggled: () => { refreshKeyParams(true); insp.sync(); app.formulasDirty = true; if (app.sim && !app.camUser) fitView(); },
});
const traces = new Traces({
  exp: () => app.exp, params: () => { law.stopDemo?.(); return app.params; },
  off: () => guide.active || derive.active,
  changed: () => { if (!app.camUser) fitView(); },
});
const tour = new Tour({
  experiments: AREAS.flatMap(a => a.experiments),
  onToggle: open => $('helpBtn')?.classList.toggle('on', open),
});

/* ---------------- Annulla e ripeti ---------------- */
// Un'unica cronologia per l'inchiostro e la scena dell'esperimento, nell'ordine in cui sono avvenute le modifiche.
// L'inchiostro si salva a istantanee; la scena la gestisce l'esperimento (exp.history, vedi core/history.js).
const undoLog = [], redoLog = [];
let inkSnap = [];
const cloneStrokes = list => list.map(st => ({ ...st, pts: st.pts.map(p => p.slice()) }));
function resetHistory() { undoLog.length = 0; redoLog.length = 0; inkSnap = cloneStrokes(ink.strokes); syncUndoBtns(); }
// Confronto rapido: gli stessi tratti con le stesse estremità (il lazo che sposta solo immagini non li tocca).
const sameInk = (a, b) => a.length === b.length && a.every((st, i) => {
  const o = b[i], p = st.pts, q = o.pts;
  return p.length === q.length && p[0]?.[0] === q[0]?.[0] && p[0]?.[1] === q[0]?.[1] && p.at(-1)?.[0] === q.at(-1)?.[0] && p.at(-1)?.[1] === q.at(-1)?.[1];
});
function recordInk() {
  if (sameInk(ink.strokes, inkSnap)) return;
  undoLog.push({ kind: 'ink', strokes: inkSnap });
  if (undoLog.length > 100) undoLog.shift();
  inkSnap = cloneStrokes(ink.strokes);
  redoLog.length = 0;
  syncUndoBtns();
}
function recordExp() { if (linkHold?.json) dropLink(); undoLog.push({ kind: 'exp' }); redoLog.length = 0; syncUndoBtns(); }
function stepHistory(from, to) {
  const e = from.pop();
  if (!e) return;
  lasso.clear();
  if (e.kind === 'ink') {
    to.push({ kind: 'ink', strokes: cloneStrokes(ink.strokes) });
    ink.strokes = e.strokes; ink.save();
    inkSnap = cloneStrokes(e.strokes);
  } else {
    const h = app.exp.history;
    if (h && (from === undoLog ? h.undo() : h.redo())) to.push(e);
  }
  syncUndoBtns();
}
const undo = () => stepHistory(undoLog, redoLog);
const redo = () => stepHistory(redoLog, undoLog);
function syncUndoBtns() { $('undoBtn').disabled = !undoLog.length; $('redoBtn').disabled = !redoLog.length; }

/* ---------------- Barra degli strumenti a sinistra ---------------- */
// Gli strumenti per creare oggetti (costruttore, cariche) stanno in una colonna a sinistra, separati
// dalle proprietà nel pannello di destra. groups: [{ title, items: [[id, icona, etichetta]] }].
const rail = document.getElementById('rail');
function setRail(groups, active, onPick) {
  rail.dataset.used = '1';
  rail.innerHTML = '';
  groups.forEach((g, i) => {
    if (i) rail.appendChild(Object.assign(document.createElement('div'), { className: 'rail-sep', title: g.title }));
    for (const [id, ic, label] of g.items) {
      const b = document.createElement('button');
      b.className = id === active ? 'on' : '';
      b.title = label;
      b.innerHTML = `${icons[ic]}<span>${label}</span>`;
      // Scegliere un oggetto da creare riporta il mouse e il dito alla Mano (con la Penna attiva il clic disegnerebbe).
      b.onclick = () => { if (app.tool !== 'hand') setTool('hand'); onPick(id); };
      // Si può anche trascinare lo strumento sulla scena: l'oggetto nasce dove lo si lascia.
      if (id !== 'select') b.addEventListener('pointerdown', e => startRailDrag(e, b, id, onPick, ic));
      rail.appendChild(b);
    }
  });
  showRail(groups.length > 0);
}
function showRail(v) {
  const was = !rail.classList.contains('hidden');
  rail.classList.toggle('hidden', !v);
  document.body.classList.toggle('has-rail', v);
  if (was !== v) cam.flyTo({ scale: cam.scale, cx: cam.cx - ((v ? 1 : -1) * RAIL_W / 2) / cam.scale, cy: cam.cy }, 0.35);
}
const RAIL_W = 76;

// Trascinamento dalla barra: un'icona fantasma segue il dito; rilasciandola sulla scena l'oggetto viene creato lì,
// come se si fosse scelto lo strumento e toccato quel punto (stesse regole: griglia, appoggio sui piani).
let railDrag = null;
function startRailDrag(e, btn, id, onPick, ic) {
  railDrag = { id: e.pointerId, tool: id, onPick, ic, x0: e.clientX, y0: e.clientY, ghost: null };
}
addEventListener('pointermove', e => {
  const d = railDrag;
  if (!d || e.pointerId !== d.id) return;
  if (!d.ghost) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 12) return;
    d.ghost = document.createElement('div');
    d.ghost.className = 'rail-ghost';
    d.ghost.innerHTML = icons[d.ic];
    document.body.appendChild(d.ghost);
    tapStart = null;   // non è più un tocco sul pulsante
  }
  d.ghost.style.left = e.clientX + 'px';
  d.ghost.style.top = e.clientY + 'px';
  d.ghost.classList.toggle('over', document.elementFromPoint(e.clientX, e.clientY) === canvas);
}, true);
const endRailDrag = e => {
  const d = railDrag;
  if (!d || e.pointerId !== d.id) return;
  railDrag = null;
  if (!d.ghost) return;
  d.ghost.remove();
  if (e.type !== 'pointerup' || document.elementFromPoint(e.clientX, e.clientY) !== canvas) return;
  if (app.tool !== 'hand') setTool('hand');
  d.onPick(d.tool, true);                          // sceglie lo strumento (true: anche se era già attivo)
  const [x, y] = pos(e), [wx, wy] = cam.toWorld(x, y);
  const g = app.exp.pointerDown?.({ wx, wy, sx: x, sy: y, api });
  g?.up?.({ wx, wy, sx: x, sy: y });
};
addEventListener('pointerup', endRailDrag, true);
addEventListener('pointercancel', endRailDrag, true);

// Sezione richiudibile del pannello: si mostra solo l'essenziale, il resto si apre a richiesta.
function section(parent, title, key, open = true) {
  const box = document.createElement('div');
  box.className = 'sec';
  const state = store.get('sec.' + key, null);
  if (!(state ?? open)) box.classList.add('closed');
  const head = document.createElement('button');
  head.className = 'sec-head';
  head.innerHTML = `<span>${title}</span>${icons.chevron}`;
  head.onclick = () => { box.classList.toggle('closed'); store.set('sec.' + key, !box.classList.contains('closed')); };
  const body = document.createElement('div');
  body.className = 'sec-body';
  box.append(head, body);
  parent.appendChild(box);
  return body;
}

/* ---------------- Valori fissati sulla scena ---------------- */
// Ogni controllo numerico ha una puntina: il suo valore resta visibile in alto a sinistra,
// anche in modalità Spiega quando i pannelli sono nascosti.
const pinGetters = new Map();   // chiave → { get, def }
const pinsBox = document.getElementById('pins');
const pinKey = key => app.exp.id + ':' + key;
function pinList() { return store.get('pins.' + app.exp.id, []); }
function isPinned(key) { return pinList().some(p => p.key === key); }
function togglePin(key, def) {
  const list = pinList(), i = list.findIndex(p => p.key === key);
  if (i >= 0) list.splice(i, 1);
  else list.push({ key, label: def.pinLabel ?? def.label, unit: def.unit ?? '', step: def.step });
  store.set('pins.' + app.exp.id, list);
  buildPins(); syncParams();
}
// Valore attuale di una puntina, o null se l'oggetto a cui si riferisce non c'è più.
// L'esperimento può risolverlo dalla scena corrente (exp.pinInfo): così resta giusto dopo annulla/ripeti
// e dopo una ricarica, anche se il pannello di quell'oggetto non è mai stato aperto.
// pinInfo restituisce undefined (chiave non sua), null (oggetto sparito) o { value, name }: se il nome
// non è più quello salvato nell'etichetta, l'id è stato riusato da un altro oggetto e la puntina si nasconde.
function pinValue(p) {
  const info = app.exp.pinInfo?.(p.key);
  if (info !== undefined) return info && (!info.name || p.label.startsWith(info.name + ' · ')) ? info.value : null;
  const g = pinGetters.get(pinKey(p.key));
  return g ? g.get() : null;
}
let pinsShown = '';
function buildPins() {
  const list = pinList().filter(p => pinValue(p) != null);
  pinsShown = list.map(p => p.key).join('|');
  pinsBox.innerHTML = '';
  pinsBox.classList.toggle('hidden', !list.length);
  for (const p of list) {
    const row = document.createElement('div');
    row.className = 'pin';
    row.dataset.key = p.key;
    row.innerHTML = `<span class="pin-label"></span><strong class="pin-val"></strong><button class="pin-x" title="Togli dalla scena">${icons.close}</button>`;
    row.querySelector('.pin-label').textContent = p.label;
    row.querySelector('.pin-x').onclick = () => togglePin(p.key, p);
    pinsBox.appendChild(row);
  }
  updatePins(false);
}
function updatePins(check = true) {
  // Se sono comparsi o spariti degli oggetti (annulla, elimina, svuota) l'elenco va ricostruito.
  if (check && pinList().filter(p => pinValue(p) != null).map(p => p.key).join('|') !== pinsShown) { buildPins(); return; }
  for (const row of pinsBox.children) {
    const p = pinList().find(q => q.key === row.dataset.key), v = p && pinValue(p);
    if (v == null) continue;
    const d = Math.max(0, -Math.floor(Math.log10(p.step || 1) + 1e-9));
    row.querySelector('.pin-val').textContent = ut(p.unit, v, d);
  }
}

// Controllo di un parametro collegato al motore (valore digitabile + animazione).
function control(def, get, set, key = def.key) {
  if (!def.type) pinGetters.set(pinKey(key), { get, def });
  const c = paramControl(def, {
    get, set,
    pin: def.type ? null : { isOn: () => isPinned(key), toggle: () => togglePin(key, def) },
    onUser: () => { if (app.sweep?.key === key) stopSweep(); },
    animate: def.type ? null : () => toggleSweep({ key, def, get, set }),
    isAnimating: () => app.sweep?.key === key,
  });
  app.syncs.push(c.sync);
  return c.el;
}

// Menu «Vista» (scelta dell'utente, 2026-11-29): le voci di sola visualizzazione stanno qui, non nella quickbar.
// - Vista 3D: solo negli esperimenti con l'interruttore show3d; fa esattamente ciò che faceva l'interruttore.
// - Griglia: in 2D i quadretti del piano, in vista 3D il reticolo spaziale (scelte ricordate separatamente).
// - Assi e numeri: assi, tacche, numeri ed etichette degli assi, per una scena pulita.
// - Tema scuro: la stessa toggleTheme di prima, con la sua transizione.
const viewMenu = new ViewMenu($('viewBtn'), $('viewPop'), { onHelp: () => tour.toggle() });
function viewItems(d3) {
  const { exp } = app;
  const tget = d => (d.get ? d.get() : app.params[d.key]);
  // Senza «Vista 3D» l'esperimento è 2D, salvo quelli solo 3D (hanno orbit ma nessun show3d).
  const is3d = () => (d3 ? !!tget(d3) : typeof exp.orbit === 'function');
  const items = [];
  if (exp.id !== 'board') items.push({ key: 'grid', label: 'Griglia', icon: icons.grid,
    get: () => (is3d() ? isLattice3d() : isGrid2d()), set: v => (is3d() ? setLattice3d(v) : setGrid2d(v)) });
  items.push({ key: 'axes', label: 'Assi e numeri', icon: icons.axesNum, get: isAxesShown, set: v => { setAxesShown(v); app.formulasDirty = true; } });
  items.push({ key: 'theme', label: 'Tema scuro', icon: icons.theme, get: () => document.documentElement.dataset.theme === 'dark', set: () => toggleTheme() });
  return items;
}
// Inserisce «Inquadra vista» nel piede di Vista ▾ (sopra Guida rapida) senza toccare viewmenu.js.
function injectViewFit() {
  const pop = $('viewPop');
  if (!pop || pop.querySelector('#viewFitBtn')) return;
  let foot = pop.querySelector('.vm-footer');
  if (!foot) {
    const sep = document.createElement('div');
    sep.className = 'vm-sep';
    foot = document.createElement('div');
    foot.className = 'vm-footer';
    pop.append(sep, foot);
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'vm-action';
  b.id = 'viewFitBtn';
  b.innerHTML = `<span class="vm-ic">${icons.target}</span><span class="vm-lab">Inquadra vista</span><kbd class="vm-kbd">0</kbd>`;
  b.onclick = () => { viewMenu.toggle(false); fitView(); };
  foot.prepend(b);
  // La Lavagna è fatta di immagini, che in un indirizzo non stanno.
  if (app.exp.id === 'board') return;
  const l = document.createElement('button');
  l.type = 'button';
  l.className = 'vm-action';
  l.id = 'viewLinkBtn';
  l.title = 'Chi apre il link trova questa scena con gli stessi valori';
  l.innerHTML = `<span class="vm-ic">${icons.link}</span><span class="vm-lab">Copia link con i valori</span>`;
  l.onclick = async () => {
    const url = sceneLink(), ok = await copyText(url);
    viewMenu.toggle(false);
    if (ok) toast('Link copiato, con i valori di adesso.');
    else prompt('Copia il link da qui:', url);
  };
  b.after(l);
}

function buildParams() {
  const { exp } = app;
  const body = insp.paramsBody;
  body.innerHTML = '';
  app.syncs = [];
  insp.setTitle(exp.panelTitle ?? 'Parametri');
  // Gli interruttori (sì/no) della scena stanno nella barra sulla scena, non tra i Parametri.
  // Un esperimento con un pannello suo (exp.buildPanel) dichiara i suoi interruttori con exp.toggles(api):
  // [{ key, label, short?, icon?, get(), set(v) }].
  const baseToggles = exp.toggles ? exp.toggles(api) : exp.buildPanel ? [] : (exp.params ?? []).filter(d => d.type === 'toggle' && !d.hidden);
  // «Vista 3D» è promossa a pillola diretta #btn3d nella topbar; nella quickbar resta solo la fisica.
  const d3 = baseToggles.find(d => d.key === 'show3d');
  const tget = d => (d.get ? d.get() : app.params[d.key]);
  const tset = (d, v) => (d.set ? d.set(v) : setParam(d, v));
  const btn3d = $('btn3d');
  if (btn3d) {
    btn3d.hidden = !d3;
    if (d3) {
      const sync3d = () => {
        const on = !!tget(d3);
        btn3d.classList.toggle('on', on);
        btn3d.setAttribute('aria-pressed', String(on));
        btn3d.title = on ? 'Torna alla vista 2D' : (d3.label || 'Passa alla vista 3D');
      };
      btn3d.onclick = () => { tset(d3, !tget(d3)); syncParams(); syncUrl(); };
      sync3d();
      app.syncs.push(sync3d);
    } else {
      btn3d.onclick = null;
    }
  }
  const toggles = baseToggles.filter(d => d !== d3);
  app.syncs.push(viewMenu.setItems(viewItems(d3)));
  injectViewFit();
  app.syncs.push(() => { scenarioMenu.sync(app.params); casesBar.sync(app.params); });
  const fbdExtra = exp.bodies ? {
    active: () => !!app.sizeSel,
    toggle: () => {
      if (app.sizeSel) {
        app.sizeSel = null;
      } else {
        const list = bodies(viewSim());
        app.sizeSel = (list.find(b => b.forces) ?? list[0])?.key ?? null;
      }
      app.formulasDirty = true;
      tour.notify('scene');
    },
  } : null;
  const quickSyncs = buildQuickbar(
    $('quickbar'),
    toggles,
    tget,
    tset,
    d => !d.showIf || d.showIf(app.params),
    { hide3d: true, fbd: fbdExtra }
  );
  app._syncQuick = () => quickSyncs.forEach(f => f());
  app.syncs.push(...quickSyncs);
  document.body.classList.toggle('has-quick', toggles.length > 0 || !!fbdExtra);
  // Parametri più importanti subito a prima vista in alto a sinistra (anche per esperimenti con buildPanel se hanno parametri numerici).
  refreshKeyParams(true);
  if (exp.buildPanel) {
    rail.dataset.used = '';
    exp.buildPanel(body, api);
    if (rail.dataset.used !== '1') showRail(false);
    buildPins(); return;
  }
  showRail(false);

  // Ripristino dei valori iniziali, discreto in fondo ai Parametri (non ruba spazio in cima).
  const footer = [];
  if (exp.params.some(d => !d.hidden && d.type !== 'toggle')) {
    const rb = document.createElement('button');
    rb.type = 'button';
    rb.className = 'btn reset-params';
    rb.innerHTML = `${icons.reset}<span>Ripristina i valori iniziali</span>`;
    rb.onclick = () => applyPreset(null);
    footer.push(rb);
  }
  const entries = [], sceneDef = findSceneDef(exp);
  for (const def of exp.params) {
    // La situazione si sceglie solo in alto (#scenarioBtn), non nel pannello.
    if (def.hidden || def.type === 'toggle' || def === sceneDef) continue;
    const row = control(def, () => app.params[def.key], v => setParam(def, v));
    const isVisible = def.showIf ? () => !!def.showIf(app.params) : null;
    if (isVisible) {
      const syncRow = () => { row.hidden = !isVisible(); };
      app.syncs.push(syncRow);
      syncRow();
    }
    entries.push({ el: row, def, isVisible });
  }
  app.syncs.push(insp.setParams(entries, { footer }));

  // Le situazioni tipiche stanno in ScenarioMenu (#scenarioBtn), nella barra in alto.
  buildPins();
}

function hasExperimentId(id) {
  return !!id && AREAS.some(a => a.experiments.some(e => e.id === id));
}

function findSceneDef(exp) {
  return (exp?.params ?? []).find(p => p.key === 'scene' && p.type === 'select' && p.options?.length) ?? null;
}

// Aggiorna la barra degli indirizzi senza ricaricare la pagina, preservando flag come ?debug o ?sw.
// Omette &scenario= quando lo scenario coincide con quello di default dell'esperimento.
function syncUrl() {
  if (!app.exp) return;
  try {
    const u = new URL(location.href);
    u.searchParams.set('exp', app.exp.id);
    if (!linkHold) { u.searchParams.delete('v'); u.searchParams.delete('s'); }
    const sceneDef = findSceneDef(app.exp);
    const curVal = sceneDef ? app.params[sceneDef.key] : null;
    const isDefault = !sceneDef || curVal == null || String(curVal) === String(sceneDef.value);
    if (isDefault) u.searchParams.delete('scenario');
    else u.searchParams.set('scenario', String(curVal));
    const btn3d = $('btn3d');
    if (btn3d && !btn3d.hidden && btn3d.classList.contains('on')) u.searchParams.set('view', '3d');
    else u.searchParams.delete('view');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  } catch {}
}

// Il link da mandare: la scena aperta con i valori di adesso (core/link.js). Appunti, istante del moto e zoom non ci sono.
function sceneLink() {
  const { exp } = app, u = new URL(location.pathname, location.href);
  let q = '?exp=' + encodeURIComponent(exp.id);
  if (exp.sharedScene) q += '&s=' + packScene(exp.sharedScene.get());
  else { const v = packParams(exp.params ?? [], app.params); if (v) q += '&v=' + v; }
  return u.href + q;
}

// Apre i valori di un link. Se qualcosa va storto l'esperimento torna com'era: un link rovinato non deve lasciare l'app guasta.
function applyLink(v, s) {
  const { exp } = app, oldP = app.params, oldS = exp.sharedScene && structuredClone(exp.sharedScene.get());
  const spec = exp.sharedScene && s ? unpackScene(s) : null, vals = !exp.sharedScene && v ? unpackParams(exp.params ?? [], v) : {};
  if (!spec && !Object.keys(vals).length) return false;
  const show = () => { resetSim({ autoFit: false }); syncParams(); buildGraphTabs(); renderFormulas(); fitView(); };
  try {
    if (spec) exp.sharedScene.set(exp.sharedScene.clean(spec));
    else {
      app.params = { ...defaults(exp), ...vals };
      if (exp.flatKey && app.params.show3d) app.params[exp.flatKey] = false;
      show();
    }
    linkHold = { json: JSON.stringify(app.params) };
    return true;
  } catch (e) {
    console.warn('Link non leggibile', e);
    if (spec) exp.sharedScene.set(oldS); else { app.params = oldP; show(); }
    return false;
  }
}

function applyViewFromUrl(v) {
  if (String(v ?? '').trim().toLowerCase() !== '3d' || !app.exp) return false;
  const pDef = (app.exp.params ?? []).find(d => d.key === 'show3d');
  const tList = app.exp.toggles ? app.exp.toggles(api) : [];
  const tDef = tList.find(d => d.key === 'show3d');
  if (tDef?.set) {
    tDef.set(true);
    syncParams();
    return true;
  }
  if (pDef) {
    setParam(pDef, true);
    return true;
  }
  return false;
}

function applyScenarioFromUrl(sc) {
  const raw = String(sc ?? '').trim();
  if (!raw || !app.exp) return false;
  const presets = app.exp.presets ?? [];
  const sceneDef = findSceneDef(app.exp);
  if (sceneDef) {
    const opt = sceneDef.options.find(o => String(o.value) === raw);
    if (opt) {
      const pr = presets.find(p => p.values && String(p.values.scene) === String(opt.value));
      if (pr) applyPreset(pr);
      else setParam(sceneDef, opt.value);
      return true;
    }
  }
  if (presets.length) {
    const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const target = norm(raw);
    const pr = presets.find((p, i) =>
      String(p.id ?? '') === raw ||
      (/^\d+$/.test(raw) && Number(raw) === i) ||
      (target && norm(p.label) === target)
    );
    if (pr) { applyPreset(pr); return true; }
  }
  return false;
}

// Situazione tipica (o i valori iniziali, se pr è null) dell'esperimento aperto.
function applyPreset(pr) {
  const past = traces.list;
  stopSweep(); traces.clear(); insp.el.classList.remove('no-key');   // il caso nuovo può avere formule anche se il precedente no
  // Situazioni costruite dall'esperimento stesso (pannelli fatti a mano): pr.apply(api).
  if (pr?.apply) { pr.apply(api); syncParams(); syncUrl(); return; }
  // Un caso che cambia una cosa sola («Sulla Luna», «Senza attrito») lascia il resto com'è; i valori di prima restano da confrontare.
  // keep: true tiene tutto il resto; keep: ['e'] solo se la scena è la stessa, altrimenti il caso si apre intero.
  if (pr?.keep && (pr.keep === true || app.params.scene === pr.values.scene)) {
    traces.list = past; traces.begin(); Object.assign(app.params, pr.keep === true ? pr.values : Object.fromEntries(pr.keep.map(k => [k, pr.values[k]]))); traces.finish();
    syncParams(); resetSim({ autoFit: false }); fitView(); syncUrl();
    return;
  }
  // La durata non passa da un caso all'altro: se il caso non la dice vale quella dell'esperimento.
  if (pr) Object.assign(app.params, 'tMax' in app.params ? { tMax: defaults(app.exp).tMax } : {}, pr.values); else app.params = defaults(app.exp);
  syncParams(); resetSim({ autoFit: false }); fitView();
  if (typeof app.exp.graphs === 'function') buildGraphTabs();
  syncUrl();
}

function defaults(exp) { return Object.fromEntries((exp.params ?? []).map(p => [p.key, p.value])); }
let kpSig = '';
let kpSyncs = [];
function refreshKeyParams(force = false) {
  // I parametri già nella formula trascinabile non si ripetono tra i cursori.
  // In una prova della lezione ci sono sempre quelli che chiede di muovere, e il riquadro si apre se era ridotto.
  const asked = (guide.active && guide.step?.goal?.only) || [];
  const kps = pickKeyParams(app.exp, app.params, asked).filter(d => d.inView || !lawState.keys.has(d.key));   // inView: resta comunque anche tra i cursori
  const forceOpen = kps.some(d => asked.includes(d.key));
  const textKps = pickTextParams(app.exp, app.params);
  const sig = (app.exp?.id ?? '') + '|' + kps.map(d => d.key).join(',') + '|' + textKps.map(d => d.key).join(',') + '|' + guide.active + forceOpen;
  if (force || sig !== kpSig) {
    kpSig = sig;
    kpSyncs = buildKeyParams($('keyParams'), kps, d => app.params[d.key], (d, v) => { setParam(d, v); syncParams(); }, {
      guided: guide.active, forceOpen,
      textDefs: textKps,
      getText: d => app.params[d.key],
      setText: (d, v) => {
        const old = { ...app.params };
        app.params[d.key] = v;
        guide.hold(app.params);
        if (app.exp.retune) app.exp.retune(app.sim, app.params, old);
        if (app.exp.id === 'functions' && app.sim) app.sim.xAnim = null;
        if (app.exp.id === 'derivatives' && app.sim) app.sim.trace = [];
        keyFormulas.indicate(d.key);
        app.formulasDirty = true;
        saveParams();
        syncParams();
      },
    });
    document.body.classList.toggle('has-kp', kps.length > 0 || textKps.length > 0);
  }
}
function syncParams() {
  refreshKeyParams();
  kpSyncs.forEach(s => s());
  app.syncs.forEach(s => s());
}

// Parametri «in corsa» (tune nel parametro): a moto avviato il nuovo valore agisce da quell'istante, senza azzerare.
// Le condizioni iniziali (v₀, θ₀…) non ce l'hanno e fanno ripartire; tune può essere una funzione (sim, nuovi, vecchi).
function canTune(def, next, old) {
  if (app.swept || app.sweep || !(app.sim?.t > 0)) return false;
  if (def.key === 'tMax') return 'tEnd' in app.sim || !!app.exp.retune;   // la durata si può allungare anche a moto finito
  if (!def.tune || isDone()) return false;
  return typeof def.tune === 'function' ? !!def.tune(app.sim, next, old) : true;
}
// Da chiamare con i parametri già aggiornati: exp.retune adatta lo stato (velocità, previsioni) ai nuovi valori.
function tuneSim(old) {
  const p = app.params, s = app.sim;
  if (p.tMax !== old.tMax && 'tEnd' in s) s.tEnd = p.tMax;
  app.exp.retune?.(s, p, old);
  if (s.t > app.lastSampleT) recordSample();
  else { app.samples[app.samples.length - 1] = app.exp.sample(s, p); app.history[app.history.length - 1] = snapshot(s); }
  if (isDone()) app.running = false;
  app.formulasDirty = true;
  saveParams();
  updatePlayBtn();
}

// Aggancio ai valori notevoli (def.snap: elenco o funzione dei parametri; def.snapR: raggio): su un cursore un pixel vale più di
// un centesimo, quindi e, π/2 o un estremo superiore non si prenderebbero mai a mano. Durante l'animazione di un cursore non agisce.
function snapped(def, v) {
  if (!def.snap || app.sweep || typeof v !== 'number') return v;
  const list = typeof def.snap === 'function' ? def.snap(app.params) : def.snap, r = def.snapR ?? 0.0075 * (def.max - def.min);
  const hit = list.reduce((b, q) => (Math.abs(q - v) < Math.abs(b - v) ? q : b), Infinity);
  return Math.abs(hit - v) <= r ? hit : v;
}

function setParam(def, value) {
  value = snapped(def, value);
  const old = { ...app.params };
  if (def.type === 'select') { traces.clear(); insp.el.classList.remove('no-key'); }   // una situazione nuova riparte pulita
  if (!def.live && (def.tune || def.key === 'tMax')) commitView();
  app.params[def.key] = value;
  // Vista piena in 3D e disegno piatto (exp.flatKey: grafici sulla scena, cerchio di riferimento) si escludono: vince l'ultimo acceso.
  const fk = app.exp.flatKey, p = app.params;
  let swap = false;
  if (fk && def.key === 'show3d' && value && p[fk]) { p[fk] = false; swap = true; }
  if (fk && def.key === fk) { if (value) { app.was3d = p.show3d; p.show3d = false; } else if (app.was3d) { p.show3d = true; app.was3d = false; } }
  app.exp.coerce?.(app.params, def.key);   // vincoli tra parametri (es. μd ≤ μs)
  guide.hold(app.params);
  const refit = swap || def.refit || def.type === 'select';
  if (!def.live) { if (canTune(def, app.params, old)) tuneSim(old); else resetSim({ autoFit: !refit }); }
  // Le scelte (select) e i parametri marcati "refit" cambiano la scena: va reinquadrata.
  if (refit) fitView();
  syncParams();
  if (typeof app.exp.graphs === 'function') buildGraphTabs();
  keyFormulas.indicate(def.key);
  app.formulasDirty = true;
  if (def.key === 'scene' || def.key === fk) syncUrl();
  tour.notify('param');
}

function timeUnit() { const u = app.exp.timeUnit; return (typeof u === 'function' ? u(app.params) : u) ?? 's'; }

function graphs() {
  const g = app.exp.graphs;
  return typeof g === 'function' ? g(app.sim, app.params) : g;
}

function buildGraphTabs() {
  const list = graphs();
  if (app.graphIdx >= list.length) app.graphIdx = 0;
  const tabs = graphBody.querySelector('.tabs');
  tabs.innerHTML = '';
  list.forEach((g, i) => {
    const b = document.createElement('button');
    b.textContent = g.title;
    b.className = i === app.graphIdx ? 'on' : '';
    b.onclick = () => { app.graphIdx = i; buildGraphTabs(); };
    tabs.appendChild(b);
  });
  const g = list[app.graphIdx];
  graphBody.querySelector('.legend').innerHTML = g
    ? g.series.map(s => `<span style="--lc:${seriesColor(manimPalette(colors), colors, s.color)}">${unitLabel(s.label).label}</span>`).join('')
    : '';
}

// Formule chiave (disegnate sul canvas via morph.js con Write, TransformMatchingTex e Indicate)
// e, se la tendina "Tutte le formule" è aperta, elenco completo in KaTeX.
function renderFormulas() {
  let out = app.exp.formulas?.(viewSim(), app.params) ?? [];
  // Corpo selezionato: in coda le sue forze e la verifica ΣF = m·a.
  const fb = app.exp.bodies && app.sizeSel ? bodies(viewSim()).find(b => b.key === app.sizeSel) : null;
  if (fb?.forces && Array.isArray(out)) out = [...out, ...fbdFormulas(fb)];
  const k = window.katex;
  const tex = f => (k ? k.renderToString(f.tex, { throwOnError: false }) : f.tex);
  const list = typeof out === 'string' ? [] : out.filter(Boolean);
  // Le leggi già scritte nella riga trascinabile (law: true) non si ripetono.
  const keyList = lawState.room ? list.filter(f => f.key && !f.law) : list;
  const keyLines = law.take(keyList.length ? extractKeyLines(keyList) : [], list.map(f => f.tex ?? '').join(' '));
  keyFormulas.set(keyLines, { fresh: !!app._freshKey, playing: app.running });
  app._freshKey = false;
  insp.keyBody.innerHTML = '';
  insp.keyBody.dataset.hasKey = keyLines.length || lawState.on ? '1' : '0';
  insp.el.classList.toggle('no-key', !keyLines.length && !lawState.on);
  if (!keyLines.length) { lastKeyH = 0; insp.keyBody.style.minHeight = '0px'; }
  if (!insp.showing('formulas')) return;
  const box = formulaBody.firstChild;
  if (typeof out === 'string') { box.innerHTML = out; return; }
  box.innerHTML = list.map(f => {
    if (f.h) return `<div class="fh">${unitCase(f.h)}</div>`;
    if (f.html) return f.html;
    // Più uguaglianze sulla stessa riga: ognuna è un pezzo a sé, che in un pannello stretto va a capo intero.
    return `<div class="f ${f.cls || ''}">${splitTex(f.tex).map(t => `<span class="fp">${tex({ ...f, tex: t })}</span>`).join('')}</div>`;
  }).join('');
  fitFormulas(box);
}

// Divide una formula agli spazi larghi (\quad, \qquad) fuori da graffe e ambienti.
function splitTex(s) {
  if (typeof s !== 'string' || !s.includes('quad') || s.includes('\\begin') || s.includes('\\left')) return [s];
  const out = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{') depth++; else if (s[i] === '}') depth--;
    else if (!depth && s[i] === '\\') { const m = /^\\q?quad(?![a-z])/i.exec(s.slice(i, i + 7)); if (m) { out.push(s.slice(from, i)); i += m[0].length - 1; from = i + 1; } else i++; }
  }
  out.push(s.slice(from));
  return out.filter(t => t.trim());
}

// Una formula più larga del pannello si rimpicciolisce a scatti (fino al 76%), poi va a capo; durante il moto non torna grande, così non pulsa.
let fitKey = '', fitK = [];
function fitFormulas(box) {
  const rows = [...box.querySelectorAll('.f')], w = box.clientWidth, key = app.exp.id + '|' + rows.length + '|' + w + '|' + (app.params.scene ?? '');
  if (key !== fitKey) { fitKey = key; fitK = []; }
  const set = (r, k) => { r.style.fontSize = k * 100 + '%'; r.classList.toggle('wrap', k <= 0.76); };
  rows.forEach((r, i) => { if (fitK[i]) set(r, fitK[i]); });
  const over = rows.map(r => r.scrollWidth / Math.max(1, r.clientWidth));
  over.forEach((q, i) => { if (q > 1.004) { fitK[i] = Math.max(0.76, Math.floor((fitK[i] ?? 1) / q * 25) / 25); set(rows[i], fitK[i]); } });
}

function renderTheory() {
  const el = theoryBody.firstChild;
  el.innerHTML = app.exp.theory;
  // Con una lezione guidata la scheda si apre su quella; la teoria completa resta sotto, come approfondimento.
  if (app.exp.lesson) {
    const full = document.createElement('details');
    full.innerHTML = '<summary>Tutta la teoria</summary>';
    full.append(...el.childNodes);
    el.append(lessonIndex(app.exp.id, app.exp.lesson, i => guide.open(app.exp.id, app.exp.lesson, i)), full);
  }
  window.renderMathInElement?.(el, {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
    throwOnError: false,
  });
}

/* ---------------- Lezione guidata (core/guide.js) ---------------- */

let beforeGuide = null;   // ciò che la lezione cambia e che alla fine torna com'era
const guide = new Guide({
  tex: el => window.renderMathInElement?.(el, { delimiters: [{ left: '$', right: '$', display: false }], throwOnError: false }),
  // La dimostrazione della formula trascinabile finisce prima della lezione: dopo riscriverebbe i parametri del passo.
  ready() { law.stopDemo?.(); },
  begin() {
    beforeGuide = { params: { ...app.params }, open: insp.open };
    stopSweep(); closeParamPopover(); tour.close();
    if (app.tool !== 'hand') setTool('hand');
    app.sizeSel = null;
    if (!insp.open) insp.setOpen(true);
    insp.setLesson(true);
    syncInkAway();
    app.exp.lessonScene?.begin();
  },
  end(instant) {
    syncInkAway();
    derive.close(true);
    app.exp.lessonScene?.end();
    insp.setLesson(app.mode === 'lesson');
    if (!beforeGuide.open) insp.setOpen(false);
    if (!instant) {
      app.params = beforeGuide.params;
      app.running = false;
      syncParams(); resetSim({ autoFit: false }); fitView();
      if (typeof app.exp.graphs === 'function') buildGraphTabs();
      renderTheory();
    }
    beforeGuide = null;
  },
  enter(set, step) {
    derive.close(true);
    app.params = { ...defaults(app.exp), ...set };
    app.exp.lessonScene?.enter(step);
    resetSim({ autoFit: false });
    app.running = false; updatePlayBtn();
    syncParams(); app.formulasDirty = true;
    fitView();
    if (step.sym) setTimeout(() => keyFormulas.indicate(step.sym), 500);
  },
  play() { if (!derive.active && !app.running && !isDone()) togglePlay(); },
  pause() { app.running = false; updatePlayBtn(); },
  params: () => ({ ...app.params }),
  sim: () => app.sim,
  resized: () => fitView(),
  derive: id => openDerivation(derivations(app.exp, app.params, viewSim()).find(d => d.id === id)),
});

/* ---------------- Cassetto esperimenti ---------------- */

function buildDrawer() {
  const dr = $('drawer');
  dr.innerHTML = '<h1>Fisicamente</h1>';
  const tourBtn = document.createElement('button');
  tourBtn.className = 'drawer-tour';
  tourBtn.innerHTML = `${icons.help}<span>Guida e tour</span>`;
  tourBtn.onclick = () => { toggleDrawer(false); tour.open(); };
  dr.appendChild(tourBtn);
  dr.appendChild(unitsSection());
  for (const a of AREAS) {
    const h = document.createElement('h2');
    h.textContent = a.title;
    dr.appendChild(h);
    for (const e of a.experiments) {
      const b = document.createElement('button');
      b.innerHTML = `${e.title}<small>${e.subtitle}</small>`;
      b.className = app.exp === e ? 'on' : '';
      b.onclick = () => { loadExperiment(e.id); toggleDrawer(false); };
      dr.appendChild(b);
      // Struttura a cartelle: sotto l'esperimento aperto, le sue situazioni tipiche e i valori iniziali.
      if (app.exp === e && e.presets?.length) {
        const sub = document.createElement('div');
        sub.className = 'drawer-sub';
        for (const pr of [...e.presets, ...(e.params?.length ? [null] : [])]) {
          const c = document.createElement('button');
          c.textContent = pr ? pr.label : 'Valori iniziali';
          c.onclick = () => { applyPreset(pr); toggleDrawer(false); };
          sub.appendChild(c);
        }
        dr.appendChild(sub);
      }
    }
    for (const s of a.soon) {
      const d = document.createElement('div');
      d.className = 'soon'; d.innerHTML = `${s}<em>in arrivo</em>`;
      dr.appendChild(d);
    }
  }
}

// Menu Unità: per lunghezze, masse e cariche si sceglie "auto" (l'unità naturale di ogni esperimento) o una fissa.
// I calcoli restano in SI: cambia solo come si scrivono cursori, puntine, assi, scritte, formule e grafici.
const UNIT_ROWS = [['length', 'Lunghezze'], ['mass', 'Masse'], ['charge', 'Cariche']];
function unitsSection() {
  const box = document.createElement('div');
  box.className = 'drawer-units';
  box.innerHTML = '<h2>Unità di misura</h2>';
  for (const [kind, label] of UNIT_ROWS) {
    const row = document.createElement('div');
    row.className = 'unit-row';
    row.innerHTML = `<span>${label}</span><div class="seg wide"></div>`;
    const seg = row.querySelector('.seg');
    for (const [name] of UNITS[kind]) {
      const b = document.createElement('button');
      b.textContent = name;
      b.className = unit(kind) === name ? 'on' : '';
      b.onclick = () => { setUnit(kind, name); seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
      seg.appendChild(b);
    }
    box.appendChild(row);
  }
  return box;
}
onUnitsChange(() => {
  if (!app.exp) return;
  if (app.exp.onUnits) app.exp.onUnits(api); else buildParams();
  buildPins(); buildGraphTabs();
  app.formulasDirty = true;
});

function toggleDrawer(open) {
  $('drawer').classList.toggle('open', open);
  $('scrim').classList.toggle('open', open);
}

/* ---------------- Simulazione ---------------- */

// API offerta agli esperimenti "ricchi" (il costruttore libero).
const api = {
  cam, Panel,
  control: (def, get, set, key) => control(def, get, set, key),
  reset: () => resetSim(),
  refresh: () => { app.formulasDirty = true; buildGraphTabs(); syncParams(); },
  rebuildPanel: () => buildParams(),
  fit: () => fitView(),
  open: id => { if (hasExperimentId(id)) loadExperiment(id); },
  has: id => hasExperimentId(id),
  live: () => { commitView(); return app.sim; },   // stato vero, da cui riprendere (lascia la moviola)
  sync: () => syncParams(),   // i cursori riprendono i valori
  touch: () => { app.formulasDirty = true; },
  play: () => { if (!app.running) togglePlay(); },
  stopSweep: () => stopSweep(),
  view: () => viewSim(),
  isFresh: () => app.sim.t === 0 && app.view == null,
  get running() { return app.running; },
  ink, areas: AREAS,
  snapshot: (exp, w, h) => expSnapshot(exp, w, h),
  setRail: (groups, active, onPick) => setRail(groups, active, onPick),
  recordChange: () => recordExp(),
  section: (parent, title, key, open) => section(parent, title, key, open),
  lassoClear: () => lasso.clear(),
};

// Istantanea di un esperimento (stato iniziale con i parametri salvati) su un canvas w × h px.
function expSnapshot(exp, w, h) {
  const cv = document.createElement('canvas'), k = 2;
  cv.width = w * k; cv.height = h * k;
  const c2 = cv.getContext('2d');
  c2.scale(k, k);
  const cm = new Camera();
  cm.setViewport(w, h);
  if (exp !== app.exp) exp.mount?.(api);
  try {
    const params = { ...defaults(exp), ...store.get('params.' + exp.id, {}) };
    const sim = exp.init(params);
    cm.fit(exp.view(params, sim), { top: 16, right: 16, bottom: 16, left: 16 });
    if (exp.drawBackground) exp.drawBackground(c2, cm, colors);
    else drawGrid(c2, cm, colors, false);
    const sizes = store.get('sizes.' + exp.id, {});
    const P = new Painter(c2, cm, colors);
    // Nelle istantanee niente maniglie né vettori (frecce con le loro etichette): i vettori li disegnano i ragazzi.
    P.handle = P.sizeHandle = P.arrow = () => {};
    exp.draw(P, sim, params, { active: null, api: { ...api, running: false }, size: key => sizes[key] ?? 1, snapshot: true });
    return cv;
  } finally {
    if (exp !== app.exp) exp.unmount?.(api);
  }
}

// Regia del cambio di scena, come in un video di 3Blue1Brown. Una tela sopra la scena (non riceve tocchi, quindi
// la nuova scena è subito utilizzabile):
// sceneFade: la copia dell'ultimo fotogramma sfuma in 0,35 s (cambio di esperimento o di tema). Rispetta
// "riduci movimento". Il titolo scritto all'apertura è stato tolto su richiesta dell'utente.
const fadeCv = document.createElement('canvas');
fadeCv.id = 'sceneFade';
canvas.after(fadeCv);
let fadeTimer = 0;
const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function fadeSetup() {
  clearTimeout(fadeTimer);
  fadeCv.width = canvas.width; fadeCv.height = canvas.height;
  fadeCv.style.width = canvas.style.width; fadeCv.style.height = canvas.style.height;
  fadeCv.style.transition = 'none'; fadeCv.style.opacity = '1';
  fadeCv.classList.add('on');
  return fadeCv.getContext('2d');
}
function sceneFade(ms = 350) {
  if (noMotion() || !canvas.width) return;
  fadeSetup().drawImage(canvas, 0, 0);
  fadeCv.getBoundingClientRect();   // applica l'opacità piena prima di avviare la transizione
  fadeCv.style.transition = `opacity ${ms}ms cubic-bezier(.6, 0, .4, 1)`;
  fadeCv.style.opacity = '0';
  fadeTimer = setTimeout(() => fadeCv.classList.remove('on'), ms + 50);
}
// I controlli del nuovo esperimento entrano con un breve fade (CSS: #inspector.swap).
function inspectorSwap() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  insp.el.classList.remove('swap');
  void insp.el.offsetWidth;
  insp.el.classList.add('swap');
}

let linkHold = null;   // { json } finché la scena è quella di un link, non ancora toccata
function loadExperiment(id, { lesson = true } = {}) {
  if (lesson) linkHold = null;
  guide.close(true);
  closeDeriveMenu();
  if (app.exp) { sceneFade(); inspectorSwap(); }
  hide3d();
  ink.end();
  stopSweep(); traces.clear(); law.leave();
  app.exp?.unmount?.(api);
  const { exp, area } = findExperiment(id);
  app.exp = exp; app.area = area;
  app.params = { ...defaults(exp), ...store.get('params.' + exp.id, {}) };
  // Una scelta salvata che nel frattempo è passata a un altro modulo torna al valore iniziale.
  for (const d of exp.params ?? []) if (d.type === 'select' && d.options && !d.options.some(o => o.value === app.params[d.key])) app.params[d.key] = d.value;
  if (exp.flatKey && app.params.show3d) app.params[exp.flatKey] = false;   // si riapre sul modello pieno, non su un 3D acceso ma piatto
  app.was3d = false;
  app.sizes = store.get('sizes.' + exp.id, {});
  app.sizeSel = null; app.bodyVel = new Set(); app.bodyTrail = new Set(); app.lit = {};
  app.graphIdx = 0;
  store.set('lastExp', exp.id);
  document.title = `${exp.title} — Fisicamente`;
  $('crumbArea').textContent = area.title;
  $('crumbExp').textContent = exp.title;
  quickNav.setCurrent(area, exp);
  ink.load(exp.id);
  lasso.clear();
  exp.mount?.(api);
  exp.history?.reset();
  resetHistory();
  // La Lavagna non ha simulazione: niente comandi di play, moviola, grafici e formule.
  document.body.classList.toggle('no-sim', !!exp.noSim);
  // Un esperimento senza tempo può comunque tenere alcuni pannelli (exp.keepPanels).
  insp.setTabs([...['formulas', 'graphs'].filter(k => !exp.noSim || exp.keepPanels?.includes(k)), 'theory']);
  formulaBody.firstChild.innerHTML = '';
  insp.lastKey = null;
  keyFormulas.clear();
  derive.close(true);
  closeParamPopover();
  insp.setHasDerive(!!exp.derivation);
  insp.setHasLesson(!!exp.lesson);
  scenarioMenu.setExperiment(exp, app.params);
  if (!isClean) casesBar.setExperiment(exp, app.params);
  if ($('scenarioBtn')) $('scenarioBtn').hidden = !scenarioMenu.hasContent(exp);
  app._freshKey = true;
  resetSim({ autoFit: false });
  buildParams(); buildGraphTabs(); buildDrawer(); renderTheory();
  renderFormulas();
  app.formulasDirty = false;
  law.setExperiment(exp);
  cam.fitted = false;
  fitView();
  syncUrl();
  // Un esperimento che è tutto una lezione (exp.autoLesson) si apre su di essa, dal passo a cui si era arrivati.
  if (exp.autoLesson && lesson && !isClean) {
    const at = store.get('guide.' + exp.id, 0);
    guide.open(exp.id, exp.lesson, at < exp.lesson.steps.length ? at : 0);
  }
}

// Durante una lezione i parametri sono quelli del passo, e nella dimostrazione del gesto si muovono da soli: i valori salvati dell'utente non si toccano.
// I titoletti sono in maiuscolo, le unità no: 2 µC non è 2 MC.
const unitCase = h => String(h).replace(/\{,\}/g, ",").replace(/([\d)][\s\u00a0\u202f]+)([a-zµμ°Ω][\w/²³µμΩ·]{0,4})(?![\wàèéìòù’'])/gi, (m, a, u) => (/^(?:[munpkµμ]?(?:m|C|A|V|T|N|J|W|F|g|s|Hz|Pa)|cm|m\/s²?|m\/s\^2|kg|°C?|K|Ω|kΩ|mol|L)$/.test(u) ? `${a}<span style="text-transform:none">${u}</span>` : m));

// Una scena arrivata da un link non cancella i valori di chi la apre: si salva solo quando la si modifica. Fino ad allora
// i valori restano nell'indirizzo, così una ricarica li ritrova.
function dropLink() { if (linkHold) { linkHold = null; syncUrl(); } }
function saveParams() {
  if (guide.active || law.stopDemo) return;
  if (linkHold) {
    if (!linkHold.json || JSON.stringify(app.params) === linkHold.json) return;
    dropLink();
  }
  store.set('params.' + app.exp.id, app.params);
}

function resetSim({ fit = false, autoFit = true } = {}) {
  const prevT = app.sim?.t ?? 0, wasCamUser = app.camUser;
  app.sim = app.exp.init(app.params);
  app.running = !!(app.exp.autoPlay && !app.sweep); app.acc = 0;
  app.samples = []; app.history = []; app.lastSampleT = -Infinity; app.swept = false;
  app.view = null; app.viewCache = null; app.trails = {};
  app._followSettle = false; app._followRefit = false;
  // Durante il trascinamento di una maniglia a t = 0 non spostare la camera né cambiare app.camUser.
  if (gesture?.type !== 'drag') {
    app.camUser = false;
    if (!app.sweep && (fit || (autoFit && prevT > 0 && !wasCamUser && app.exp.follow))) {
      cam.fit(app.exp.view(app.params, app.sim));
    }
  }
  recordSample();
  app.formulasDirty = true;
  saveParams();
  updatePlayBtn();
}

/* --- Moviola: istantanee dello stato a ogni campione --- */

// Istantanea generica: copia superficiale; gli array (scie) crescono solo in coda, quindi basta la lunghezza.
function snapshot(s) {
  if (app.exp.snapshot) return app.exp.snapshot(s);
  const o = {};
  for (const k in s) o[k] = Array.isArray(s[k]) ? { __len: s[k].length } : s[k];
  return o;
}
function stateAt(snap) {
  if (app.exp.stateAt) return app.exp.stateAt(app.sim, snap);
  const o = {};
  for (const k in snap) o[k] = snap[k]?.__len != null ? app.sim[k].slice(0, snap[k].__len) : snap[k];
  return o;
}
function resumeFrom(snap) {
  if (app.exp.resumeFrom) return app.exp.resumeFrom(app.sim, snap);
  for (const k in snap) {
    if (snap[k]?.__len != null) app.sim[k].length = snap[k].__len;
    else app.sim[k] = snap[k];
  }
}

function viewSim() {
  if (app.view == null) return app.sim;
  if (app.viewCache?.idx !== app.view) app.viewCache = { idx: app.view, state: stateAt(app.history[app.view]) };
  return app.viewCache.state;
}

function recordSample() {
  app.samples.push(app.exp.sample(app.sim, app.params));
  app.history.push(snapshot(app.sim));
  // Scie dei corpi: un punto per campione (con l'indice, così la moviola ne mostra solo la parte passata).
  if (app.bodyTrail.size) for (const b of bodies(app.sim)) {
    if (!app.bodyTrail.has(b.key)) continue;
    (app.trails[b.key] ??= []).push([app.history.length - 1, b.proj ? [b.wx, b.wy, b.z ?? 0] : [b.x, b.y]]);
  }
  app.lastSampleT = app.sim.t;
}

// Riprende la simulazione dall'istante mostrato in moviola, scartando il "futuro" già calcolato.
function commitView() {
  if (app.view == null) return;
  if (app.view < app.history.length - 1) {
    resumeFrom(app.history[app.view]);
    app.samples.length = app.history.length = app.view + 1;
    for (const k in app.trails) app.trails[k] = app.trails[k].filter(([i]) => i <= app.view);
    app.lastSampleT = app.sim.t;
  }
  app.view = null; app.viewCache = null;
}

function isDone() { return app.exp.done?.(app.sim, app.params) || app.sim.t >= MAX_T; }

function advance(simTime) {
  const h = app.exp.dt ?? H;
  app.acc += simTime;
  let n = 0;
  while (app.acc >= h && n++ < 4000) {
    app.exp.step(app.sim, h, app.params);
    app.acc -= h;
    if (app.sim.t - app.lastSampleT >= SAMPLE_DT - 1e-9) recordSample();
    if (isDone()) {
      if (app.sim.t > app.lastSampleT) recordSample();
      app.running = false; app.acc = 0;
      updatePlayBtn();
      break;
    }
  }
  app.formulasDirty = true;
}

function togglePlay() {
  stopSweep();
  if (app.running) app.running = false;
  else {
    commitView();
    if (isDone()) resetSim();
    app.running = true;
    tour.notify('play');
  }
  updatePlayBtn();
}

function updatePlayBtn() {
  $('playBtn').innerHTML = app.running ? icons.pause : icons.play;
  document.body.classList.toggle('playing', app.running);   // mentre scorre l'interfaccia si attenua (css: chrome-idle)
}

function fitView() {
  app.camUser = false;
  if (app.exp.follow) {
    const shown = viewSim(), baseRect = app.exp.view(app.params, shown, traces.past()), baseTo = cam.target(baseRect);
    cam.baseScale = baseTo.scale;
    if (shown.t > 0) {
      const spec = app.exp.follow(shown, app.params);
      if (spec) {
        if (app.running) { cam.stop(); app._followSettle = true; app._followRefit = true; return; }
        if (!spec.mode && 'xmin' in spec) { cam.fit(spec); app._followSettle = false; app._followRefit = false; return; }
        const pose = cam.followTarget(spec, baseTo);
        if (pose) {
          if (cam.fitted) cam.flyTo(pose);
          else { cam.stop(); Object.assign(cam, { scale: pose.scale, cx: pose.cx, cy: pose.cy }); }
          cam.fitted = true;
          app._followSettle = false; app._followRefit = false;
          return;
        }
      }
    }
  }
  app._followSettle = false; app._followRefit = false;
  app.exp.fit ? app.exp.fit(cam, api) : cam.fit(app.exp.view(app.params, viewSim(), traces.past()));
}

/* --- Animazione di un parametro: il valore oscilla tra min e max e il moto viene ricalcolato --- */

function toggleSweep(target) {
  if (app.sweep?.key === target.key) { stopSweep(); return; }
  stopSweep();
  const { min, max } = target.def;
  const u = Math.min(1, Math.max(0, (target.get() - min) / (max - min)));
  app.sweep = { ...target, phase: Math.acos(1 - 2 * u) / (2 * Math.PI) * SWEEP_PERIOD };
  app.running = false; updatePlayBtn();
  syncParams();
}

function stopSweep() {
  if (!app.sweep) return;
  app.sweep = null;
  syncParams();
}

function stepSweep(dt) {
  const s = app.sweep, { min, max, step } = s.def;
  s.phase += dt;
  const u = 0.5 - 0.5 * Math.cos(2 * Math.PI * s.phase / SWEEP_PERIOD);
  const v = Math.round((min + (max - min) * u) / step) * step;
  if (v !== s.last) {
    s.last = v;
    s.set(v);
    // Calcola tutto il moto (fino alla fine o all'orizzonte) per mostrarne la forma.
    const horizon = app.exp.sweepHorizon ?? 20;
    const h = app.exp.dt ?? H;
    while (!isDone() && app.sim.t < horizon) {
      app.exp.step(app.sim, h, app.params);
      if (app.sim.t - app.lastSampleT >= SAMPLE_DT - 1e-9) recordSample();
    }
    if (app.sim.t > app.lastSampleT) recordSample();
    app.running = false; app.swept = true;   // moto calcolato in anticipo: il prossimo cambio riparte da capo
    syncParams();
  }
}

/* ---------------- Rendering ---------------- */

let dpr = 1;
let lastViewportW = 0, lastViewportH = 0;
function resize() {
  dpr = devicePixelRatio || 1;
  const w = innerWidth, h = innerHeight;
  const smallMobileHeightOnly = lastViewportW > 0 && w <= 680 && w === lastViewportW && h !== lastViewportH && Math.abs(h - lastViewportH) < 90;
  lastViewportW = w;
  lastViewportH = h;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  cam.setViewport(w, h);
  resize3d(w, h, dpr);
  insp.sync();
  syncInkAway();
  Panel.clampAll();
  // Su smartphone la barra indirizzi di Safari fa oscillare innerHeight di < 90 px:
  // non ri-inquadrare la scena né ricostruire/chiudere i controlli rapidi o gli slider aperti.
  if (!smallMobileHeightOnly && app.exp && !app.camUser) { cam.fitted = false; fitView(); }
}

// Coordinate del puntatore rispetto al canvas (non alla finestra).
function pos(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) * cam.w / r.width, (e.clientY - r.top) * cam.h / r.height];
}

// Safari a volte segnala pressione 0 al primo contatto della Pencil: un tocco diventerebbe invisibile.
const pressureOf = e => (e.pointerType === 'pen' ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5);

// Visibilità intelligente delle maniglie: in pausa accennate (0.38) così si vedono, piene vicino al cursore, al tocco o in trascinamento; spente in Play/Spiega.
let hoverPt = null, lastTouchAt = -Infinity, lastKeyH = 0;
function handleVisibility(wx, wy, active) {
  if (active || app.activeHandle) return 1;
  if (app.running || app.mode === 'lesson') return 0;
  if (performance.now() - lastTouchAt < 3500) return 0.95;
  if (hoverPt) {
    const [sx, sy] = cam.toScreen(wx, wy), d = Math.hypot(sx - hoverPt[0], sy - hoverPt[1]);
    if (d < 140) return Math.max(0.38, Math.min(1, 1 - (d - 48) / 92));
  }
  return 0.38;
}

function render() {
  begin3dFrame();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (app.exp.drawBackground) app.exp.drawBackground(ctx, cam, colors);
  else {
    // gridLabels (facoltativo, anche funzione dei parametri): 'x' numera solo l'asse x, per esempio quando sotto
    // il suolo scorre un grafico x(t) e l'asse verticale è il tempo.
    const gl = app.exp.gridLabels, lab = typeof gl === 'function' ? gl(app.params) : gl;
    drawGrid(ctx, cam, colors, lab ?? !app.exp.axes);
  }
  const P = new Painter(ctx, cam, colors);
  P.handleAlpha = isClean ? () => 0 : handleVisibility;
  const held = app.sizeSel && app.exp.bodies ? bodies(viewSim()).find(b => b.key === app.sizeSel && b.forces && (!b.picks || b.auto)) : null;   // con i simboli (picks) le forze restano quelle della scena
  if (held) { const [a, b] = cam.toScreen(held.x, held.y); P.fbd = { a, b, r: held.rPx * 1.4 + 6 }; }
  app.exp.draw(P, viewSim(), app.params, { active: app.activeHandle, api, size: sizeOf, sel: app.sizeSel, past: traces.past(), sym: lawState.active,
    deriving: derive.active ? { id: derive.id, step: derive.steps.i } : null });
  end3dFrame();
  const sel = app.mode === 'lesson' ? null : selectedResizable();
  if (sel) {
    const [a, b] = cam.toScreen(sel.x, sel.y);
    if (!sel.noRing) P.ringS(a, b, sel.rPx + 7);
    if (!sel.noResize) P.sizeHandleS(...sizeHandlePos(sel), app.activeHandle === 'size');
  }
  // Corpi: scie e velocità a richiesta, diagramma di corpo libero di quello selezionato.
  if (app.exp.bodies) {
    const list = bodies(viewSim()), upto = app.view ?? Infinity;
    for (const b of list) {
      if (app.bodyTrail.has(b.key)) {
        const pts = (app.trails[b.key] ?? []).filter(([i]) => i <= upto).map(([, q]) => (q.length === 3 && b.proj ? b.proj(...q) : q));
        drawTrail(P, [...pts, [b.x, b.y]], b.color ?? 'vel');
      }
      if (app.bodyVel.has(b.key)) drawVel(P, b);
    }
    const fb = list.find(b => b.key === app.sizeSel);
    if (fb?.auto) drawPicks(P, fb, app.lit[fb.key]);
  }
  drawParticles(P);
  // Formule chiave su canvas (in alto a destra anche con pannello destro chiuso, con Write / TransformMatchingTex / Indicate).
  if (!isClean && keyFormulas.lines.length && !(innerWidth <= 680 && !insp.lesson && (insp.open || document.body.classList.contains('kp-open')))) {
    const r = insp.keyBody.getBoundingClientRect();
    const box = r.width > 40 ? { left: r.left, top: r.top, width: r.width } : { left: cam.w - 316, top: 72, width: 288 };
    const h = keyFormulas.draw(P, box, P.M);
    if (h && Math.abs(h - lastKeyH) > 1) { lastKeyH = h; insp.keyBody.style.minHeight = h + 'px'; }
  }
  // Condizione attuale (exp.regime): nascosta durante una derivazione, che usa lo stesso spazio.
  if (regimeExp !== app.exp) { regimeNote.reset(); regimeExp = app.exp; }
  if (!isClean) {
    const c = derive.active ? null : app.exp.regime?.(viewSim(), app.params) ?? null;
    regimeNote.draw(P, c && lawState.room && !guide.active ? { ...c, top: 72 + casesHeight() } : c);
  }
  derive.draw(P, P.M);
  ink.draw(ctx, cam, colors);
  lasso.draw(P, app.exp, app.activeHandle === 'lassoScale');
  updateSelbar();
  updateCtxbar();
}

// Barretta di azioni accanto all'oggetto selezionato (exp.selectionBar): le azioni frequenti stanno dove si guarda.
// L'esperimento restituisce { x, y, actions: [{ label, run, danger? }] } con (x, y) il punto sopra l'oggetto, o null.
const ctxbar = $('ctxbar');
let ctxKey = '';
let ctxLeft = NaN, ctxTop = NaN;
function updateCtxbar() {
  const bar = !app.running && !gesture && app.mode !== 'lesson' ? (app.exp.selectionBar?.(api) ?? bodyBar()) : null;
  ctxbar.classList.toggle('hidden', !bar);
  if (!bar) { ctxKey = ''; ctxLeft = ctxTop = NaN; return; }
  ctxbar.classList.toggle('picks', !!bar.picks);
  const key = bar.key + '|' + bar.actions.map(a => (a.id ? a.id + (a.on ?? '') : null) ?? (a.param ? 'p:' + a.label.split(' ')[0] : a.label)).join('|');
  if (key !== ctxKey) {
    ctxKey = key;
    ctxbar.innerHTML = '';
    for (const a of bar.actions) {
      const b = document.createElement('button');
      if (bar.picks) { b.innerHTML = mathHTML(`$${a.tex}$`); b.style.setProperty('--pc', a.color); b.setAttribute('aria-pressed', String(a.on)); } else b.textContent = a.label;
      if (a.danger) b.className = 'danger';
      if (a.param) b.className = 'ctx-param';
      b.onclick = () => { a.run(b); if (!a.keepOpen) ctxKey = ''; };
      ctxbar.appendChild(b);
    }
  } else {
    // Aggiorna in-place le etichette (es. valori numerici live) senza rimuovere/ricreare i <button>:
    // così activePop.anchor di .kp-pop resta sempre agganciato allo stesso elemento nel DOM senza flicker.
    const btns = ctxbar.children;
    for (let i = 0; !bar.picks && i < bar.actions.length && i < btns.length; i++) {
      if (btns[i].textContent !== bar.actions[i].label) btns[i].textContent = bar.actions[i].label;
    }
  }
  const [sx, sy] = cam.toScreen(bar.x, bar.y), w = ctxbar.offsetWidth || 200, h = ctxbar.offsetHeight || 42;
  let left = Math.round(Math.min(innerWidth - insp.reserved - w - 8, Math.max(cam.padFn().left - 12, sx - w / 2)));
  let top = Math.max(64 + casesHeight(), sy - 54);   // mai dietro la barra dei casi
  const kp = $('keyParams');
  if (kp && !kp.classList.contains('hidden') && !document.body.classList.contains('insp-params-open')) {
    const kr = kp.getBoundingClientRect();
    if (kr.width > 0 && left < kr.right + 8 && left + w > kr.left - 8 && top < kr.bottom + 8 && top + h > kr.top - 8) {
      top = kr.bottom + 8;
    }
  }
  // Sotto il corpo quando sopra non c'è posto: non deve coprire le frecce del corpo libero.
  if (bar.clear) { const by = cam.toScreen(bar.x, bar.clear.y)[1]; if (top + h > by - bar.clear.r && top < by + bar.clear.r) top = Math.min(innerHeight - 170, by + bar.clear.r); }
  // I simboli non coprono le formule chiave: si spostano alla loro sinistra o, se non c'è posto, appena sotto.
  if (bar.picks) {
    const r = insp.keyBody.getBoundingClientRect();
    if (r.width > 40 && r.height > 0 && left < r.right && left + w > r.left - 8 && top < r.bottom && top + h > r.top) {
      if (r.left - w - 12 >= 8) left = Math.round(r.left - w - 12); else top = r.bottom + 6;
    }
  }
  top = Math.round(top);
  if (!(Math.abs(left - ctxLeft) < 0.5)) { ctxLeft = left; ctxbar.style.left = left + 'px'; }
  if (!(Math.abs(top - ctxTop) < 0.5)) { ctxTop = top; ctxbar.style.top = top + 'px'; }
}

// Barretta dell'oggetto selezionato negli esperimenti pronti: parametri diretti dell'oggetto + velocità e scia.
function bodyBar() {
  if (!app.exp.bodies || !app.sizeSel) return null;
  const b = bodies(viewSim()).find(o => o.key === app.sizeSel);
  if (!b) return null;
  // Corpi con `picks`: solo i simboli delle forze, nei loro colori; toccarne uno accende o spegne la sua freccia.
  if (b.picks) return { key: 'picks:' + b.key, picks: true, x: b.x + (b.pickAt?.[0] ?? 0) / cam.scale, y: b.y - (b.pickAt ? b.pickAt[1] : -(b.rPx * 1.2 + (b.auto ? 140 : 96))) / cam.scale, clear: b.auto && !b.pickAt ? { y: b.y, r: b.rPx * 1.2 + 135 } : null, actions: b.picks.map(q => ({ ...q, label: q.tex, keepOpen: true })) };
  const tog = (set, k) => () => { set.has(k) ? set.delete(k) : set.add(k); if (set === app.bodyTrail) delete app.trails[k]; };
  const allParams = app.exp.params ?? [];
  const pDefs = b.params
    ? b.params.map(k => allParams.find(d => d.key === k)).filter(Boolean)
    : pickKeyParams(app.exp);
  const actions = pDefs.map(def => {
    const d = Math.max(0, -Math.floor(Math.log10(def.step || 1) + 1e-9));
    return {
      id: 'param:' + def.key,
      label: `${shortParamName(def)} ${ut(def.unit, app.params[def.key], d)}`,
      param: true,
      keepOpen: true,
      run: btn => openParamPopover(btn, def, () => app.params[def.key], v => { setParam(def, v); syncParams(); }),
    };
  });
  if (!b.noKinematics) {
    actions.push(
      { label: (app.bodyVel.has(b.key) ? '✓ ' : '') + 'Velocità', run: tog(app.bodyVel, b.key) },
      { label: (app.bodyTrail.has(b.key) ? '✓ ' : '') + 'Scia', run: tog(app.bodyTrail, b.key) },
    );
  }
  const dy = b.noKinematics ? 28 : (b.rPx * 1.2 + 150);
  return {
    key: 'body:' + b.key, x: b.x, y: b.y + dy / cam.scale, clear: b.forces && !b.noKinematics ? { y: b.y, r: b.rPx * 1.2 + 135 } : null,
    actions,
  };
}

// Barretta Copia / Elimina sopra la selezione del lazo.
const selbar = $('selbar');
function updateSelbar() {
  const r = lasso.screenBox(cam, app.exp);
  selbar.classList.toggle('hidden', !r || gesture?.type === 'lasso');
  if (!r) return;
  const w = selbar.offsetWidth || 160;
  selbar.style.left = Math.min(innerWidth - w - 8, Math.max(8, (r.x0 + r.x1) / 2 - w / 2)) + 'px';
  selbar.style.top = Math.max(64, r.y0 - 48) + 'px';
}

const tlRange = $('tlRange'), tlLabel = $('tlLabel');
let tlPct = '';
function updateTimeline() {
  const n = app.history.length - 1;
  const idx = app.view ?? n;
  tlRange.max = Math.max(1, n);
  tlRange.value = idx;
  const pct = (n < 1 ? 0 : Math.round(idx / n * 1000) / 10) + '%';
  if (pct !== tlPct) tlRange.style.setProperty('--p', tlPct = pct);
  tlRange.disabled = n < 1;
  const t = viewSim().t;
  // Unità del tempo della simulazione: secondi, salvo che l'esperimento ne dichiari un'altra (anni, minuti...).
  const tu = timeUnit();
  $('clock').textContent = tu ? `t = ${fmt(t)} ${tu}` : `t = ${fmt(t)}`;
  tlLabel.textContent = app.view == null ? `${fmt(t)} ${tu}` : `◀ ${fmt(t)} / ${fmt(app.sim.t)} ${tu}`;
  $('timeline').classList.toggle('past', app.view != null);
}

let lastTs = 0, lastFormulaTs = 0, lastPinTs = 0, lastViewShown = null, lastSelShown = null;
// Un errore in un fotogramma non deve fermare il ciclo: altrimenti la scena si congela e sembra che il tocco
// non funzioni più (pinch e trascinamenti cambiano la vista, ma nessuno la ridisegna).
let frameErr = '';
function frame(ts) {
  try { drawFrame(ts); } catch (err) {
    const msg = String(err?.stack || err);
    if (msg !== frameErr) { frameErr = msg; console.error(err); window.fisicaDebug?.(`ERRORE ${String(err?.message || err).slice(0, 60)}`); }
  }
  requestAnimationFrame(frame);
}
function drawFrame(ts) {
  const dt = Math.max(0, Math.min(0.05, (ts - lastTs) / 1000 || 0));
  lastTs = ts;
  if (app.sweep) stepSweep(dt);
  // exp.timeScale: un esperimento può rallentare il proprio tempo (per esempio il rallentatore negli urti).
  else if (app.running) advance(dt * app.speed * (app.exp.timeScale?.(app.sim, app.params) ?? 1));
  // exp.follow: la camera insegue il soggetto (in Play o durante moviola/passo-passo), finché l'utente non sposta la vista.
  if (app.exp.follow && !app.camUser && !cam.fly && gesture?.type !== 'drag') {
    if (app.running) {
      const moving = cam.follow(app.exp.follow(app.sim, app.params), dt, undefined, { refit: app._followRefit });
      if (!moving) app._followRefit = false;
    } else if (app._followSettle) {
      const moving = cam.follow(app.exp.follow(viewSim(), app.params), dt, undefined, { refit: app._followRefit });
      if (!moving) { app._followSettle = false; app._followRefit = false; }
    }
  }
  cam.tick();
  derive.update(dt);
  if (guide.active && !derive.active) guide.update(dt, app.sim, app.params, app.running, !!gesture || !!document.querySelector('.kp-pill.scrubbing, .kp-slider.dragging, .dragging'));
  // Le animazioni decorative (polvere) nascono solo mentre la simulazione scorre dal vivo.
  look.live = app.running && app.view == null;
  updateLook(dt * (app.running ? app.speed : 1));
  if (app.view !== lastViewShown) { app.formulasDirty = true; lastViewShown = app.view; }
  if (app.sizeSel !== lastSelShown) { app.formulasDirty = true; lastSelShown = app.sizeSel; app._syncQuick?.(); }   // corpo libero nelle formule e quickbar
  render();
  updateTimeline();
  law.tick();
  $('wipeBtn').hidden = !traces.list.length;
  const g = graphs()[app.graphIdx];
  if (insp.showing('graphs') && g) drawPlot(plotCanvas, app.samples, g, colors, app.view, timeUnit());
  if (app.formulasDirty && ts - lastFormulaTs > 120 && (insp.shown || !insp.el.classList.contains('no-key') || keyFormulas.lines.length)) {
    renderFormulas(); lastFormulaTs = ts; app.formulasDirty = false;
  }
  if (ts - lastPinTs > 150 && (pinsBox.children.length || pinList().length)) { updatePins(); lastPinTs = ts; }
}

/* ---------------- Input: Pencil scrive, dito manipola ---------------- */

const touches = new Map();
let gesture = null;

/* --- Scala estetica degli oggetti (esperimenti pronti) --- */
// Un esperimento dichiara con resizables(s, p, { scale, size }) gli oggetti che si possono ingrandire:
// [{ key, x, y, rPx }] con centro in metri e raggio d'ingombro in px. La scala cambia solo il disegno.

function sizeOf(key) { return app.sizes[key] ?? 1; }

function resizables() {
  return app.exp.resizables?.(viewSim(), app.params, { scale: cam.scale, size: sizeOf }) ?? bodies(viewSim());
}

// Corpi dichiarati dall'esperimento (diagramma di corpo libero, velocità, scie): vedi core/fbd.js.
function bodies(s) {
  const list = app.exp.bodies?.(s, app.params, { scale: cam.scale, size: sizeOf }) ?? [];
  // I corpi che dichiarano solo le forze ricevono i simboli da accendere; `auto` = le frecce le disegna core/fbd.js.
  for (const b of list) if (b.key === app.sizeSel && b.forces && !b.picks) {
    const M = manimPalette(colors), k = b.key;
    b.auto = true;
    b.scene ??= typeof app.exp.sceneVec === 'function' ? app.exp.sceneVec(app.params) : app.exp.sceneVec;   // frecce che la scena disegna già
    b.picks = autoPicks(b, app.lit[k] ??= pickState(), { hue: c => seriesColor(M, colors, c), trail: { on: app.bodyTrail.has(k),
      run: () => { if (app.bodyTrail.has(k)) { app.bodyTrail.delete(k); delete app.trails[k]; } else app.bodyTrail.add(k); } } });
  }
  return list;
}

function selectedResizable() {
  return app.sizeSel ? resizables().find(r => r.key === app.sizeSel) ?? null : null;
}

// La maniglia sta su una diagonale dell'oggetto, un po' staccata: quella più lontana dalle maniglie dei parametri
// (per esempio il centro del corpo che allunga il filo, o la punta di una freccia), così le due non si confondono.
function sizeHandlePos(r) {
  const [a, b] = cam.toScreen(r.x, r.y), d = (r.rPx + 16) * Math.SQRT1_2;
  const others = (app.exp.handles?.(viewSim(), app.params) ?? []).map(h => cam.toScreen(h.x, h.y));
  let best = [a + d, b + d], bestD = -1;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {   // prima in basso a destra, se è libera
    const q = [a + sx * d, b + sy * d], m = Math.min(Infinity, ...others.map(o => Math.hypot(o[0] - q[0], o[1] - q[1])));
    if (m > bestD + 8) { best = q; bestD = m; }
    if (m > HIT_PX * 2) break;
  }
  return best;
}

// Selezione al tocco: controlla prima i corpi puntuali (raggio), poi eventuali superfici estese (r.hit, es. piano inclinato).
function pickResizable(sx, sy) {
  const [wx, wy] = cam.toWorld(sx, sy);
  const hits = resizables().map(r => {
    const [a, b] = cam.toScreen(r.x, r.y);
    const d = Math.hypot(a - sx, b - sy);
    if (!r.hit && d < r.rPx + 10) return { r, d, prio: 0 };
    if (r.hit && r.hit(wx, wy)) return { r, d: 1000 + d, prio: 1 };
    return null;
  }).filter(Boolean).sort((u, v) => u.prio - v.prio || u.d - v.d);
  if (!hits.length) return null;
  const i = hits.findIndex(h => h.r.key === app.sizeSel);
  return i >= 0 && hits.length > 1 && hits[0].prio === hits[1].prio ? hits[(i + 1) % hits.length].r : hits[0].r;
}

function hitResizable(sx, sy) {
  let best = null, bestD = Infinity;
  for (const r of resizables()) {
    const [a, b] = cam.toScreen(r.x, r.y), d = Math.hypot(a - sx, b - sy);
    if (d < r.rPx + 10 && d < bestD) { best = r; bestD = d; }
  }
  return best;
}

function hitHandle(sx, sy) {
  let best = null, bestD = Infinity;
  for (const h of app.exp.handles?.(viewSim(), app.params) ?? []) {
    const [a, b] = cam.toScreen(h.x, h.y);
    const d = Math.hypot(a - sx, b - sy);
    if (d < (h.r ?? HIT_PX) && d < bestD) { best = h; bestD = d; }
  }
  return best;
}

function erase(wx, wy) {
  if (app.eraserMode === 'part') ink.erasePartAt(wx, wy, 9 / cam.scale);
  else ink.eraseAt(wx, wy, 12 / cam.scale);
}

function inkTool(e) {
  if (e.pointerType === 'pen') return app.tool === 'eraser' || app.tool === 'lasso' ? app.tool : 'pen';
  if (e.pointerType === 'touch' && app.penSeen) return null; // con la Pencil il dito non scrive mai
  return app.tool === 'hand' ? null : app.tool;
}

function startPinch() {
  const [p1, p2] = [...touches.values()];
  gesture = { type: 'pinch', cx: (p1.x + p2.x) / 2, cy: (p1.y + p2.y) / 2, d: Math.hypot(p1.x - p2.x, p1.y - p2.y) };
}

/* --- Esclusione del palmo (attiva da quando su questo dispositivo è stata usata la Pencil) --- */
const PALM_AFTER_PEN_MS = 500;   // dopo aver alzato la Pencil il polso resta spesso appoggiato
const PALM_REVERT_MS = 800;      // un tocco iniziato poco prima della Pencil era quasi certamente il polso
// Larghezza oltre la quale un contatto è un palmo. Su iPad un polpastrello misura già 40–50 px (Safari dà il
// diametro del contatto), quindi una soglia bassa scarta tutte le dita: da quando si è usata la Pencil il dito
// non spostava e non ingrandiva più nulla. Soglia larga di norma, più stretta solo mentre si sta scrivendo.
const PALM_SIZE_PX = 110, PALM_SIZE_WRITING_PX = 64, WRITING_MS = 4000;
const PEN_STALE_MS = 1500;       // Pencil "appoggiata" ma muta da così tanto: il suo rilascio è andato perso
const palm = { penDown: false, penUpAt: -Infinity, lastPen: -Infinity, ignored: new Set(), why: '' };
// Il rilascio della Pencil va registrato anche se avviene fuori dalla scena (sopra una barra o il pannello):
// altrimenti l'app la crederebbe ancora appoggiata e ignorerebbe il dito per sempre.
// Lo stesso vale per il gesto in corso (un tratto della Pencil, un trascinamento): se il rilascio cade fuori
// dalla scena, il gesto si chiude comunque, come se fosse avvenuto sopra.
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, e => {
  if (e.target !== canvas) endPointer(e);
}, true);
document.addEventListener('pointermove', e => { if (e.pointerType === 'pen' && e.buttons) palm.lastPen = performance.now(); }, true);

// La Pencil è arrivata mentre un tocco del dito era in corso: era il polso. Annulla quello che ha fatto.
function revertTouchGesture() {
  const g = gesture;
  if (performance.now() - g.t0 < PALM_REVERT_MS) {
    Object.assign(cam, g.cam0);
    if (g.type === 'lassoMove' && g.total) lasso.move(app.exp, -g.total[0], -g.total[1]);
    if (g.type === 'lassoScale' && g.k !== 1) lasso.scale(app.exp, 1 / g.k, g.ax, g.ay);
    if (g.type === 'drag' && g.moved && g.params0) { Object.assign(app.params, g.params0); syncParams(); resetSim(); }
  }
  if (g.type === 'ink') ink.cancel();
  g.custom?.cancel?.();
  if (g.scene0 && performance.now() - g.t0 < PALM_REVERT_MS) app.exp.history?.restore(g.scene0);
  app.activeHandle = null;
  gesture = null;
}

// Selezione attiva (lazo o immagine): la maniglia la ridimensiona, un trascinamento dentro la sposta.
function selectionGesture(x, y, wx, wy, id) {
  const r = lasso.screenBox(cam, app.exp);
  if (!r) return null;
  if (Math.hypot(x - r.x1, y - r.y1) < HIT_PX) {
    // Ingrandisce attorno all'angolo opposto (in alto a sinistra) del riquadro.
    const [ax, ay] = cam.toWorld(r.x0, r.y0);
    app.activeHandle = 'lassoScale';
    return { type: 'lassoScale', id, ax, ay, d0: Math.max(10, Math.hypot(x - r.x0, y - r.y0)), k: 1 };
  }
  if (x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1) return { type: 'lassoMove', id, lx: wx, ly: wy, total: [0, 0] };
  return null;
}

// Su smartphone (≤ 680px) toccare lo sfondo libera subito lo schermo chiudendo .kp-dock o il bottom sheet #inspector.
function dismissMobileOverlays() {
  if (innerWidth > 680) return false;
  let closed = false;
  if (document.body.classList.contains('kp-open')) {
    collapseKeyParams();
    closed = true;
  }
  if (insp.open && !insp.lesson) {
    insp.setOpen(false);
    fitView();
    closed = true;
  }
  return closed;
}
$('stage3d')?.addEventListener('pointerdown', () => { dismissMobileOverlays(); });

canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse') lastTouchAt = performance.now();
  if (dismissMobileOverlays()) return;
  const before = gesture;
  onPointerDown(e);
  // Per la Deriva: un tocco breve senza trascinamento sulla scena fa avanzare di un passo.
  if (gesture && gesture !== before) Object.assign(gesture, { tap0: { x: e.clientX, y: e.clientY, t: performance.now() } });
  // Ricorda come era la vista quando è iniziato un gesto col dito, per poterlo annullare se era il polso.
  if (e.pointerType === 'touch' && gesture && gesture !== before) {
    const prev = before?.touch ? before : null;
    Object.assign(gesture, {
      touch: true, t0: prev?.t0 ?? performance.now(), cam0: prev?.cam0 ?? { cx: cam.cx, cy: cam.cy, scale: cam.scale },
      // Anche parametri e scena, perché il polso può aver trascinato una maniglia o un oggetto.
      params0: prev?.params0 ?? { ...app.params },
      scene0: prev ? prev.scene0 : (app.exp.history ? JSON.stringify(app.exp.history.get()) : null),
    });
  }
});

function onPointerDown(e) {
  // Se l'evento arriva in ritardo (Pencil già sollevata), la cattura fallisce: il tocco va comunque gestito.
  try { canvas.setPointerCapture(e.pointerId); } catch { /* puntatore già rilasciato */ }
  // I touch della scena sono annullati, quindi un tocco qui non toglie più il fuoco a un campo in modifica:
  // confermiamo noi il valore che si stava scrivendo (come premere Invio) e chiudiamo la tastiera.
  document.querySelector('.num-edit')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const [x, y] = pos(e);
  if (e.pointerType === 'pen') {
    if (!app.penSeen) { app.penSeen = true; store.set('penSeen', true); inkBar.expand(); }
    palm.penDown = true; palm.lastPen = performance.now();
    if (gesture?.touch) revertTouchGesture();
    for (const id of touches.keys()) palm.ignored.add(id);
    touches.clear();
  }
  if (e.pointerType === 'touch') {
    // Primo dito sullo schermo: non ci sono altri contatti, quindi quelli rimasti in memoria sono fantasmi
    // (rilasci persi) e non devono bloccare i gesti. Lo stesso per una Pencil "appoggiata" ma muta da tempo.
    const staleMs = gesture?.pen ? 4000 : PEN_STALE_MS;
    if (palm.penDown && performance.now() - palm.lastPen > staleMs) palm.penDown = false;
    if (e.isPrimary) {
      touches.clear(); palm.ignored.clear();
      // Un gesto rimasto aperto (dito o Pencil ormai sollevati) va chiuso: altrimenti blocca il dito per sempre.
      if (gesture && !(gesture.pen && palm.penDown) && (gesture.touch || !palm.penDown)) {
        if (gesture.type === 'ink') { ink.end(); recordInk(); }
        gesture.custom?.up?.({ ...(() => { const [sx, sy] = pos(e), [wx, wy] = cam.toWorld(sx, sy); return { sx, sy, wx, wy }; })(), cancelled: true });
        app.activeHandle = null;
        gesture = null;
      }
    }
  }
  if (e.pointerType === 'touch' && app.penSeen) {
    const recent = performance.now() - palm.penUpAt < PALM_AFTER_PEN_MS;
    const writing = performance.now() - palm.lastPen < WRITING_MS;
    const big = Math.max(e.width || 0, e.height || 0) > (writing ? PALM_SIZE_WRITING_PX : PALM_SIZE_PX);
    if (palm.penDown || recent || big) {
      palm.why = palm.penDown ? 'Pencil appoggiata' : recent ? 'subito dopo la Pencil' : `contatto largo ${Math.round(Math.max(e.width, e.height))} px`;
      palm.ignored.add(e.pointerId); return;
    }
    palm.why = '';
  }

  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x, y });
    if (gesture?.type === 'ink' && gesture.pen) return;          // palmo appoggiato mentre si scrive
    if (touches.size === 2) {
      if (gesture?.type === 'ink') ink.cancel();
      gesture?.custom?.cancel?.();
      app.activeHandle = null;
      startPinch();
      return;
    }
    if (touches.size > 2) return;
  }

  // Deriva aperta: i puntini di avanzamento in basso saltano a quel passo (anche con la Pencil).
  if (derive.active) {
    const di = derive.hitDot(x, y);
    if (di >= 0) { derive.goTo(di); gesture = { type: 'deriveDot', id: e.pointerId }; return; }
  }

  const [wx, wy] = cam.toWorld(x, y);
  // Con lo strumento Mano la Pencil sposta gli oggetti su cui parte (cariche, corpi, maniglie);
  // altrove, o con lo strumento Penna, scrive.
  if (e.pointerType === 'pen' && app.tool === 'hand') {
    const g = objectGesture(x, y, wx, wy, e.pointerId, true);
    if (g) { gesture = g; return; }
  }
  const tool = inkTool(e);
  if (tool === 'pen') {
    ink.begin(wx, wy, pressureOf(e), app.penSizes[app.penType] / cam.scale, app.inkColor, app.penType);
    gesture = { type: 'ink', id: e.pointerId, pen: e.pointerType === 'pen' };
    return;
  }
  if (tool === 'eraser') {
    erase(wx, wy);
    gesture = { type: 'erase', id: e.pointerId };
    return;
  }
  if (tool === 'lasso') {
    const g = selectionGesture(x, y, wx, wy, e.pointerId);
    if (g) { gesture = g; return; }
    lasso.start(wx, wy);
    gesture = { type: 'lasso', id: e.pointerId };
    return;
  }

  // Con la mano: una selezione già fatta si sposta e si ridimensiona; toccare un'immagine la seleziona e la trascina.
  if (lasso.active) {
    const g = selectionGesture(x, y, wx, wy, e.pointerId);
    if (g) { gesture = g; return; }
    lasso.clear();
  }
  const item = app.exp.lasso?.hit?.(wx, wy);
  if (item) {
    lasso.select([], [item]);
    gesture = { type: 'lassoMove', id: e.pointerId, lx: wx, ly: wy, total: [0, 0] };
    return;
  }

  const g = objectGesture(x, y, wx, wy, e.pointerId, false);
  if (g) { gesture = g; return; }
  // Un tocco su un oggetto ridimensionabile lo seleziona (compare la maniglia); altrove deseleziona.
  app.sizeSel = pickResizable(x, y)?.key ?? null;
  if (app.sizeSel) tour.notify('scene');
  gesture = { type: 'pan', id: e.pointerId, lx: x, ly: y };
}


// Gesto su un oggetto della scena: quello dell'esperimento (pointerDown), una maniglia di ridimensionamento
// o una maniglia dei parametri. Con la Pencil (pen = true) lo spazio vuoto non conta: lì si scrive.
function objectGesture(x, y, wx, wy, id, pen) {
  const custom = app.exp.pointerDown?.({ wx, wy, sx: x, sy: y, api, pen });
  if (custom && !(pen && custom.pan)) {
    stopSweep();
    return { type: 'custom', id, custom, lx: x, ly: y };
  }
  if (custom) return null;

  // Se il dito è vicino sia alla maniglia di ridimensionamento sia a una maniglia dei parametri, vince la più vicina.
  const sel = selectedResizable(), hp = hitHandle(x, y);
  if (sel && !sel.noResize) {
    const [hx, hy] = sizeHandlePos(sel), ds = Math.hypot(hx - x, hy - y);
    const dh = hp ? Math.hypot(...cam.toScreen(hp.x, hp.y).map((v, i) => v - [x, y][i])) : Infinity;
    if (ds < HIT_PX && ds <= dh) {
      const [cx, cy] = cam.toScreen(sel.x, sel.y);
      app.activeHandle = 'size';
      return { type: 'size', id, key: sel.key, k0: sizeOf(sel.key), d0: Math.max(8, Math.hypot(x - cx, y - cy)) };
    }
  }

  const h = hitHandle(x, y);
  if (h) {
    stopSweep();
    app.activeHandle = h.id;
    return { type: 'drag', id, handle: h.id, sx: x, sy: y, moved: false };
  }
  return null;
}

canvas.addEventListener('pointermove', e => {
  if (palm.ignored.has(e.pointerId)) return;
  const [x, y] = pos(e);
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, { x, y });
  if (gesture?.tap0 && e.pointerId === gesture.id && Math.hypot(e.clientX - gesture.tap0.x, e.clientY - gesture.tap0.y) > 8) gesture.tap0 = null;

  if (!gesture) {
    if (e.pointerType === 'mouse') {
      hoverPt = [x, y];
      const [wx, wy] = cam.toWorld(x, y);
      app.exp.pointerHover?.({ wx, wy, sx: x, sy: y, api });
      canvas.style.cursor = derive.hitDot(x, y) >= 0 ? 'pointer' : app.tool !== 'hand' ? 'crosshair'
        : (app.exp.cursorAt?.({ wx, wy, sx: x, sy: y, api }) ?? (hitHandle(x, y) ? 'grab' : 'default'));
    }
    return;
  }

  if (gesture.type === 'pinch') {
    if (touches.size < 2) return;
    const [p1, p2] = [...touches.values()];
    const cx = (p1.x + p2.x) / 2, cy = (p1.y + p2.y) / 2, d = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    app.camUser = true; app._followSettle = false; app._followRefit = false;   // l'utente prende la camera: smette di seguire il soggetto
    cam.panBy(cx - gesture.cx, cy - gesture.cy);
    if (gesture.d > 0) cam.zoomAt(cx, cy, d / gesture.d);
    Object.assign(gesture, { cx, cy, d });
    return;
  }
  if (e.pointerId !== gesture.id) return;
  const [wx, wy] = cam.toWorld(x, y);

  if (gesture.type === 'ink') {
    const evs = e.getCoalescedEvents?.() ?? [e];
    for (const ev of evs.length ? evs : [e]) {
      const [px, py] = cam.toWorld(...pos(ev));
      ink.add(px, py, pressureOf(ev));
    }
  } else if (gesture.type === 'erase') {
    erase(wx, wy);
  } else if (gesture.type === 'lasso') {
    lasso.add(wx, wy, 3 / cam.scale);
  } else if (gesture.type === 'lassoMove') {
    lasso.move(app.exp, wx - gesture.lx, wy - gesture.ly);
    if (gesture.total) { gesture.total[0] += wx - gesture.lx; gesture.total[1] += wy - gesture.ly; }
    gesture.lx = wx; gesture.ly = wy;
  } else if (gesture.type === 'lassoScale') {
    const [ax, ay] = cam.toScreen(gesture.ax, gesture.ay);
    const k = Math.max(0.1, Math.hypot(x - ax, y - ay) / gesture.d0);
    lasso.scale(app.exp, k / gesture.k, gesture.ax, gesture.ay);
    gesture.k = k;
  } else if (gesture.type === 'custom') {
    if (gesture.custom.pan) {
      app.camUser = true; app._followSettle = false; app._followRefit = false;
      cam.panBy(x - gesture.lx, y - gesture.ly);
      gesture.lx = x; gesture.ly = y;
    }
    gesture.custom.move?.({ wx, wy, sx: x, sy: y });
  } else if (gesture.type === 'size') {
    const r = resizables().find(o => o.key === gesture.key);
    if (r) {
      const [cx, cy] = cam.toScreen(r.x, r.y);
      const k = gesture.k0 * Math.hypot(x - cx, y - cy) / gesture.d0;
      app.sizes[gesture.key] = Math.round(Math.min(5, Math.max(0.3, k)) * 20) / 20;
    }
  } else if (gesture.type === 'drag') {
    if (!gesture.moved && Math.hypot(x - gesture.sx, y - gesture.sy) < 6) return;
    gesture.moved = true;
    tour.notify('param');
    // Un esperimento può dichiarare "live" un trascinamento che non cambia il moto (per esempio una sonda).
    if (app.exp.dragTune) commitView();
    const old = { ...app.params }, live = app.exp.drag(gesture.handle, wx, wy, app.params) === 'live';
    for (const d of app.exp.params) if (d.snap && app.params[d.key] !== old[d.key]) app.params[d.key] = snapped(d, app.params[d.key]);
    guide.hold(app.params);
    keyFormulas.indicate(gesture.handle);
    syncParams();
    // Con exp.dragTune anche le maniglie agiscono in corsa, se muovono solo parametri che lo permettono.
    const moved = app.exp.dragTune ? app.exp.params.filter(d => app.params[d.key] !== old[d.key]) : [];
    if (live) app.formulasDirty = true;
    else if (app.exp.dragTune && app.sim.t > 0 && moved.every(d => d.live || canTune(d, app.params, old))) { if (moved.length) tuneSim(old); }
    else resetSim();
  } else if (gesture.type === 'pan') {
    // In vista 3D (exp.orbit) il trascinamento sullo spazio vuoto fa girare la camera; altrimenti sposta la scena.
    if (app.exp.orbit?.(x - gesture.lx, y - gesture.ly, app.params)) tour.notify('scene');
    else { cam.panBy(x - gesture.lx, y - gesture.ly); app.camUser = true; app._followSettle = false; app._followRefit = false; }
    gesture.lx = x; gesture.ly = y;
  }
});

function endPointer(e) {
  if (e.pointerType === 'pen') { palm.penDown = false; palm.penUpAt = performance.now(); }
  if (palm.ignored.delete(e.pointerId)) return;
  touches.delete(e.pointerId);
  if (!gesture) return;
  if (gesture.type === 'pinch') { if (touches.size < 2) gesture = null; return; }
  if (e.pointerId !== gesture.id) return;
  if (gesture.type === 'ink') { ink.end(); recordInk(); tour.notify('scene'); }
  if (gesture.type === 'erase') recordInk();
  if (gesture.type === 'lasso') lasso.finish(app.exp);
  if (gesture.type === 'lassoMove' || gesture.type === 'lassoScale') { lasso.save(app.exp); recordInk(); }
  if (gesture.type === 'size') store.set('sizes.' + app.exp.id, app.sizes);
  // Tocco senza trascinare su una maniglia che coincide con un oggetto: lo seleziona per ridimensionarlo.
  if (gesture.type === 'drag' && !gesture.moved) {
    app.sizeSel = pickResizable(gesture.sx, gesture.sy)?.key ?? null;
    if (app.sizeSel) tour.notify('scene');
  }
  if (gesture.type === 'custom') {
    const [sx, sy] = pos(e), [wx, wy] = cam.toWorld(sx, sy);
    gesture.custom.up?.({ wx, wy, sx, sy, cancelled: e.type === 'pointercancel' });
  }
  // Deriva: tocco sulla scena vuota (senza trascinare e non troppo lungo) = passo successivo.
  if (derive.active && gesture.tap0 && e.type === 'pointerup' && performance.now() - gesture.tap0.t < 600
      && (gesture.type === 'pan' || (gesture.type === 'custom' && gesture.custom.pan))) derive.next();
  else if (guide.active && !derive.active && gesture.tap0 && e.type === 'pointerup' && performance.now() - gesture.tap0.t < 600
      && (gesture.type === 'pan' || (gesture.type === 'custom' && gesture.custom.pan))) guide.tap(...cam.toWorld(...pos(e)));
  app.activeHandle = null;
  gesture = null;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { hoverPt = null; });

// Rotella del mouse e trackpad (Mac e PC), come in GeoGebra o nelle mappe:
// rotella o scorrimento a due dita = zoom attorno al puntatore; pinch del trackpad = zoom (arriva con ctrlKey);
// Maiuscole + rotella = spostamento della vista.
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;   // righe o pagine (Firefox) → pixel
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  const [x, y] = pos(e);
  app.camUser = true; app._followSettle = false; app._followRefit = false;
  if (e.shiftKey && !e.ctrlKey) { cam.panBy(-(dx || dy), 0); return; }
  const d = Math.max(-120, Math.min(120, dy));
  cam.zoomAt(x, y, Math.exp(-d * (e.ctrlKey ? 0.01 : 0.002)));
}, { passive: false });

// Pulsanti affidabili su iPad: Safari a volte non genera il "click" (per esempio se due tocchi sono
// ravvicinati li tratta come doppio tocco). Con dito e Pencil il pulsante scatta quindi al rilascio,
// se il contatto è iniziato e finito sullo stesso pulsante; il click nativo che eventualmente segue viene ignorato
// anche se nel frattempo il pulsante è stato ricreato (molti pannelli si ridisegnano al tocco).
const TAPPABLE = 'button, label.toggle';
let tapStart = null, tapFired = 0;
document.addEventListener('pointerdown', e => {
  tapStart = e.pointerType === 'mouse' ? null : e.target.closest?.(TAPPABLE) ?? null;
}, true);
document.addEventListener('pointerup', e => {
  const el = tapStart;
  tapStart = null;
  if (!el || e.pointerType === 'mouse' || el.disabled) return;
  if (document.elementFromPoint(e.clientX, e.clientY)?.closest(TAPPABLE) !== el) return;
  tapFired = performance.now();
  el.click();
}, true);
document.addEventListener('pointercancel', () => { tapStart = null; }, true);
document.addEventListener('click', e => {
  if (!e.isTrusted || !tapFired) return;
  if (e.target.closest?.('summary, input, textarea, select')) { tapFired = 0; return; }
  // Il click nativo che segue un tocco già gestito va scartato ovunque cada: se il tocco ha aperto il menu,
  // quel click finirebbe sullo scrim appena comparso e lo richiuderebbe subito.
  if (performance.now() - tapFired < 450) { e.preventDefault(); e.stopPropagation(); }
  tapFired = 0;
}, true);

// Blocca lo zoom della pagina di Safari iOS (gestiamo noi il pinch sulla scena).
document.addEventListener('gesturestart', e => e.preventDefault());
// Niente ascoltatori di "dblclick": su iPad la loro sola presenza fa attivare a Safari un riconoscitore
// del doppio tocco che si trattiene il secondo tocco rapido (della Pencil o del dito). Lo zoom con doppio
// tocco è già disattivato da touch-action: none.
// I tocchi sulla scena li gestiamo noi con i pointer event: lo diciamo a Safari annullando il comportamento
// predefinito dei touch, così non prova a interpretarli come gesti (doppio tocco, selezione, lente).
for (const type of ['touchstart', 'touchend']) canvas.addEventListener(type, e => e.preventDefault(), { passive: false });

/* ---------------- Barra superiore e moviola ---------------- */

/* --- Pannello della penna: tipo di tratto e spessore (si apre toccando di nuovo la penna) --- */
const PEN = {
  pen: { label: 'Penna', min: 0.8, max: 10, presets: [1.6, 2.6, 4.5] },
  brush: { label: 'Pennello', min: 2, max: 28, presets: [3.5, 7, 14] },
};
const penPop = $('penPop'), penRange = $('penSizeRange'), penPreview = $('penPreview');

function syncPenPop() {
  const type = app.penType, cfg = PEN[type], size = app.penSizes[type];
  penPop.querySelectorAll('[data-type]').forEach(b => b.classList.toggle('on', b.dataset.type === type));
  const row = $('penPresets');
  row.innerHTML = '';
  for (const v of cfg.presets) {
    const b = document.createElement('button');
    b.className = Math.abs(v - size) < 0.05 ? 'on' : '';
    b.title = `${fmt(v, 1)} px`;
    b.innerHTML = `<span style="width:${Math.min(26, v * (type === 'brush' ? 1.4 : 2.4))}px;height:${Math.min(26, v * (type === 'brush' ? 1.4 : 2.4))}px"></span>`;
    b.onclick = () => setPenSize(v);
    row.appendChild(b);
  }
  penRange.min = cfg.min; penRange.max = cfg.max; penRange.value = size;
  $('penSizeLabel').textContent = `${fmt(size, 1)} px`;
  drawPenPreview();
  const pb = document.querySelector('#toolSeg [data-tool=pen]');
  pb.innerHTML = icons[type === 'brush' ? 'brush' : 'pen'];
  pb.title = `${cfg.label} (P; tocca di nuovo per colore, spessore e gomma)`;
  penPop.querySelectorAll('#eraserModeSeg button').forEach(b => b.classList.toggle('on', b.dataset.eraser === app.eraserMode));
}

// Anteprima: una S scritta con pressione crescente e poi calante, con il tipo, lo spessore e il colore scelti.
function drawPenPreview() {
  const w = penPreview.clientWidth || 240, h = penPreview.clientHeight || 64, k = devicePixelRatio || 1;
  penPreview.width = Math.round(w * k); penPreview.height = Math.round(h * k);
  const c2 = penPreview.getContext('2d');
  c2.setTransform(k, 0, 0, k, 0, 0);
  c2.clearRect(0, 0, w, h);
  const pc = new Camera(); pc.setViewport(w, h); pc.scale = 1;
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    pts.push([(t - 0.5) * (w - 40), Math.sin(t * Math.PI * 2) * (h / 2 - 16), 0.15 + 0.8 * Math.sin(t * Math.PI)]);
  }
  const demo = new Ink();
  demo.strokes = [{ c: app.inkColor, w: app.penSizes[app.penType], k: app.penType, pts }];
  demo.draw(c2, pc, colors);
}

function setPenSize(v) {
  app.penSizes[app.penType] = Math.round(v * 10) / 10;
  store.set('penSizes', app.penSizes);
  syncPenPop();
}

function togglePenPop(open = penPop.classList.contains('hidden'), anchor = null) {
  penPop.classList.toggle('hidden', !open);
  if (!open) return;
  syncPenPop();
  const ref = anchor ?? document.querySelector('#toolSeg [data-tool=pen]');
  const r = ref.getBoundingClientRect(), pw = penPop.offsetWidth || 270, ph = penPop.offsetHeight || 340;
  penPop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left + r.width / 2 - pw / 2)) + 'px';
  penPop.style.top = (r.bottom + 10 + ph > innerHeight - 12 ? Math.max(64, r.top - ph - 10) : r.bottom + 10) + 'px';
}

penPop.querySelectorAll('[data-type]').forEach(b => b.onclick = () => { app.penType = b.dataset.type; store.set('penType', app.penType); syncPenPop(); });
penPop.querySelectorAll('#eraserModeSeg button').forEach(b => b.onclick = () => {
  app.eraserMode = b.dataset.eraser; store.set('eraserMode', app.eraserMode);
  const eb = document.querySelector('#toolSeg [data-tool=eraser]');
  eb.innerHTML = icons[app.eraserMode === 'part' ? 'eraserPart' : 'eraser'];
  syncPenPop();
});
penRange.oninput = () => setPenSize(parseFloat(penRange.value));
$('inkDotBtn').onclick = () => togglePenPop(undefined, $('inkDotBtn'));
// Un tocco fuori dal pannello (e fuori dal pulsante della penna / pallino colore) lo chiude.
document.addEventListener('pointerdown', e => {
  if (!penPop.classList.contains('hidden') && !e.target.closest('#penPop, #toolSeg [data-tool=pen], #inkDotBtn')) togglePenPop(false);
}, true);

// In lezione, dove la didascalia (760 px al centro) coprirebbe «Annota», il pulsante sparisce e con lui gli strumenti: resta la Mano.
// I tratti già scritti restano sulla scena; il vassoio, se era aperto, si ritrova aperto alla fine.
const INK_AWAY_W = 990;
function syncInkAway() {
  const away = guide.active && innerWidth < INK_AWAY_W;
  document.body.classList.toggle('ink-away', away);
  if (!away) return;
  togglePenPop(false);
  if (app.tool !== 'hand') setTool('hand');
}
function setTool(t, startup = false) {
  if (t !== 'hand' && document.body.classList.contains('ink-away')) return;   // tasti P, E, L
  // Un secondo tocco sulla penna apre il pannello di tipo e spessore.
  if (!startup && t === 'pen' && app.tool === 'pen') togglePenPop();
  else if (t !== 'pen') togglePenPop(false);
  // Un secondo tocco sulla gomma passa da "tratti interi" a "precisa" e viceversa.
  if (!startup && t === 'eraser' && app.tool === 'eraser') {
    app.eraserMode = app.eraserMode === 'part' ? 'stroke' : 'part';
    store.set('eraserMode', app.eraserMode);
  }
  if (t !== 'lasso') lasso.clear();
  const eb = document.querySelector('#toolSeg [data-tool=eraser]');
  eb.innerHTML = icons[app.eraserMode === 'part' ? 'eraserPart' : 'eraser'];
  eb.title = app.eraserMode === 'part' ? 'Gomma precisa: cancella solo la parte toccata (E; tocca di nuovo per i tratti interi)' : 'Gomma: cancella tratti interi (E; tocca di nuovo per la gomma precisa)';
  app.tool = t; store.set('tool', t);
  document.querySelectorAll('#toolSeg button').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  inkBar.setActiveTool(t);
}
function setInkColor(c) {
  app.inkColor = c; store.set('inkColor', c);
  document.querySelectorAll('#swatches button').forEach(b => b.classList.toggle('on', b.dataset.color === c));
  $('inkDotBtn')?.setAttribute('data-color', c);
  inkBar.setColor(c);
  if (!penPop.classList.contains('hidden')) drawPenPreview();
  if (app.tool === 'eraser') setTool('pen');
}
const SPEEDS = [1, 0.5, 0.25, 2];
const SPEED_LABEL = { 1: '1×', 0.5: '½×', 0.25: '¼×', 2: '2×' };
function setSpeed(s) {
  app.speed = s;
  $('speedBtn').textContent = SPEED_LABEL[s];
  $('speedBtn').classList.toggle('on', s !== 1);
}

// Modalità Spiega: spariscono i pannelli, restano la scena, gli appunti e i valori fissati.
function setMode(m) {
  app.mode = m;
  store.set('mode', m);
  document.body.classList.toggle('lesson', m === 'lesson');
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  insp.setLesson(m === 'lesson' || guide.active);
  if (app.exp && !app.camUser) fitView();   // in Spiega sparisce la striscia dei casi: la scena riprende lo spazio
}
function toggleTheme() {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  // Scena in dissolvenza e pannelli che cambiano colore insieme, senza sfarfallii.
  sceneFade(400);
  const root = document.documentElement;
  root.classList.add('theme-anim');
  root.style.background = '';   // il colore messo da index.html prima dello stile: da qui in poi decide il CSS
  clearTimeout(toggleTheme.t);
  toggleTheme.t = setTimeout(() => root.classList.remove('theme-anim'), 450);
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
  colors = readColors();
  document.querySelector('meta[name=theme-color]').content = colors.bg;
  app.formulasDirty = true;   // le formule sono colorate con la palette del tema
  if (guide.active) guide.sync();
  buildGraphTabs();
}

function scrubTo(idx) {
  stopSweep();
  app.running = false; updatePlayBtn();
  const last = app.history.length - 1, prevIdx = app.view ?? last;
  const nextIdx = idx >= last ? last : Math.max(0, idx);
  app.view = idx >= last ? (app.view == null ? null : last) : nextIdx;
  if (!app.camUser && app.exp.follow) {
    const shown = viewSim();
    if (nextIdx === 0 || shown.t === 0) {
      app._followSettle = false; app._followRefit = false;
      if (prevIdx !== 0) cam.fit(app.exp.view(app.params, shown));
    } else {
      cam.stop();
      app._followSettle = true;
      if (nextIdx < prevIdx) app._followRefit = true;
    }
  }
  tour.notify('scrub');
}

function stepFrame() {
  stopSweep();
  app.running = false; updatePlayBtn();
  if (app.view != null && app.view < app.history.length - 1) app.view++;
  else {
    commitView();
    if (!isDone()) advance(1 / 30 * (app.exp.timeScale?.(app.sim, app.params) ?? 1));
  }
  if (!app.camUser && app.exp.follow) {
    cam.stop();
    app._followRefit = false;
    app._followSettle = viewSim().t > 0;
  }
}

if ($('menuBtn')) $('menuBtn').onclick = () => { quickNav.close(); scenarioMenu.close(); viewMenu.toggle(false); toggleDrawer(true); };
$('crumbBtn').onclick = () => { toggleDrawer(false); scenarioMenu.close(); viewMenu.toggle(false); quickNav.toggle($('crumbBtn')); };
$('scenarioBtn')?.addEventListener('click', () => { quickNav.close(); viewMenu.toggle(false); }, true);
$('viewBtn')?.addEventListener('click', () => { quickNav.close(); scenarioMenu.close(); }, true);
$('scrim').onclick = () => toggleDrawer(false);
$('playBtn').onclick = togglePlay;
$('resetBtn').onclick = () => { stopSweep(); resetSim({ fit: true }); };
$('stepBtn').onclick = stepFrame;
$('fitBtn').onclick = fitView;
// Senza anchor la derivazione occupa una colonna a sinistra: la scena si sposta di lato (camera morbida) e torna alla chiusura.
derive.onToggle = () => fitView();
$('helpBtn').onclick = () => tour.toggle();
// «Mostra»: gli interruttori della scena in colonna, solo quando servono (sul telefono restano nella riga in basso).
function toggleShow(open = !document.body.classList.contains('qb-open')) {
  document.body.classList.toggle('qb-open', open);
  $('showBtn').setAttribute('aria-expanded', String(open));
}
$('showBtn').onclick = () => { $('showBtn').blur(); toggleShow(); };
addEventListener('pointerdown', e => { if (document.body.classList.contains('qb-open') && !e.target.closest?.('#quickbar, #showBtn')) toggleShow(false); }, true);
$('wipeBtn').onclick = () => { $('wipeBtn').blur(); traces.clear(); };
$('inspBtn').onclick = () => {
  insp.toggle();
  app.formulasDirty = true;
  if (innerWidth <= 680 && !insp.lesson) fitView();
};
$('deriveBtn').onclick = () => {
  $('deriveBtn').blur();   // lo Spazio deve far avanzare la derivazione, non ripremere il pulsante
  if (derive.active) { derive.close(); return; }
  // Una sola formula da dimostrare: parte subito. Più d'una: si sceglie quale.
  const list = derivations(app.exp, app.params, viewSim());
  if (list.length > 1) toggleDeriveMenu($('deriveBtn'), list, openDerivation);
  else openDerivation(list[0]);
};
function openDerivation(d) {
  if (!d) return;
  if (app.running) { app.running = false; updatePlayBtn(); }
  derive.open(d);
}
document.querySelectorAll('#modeSeg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('speedBtn').onclick = () => setSpeed(SPEEDS[(SPEEDS.indexOf(app.speed) + 1) % SPEEDS.length]);
$('undoBtn').onclick = undo;
$('redoBtn').onclick = redo;
$('clearBtn').onclick = () => { if (ink.strokes.length && confirm('Cancellare tutti gli appunti di questo esperimento?')) { lasso.clear(); ink.clear(); recordInk(); } };
$('selCopy').onclick = () => { lasso.copy(app.exp, 24 / cam.scale, -24 / cam.scale); recordInk(); };
$('selDelete').onclick = () => { lasso.remove(app.exp); recordInk(); };
tlRange.oninput = () => scrubTo(+tlRange.value);
// Moviola al tocco: area di presa su tutta l'altezza e salto al punto toccato (vedi ui.js, touchSlider).
{ const zone = document.createElement('div'); zone.className = 'tl-zone'; tlRange.before(zone); zone.appendChild(tlRange); touchSlider(zone, tlRange); }
$('tlStart').onclick = () => scrubTo(0);
$('tlEnd').onclick = () => {
  stopSweep(); app.view = null; app.viewCache = null;
  if (!app.camUser && app.exp.follow && app.sim.t > 0) {
    cam.stop(); app._followRefit = false; app._followSettle = true;
  }
};
document.querySelectorAll('#toolSeg button').forEach(b => b.onclick = () => setTool(b.dataset.tool));
document.querySelectorAll('#swatches button').forEach(b => b.onclick = () => setInkColor(b.dataset.color));

addEventListener('keydown', e => {
  // Dopo aver usato la moviola il fuoco resta sul cursore: lo spazio deve comunque avviare e fermare.
  if (e.target.closest?.('input')) { if (e.key === ' ' && e.target.type === 'range') e.target.blur(); else return; }
  if (derive.onKey(e) || guide.onKey(e)) return;
  const mod = e.metaKey || e.ctrlKey || e.altKey;
  const k = e.key.toLowerCase();
  if (e.key === 'Escape') { toggleShow(false); law.closeRuler(); toggleDrawer(false); togglePenPop(false); tour.close(); if (lasso.active) lasso.clear(); app.sizeSel = null; }
  else if (k === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (k === 'y' && e.ctrlKey) { e.preventDefault(); redo(); }
  else if (!mod && e.key === '?') tour.toggle();
  else if (!mod && e.key === ' ') { if (!app.exp.noSim) { e.preventDefault(); togglePlay(); } }
  else if (!mod && k === 'r') { if (!app.exp.noSim) { stopSweep(); resetSim({ fit: true }); } }
  else if (!mod && k === 'h') setTool('hand');
  else if (!mod && k === 'p') setTool('pen');
  else if (!mod && k === 'e') setTool('eraser');
  else if (!mod && k === 'l') setTool('lasso');
  else if (!mod && k === 'c') casesBar.step(e.shiftKey ? -1 : 1);
  else if (!mod && (e.key === 'Backspace' || e.key === 'Delete') && lasso.active) { lasso.remove(app.exp); recordInk(); }
  else if (!mod && e.key === 'ArrowLeft') { if (!app.exp.noSim) scrubTo((app.view ?? app.history.length - 1) - 1); }
  else if (!mod && e.key === 'ArrowRight') { if (!app.exp.noSim) stepFrame(); }
  else if (!mod && (e.key === '+' || e.key === '=')) { app.camUser = true; app._followSettle = false; app._followRefit = false; cam.zoomAt(cam.w / 2, cam.h / 2, 1.25); }
  else if (!mod && e.key === '-') { app.camUser = true; app._followSettle = false; app._followRefit = false; cam.zoomAt(cam.w / 2, cam.h / 2, 0.8); }
  else if (!mod && e.key === '0') fitView();
  else app.exp.onKey?.(e, api);
});

// Interfaccia "da video": a riposo si attenua (css: body.chrome-idle), toccando una barra torna piena per qualche secondo.
let chromeTimer = 0;
function wakeChrome(ms = 3500) {
  document.body.classList.remove('chrome-idle');
  clearTimeout(chromeTimer);
  chromeTimer = setTimeout(() => document.body.classList.add('chrome-idle'), ms);
}
for (const el of [document.querySelector('.topbar'), $('timeline'), $('rail'), $('inkDock'), $('penPop'), $('viewPop'), $('scenarioPop'), $('casesBar'), $('showBtn'), $('wipeBtn'), $('pins'), $('keyParams'), $('quickbar')].filter(Boolean)) {
  el.addEventListener('pointerdown', () => wakeChrome(), { passive: true, capture: true });
  el.addEventListener('pointermove', () => wakeChrome(), { passive: true });
}
// Con il mouse basta avvicinarsi al bordo in alto o in basso.
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.clientY < 64 + casesHeight() || e.clientY > innerHeight - 56)) wakeChrome(); }, { passive: true });
wakeChrome(5000);

addEventListener('resize', resize);
// Prima di chiudere o mandare in background l'app, salva subito gli appunti in sospeso.
addEventListener('pagehide', () => ink.flush());
document.addEventListener('visibilitychange', () => { if (document.hidden) ink.flush(); });
visualViewport?.addEventListener('resize', resize);
addEventListener('orientationchange', () => setTimeout(resize, 300));

// Diagnostica dei tocchi (aprire l'app con ?debug nell'indirizzo): mostra gli ultimi eventi ricevuti.
if (new URLSearchParams(location.search).has('debug')) {
  // Accesso allo stato dalla console del browser, per le prove.
  // frame(ts): un fotogramma completo a mano (quando il pannello è nascosto il browser non ne chiede).
  window.fisica = { app, cam, api, ink, derive, guide, frame: ts => drawFrame(ts) };
  const box = document.createElement('div');
  box.id = 'debug';
  document.body.appendChild(box);
  const log = [];
  const t0 = performance.now();
  const show = () => {
    const r = canvas.getBoundingClientRect();
    box.textContent = `vista ${innerWidth}×${innerHeight}  canvas ${Math.round(r.width)}×${Math.round(r.height)}  dpr ${devicePixelRatio}\n`
      + `strumento ${app.tool}  Pencil vista ${app.penSeen ? 'sì' : 'no'}  appoggiata ${palm.penDown ? 'SÌ' : 'no'}  dita ${touches.size}  gesto ${gesture?.type ?? '-'}`
      + (palm.why ? `  ignorato: ${palm.why}` : '') + '\n' + log.join('\n');
  };
  const push = line => { log.unshift(`${((performance.now() - t0) / 1000).toFixed(2)}s ${line}`); log.length = Math.min(log.length, 18); show(); };
  window.fisicaDebug = push;   // errori del ciclo di disegno nel riquadro di debug
  const name = t => String(t.id || t.className?.baseVal || t.className || t.tagName).slice(0, 16);
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
    addEventListener(type, e => {
      push(`${type.padEnd(13)} ${(e.pointerType || '-').padEnd(5)} #${e.pointerId ?? '-'} p=${(e.pressure ?? 0).toFixed(2)} (${Math.round(e.clientX)},${Math.round(e.clientY)}) ${name(e.target)}`);
    }, true);
  }
  // Eventi touch di basso livello: Safari li invia anche per la Pencil (touchType "stylus").
  // Se un tocco compare qui ma non come pointerdown, è Safari a non inoltrarlo.
  for (const type of ['touchstart', 'touchend', 'touchcancel']) {
    addEventListener(type, e => {
      const t = e.changedTouches[0];
      push(`${type.padEnd(13)} ${(t?.touchType || '-').padEnd(7)} n=${e.touches.length} (${Math.round(t?.clientX ?? 0)},${Math.round(t?.clientY ?? 0)}) ${name(e.target)}`);
    }, { capture: true, passive: true });
  }
  for (const type of ['gesturestart', 'gestureend']) addEventListener(type, () => push(type), true);
  show();
}

/* ---------------- Avvio ---------------- */

applyIcons();
setSpeed(1);
setMode(store.get('mode', 'explore'));
setTool(app.tool, true);
syncPenPop();
setInkColor(app.inkColor);
resize();
const startParams = new URLSearchParams(location.search);
const urlExp = startParams.get('exp');
const urlScenario = startParams.get('scenario');
const urlView = startParams.get('view');
const savedLast = store.get('lastExp', null);
const initialExp = hasExperimentId(urlExp) ? urlExp : (hasExperimentId(savedLast) ? savedLast : 'charges');
const linkV = hasExperimentId(urlExp) ? startParams.get('v') : null, linkS = hasExperimentId(urlExp) ? startParams.get('s') : null;
const fromLink = !!(linkV || linkS);
if (fromLink) linkHold = { json: '' };
loadExperiment(initialExp, { lesson: !fromLink });
if (fromLink) {
  if (!applyLink(linkV, linkS)) { linkHold = null; toast('Questo link è incompleto: la scena si apre con i valori di prima.'); }
} else {
  if (urlScenario) applyScenarioFromUrl(urlScenario);
  if (urlView) applyViewFromUrl(urlView);
}
if (fromLink || urlScenario || urlView) syncUrl();
// Chi arriva da un link trova subito la scena che gli è stata mandata: la guida aspetta la prossima apertura.
if (!isClean && !guide.active && !fromLink) tour.maybeAutoOpen();
if (!isClean) phoneNote($('casesBar'));
// KaTeX arriva con script "defer": se non era pronto al primo giro, ridisegna le formule.
addEventListener('load', () => { renderTheory(); app.formulasDirty = true; });
requestAnimationFrame(frame);
