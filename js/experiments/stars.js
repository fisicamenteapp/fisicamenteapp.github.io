import { clamp, tn } from '../core/math.js';
import { tex, texWidth, arrowS, mixHex } from '../core/manim.js';
import { Stage, C } from '../core/annot.js';
import { View3D } from '../core/view3d.js';
import * as m3 from '../core/manim3d.js';
import { stars as sky } from '../core/sky.js';
import { starBall, shell, ejecta } from '../core/starball.js';
import { lensSky, lensDisc, accretion, B_C } from '../core/blackhole.js';
import { lifeOf, starAt, starAtAge, endAge, coreAt, CRASH, HORIZON, starRGB, starHex, lumMS, radMS, tempOf, lifeMS, M_IGN, M_GIANT, M_NS, M_BH, RS_KM, R_SUN_KM, UNIVERSE } from './stars-phys.js';

// Vita delle stelle: si sceglie la massa iniziale e si scorre la vita. Al centro la stella, con una lente sul nucleo dove si vede se gravità e
// pressione si bilanciano; a destra il diagramma HR; in basso la vita a capitoli, legata alla sua scala vera. Confronto: due stelle alla stessa età.
const stage = new Stage();
const RUN = 40, DEG = Math.PI / 180;               // s per una vita intera
const T_HOT = 1.2e5, L_TOP = 2e7;                  // oltre, la stella è fuori dal diagramma
const NAMES = { dim: 'Nana bruna', ms: 'Sequenza principale', shrink: 'Si contrae', wd: 'Nana bianca', rg: 'Gigante rossa', he: 'Brucia elio', agb: 'Gigante, di nuovo', pn: 'Nebulosa', sg: 'Supergigante', onion: 'Strati a cipolla', sn: 'Supernova', ns: 'Stella di neutroni', bh: 'Buco nero' };
const uOf = s => clamp(s.u, 0, 1), pair = p => p.scene === 'pair';
const masses = p => (pair(p) ? [p.M, p.M2] : [p.M]);

/* ---------------- Tempo ---------------- */
// Una stella: u scorre i capitoli. Due stelle: u scorre l'età vera, uguale per entrambe, su scala logaritmica.
// Se la più longeva esplode, dopo la sua fine resta spazio per vedere tutto il crollo (BURST della barra).
const BURST = 0.13;
function span(p) { const e = [p.M, p.M2].map(endAge), a = Math.min(...e) * 0.02, b = Math.max(...e); return [a, Math.min(p.M, p.M2) >= M_NS ? b * (b / a) ** (BURST / (1 - BURST)) : b * 1.35]; }
const ageOf = (p, u) => { const [a, b] = span(p); return a * (b / a) ** u; };
const uAt = (p, age) => { const [a, b] = span(p); return Math.log(age / a) / Math.log(b / a); };
const states = (s, p) => (pair(p) ? masses(p).map(m => starAtAge(m, ageOf(p, uOf(s)))) : [starAt(p.M, uOf(s))]);

/* ---------------- Foglio ---------------- */
// Unità della scena = px all'inquadratura iniziale, y verso l'alto: zoom e spostamento restano quelli di sempre. Il foglio si adatta allo spazio libero.
let CAM = null, API = null, LAY = null;
function sheet(p) {
  const cam = CAM, pad = cam?.padFn?.() ?? { left: 24, right: 24, top: 110, bottom: 124 }, w = (cam?.w ?? 1024) - pad.left - pad.right, h = (cam?.h ?? 768) - pad.top - pad.bottom;
  const guided = document.body.classList.contains('guided'), open = pad.right > 150, W0 = Math.max(300, w), H = Math.max(240, h);
  // Le formule chiave stanno in alto a destra: il diagramma comincia sotto di loro.
  const foot = ['#inspector .insp-key', '#teachRow'].map(q => document.querySelector(q)?.getBoundingClientRect()).reduce((m, r) => (r?.height ? Math.max(m, r.bottom) : m), 0);
  const below = open || !foot ? 0 : clamp(foot - pad.top + 16, 0, 0.8 * H), aside = below > 0 && H - below < 290 && W0 > 760;   // poco posto sotto le formule: il diagramma va accanto
  const key = aside ? 0 : below, W = aside ? W0 - 310 : W0, small = W < 560;
  const col = small ? 0 : clamp(W * 0.34, 210, 400), base = guided ? 84 : 0, two = pair(p);
  const x1 = small ? W : W - col - 30, y0 = base + 26, mid = y0 + (H - y0) * (two ? 0.46 : 0.52);
  const wide = Math.min((x1 - 150) * 0.46, (H - y0) * 0.46), bar = { x0: 6, x1: W0 - 6, y: guided ? 46 : -79 };
  return { W: W0, H, open, small, two, hr: small ? null : { x0: W - col + 36, x1: W - 8, y0: base + 56, y1: H - key - 16 }, bar, base,
    star: { x: 150 + (x1 - 150) * 0.52, y: mid, max: wide }, core: { x: 82, y: y0 + (H - y0) * 0.47, r: small ? 46 : 62 },
    pair: [{ x: x1 * 0.27, y: mid, max: Math.min(x1 * 0.25, (H - y0) * 0.36), hole: 0.66 }, { x: x1 * 0.76, y: mid, max: Math.min(x1 * 0.25, (H - y0) * 0.36), hole: 0.66 }] };
}
// Raggio disegnato: dal Sole a una supergigante c'è un fattore mille, dal Sole a una stella di neutroni sessantamila. Si vede R^0,17.
const drawn = R => clamp(0.36 * R ** 0.17, 0.05, 1.12);

/* ---------------- Testi ---------------- */
const sci = v => { if (!(v > 0)) return '0'; if (v >= 0.01 && v < 1e4) return tn(v, v < 1 ? 3 : v < 100 ? 1 : 0); let e = Math.floor(Math.log10(v)), m = v / 10 ** e; if (m >= 9.95) { m = 1; e++; } return `${tn(m, 1)}\\cdot10^{${e}}`; };
const big = (v, d = 1) => tn(v, v >= 100 ? 0 : d);
const plural = (v, one, many) => (Math.abs(v - 1) < 0.005 ? `1\\text{ ${one}}` : `${big(v)}\\text{ ${many}}`);
const years = y => (y >= 1e12 ? plural(y / 1e12, 'migliaio di miliardi di anni', 'mila miliardi di anni') : y >= 1e9 ? plural(y / 1e9, 'miliardo di anni', 'miliardi di anni') : y >= 1e6 ? plural(y / 1e6, 'milione di anni', 'milioni di anni')
  : y >= 1e4 ? `${tn(Math.round(y / 1000), 0)}\\,000\\text{ anni}` : `${tn(y, 0)}\\text{ anni}`);
const WHY = {
  dim: () => `M<${tn(M_IGN, 2)}\\,M_\\odot\\text{: il nucleo non arriva a bruciare idrogeno}`,
  ms: () => '\\text{gravità e pressione si bilanciano}',
  shrink: () => '\\text{idrogeno finito: vince la gravità}',
  rg: () => '\\text{il nucleo cede, gli strati esterni si gonfiano}',
  he: () => '\\text{il nucleo brucia elio: di nuovo in equilibrio}',
  agb: () => '\\text{finito anche l’elio, il nucleo cede ancora}',
  pn: () => '\\text{gli strati esterni se ne vanno, resta il nucleo}',
  wd: S => `${tn(S.life.rem.m, 2)}\\,M_\\odot\\text{: la reggono gli elettroni}`,
  sg: () => '\\text{brucia elio, in equilibrio}',
  onion: () => '\\text{brucia elementi sempre più pesanti, fino al ferro}',
  sn: S => (S.f < CRASH ? '\\text{il ferro non dà energia: il nucleo crolla}' : S.life.rem.kind === 'bh' && S.f > HORIZON ? '\\text{al centro nasce l’orizzonte, una parte del gas ricade}' : '\\text{il nucleo rimbalza e gli strati esterni volano via}'),
  ns: S => `${tn(S.life.rem.m, 1)}\\,M_\\odot\\text{ in }12\\text{ km: la reggono i neutroni}`,
  bh: S => `\\text{niente regge più:}\\quad r_s=\\frac{2GM}{c^2}=${tn(RS_KM * S.life.rem.m, 0)}\\ \\mathrm{km}`,
};
const TITLES = { dim: 'Non si accende', ms: 'Brucia idrogeno', shrink: 'Si contrae', onion: 'Supergigante' };
const TINT = { dim: 'muted', ms: 'vel', rg: 'weight', agb: 'weight', he: 'friction', sg: 'friction', onion: 'friction', sn: 'acc' };

export default {
  id: 'stars',
  title: 'Vita delle stelle',
  subtitle: 'Dalla nascita al finale, secondo la massa',
  axes: true, gridLabels: false,

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'one', options: [{ label: 'Una stella', value: 'one' }, { label: 'Due stelle a confronto', value: 'pair' }] },
    { key: 'M', label: 'Massa iniziale M', short: 'M', unit: 'M☉', min: 0.05, max: 40, step: 0.01, value: 1, log: true, live: true, hardMin: 0.02, hardMax: 60 },
    { key: 'M2', label: 'Seconda stella M₂', short: 'M₂', unit: 'M☉', min: 0.05, max: 40, step: 0.01, value: 12, log: true, live: true, hardMin: 0.02, hardMax: 60, showIf: pair },
    { key: 'start', label: 'Punto di partenza', min: 0, max: 1, step: 0.01, value: 0, hidden: true },
    { key: 'showCore', type: 'toggle', label: 'Lente sul nucleo', short: 'Nucleo', value: true, live: true, showIf: p => !pair(p) },
    { key: 'showHR', type: 'toggle', label: 'Diagramma HR', short: 'HR', value: true, live: true },
  ],

  presets: [
    { label: 'Il Sole', values: { scene: 'one', M: 1 } },
    { label: 'Nana rossa', values: { scene: 'one', M: 0.2 } },
    { label: 'Finisce in nana bianca', values: { scene: 'one', M: 4 } },
    { label: 'Finisce in stella di neutroni', values: { scene: 'one', M: 15 } },
    { label: 'Finisce in buco nero', values: { scene: 'one', M: 30 } },
    { label: 'Non si accende', values: { scene: 'one', M: 0.05 } },
    { label: 'Il Sole e una gigante blu', values: { scene: 'pair', M: 1, M2: 12 } },
    { label: 'Nana rossa e Sole', values: { scene: 'pair', M: 0.3, M2: 1 } },
  ].map(c => ({ ...c, values: { start: 0, ...c.values } })),

  view(p) { const L = sheet(p); return { xmin: 0, xmax: L.W, ymin: 0, ymax: L.H }; },
  init: p => ({ t: 0, u: p.start ?? 0 }),
  step(s, dt) { s.t += dt; s.u = Math.min(1, s.u + dt / RUN); },
  done: s => s.u >= 1,
  sample(s, p) { const S = states(s, p)[0]; return { t: s.t, L: S.L > 0 ? Math.log10(S.L) : NaN, T: S.T }; },
  graphs: [
    { title: 'Luminosità (potenze di 10)', series: [{ key: 'L', label: 'log₁₀ L/L☉', color: 'acc' }] },
    { title: 'Temperatura della superficie', series: [{ key: 'T', label: 'T (K)', color: 'tension' }] },
  ],

  mount(api) { API = api; CAM = api.cam; stage.reset(); document.body.classList.add('own-time'); },
  unmount() { API = CAM = LAY = null; document.body.classList.remove('own-time'); },
  drawBackground(ctx, cam) { ctx.clearRect(0, 0, cam.w, cam.h); },

  // La barra della vita si trascina (o si tocca): è il tempo di questa scena.
  pointerDown({ sx, sy }) {
    const B = LAY?.bar, cam = CAM;
    if (!B) return null;
    const [x0, y] = cam.toScreen(B.x0 + (LAY.two ? 34 : 0), B.y), [x1] = cam.toScreen(B.x1, B.y);
    if (sy < y - 24 || sy > y + 34 || sx < x0 - 22 || sx > x1 + 22) return null;
    const go = x => { const s = API.live(); s.u = clamp((x - x0) / (x1 - x0), 0, 1); API.touch(); };
    go(sx);
    return { move: e => go(e.sx), up() {} };
  },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, cam = P.cam, L = sheet(p), now = S.still ? 3 : S.R.now, list = states(s, p);
    if (!S.snap) {
      // Il foglio cambia quando si apre il pannello o compaiono le formule: si reinquadra da solo, finché non si è spostata la vista.
      const sig = [L.W, L.H].map(Math.round).join();
      if (LAY && LAY.sig !== sig && API) API.fit();
      LAY = L; L.sig = sig;
    }
    const V = new View3D().set(-80 * DEG, 0, 'z').bindCam(cam); V.k = 1;
    const gl = !S.snap && m3.sync3d(P, V);
    if (S.snap) { P.ctx.fillStyle = M.bg; P.ctx.fillRect(0, 0, cam.w, cam.h); }
    const [fx, fy] = V.focusPt(), at = (x, y) => { const a = x - fx, b = y - fy; return [fx + a * V.r[0] + b * V.u[0], fy + a * V.r[1] + b * V.u[1], a * V.r[2] + b * V.u[2] + (cam.cz || 0)]; };
    const spots = pair(p) ? L.pair : [L.star], hole = list.findIndex(q => q.life.rem.kind === 'bh');
    if (hole < 0 || !gl) sky(P, { alpha: 0.8 });
    list.forEach((q, i) => {
      const B = spots[i], c = at(B.x, B.y);
      // Nel confronto l'esplosione dura un attimo del tempo vero: resta in scena un po' dopo il finale.
      let q1 = q;
      if (pair(p) && (q.key === 'ns' || q.key === 'bh')) {
        const d = (uOf(s) - uAt(p, endAge(q.life.M))) / BURST;
        if (d < 1) { const [sn, end] = q.life.phases.slice(-2), x = clamp(d, 0, 1) * (1 + (end.u1 - end.u0) / (sn.u1 - sn.u0)), g = x < 1 ? sn : end, v = x < 1 ? x : (x - 1) * (sn.u1 - sn.u0) / (end.u1 - end.u0); q1 = starAt(q.life.M, g.u0 + (g.u1 - g.u0) * clamp(v, 0.001, 0.999)); }
      }
      if (gl) body(P, V, q1, B, c, now + 17 * i, i === hole); else flatBody(P, M, q1, B);
      if (q1.key !== 'bh' && q1.key !== 'sn' && q1.key !== 'pn') sunRing(P, M, B, q1);
      if (pair(p)) caption(P, M, B, q1, i, L);
    });
    if (!pair(p) && p.showCore) drawCore(P, M, L.core, list[0], L.star, now);
    { const two = pair(p), [a, b] = P.S(two ? (L.pair[0].x + L.pair[1].x) / 2 : L.star.x, L.base + 4); tex(P, a, b, `\\text{${two ? 'nate insieme: ' : 'età '}}${years(two ? ageOf(p, uOf(s)) : list[0].age)}`, { size: 16, color: M.text, halo: M.bg }); }
    if (p.showHR && L.hr && L.hr.y1 - L.hr.y0 > 120) drawHR(P, M, L.hr, list);
    if (pair(p)) drawAges(P, M, L.bar, s, p); else drawBar(P, M, L.bar, list[0]);
  },

  formulas(s, p) {
    const [S, S2] = states(s, p), out = [{ h: 'Luminosità, raggio e temperatura' }, { key: true, tex: `${C('acc', 'L')}=4\\pi ${C('vel', 'R')}^2\\,\\sigma\\, ${C('tension', 'T')}^4` }];
    if (pair(p)) {
      out.push({ key: true, tex: `t\\approx 10^{10}\\ \\text{anni}\\cdot\\left(\\frac{M}{M_\\odot}\\right)^{-2{,}5}` });
      for (const q of [S, S2]) out.push({ tex: `M=${tn(q.life.M, 2)}\\,M_\\odot\\text{: }${years(q.life.total)}` });
      return out;
    }
    const { M } = S.life;
    if (S.key === 'bh') out.push({ key: true, tex: `r_s=\\frac{2GM}{c^2}\\approx 3\\ \\mathrm{km}\\cdot\\frac{M}{M_\\odot}` }, { key: true, tex: `M=${tn(S.life.rem.m, 1)}\\,M_\\odot` });
    else out.push({ key: true, tex: `${C('acc', 'L')}=${sci(S.L)}\\,L_\\odot` }, { key: true, tex: `${C('vel', 'R')}=${S.key === 'ns' ? '12\\ \\mathrm{km}' : `${sci(S.R)}\\,R_\\odot`}` }, { key: true, tex: `${C('tension', 'T')}=${S.T >= 1e5 ? sci(S.T) : tn(Math.round(S.T / 10) * 10, 0)}\\ \\mathrm{K}` });
    if (M >= M_IGN) out.push({ h: 'Finché brucia idrogeno' }, { tex: `${C('acc', 'L')}\\approx L_\\odot\\left(\\frac{M}{M_\\odot}\\right)^{3{,}5}=${sci(lumMS(M))}\\,L_\\odot` }, { key: S.key === 'ms', tex: `t\\approx 10^{10}\\ \\text{anni}\\cdot\\left(\\frac{M}{M_\\odot}\\right)^{-2{,}5}` }, { tex: `t\\approx ${years(lifeMS(M))}` });
    if (S.life.rem.kind === 'wd') out.push({ h: 'Il finale' }, { key: S.key === 'wd', tex: `M_{\\text{resto}}\\approx ${tn(S.life.rem.m, 2)}\\,M_\\odot<1{,}4\\,M_\\odot` });
    if (S.life.rem.kind === 'ns' || S.life.rem.kind === 'bh') out.push({ h: 'Il finale' }, { tex: `M_{\\text{nucleo}}>1{,}4\\,M_\\odot\\quad\\Rightarrow\\quad\\text{crollo}` });
    return out;
  },

  regime(s, p) {
    const lift = LAY ? Math.max(0, LAY.base) : 0;
    if (pair(p)) return null;                      // l'età comune sta sotto le stelle
    const S = states(s, p)[0];
    if (S.key === 'ms' && lifeMS(p.M) > UNIVERSE && S.age > UNIVERSE) return { key: 'old', title: '\\text{Più vecchia dell’universo}', color: 'vel', why: '\\text{nessuna nana rossa è ancora arrivata fin qui}', up: lift };
    return { key: S.key + (S.key === 'sn' ? (S.f < CRASH ? 0 : S.f < HORIZON || S.life.rem.kind !== 'bh' ? 1 : 2) : ''), title: `\\text{${TITLES[S.key] ?? NAMES[S.key]}}`, why: WHY[S.key](S), color: TINT[S.key], up: lift };
  },

  lesson: {
    base: { scene: 'one', M: 1, start: 0.1 },
    steps: [
      { title: 'Due forze in lotta', set: { start: 0.19 }, say: 'Una stella è una palla di gas che la sua gravità vorrebbe schiacciare. A tenerla su è la pressione del gas caldo. Nella lente vedi il nucleo: le frecce sono uguali, e la stella resta com’è.' },
      { title: 'Il combustibile', play: true, set: { start: 0.05 }, say: 'Il calore viene dal nucleo, dove l’idrogeno diventa elio. Il Sole lo fa da 4,6 miliardi di anni ed è circa a metà: nella lente l’elio si accumula al centro.' },
      { title: 'Quando finisce', play: true, set: { start: 0.42 }, stop: s => s.u >= 0.595, say: 'Senza idrogeno il nucleo cede e si contrae. Contraendosi si scalda, e gli strati esterni si gonfiano: è una gigante rossa. Segui il punto nel diagramma.' },
      { title: 'Grande ma fredda', set: { start: 0.595 }, sym: 'M', say: 'La superficie è più fredda di quella del Sole, eppure la stella è migliaia di volte più luminosa. Lo dice $[acc L] = 4\\pi [vel R]^2 \\sigma [tension T]^4$: ciò che perde in $[tension T]$ lo riprende, e molto, in $[vel R]$.' },
      { title: 'Quello che resta', play: true, set: { start: 0.79 }, say: 'Gli strati esterni se ne vanno in una nebulosa. Il nucleo nudo è una nana bianca: mezza massa solare in un corpo grande come la Terra. Non brucia più niente e si raffredda piano.' },
      { title: 'Più grande, più breve', set: { start: 0.2 }, say: 'Una stella più pesante ha più combustibile, ma lo spende molto più in fretta: $L \\approx M^{3{,}5}$, quindi dura $M / L = M^{-2{,}5}$.',
        goal: { ask: 'Prova tu: trova una massa che faccia durare la stella meno di 50 milioni di anni.', only: ['M'], test: p => lifeMS(p.M) < 5e7, ok: 'Bastano poco più di 8 masse solari. Il Sole vivrà oltre duecento volte di più.' } },
      { title: 'Il crollo', play: true, set: { M: 15, start: 0.66 }, say: 'Sopra circa 8 masse solari il nucleo brucia elementi sempre più pesanti, a strati, fino al ferro. Il ferro non dà energia: la pressione viene a mancare e il nucleo crolla in meno di un secondo. Fuori si vede una supernova.' },
      { title: 'Il finale lo decide la massa', set: { M: 15, start: 0.95 }, say: 'Qui è rimasta una stella di neutroni: più del Sole, in 12 km.',
        goal: { ask: 'Prova tu: aumenta la massa finché nemmeno i neutroni reggono.', only: ['M'], test: p => p.M >= M_BH, ok: 'Oltre circa 25 masse solari la gravità vince del tutto: resta un buco nero. La soglia esatta dipende anche dalla composizione.' } },
      { title: 'Alla stessa età', play: true, set: { scene: 'pair', M: 1, M2: 12, start: 0.12 }, say: 'Due stelle nate insieme. Guarda le barre: quando quella da 12 masse solari esplode, il Sole ha vissuto meno dell’1% della sua vita.' },
    ],
  },

  theory: `
<h2>Vita delle stelle</h2>
<p>Una stella è una palla di gas tenuta insieme dalla propria <b>gravità</b>, che la schiaccia verso il centro. La <b>pressione</b> del gas caldo spinge in fuori. Finché le due si bilanciano la stella non cambia: è l'<b>equilibrio idrostatico</b>. Il calore si perde verso l'esterno, e il nucleo lo rimpiazza trasformando idrogeno in elio. Tutta la storia di una stella è quello che succede quando il combustibile finisce.</p>

<h3>Luminosità, raggio, temperatura</h3>
<p>La superficie di una stella irraggia quasi come un <b>corpo nero</b>: ogni metro quadrato emette $\\sigma T^4$ (legge di Stefan-Boltzmann). Moltiplicando per la superficie della sfera:</p>
$$L = 4\\pi R^2\\,\\sigma T^4$$
<p>Il colore dipende da $T$: rossa a 3000 K, gialla a 6000 K, azzurra oltre 10 000 K. Una stella fredda e luminosissima deve quindi essere enorme.</p>

<h3>Il diagramma HR</h3>
<p>In orizzontale c'è la temperatura, che <b>cresce verso sinistra</b>; in verticale la luminosità. Le due scale sono logaritmiche: un passo uguale moltiplica per lo stesso numero. Le linee tratteggiate uniscono stelle dello stesso raggio. Le stelle che bruciano idrogeno stanno tutte sulla fascia colorata, la <b>sequenza principale</b>. In alto a destra ci sono le giganti, in basso le nane bianche.</p>

<h3>Quanto dura</h3>
<p>Sulla sequenza principale vale circa $L \\propto M^{3{,}5}$. Il combustibile è proporzionale a $M$ e si consuma al ritmo $L$, perciò</p>
$$t \\approx 10^{10}\\ \\text{anni}\\cdot\\frac{M}{L} = 10^{10}\\ \\text{anni}\\cdot\\left(\\frac{M}{M_\\odot}\\right)^{-2{,}5}$$
<p>Le stelle grandi vivono poco. Una nana rossa di $0{,}2\\,M_\\odot$ dura centinaia di miliardi di anni: l'universo ne ha 13,8, quindi nessuna è ancora morta.</p>

<h3>Il finale</h3>
<ul>
  <li>Sotto circa $0{,}08\\,M_\\odot$ il nucleo non arriva alla temperatura che serve: la stella <b>non si accende</b> (nana bruna).</li>
  <li>Fino a circa $8\\,M_\\odot$: gigante rossa, poi <b>nana bianca</b>. La regge la pressione degli elettroni, che non dipende dalla temperatura: può raffreddarsi senza crollare. Funziona solo sotto il <b>limite di Chandrasekhar</b>, circa $1{,}4\\,M_\\odot$.</li>
  <li>Oltre circa $8\\,M_\\odot$ il nucleo arriva al ferro, che bruciando non dà energia, e supera quel limite: crolla in meno di un secondo e il resto esplode (<b>supernova</b>). Resta una <b>stella di neutroni</b>.</li>
  <li>Oltre circa $25\\,M_\\odot$ non bastano nemmeno i neutroni: resta un <b>buco nero</b>, di raggio $r_s = 2GM/c^2$, cioè 3 km per ogni massa solare.</li>
</ul>

<p class="note"><i>Che cosa è semplificato.</i> Le soglie 8 e 25 sono approssimate e dipendono dalla composizione: con pochi elementi pesanti la stella perde meno massa e il finale cambia; alcune stelle molto grandi crollano senza esplodere. La relazione $M^{-2{,}5}$ accorcia troppo la vita delle stelle più pesanti, che in realtà non scende sotto circa 3 milioni di anni. Il percorso dopo la sequenza principale segue pochi punti presi dai modelli stellari, arrotondati.</p>
<p class="note"><i>Scale compresse.</i> Il raggio disegnato è proporzionale a $R^{0{,}17}$: nella realtà una supergigante è mille volte il Sole, e una stella di neutroni 60 000 volte più piccola. Il cerchio tratteggiato è il Sole nella stessa scala. Nel finale l’orizzonte, che è largo decine di km, e i resti dell’esplosione, che in pochi giorni superano la grandezza della stella, non sono in scala tra loro; la quota di gas che ricade nel disco è scelta per farla vedere. La barra in alto dà a ogni capitolo uno spazio scelto per vederlo bene; quella sottile sotto mostra le durate <b>vere</b>: la fine è un'unghia. La lente ingrandisce il nucleo e le frecce mostrano solo il rapporto tra gravità e pressione. I colori sono più saturi del vero, e la superficie che ribolle è disegnata, non simulata.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Il Sole», ferma la barra alla gigante rossa. Quante volte è più grande? Ingloberebbe Mercurio, che dista 83 raggi solari?</li>
  <li>Porta la massa da 1 a 2. Di quanto si accorcia la vita?</li>
  <li>Con «Finisce in nana bianca», segui il punto nel diagramma dopo la nebulosa: perché scende lungo una linea di raggio costante?</li>
  <li>Nel confronto, scegli due masse e prevedi quale muore prima e quante volte prima.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Una stella ha la temperatura del Sole ma è 100 volte più luminosa. Quanto è grande?</summary>
<p>A pari $T$, $L \\propto R^2$: $R = \\sqrt{100}\\,R_\\odot = 10\\,R_\\odot$.</p></details>
<details><summary>2. Betelgeuse ha $T \\approx 3500$ K e $L \\approx 10^5\\,L_\\odot$. Quanto vale il raggio?</summary>
<p>$\\dfrac{R}{R_\\odot} = \\sqrt{\\dfrac{L}{L_\\odot}}\\left(\\dfrac{T_\\odot}{T}\\right)^2 = 316 \\cdot (1{,}65)^2 \\approx 860$: al posto del Sole arriverebbe quasi a Giove.</p></details>
<details><summary>3. Quanto vive una stella di 4 masse solari?</summary>
<p>$4^{-2{,}5} = 1/32$, quindi circa $10^{10}/32 \\approx 3 \\cdot 10^8$ anni.</p></details>
<details><summary>4. Quanto dovrebbe essere piccolo il Sole per diventare un buco nero? Ci diventerà?</summary>
<p>$r_s = \\dfrac{2GM_\\odot}{c^2} = \\dfrac{2 \\cdot 6{,}67\\cdot10^{-11} \\cdot 1{,}99\\cdot10^{30}}{9\\cdot10^{16}} \\approx 3$ km. No: la sua massa è troppo piccola e finirà come nana bianca.</p></details>
`,
};

/* ---------------- Corpi ---------------- */
// Dal crollo in poi conta un solo orologio x: vale f durante la supernova e continua oltre 1 nel finale. Tutto dipende da x, così la barra va avanti e indietro.
const ease = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const clockOf = S => { const [sn, end] = S.life.phases.slice(-2); return S.key === 'sn' ? S.f : 1 + S.f * (end.u1 - end.u0) / (sn.u1 - sn.u0); };
function body(P, V, S, B, c, now, only) {
  const { key, f, R, T } = S, m = B.max, mass = S.life.M, last = key === 'sn' || key === 'ns' || key === 'bh';
  if (only) {                                       // lo stesso cielo per tutta la vita: niente stelle sotto formule, diagramma, condizione e barra
    const { cam } = P, [hx] = LAY?.hr ? cam.toScreen(LAY.hr.x0 - 44, 0) : [cam.w], [, by] = cam.toScreen(0, LAY?.base ?? 0), [bx, ty] = cam.toScreen(0, LAY?.bar.y ?? 0), x = last ? clockOf(S) : 0;
    lensSky(P, V, { c, rs: horizon(x, m * (B.hole ?? 1)), disc: x > 1.15, quiet: [[hx, 0, cam.w, cam.h], [bx - 8, by - 104, bx + 340, by + 4], [0, ty - 26, cam.w, cam.h]] });
  }
  if (last) { finale(P, S, B, c, now, clockOf(S)); return; }
  const giant = clamp(Math.log10(Math.max(1, R)) / 3, 0, 1);
  if (key === 'pn') shell({ c, r: m * (0.30 + 0.85 * f), c1: [0.95, 0.38, 0.32], c2: [0.22, 0.80, 0.74], seed: 3, alpha: Math.sin(Math.PI * clamp(0.06 + f, 0, 1)) });
  if (key === 'wd' && f < 0.2 && mass >= M_GIANT) shell({ c, r: m * (1.15 + 0.6 * f), c1: [0.95, 0.38, 0.32], c2: [0.22, 0.80, 0.74], seed: 3, alpha: 0.19 * (1 - f / 0.2) });
  let rgb = starRGB(T);
  if (T > 25000) rgb = rgb.map(v => v + (1 - v) * 0.42);   // caldissima: quasi bianca
  if (!isDark(P)) rgb = inkRGB(T);
  starBall({ c, r: m * drawn(R), rgb, time: now, cell: 13 - 10.6 * giant ** 0.7, boil: T > 11000 ? 0.4 : T < 2300 ? 1.2 : 0.62 + 0.38 * giant, warp: 0.11 * giant, glow: 1, alpha: 1 });
}
const GOLD = [0.86, 0.55, 0.12], mixc = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const isDark = P => P.M?.dark ?? document.documentElement.dataset.theme === 'dark';
const inkRGB = T => { const h = starInk({ dark: false }, T); return [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16) / 255); };
// Raggio di Schwarzschild disegnato: nasce da un punto e cresce finché il materiale continua a cadere.
const horizon = (x, m) => m * 0.30 / B_C * ease(x, HORIZON, 1.02) ** 0.8;
// Il finale delle stelle massicce, in una sola inquadratura: quiete, crollo, rimbalzo, guscio che attraversa la scena, ciò che resta al centro.
function finale(P, S, B, c, now, x) {
  const m = B.max, dark = isDark(P), bh = S.life.rem.kind === 'bh', r0 = m * drawn(radOfEnd(S)), hr = LAY?.hr, wall = hr ? P.cam.toScreen(hr.x0 - 44, 0)[0] : 1e5;
  const fall = clamp((x - 0.07) / (CRASH - 0.07), 0, 1), boom = Math.max(0, x - CRASH), hm = m * (B.hole ?? 1), rs = bh ? horizon(x, hm) : 0;
  if (x < CRASH) {                                  // il centro precipita, gli strati esterni restano indietro
    const T0 = S.life.phases.find(q => q.key === 'onion').at(1)[0], T = T0 + (29500 - T0) * fall ** 3, giant = clamp(Math.log10(Math.max(1, S.R)) / 3, 0, 1), k = 1 - 0.93 * fall ** 2.6;
    if (fall > 0) shell({ c, r: r0 * (1 - 0.16 * fall ** 2), c1: [1, 0.46, 0.18], c2: [0.86, 0.22, 0.10], seed: 8, clump: 3.4, thin: 0.22, alpha: ease(fall, 0, 0.55) * 0.9 });
    starBall({ c, r: r0 * k, rgb: dark ? starRGB(T).map(v => v + (1 - v) * 0.6 * fall) : mixc(inkRGB(T0), GOLD, fall), time: now, cell: 13 - 10.6 * giant ** 0.7, boil: 0.62 + 0.38 * giant, warp: 0.11 * giant * (1 - fall), glow: 1 + 1.2 * fall ** 3, alpha: 1 });
    flash(P, B, dark, Math.exp(-(((CRASH - x) / 0.016) ** 2)));          // sale negli ultimi istanti: niente scatto
    return;
  }
  // L'onda parte dal centro, raggiunge gli strati esterni rimasti lì e li trascina via. Allargandosi il gas si dirada: il centro torna a vedersi.
  const wave = m * 4.3 * boom ** 0.85, shed = (((r0 * 0.84) ** 6 + wave ** 6) ** (1 / 6)), hit = ease(wave / r0, 0.55, 1.0), out = 1 - ease(boom, 0.55, 0.95), cool = ease(boom, 0.17, 0.48), blaze = 1 + 0.9 * hit * (1 - cool);
  const thinner = d => 1 / (1 + (d / m) ** 2.2);
  shell({ c, r: shed, c1: mixc([1, 0.42, 0.16], mixc([1, 0.44, 0.13], [1, 0.40, 0.15], cool), hit), c2: mixc([0.80, 0.20, 0.12], mixc([1, 0.30, 0.10], [0.62, 0.40, 0.80], cool), hit), seed: 8, clump: 3.4, thin: 0.22 - 0.12 * hit, alpha: out, tau: 0.9 * (0.55 + thinner(shed) * 1.3) * (1 + 1.1 * hit * (1 - cool)), gain: blaze, rag: 0.34 * hit, hole: { rs }, wall });
  shell({ c, r: Math.max(0.07 * m, wave * 0.86), c1: mixc([1, 0.62, 0.30], [1, 0.55, 0.26], cool), c2: mixc([1, 0.62, 0.40], [0.32, 0.55, 1], cool), seed: 31, clump: 4.8, thin: 0.09, alpha: 1 - ease(boom, 0.34, 0.68), tau: 0.40 + 1.7 * thinner(wave * 1.5), gain: 1 + 0.9 * (1 - cool), rag: 0.34, layers: 2, hole: { rs }, wall });
  ejecta({ c, x, x0: CRASH, r0: 0.05 * m, m, rs: bh ? hm * 0.30 / B_C : 0, now: rs, fall: bh, wall, width: 2.6 });
  flash(P, B, dark, Math.exp(-((boom / 0.06) ** 2)) + (dark ? 0.34 : 0.22) * ease(boom, 0.09, 0.17) * (1 - cool));
  if (!bh) {
    pulsar(P, B, now, ease(boom, 0.10, 0.55));
    starBall({ c, r: 0.05 * m * (1 + 1.6 * Math.exp(-boom / 0.05)), rgb: dark ? [0.9, 0.95, 1] : inkRGB(20000), time: now, cell: 10, boil: 0.4, glow: 1 + 2.2 * Math.exp(-boom / 0.12), alpha: 1 });
    return;
  }
  // Il nucleo caldo resta visibile finché l'orizzonte non lo inghiotte.
  const hot = 0.05 * m * (1 + 1.6 * Math.exp(-boom / 0.05)) * (1 - ease(x, HORIZON, HORIZON + 0.16));
  if (hot > 0.004 * m) starBall({ c, r: hot, rgb: dark ? [1, 0.93, 0.82] : GOLD, time: now, cell: 10, boil: 0.4, glow: 1 + 2.2 * Math.exp(-boom / 0.12), alpha: 1 });
  if (rs > 0.002 * m) { lensDisc({ c, rs }); accretion({ c, rs, time: now, grow: ease(x, 0.60, 1.55), outward: true, ring: ease(x, HORIZON + 0.05, 0.75) }); }
}
// Il lampo del rimbalzo: un alone che copre la scena per un attimo e lascia leggibili formule e diagramma.
function flash(P, B, dark, a) {
  if (a < 0.01) return;
  const { ctx, cam } = P, [x, y] = P.S(B.x, B.y), g = ctx.createRadialGradient(x, y, 0, x, y, B.max * cam.scale * 3.4), rgb = dark ? ['255,244,222', '255,186,104'] : ['255,214,130', '240,160,60'];
  for (const [t, q] of [[0, 1], [0.07, 0.95], [0.16, 0.6], [0.4, 0.22], [0.7, 0.05], [1, 0]]) g.addColorStop(t, `rgba(${rgb[t < 0.1 ? 0 : 1]},${q * a * (dark ? 0.95 : 0.8)})`);
  ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, cam.w, cam.h); ctx.restore();
}
const radOfEnd = S => { const p = S.life.phases.find(q => q.key === 'onion'), [T, L] = p.at(1); return Math.sqrt(L) * (5772 / T) ** 2; };
// Fari di una stella di neutroni: due fasci che girano, visti di sbieco.
function pulsar(P, B, now, on = 1) {
  if (on < 0.01) return;
  const { ctx } = P, [x, y] = P.S(B.x, B.y), k = P.cam.scale, w = now * 2.2, dark = P.M?.dark ?? document.documentElement.dataset.theme === 'dark';
  for (const s of [1, -1]) {
    const dx = 0.75 * Math.cos(w) * s, dy = -s * (0.80 + 0.12 * Math.sin(w)), L = B.max * 0.95 * k * (0.3 + 0.7 * on), n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, h = 0.10 * L, len = L * (0.75 + 0.25 * s * Math.sin(w));
    const g = ctx.createLinearGradient(x, y, x + ux * len, y + uy * len), rgb = dark ? '190,215,255' : '40,80,150';
    g.addColorStop(0, `rgba(${rgb},${dark ? 0.75 : 0.5})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.save(); ctx.globalAlpha = on; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ux * len - uy * h, y + uy * len + ux * h); ctx.lineTo(x + ux * len + uy * h, y + uy * len - ux * h); ctx.fill(); ctx.restore();
  }
}
// Nelle istantanee non c'è WebGL: un disco piatto.
function flatBody(P, M, S, B) { const { ctx } = P, [x, y] = P.S(B.x, B.y); ctx.save(); ctx.fillStyle = S.key === 'bh' ? '#000' : starInk(M, S.T); ctx.beginPath(); ctx.arc(x, y, B.max * P.cam.scale * (S.key === 'bh' ? 0.3 : drawn(S.R)), 0, 7); ctx.fill(); ctx.restore(); }
// Il Sole nella stessa scala, quando la stella è molto diversa.
function sunRing(P, M, B, S) {
  if (S.R > 0.45 && S.R < 2.2) return;
  const { ctx } = P, [x, y] = P.S(B.x, B.y), r = B.max * drawn(1) * P.cam.scale, inside = S.R > 1;
  ctx.save(); ctx.strokeStyle = inside ? (M.dark ? '#fff' : '#23211c') : M.muted; ctx.globalAlpha = 0.6; ctx.setLineDash([3, 5]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.restore();
  tex(P, x, y + r + 13, '\\text{il Sole}', { size: 12, color: inside ? M.text : M.muted, halo: M.bg, alpha: inside ? 1 : 0.85 });
}
function caption(P, M, B, S, i, L) {
  const [x, y] = P.S(B.x, B.y - B.max - 14);
  tex(P, x, y, `M${i ? '_2' : ''}=${tn(S.life.M, S.life.M < 1 ? 2 : 1)}\\,M_\\odot`, { size: 17, color: M.text, halo: M.bg });
  tex(P, x, y + 24, `\\text{${S.key === 'ms' ? 'brucia idrogeno' : NAMES[S.key].toLowerCase()}}`, { size: 15, color: M.muted, halo: M.bg });
}

/* ---------------- Diagramma HR ---------------- */
const HX = [Math.log10(130000), Math.log10(2100)], HY = [-5, 6.8];
const spot = (B, T, L) => [B.x0 + (B.x1 - B.x0) * (Math.log10(T) - HX[0]) / (HX[1] - HX[0]), B.y0 + (B.y1 - B.y0) * (Math.log10(L) - HY[0]) / (HY[1] - HY[0])];
const inHR = S => S.T > 2100 && S.T < T_HOT && S.L > 1e-5 && S.L < L_TOP;
const starInk = (M, T) => (M.dark ? starHex(T) : mixHex(starHex(T), T > 9000 ? '#1f4f9a' : T > 6300 ? '#7a7466' : T > 4500 ? '#b8860b' : '#c2410c', 0.72));
const paths = new Map();
function pathOf(m) {
  let q = paths.get(m);
  if (!q) { q = []; for (let i = 0; i <= 300; i++) q.push(starAt(m, i / 300)); if (paths.size > 20) paths.clear(); paths.set(m, q); }
  return q;
}
function drawHR(P, M, B, list) {
  const { ctx } = P, q = (T, L) => P.S(...spot(B, T, L)), [ox, oy] = P.S(B.x0, B.y0), [tx, ty] = P.S(B.x1, B.y1), sm = P.cam.scale < 0.6;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.save(); ctx.beginPath(); ctx.rect(ox, ty, tx - ox, oy - ty); ctx.clip();
  ctx.setLineDash([3, 5]); ctx.lineWidth = 1; ctx.strokeStyle = M.vec.vel; ctx.globalAlpha = 0.42;
  const lum = (R, T) => R * R * (T / 5772) ** 4;
  for (const R of [0.01, 1, 100]) { ctx.beginPath(); ctx.moveTo(...q(130000, lum(R, 130000))); ctx.lineTo(...q(2100, lum(R, 2100))); ctx.stroke(); }
  ctx.setLineDash([]);
  // Sequenza principale: da 0,08 a 40 masse solari
  ctx.lineWidth = 7 * Math.min(1.2, P.cam.scale); ctx.lineCap = 'butt'; let prev = null;
  for (let i = 0; i <= 60; i++) { const m = 0.08 * 500 ** (i / 60), l = lumMS(m), T = tempOf(l, radMS(m)), a = q(T, l); if (prev) { ctx.strokeStyle = starInk(M, T); ctx.globalAlpha = M.dark ? 0.42 : 0.5; ctx.beginPath(); ctx.moveTo(...prev); ctx.lineTo(...a); ctx.stroke(); } prev = a; }
  ctx.lineCap = 'round';
  for (const S of list) {
    let last = null;
    for (const w of pathOf(S.life.M)) {
      if (!inHR(w)) { last = null; continue; }
      const a = q(w.T, w.L), past = w.u <= S.u;
      if (last) { ctx.globalAlpha = past ? 1 : 0.45; ctx.lineWidth = past ? 2.8 : 1.2; ctx.strokeStyle = past ? starInk(M, w.T) : M.muted; ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...a); ctx.stroke(); }
      last = a;
    }
  }
  ctx.restore();
  if (!sm) for (const [R, l, T] of [[0.01, '0{,}01\\,R_\\odot', 21000], [1, '1\\,R_\\odot', 34000], [100, '100\\,R_\\odot', 8200]]) { const a = q(T, lum(R, T)); tex(P, a[0], a[1] + (R === 1 ? 17 : 14), l, { size: 11, color: M.vec.vel, halo: M.bg, alpha: 0.9 }); }
  ctx.strokeStyle = M.text; ctx.lineWidth = 1.4; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(ox, ty); ctx.lineTo(ox, oy); ctx.lineTo(tx, oy); ctx.stroke(); ctx.globalAlpha = 1;
  if (!sm) {
    let near = -1e9;
    for (const T of [40000, 10000, 5000, 3000]) { const [a] = q(T, 1); if (a - near < (T >= 5000 ? 36 : 30)) continue; near = a; ctx.beginPath(); ctx.moveTo(a, oy); ctx.lineTo(a, oy + 4); ctx.stroke(); tex(P, a, oy + 15, T >= 1e4 ? `${T / 1000}\\,000` : `${T}`, { size: 11, color: M.muted, halo: M.bg }); }
    for (const e of [-4, -2, 0, 2, 4, 6]) { const [, b] = q(5000, 10 ** e); ctx.beginPath(); ctx.moveTo(ox - 4, b); ctx.lineTo(ox, b); ctx.stroke(); tex(P, ox - 7, b, e ? `10^{${e}}` : '1', { size: 11, color: M.muted, align: 'right', halo: M.bg }); }
  }
  tex(P, (ox + tx) / 2, oy + 33, '\\leftarrow T\\ \\mathrm{(K)}', { size: 14, color: M.vec.tension, halo: M.bg }); tex(P, ox + 6, ty - 6, 'L/L_\\odot', { size: 14, color: M.vec.acc, align: 'left', halo: M.bg });
  list.forEach((S, i) => {
    if (inHR(S)) { const a = q(S.T, S.L); ctx.fillStyle = starInk(M, S.T); ctx.strokeStyle = M.text; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(a[0], a[1], 6, 0, 7); ctx.fill(); ctx.stroke(); if (list.length > 1) tex(P, a[0] + 13, a[1] - 11, i ? 'M_2' : 'M', { size: 13, color: M.text, halo: M.bg }); }
    else if (!sm) tex(P, ox + 8, oy - 12 - 18 * i, `\\text{${S.key === 'bh' ? 'il buco nero non emette luce' : S.key === 'sn' ? 'fuori dal grafico: miliardi di }L_\\odot\\text{' : S.key === 'ns' ? 'fuori dal grafico: un milione di gradi' : 'troppo debole per il grafico'}}`, { size: 12.5, color: M.muted, align: 'left', halo: M.bg });
  });
  ctx.restore();
}

/* ---------------- Lente sul nucleo ---------------- */
const FUEL = { H: ['#6ad3ea', '#1f86ad'], He: ['#f0ac5f', '#c25e12'], C: ['#a6cf8c', '#4b8a2a'], O: ['#8fb7ff', '#3b62b0'], Si: ['#caa3e8', '#7d55b0'], Fe: ['#b9b9bd', '#5a5a60'], n: ['#9fb6ff', '#3b4fa0'] };
const FNAME = { H: 'idrogeno', He: 'elio', C: 'carbonio e ossigeno', Fe: 'ferro', n: 'neutroni' };
function drawCore(P, M, B, S, star, now) {
  const { ctx } = P, k = P.cam.scale, K = coreAt(S), [x, y] = P.S(B.x, B.y), r = B.r * k, f = n => FUEL[n][M.dark ? 0 : 1], [sx, sy] = P.S(star.x, star.y), kind = K.fuel[0];
  ctx.save(); ctx.lineCap = 'round';
  // Fili dalla lente al centro della stella, fermi sul suo bordo
  const R = (S.key === 'bh' ? 1.0 : drawn(S.R)) * star.max * k, dist = Math.hypot(sx - x, sy - y), stop = clamp(1 - (R + 6) / dist, 0, 1);
  ctx.strokeStyle = M.muted; ctx.globalAlpha = 0.55; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.beginPath();
  for (const e of [-1, 1]) { const ax = x + r * 0.34, ay = y + e * r * 0.94, t0 = 0.02; ctx.moveTo(ax, ay); ctx.lineTo(ax + (sx - ax) * Math.max(t0, stop), ay + (sy - ay) * Math.max(t0, stop)); }
  ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.fillStyle = M.bg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  const rc = r * 0.62 * K.size * (kind === 'onion' ? 1.2 : 1), disc = (q, n) => { if (q < 0.8) return; ctx.fillStyle = mixHex(M.bg, f(n), M.dark ? 0.42 : 0.32); ctx.strokeStyle = f(n); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, q, 0, 7); ctx.fill(); ctx.stroke(); };
  if (kind === 'onion') ['H', 'He', 'C', 'O', 'Si', 'Fe'].forEach((n, i) => disc(rc * (i === 5 ? 0.05 + 0.18 * K.fuel[1] : 1 - i * 0.155), n));
  else if (kind && rc > 0.8) { disc(rc, kind); if (K.burn && K.fuel[1] < 0.99) disc(rc * Math.sqrt(1 - K.fuel[1]) * 0.98, kind === 'H' ? 'He' : 'C'); }
  // Gravità in dentro, pressione in fuori, alternate. Dove la gravità vince le frecce della pressione sono più corte.
  const e = Math.max(rc, 3) + 2, lg = 21 * k, lp = lg * K.p;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6, b = a + Math.PI / 6, c = Math.cos(a), d = Math.sin(a), c2 = Math.cos(b), d2 = Math.sin(b);
    arrowS(ctx, x + c * (e + lg), y + d * (e + lg), x + c * e, y + d * e, M.vec.weight, { width: 2.4, tip: 8, glow: false });
    if (lp > 4) arrowS(ctx, x + c2 * e, y + d2 * e, x + c2 * (e + lp), y + d2 * (e + lp), M.vec.friction, { width: 2.4, tip: Math.min(8, 0.6 * lp), glow: false });
  }
  ctx.restore();
  ctx.strokeStyle = M.muted; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
  const what = !kind ? '' : kind === 'onion' ? 'dall’idrogeno al ferro' : K.burn ? `brucia ${FNAME[kind]}` : FNAME[kind];
  tex(P, x, y - r - 28, '\\text{nel nucleo}', { size: 13, color: M.muted, halo: M.bg }); if (what) tex(P, x, y - r - 12, `\\text{${what}}`, { size: 13, color: kind === 'onion' ? M.text : f(kind), halo: M.bg });
  tex(P, x, y + r + 16, '\\text{gravità}', { size: 13, color: M.vec.weight, halo: M.bg });
  if (K.p > 0.02) tex(P, x, y + r + 33, `\\text{pressione${{ deg: ' degli elettroni', neu: ' dei neutroni' }[K.who] ?? ''}}`, { size: 13, color: M.vec.friction, halo: M.bg });
  ctx.restore();
}

/* ---------------- Barra della vita ---------------- */
const phaseInk = (M, p) => (p.key === 'bh' ? (M.dark ? '#5b5b62' : '#23211c') : p.key === 'sn' ? M.vec.acc : p.key === 'ns' ? M.neg : starInk(M, p.at(p.key === 'pn' ? 0.8 : 0.6)[0]));
function knob(P, M, x, y) { const { ctx } = P; ctx.save(); ctx.globalAlpha = 1; ctx.fillStyle = M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = M.text; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); ctx.restore(); }
// Sopra i capitoli, ognuno con lo spazio che serve per vederlo; sotto le stesse fasi in scala vera, unite da veli.
function drawBar(P, M, B, S) {
  const { ctx } = P, ph = S.life.phases, X = u => P.S(B.x0 + (B.x1 - B.x0) * u, 0)[0], y = P.S(0, B.y)[1], h = 9, y2 = y + 19, h2 = 4;
  ctx.save(); let q = 0, nx = -1e9;
  for (const p of ph) {
    const col = phaseInk(M, p), a = X(p.u0) + 1, b = X(p.u1) - 1, on = p === S.p;
    ctx.fillStyle = col; ctx.globalAlpha = on ? 1 : 0.45; ctx.fillRect(a, y - h / 2, b - a, h);
    if (p.share > 0) { const c = X(q), d = X(q += p.share); ctx.globalAlpha = on ? 0.3 : 0.12; ctx.beginPath(); ctx.moveTo(a, y + h / 2 + 1); ctx.lineTo(b, y + h / 2 + 1); ctx.lineTo(Math.max(d, c + 0.6), y2 - 1); ctx.lineTo(c, y2 - 1); ctx.fill(); ctx.globalAlpha = 0.95; ctx.fillRect(c, y2, Math.max(0.7, d - c), h2); }
    const name = `\\text{${NAMES[p.key]}}`, w = texWidth(P, name, 12); if (w < b - a + 10 && (a + b - w) / 2 > nx + 8) { tex(P, (a + b) / 2, y - 15, name, { size: 12, color: on ? M.text : M.muted, halo: M.bg }); nx = (a + b + w) / 2; }
  }
  if (S.life.phases.length > 1) tex(P, X(0), y2 + 13, '\\text{la stessa vita in scala vera}', { size: 11, color: M.muted, align: 'left', halo: M.bg });
  knob(P, M, X(S.u), y); ctx.restore();
}
// Confronto: una riga per stella sullo stesso asse dell'età, a potenze di dieci.
function drawAges(P, M, B, s, p) {
  const { ctx } = P, X = u => P.S(B.x0 + 34 + (B.x1 - B.x0 - 34) * u, 0)[0], y = P.S(0, B.y)[1], u = uOf(s);
  ctx.save();
  masses(p).forEach((m, i) => {
    const yy = y - 8 + i * 15; tex(P, P.S(B.x0, 0)[0], yy, i ? 'M_2' : 'M', { size: 13, color: M.text, align: 'left', halo: M.bg });
    for (const f of lifeOf(m).phases) { const a = X(clamp(uAt(p, Math.max(1, f.a0)), 0, 1)), b = f === lifeOf(m).phases.at(-1) ? X(1) : X(clamp(uAt(p, f.a0 + f.dur), 0, 1)); if (b - a < 0.4) continue; const past = X(u); ctx.fillStyle = phaseInk(M, f); ctx.globalAlpha = 0.38; ctx.fillRect(a, yy - 4, b - a, 8); if (past > a) { ctx.globalAlpha = 1; ctx.fillRect(a, yy - 4, Math.min(b, past) - a, 8); } }
  });
  const [a0, a1] = span(p); let last = -1e9;
  ctx.globalAlpha = 1; ctx.strokeStyle = M.muted; ctx.lineWidth = 1;
  for (let e = Math.ceil(Math.log10(a0)); e <= Math.log10(a1); e++) { const x = X(uAt(p, 10 ** e)); ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x, y + 18); ctx.stroke(); const l = years(10 ** e).replace(' di anni', '').replace(/(\d)(\{,\}|,)0/, '$1'), w = texWidth(P, l, 11); if (x - w / 2 > last + 12 && x + w / 2 < X(1) + 6) { tex(P, x, y + 27, l, { size: 11, color: M.muted, halo: M.bg }); last = x + w / 2; } }
  const xu = uAt(p, UNIVERSE); if (xu > 0.02 && xu < 0.98) { const x = X(xu); ctx.setLineDash([2, 3]); ctx.strokeStyle = M.text; ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x, y + 14); ctx.stroke(); ctx.setLineDash([]); tex(P, x, y - 29, '\\text{età dell’universo}', { size: 11.5, color: M.text, halo: M.bg }); }
  const x = X(u); ctx.strokeStyle = M.text; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x, y + 14); ctx.stroke(); knob(P, M, x, y);
  ctx.restore();
}
