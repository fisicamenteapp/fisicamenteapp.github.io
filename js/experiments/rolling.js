import { tn, clamp } from '../core/math.js';
import { tex, texBox, mixHex, flatFill, arrowS, palette } from '../core/manim.js';
import { rate } from '../core/anim.js';
import { roundBody } from '../core/rigid.js';
import { uq } from '../core/units.js';
import { Stage, C, angleMark, symVal, degTeX, brace, rate01 } from '../core/annot.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { forceScale } from '../core/forces.js';
import { freeStrip } from '../core/strip.js';

const stage = new Stage(), back = background3d('rolling', { default3d: true, labels: false });
let CAM = null, ink = null;   // camera dell'ultima scena in 3D (null nel disegno piatto) e palette, per toccare e trascinare
const G = 9.81, R = 0.25, W = 0.32;          // raggio e spessore dei corpi (m)
const deg = Math.PI / 180;
const PITCH = 23 * deg, YAW = -32 * deg;     // da valle e un po' dall'alto: si vedono le corsie e le facce dei corpi
const WALL = 0.18 * R, HS = 0.19;            // spessore dell'anello e mezzo lato del blocco (m)
const PRE = 0.42, POST = 0.4;                // il piano prosegue oltre la partenza e oltre l'arrivo (m)
// Frecce accese all'inizio: quelle che decidono il moto. Le altre si accendono dai simboli accanto al corpo toccato.
const lit = new Set(['Ppar', 'f']);
const FRAC = { sphere: '\\tfrac27', cyl: '\\tfrac13', ring: '\\tfrac12' };   // f_s = k/(1+k) P∥
const phone = () => typeof innerWidth === 'number' && innerWidth <= 680;
const sheet = () => phone() && document.body.classList.contains('insp-open');   // il foglio dei parametri copre mezzo schermo: niente tabellone

// I corpi in gara: I = k m R². Il blocco scivola senza attrito (nessuna rotazione): è il riferimento.
const BODIES = [
  { id: 'sphere', name: 'Sfera piena', k: 2 / 5, kTeX: '\\tfrac25', kIn: '2/5', color: 'blue', lane: -0.95 },
  { id: 'cyl', name: 'Cilindro pieno', k: 1 / 2, kTeX: '\\tfrac12', kIn: '1/2', color: 'green', lane: 0 },
  { id: 'ring', name: 'Anello', k: 1, kTeX: '1', kIn: '1', color: 'red', lane: 0.95 },
  { id: 'block', name: 'Blocco che scivola', k: 0, kTeX: '0', kIn: '0', color: 'yellow', lane: 1.9 },
];
const on = (p, b) => !!p['b_' + b.id];
const M_COL = { blue: 'vel', green: 'normal', red: 'weight', yellow: 'acc' };   // colore della scia di ogni corpo
const acc = (p, b) => G * Math.sin(p.alpha * deg) / (1 + b.k);
// Strada, velocità e istante d'arrivo di ogni corpo stanno nello stato (s_…, v_…, f_…): così α e L si cambiano in corsa.
const sOf = (s, b) => s['s_' + b.id], vOf = (s, b) => s['v_' + b.id];
const uLeft = (s, p, b) => { const a = acc(p, b), v = vOf(s, b); return (Math.sqrt(v * v + 2 * a * Math.max(0, p.L - sOf(s, b))) - v) / a; };
const tFinish = (s, p, b) => s['f_' + b.id] ?? s.t + uLeft(s, p, b);
const endOf = (s, p) => Math.max(...BODIES.map(b => tFinish(s, p, b))) + 0.6;
// Vista di lato: ogni corpo ha la sua rampa, una sopra l'altra; girando la camera si riuniscono in un solo piano largo.
const rampGap = p => 0.32 + (2 * R + 0.06) / Math.max(0.4, Math.cos(p.alpha * deg));
function laneY(p, b) {
  const act = BODIES.filter(q => on(p, q));
  return (act.length - 1 - act.indexOf(b)) * rampGap(p);
}
const KIND = { sphere: 'ball', cyl: 'full', ring: 'ring' };
function zBounds(p) {
  const zLanes = BODIES.filter(b => on(p, b)).map(b => b.lane);
  return [Math.min(-0.5, ...zLanes) - 0.4, Math.max(0.5, ...zLanes) + 0.4];
}
// Il piano nello spazio: ss = strada dalla linea di partenza, up = altezza sopra la superficie.
const spot = (a, L, ss, up = 0) => [ss * Math.cos(a) + up * Math.sin(a), (L - ss) * Math.sin(a) + up * Math.cos(a)];

// Inquadratura della vista 3D: il riquadro che contiene rampa e corpi visti dalla camera, con il perno al suo centro.
function solidView(p) {
  const a = p.alpha * deg, [z0, z1] = zBounds(p), low = -POST * Math.sin(a), T = spot(a, p.L, -PRE), B = spot(a, p.L, p.L + POST);
  const cy = Math.cos(YAW), sy = Math.sin(YAW), cp = Math.cos(PITCH), sp = Math.sin(PITCH), X = [], Y = [];
  for (const z of [z0, z1]) for (const [x, y] of [[T[0], low], T, [B[0] + 0.25, low], [T[0] + 0.3, T[1] + 2 * R]]) { X.push(x * cy + z * sy); Y.push(x * sy * sp + y * cp - z * cy * sp); }
  const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), cx = (x0 + x1) / 2 / cy, c = ((y0 + y1) / 2 - cx * sy * sp) / cp, hx = (x1 - x0) * 0.52, hy = (y1 - y0) * 0.51;
  return { xmin: cx - hx, xmax: cx + hx, ymin: c - hy, ymax: c + hy };
}
// Disegno piatto: le rampe una sopra l'altra.
function flatView(p) {
  const a = p.alpha * deg, w = p.L * Math.cos(a), n = BODIES.filter(b => on(p, b)).length, H = p.L * Math.sin(a) + Math.max(0, n - 1) * rampGap(p);
  return { xmin: -1.9, xmax: w + Math.max(2.2, 0.36 * w), ymin: -0.7, ymax: H + 0.9 };
}
// Modello pieno: rampa a corsie, fermo in fondo, corpi con la massa dove dice il loro momento d'inerzia.
// La riga chiara di ogni corpo tocca il piano in partenza e poi a ogni giro: lì resta una tacca, ogni 2πR di strada.
function solids(P, s, p, a, L, S) {
  const [z0, z1] = zBounds(p), act = BODIES.filter(b => on(p, b)), out = { balls: [], discs: [], boxes: [] }, lanes = [], dz = z1 - z0, zc = (z0 + z1) / 2;
  const unit = Math.max(0.5, 0.1 * L), T = spot(a, L, -PRE), B = spot(a, L, L + POST), W3 = P.cam.w / P.cam.scale;
  for (const b of act) {
    const ss = Math.min(sOf(s, b), L), k = Math.max(0.05, S.born('b:' + b.id)), c = [...spot(a, L, ss, R * k), b.lane], spin = Math.atan2(-Math.cos(a), -Math.sin(a)) - ss / R;
    if (b.id === 'sphere') out.balls.push({ c, r: R * k, color: b.color, mark: 'radius', spin });
    else if (b.id === 'block') out.boxes.push({ c: [...spot(a, L, ss, HS * k), b.lane], s: [2 * HS * k, 2 * HS * k, 2 * HS * k], ang: -a, color: b.color });
    else out.discs.push({ c, r: R * k, w: W, ri: b.id === 'ring' ? (R - WALL) * k : 0, color: b.color, mark: true, spin });
    lanes.push({ z: b.lane, w: W, s: ss, every: b.k ? 2 * Math.PI * R : 0, color: b.color });
  }
  out.boxes.push({ c: [...spot(a, L, L + 0.235, 0.05), zc], s: [0.07, 0.1, dz - 0.06], ang: -a, color: 'wood' });   // il fermo: chi arriva ci si appoggia proprio sul traguardo
  // Oltre i 35° la luce passa verso valle, altrimenti il piano resterebbe in ombra propria.
  const lx = -0.42 + 1.05 * rate.smooth(clamp((a / deg - 35) / 35, 0, 1));
  return { ...out, unit, light: [lx, 0.88, 0.62], floor: B[1], ramp: { a: T, b: B, z0, z1, color: 'solid', mu: 0.35, slick: on(p, BODIES[3]) ? 1.425 : undefined, s0: PRE, L, lanes }, cx: (T[0] + B[0]) / 2, cz: zc, far: Math.max(12, 0.95 * W3 / unit) };
}

// Sezione del corpo nel tabellone: dove sta la massa (sfera ombreggiata, disco pieno, solo bordo, quadrato).
function glyph(ctx, b, x, y, r, col) {
  ctx.fillStyle = ctx.strokeStyle = col; ctx.beginPath();
  if (b.id === 'block') { ctx.rect(x - r * 0.85, y - r * 0.85, 1.7 * r, 1.7 * r); ctx.fill(); return; }
  if (b.id === 'ring') { ctx.lineWidth = 2.2; ctx.arc(x, y, r - 1.1, 0, 7); ctx.stroke(); return; }
  ctx.arc(x, y, r, 0, 7); ctx.fill();
  if (b.id === 'sphere') { ctx.globalAlpha *= 0.55; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.3, 0, 7); ctx.fill(); }
}

export default {
  id: 'rolling',
  title: 'Rotolamento',
  subtitle: 'Sfera, cilindro e anello sul piano inclinato',
  sweepHorizon: 10,

  params: [
    { key: 'alpha', label: 'Inclinazione α', unit: '°', min: 1, max: 80, step: 1, value: 20, refit: true, quick: true, tune: true },
    { key: 'L', label: 'Lunghezza del piano L', unit: 'm', min: 1, max: 100, step: 0.5, value: 5, refit: true, quick: true, tune: true },
    { key: 'b_sphere', type: 'toggle', label: 'Sfera piena', value: true, live: true },
    { key: 'b_cyl', type: 'toggle', label: 'Cilindro pieno', value: true, live: true },
    { key: 'b_ring', type: 'toggle', label: 'Anello', value: true, live: true },
    { key: 'b_block', type: 'toggle', label: 'Blocco che scivola (senza attrito)', value: false, live: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: i corpi affiancati', value: true, live: true },
    { key: 'showPts', type: 'toggle', label: 'Velocità dei punti del corpo', value: true, live: true },
    { key: 'showEnergy', type: 'toggle', label: 'Energia: traslazione e rotazione', value: true, live: true },
  ],

  presets: [
    { label: 'Gara classica', values: { alpha: 20, L: 5, b_sphere: true, b_cyl: true, b_ring: true, b_block: false } },
    { label: 'Con il blocco', values: { alpha: 20, L: 5, b_sphere: true, b_cyl: true, b_ring: true, b_block: true } },
    { label: 'Piano ripido', values: { alpha: 40, L: 5, b_sphere: true, b_cyl: true, b_ring: true, b_block: false } },
    { label: 'Sfera contro anello', values: { alpha: 15, L: 6, b_sphere: true, b_cyl: false, b_ring: true, b_block: false } },
  ],

  view(p) {
    if (!p.show3d) return flatView(p);
    // Schermo stretto: formule e tabellone stanno sopra la scena; altrimenti a destra, e un piano lungo lascia posto ai cursori. Sotto c'è il valore di α.
    return { ...solidView(p), room: phone() && !sheet() ? { top: 150 + 30 * Math.max(0, BODIES.filter(b => on(p, b)).length - 3), bottom: 26 } : sheet() ? null : { top: 24, right: 90, bottom: 26, left: clamp((p.L - 6) * 40, 0, 150) } };
  },

  // Carrellata a scala costante lungo il piano inclinato seguendo il corpo in testa (anche in vista 3D).
  follow(s, p) {
    const a = p.alpha * deg, h = p.L * Math.sin(a), active = BODIES.filter(b => on(p, b));
    if (!active.length) return null;
    const lead = active.reduce((best, b) => (sOf(s, b) > sOf(s, best) ? b : best), active[0]);
    const sl = sOf(s, lead);
    const lx = sl * Math.cos(a) + Math.sin(a) * R, ly = h - sl * Math.sin(a) + Math.cos(a) * R + (p.show3d ? 0 : laneY(p, lead));
    if (p.show3d) {
      if (!CAM) return null;
      return { mode: 'pan3d', point: [lx, ly, lead.lane], V: CAM, padPx: 14, margin: p.L > 15 ? 0.04 : 0.09 };
    }
    const pts = active.map(b => {
      const ss = sOf(s, b);
      return [ss * Math.cos(a) + Math.sin(a) * R, h - ss * Math.sin(a) + Math.cos(a) * R + laneY(p, b)];
    });
    return { mode: 'pan', pts, focus: [[lx, ly]], panOnMaxOut: true, padPx: 14, margin: p.L > 15 ? 0.04 : 0.09 };
  },

  init(p) {
    const s = { t: 0, tEnd: 0 };
    for (const b of BODIES) { s['s_' + b.id] = 0; s['v_' + b.id] = 0; s['f_' + b.id] = null; }
    s.tEnd = endOf(s, p);
    return s;
  },
  step(s, dt, p) {
    for (const b of BODIES) {
      if (s['f_' + b.id] != null) continue;
      const a = acc(p, b), left = uLeft(s, p, b), u = Math.min(dt, left);
      s['s_' + b.id] += vOf(s, b) * u + 0.5 * a * u * u;
      s['v_' + b.id] += a * u;
      if (left <= dt) { s['s_' + b.id] = p.L; s['f_' + b.id] = s.t + left; }
    }
    s.t += dt;
  },
  // In corsa ogni corpo resta dov'è, con la sua velocità; se il piano si allunga chi era arrivato riparte.
  retune(s, p) {
    for (const b of BODIES) {
      if (sOf(s, b) < p.L) s['f_' + b.id] = null;
      else { s['s_' + b.id] = p.L; s['f_' + b.id] ??= s.t; }
    }
    s.tEnd = endOf(s, p);
  },
  done: s => s.t >= s.tEnd,
  // Rallentamento dolce automatico così la gara tra sfera, cilindro e anello dura ~7 s reali.
  timeScale: s => clamp((s?.tEnd ?? 7) / 7, 0.28, 1),

  sample(s, p) {
    const o = { t: s.t };
    for (const b of BODIES) {
      o['s_' + b.id] = on(p, b) ? sOf(s, b) : null;
      o['v_' + b.id] = on(p, b) ? vOf(s, b) : null;
    }
    return o;
  },

  graphs: [
    { title: 'Distanza percorsa', series: BODIES.map(b => ({ key: 's_' + b.id, label: `${b.name} (m)`, color: b.id === 'sphere' ? 'vel' : b.id === 'cyl' ? 'normal' : b.id === 'ring' ? 'weight' : 'acc' })) },
    { title: 'Velocità', series: BODIES.map(b => ({ key: 'v_' + b.id, label: `${b.name} (m/s)`, color: b.id === 'sphere' ? 'vel' : b.id === 'cyl' ? 'normal' : b.id === 'ring' ? 'weight' : 'acc' })) },
  ],

  // I corpi da toccare: accanto compaiono solo i simboli, che accendono e spengono le frecce.
  bodies(s, p, { scale }) {
    const a = p.alpha * deg, V = p.show3d ? CAM : null;
    return BODIES.filter(b => on(p, b)).map(b => {
      const ss = sOf(s, b), [cx, y0] = spot(a, p.L, ss, R), cy = y0 + (V ? 0 : laneY(p, b)), z = V ? b.lane : 0;
      const [x, y] = V ? V.p(cx, cy, z) : [cx, cy], N = G * Math.cos(a), f = G * Math.sin(a) * b.k / (1 + b.k), ac = ss < p.L ? acc(p, b) : 0;
      const forces = [{ name: 'P', fx: 0, fy: -G, color: 'weight' }, { name: 'N', fx: N * Math.sin(a), fy: N * Math.cos(a), color: 'normal' }];
      if (b.k > 0) forces.push({ name: 'f_s', fx: -f * Math.cos(a), fy: f * Math.sin(a), color: 'friction' });
      const o = { key: b.id, title: `\\text{${b.name.toLowerCase()}}`, x, y, wx: cx, wy: cy, z, rPx: R * scale, m: 1, forces, a: [ac * Math.cos(a), -ac * Math.sin(a)], v: [vOf(s, b) * Math.cos(a), -vOf(s, b) * Math.sin(a)], color: M_COL[b.color], noResize: true };
      if (!V) return { ...o, note: b.k > 0 ? '\\text{massa di riferimento 1 kg: le accelerazioni non dipendono dalla massa}' : '\\text{il blocco scivola senza attrito}' };
      const pick = (id, t, c) => ({ id, tex: t, color: ink?.vec[c], on: lit.has(id), run: () => { lit.has(id) ? lit.delete(id) : lit.add(id); } });
      return { ...o, proj: (u, v, w) => V.p(u, v, w), noRing: true, picks: [pick('P', 'P', 'weight'), pick('Ppar', 'P_{\\parallel}', 'weight'), pick('Pperp', 'P_{\\perp}', 'weight'), pick('N', 'N', 'normal'), ...(b.k ? [pick('f', 'f_s', 'friction')] : []), pick('sum', '\\Sigma F', 'acc')] };
    });
  },

  handles(s, p) {
    if (s.t > 0) return [];
    const a = p.alpha * deg, V = p.show3d ? CAM : null, q = ss => { const c = spot(a, p.L, ss), [x, y] = V ? V.p(...c, zBounds(p)[1]) : c; return { x, y }; };
    return [{ id: 'alpha', ...q(0) }, { id: 'L', ...q(p.L) }];
  },

  drag(id, sx, sy, p) {
    const [wx, wy] = p.show3d && CAM ? CAM.unproject(sx, sy, zBounds(p)[1]) : [sx, sy];
    if (id === 'alpha') p.alpha = clamp(Math.round(Math.asin(clamp(wy / p.L, 0, 1)) / deg), 1, 80);
    if (id === 'L') p.L = clamp(Math.round(wx / Math.cos(p.alpha * deg) * 2) / 2, 1, 100);
  },

  mount() { stage.reset(); },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('rolling', !!p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M;
    if (S.snap) P.cam.fit(flatView(p), { top: 16, right: 16, bottom: 16, left: 16 });
    const [alpha, L] = S.smooth('geo', [p.alpha, p.L], 0.15, !!ui.active);
    const a = alpha * deg, w = L * Math.cos(a), h = L * Math.sin(a);
    const V3 = S.snap ? null : camera3d(S, 'rolling', !!p.show3d, PITCH, YAW, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) { CAM = V; ink = M; }
    if (V) { this.solid(P, S, s, p, ui, V, a, L); return; }
    P.ground(0);
    this.side(P, S, s, p, ui, a, L, h);
    angleMark(P, w, 0, 46, Math.PI, Math.PI - a, symVal(P, '\\alpha', degTeX(a)), { color: M.text });
    const yT = laneY(p, BODIES.find(b => on(p, b)) ?? BODIES[0]);
    brace(P, [0, h + yT], [w, yT], symVal(P, 'L', uq('m', L)), { side: 1, gap: 2 * R * P.cam.scale + 20, grow: S.grow('L', 0.7), color: M.text, alpha: 0.75 });
    if (!ui.snapshot && s.t === 0) {
      P.handle(0, h, ui.active === 'alpha');
      P.handle(w, 0, ui.active === 'L');
    }
  },

  // Modello pieno: la scena, poi le frecce proiettate corsia per corsia e il tabellone.
  solid(P, S, s, p, ui, V, a, L) {
    const M = S.M, { ctx } = P, sc = P.cam.scale, flat = P.S.bind(P), z1 = zBounds(p)[1], act = BODIES.filter(b => on(p, b));
    solidScene(solids(P, s, p, a, L, S));
    const px = (q, z) => flat(...V.p(q[0], q[1], z));

    // Inclinazione, sulla faccia davanti della rampa; la lunghezza si misura solo mentre la si trascina.
    const B = spot(a, L, L + POST), ra = Math.min(74 / sc, 0.34 * (L + POST)), g = S.grow('alpha', 0.7), dir = t => [B[0] + ra * Math.cos(t), B[1] + ra * Math.sin(t)];
    ctx.save(); ctx.strokeStyle = M.vec.acc; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i <= 24; i++) ctx.lineTo(...px(dir(Math.PI - a * g * i / 24), z1 + 0.01));
    ctx.stroke(); ctx.restore();
    const am = px([B[0] - ra * 0.5, B[1]], z1);
    tex(P, am[0], am[1] + 24, `\\alpha=${degTeX(a)}`, { size: 17, color: M.vec.acc, halo: M.bg, alpha: g });
    if (ui.active === 'L') {
      P.S = (x, y) => px([x, y], z1);
      brace(P, spot(a, L, 0), spot(a, L, L), symVal(P, 'L', uq('m', L)), { side: -1, gap: 10, color: M.text });
      P.S = flat;
    }

    // Una sola scala per tutte le forze accese, a parità di massa: le frecce si confrontano da una corsia all'altra.
    const Pp = G * Math.sin(a), Pn = G * Math.cos(a), full = ui.sel && (lit.has('P') || lit.has('Pperp') || lit.has('N')), kf = forceScale(S, [full ? G : Pp]).k / sc;
    const vEnd = Math.max(1e-6, ...act.map(b => Math.sqrt(2 * acc(p, b) * p.L)));
    for (const b of act) {
      const ss = Math.min(sOf(s, b), L), v = vOf(s, b), sel = ui.sel === b.id, home = sOf(s, b) >= p.L, moving = p.showPts && v > 1e-3 && !sel && !home, zf = b.lane + (b.id === 'sphere' ? 0 : b.id === 'block' ? HS : W / 2), up = b.k ? R : HS;
      const at = (d, u) => spot(a, L, ss + d, u), near = ui.sel ? sel : b === act.at(-1);   // i nomi solo sul corpo più vicino e su quello toccato
      const arrow = (id, q0, q1, z, color, src, o = {}) => {
        P.S = (x, y) => px([x, y], z);
        P.arrow(...q0, ...q1, { color, key: id + b.id, ...o });
        P.S = flat;
        if (!src) return;
        const A = px(q0, z), E = px(q1, z), l = Math.hypot(E[0] - A[0], E[1] - A[1]);
        if (l < 8) return;
        const ux = (E[0] - A[0]) / l, uy = (E[1] - A[1]) / l, T = texBox(P, src, 16), hw = T.w / 2 + 2, hh = (T.bot - T.top) / 2, k = 7 + Math.min(hw / Math.max(1e-6, Math.abs(ux)), hh / Math.max(1e-6, Math.abs(uy)));
        tex(P, E[0] + ux * k, E[1] + uy * k - (T.top + T.bot) / 2, src, { size: 16, color: M.vec[color] ?? M.text, halo: M.bg, alpha: rate01(S.grow('arr:' + id + b.id)) });
      };
      const C0 = at(0, up), K0 = at(0, 0);
      if (R * sc < 5) {   // piano lunghissimo: il corpo è un puntino, si segue col suo colore
        const [x, y] = px(C0, b.lane);
        ctx.save(); ctx.fillStyle = M.body[b.color]; ctx.strokeStyle = M.bg; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
        if (!sel) continue;
      }
      // Toccato un corpo parlano solo le sue frecce; altrimenti su tutti quelle lungo il piano, da confrontare fra le corsie.
      if (ui.sel && !sel) continue;
      if (sel && lit.has('P')) arrow('P', C0, [C0[0], C0[1] - kf * G], b.lane, 'weight', near && '\\vec P');
      if (sel && lit.has('Pperp')) arrow('Pperp', C0, at(0, up - kf * Pn), b.lane, 'weight', near && '\\vec P_{\\perp}');
      if (sel && lit.has('N')) arrow('N', K0, at(0, kf * Pn), zf, 'normal', near && '\\vec N');
      // Con le velocità dei punti accese, in moto il centro porta v: P∥ torna toccando il corpo.
      // Chi è arrivato sta fermo contro il fermo: niente attrito né velocità.
      if (lit.has('Ppar') && !moving && (!home || sel)) arrow('Ppar', C0, at(kf * Pp, up), b.lane, 'weight', near && '\\vec P_{\\parallel}');
      if (lit.has('f') && b.k && !home) arrow('f', K0, at(-kf * Pp * b.k / (1 + b.k), 0), zf, 'friction', !sel && b === act.findLast(q => q.k) && '\\vec f_s');
      if (lit.has('f') && b.k && !home && sel) { const [x, y] = px(K0, zf); tex(P, x, y + 34, `f_s=${FRAC[b.id]}P_{\\parallel}`, { size: 16, color: M.vec.friction, halo: M.bg, align: 'right', alpha: rate01(S.grow('fv' + b.id)) }); }   // sotto il contatto: a monte c'è il vicino
      if (lit.has('sum') && !home) arrow('sum', at(0, 2 * up + 0.12), at(kf * Pp / (1 + b.k), 2 * up + 0.12), b.lane, 'acc', near && '\\Sigma\\vec F', { width: 4 });
      if (moving) {
        // Velocità dei punti: zero al contatto, v al centro, 2v in cima; il blocco ha la stessa v ovunque.
        const len = 0.75 * v / vEnd, rows = b.k ? [[2 * R, 2], [R, 1]] : [[HS, 1]];
        if (b.k) { const c = px(K0, b.lane), t = px(at(2 * len, 2 * R), b.lane); ctx.save(); ctx.globalAlpha = 0.6; ctx.strokeStyle = M.text; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(...c); ctx.lineTo(...t); ctx.stroke(); ctx.restore(); }
        for (const [u, n] of rows) arrow('v' + n, at(0, u), at(len * n, u), b.lane, M.text, near && len * sc > 12 && (n === 2 ? '2v' : 'v'), { width: 2.4, head: 9 });
      }
      if (b.k && !home) {   // punto di contatto: fermo
        const [x, y] = px(K0, zf);
        ctx.save(); ctx.fillStyle = M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
      }
    }
    if (!sheet() && !(phone() && ui.sel)) this.board(P, S, s, p, ui);
    if (s.t === 0) {
      P.handle(...V.p(...spot(a, L, 0), z1), ui.active === 'alpha');
      P.handle(...V.p(...spot(a, L, L), z1), ui.active === 'L');
    }
  },

  // Tabellone in alto a destra: corpo, momento d'inerzia, tempo all'arrivo; sotto, la divisione dell'energia.
  board(P, S, s, p, ui) {
    const M = S.M, { ctx } = P;
    const pad = P.cam.padFn?.() ?? { top: 70, right: 20 }, x0 = P.cam.w - pad.right - 300, y0 = Math.max(pad.top + (x0 < 440 ? 78 : 26), freeStrip(P.cam, ui.snapshot).clear + 18);   // sotto le formule chiave
    const gT = S.grow('board', 0.7);
    let row = 0;
    for (const b of BODIES) {
      if (!on(p, b) || !gT) continue;
      const col = M.body[b.color], y = y0 + row * 30, tf = tFinish(s, p, b), done = s.t >= tf;
      // Lampo dorato Indicate alla Manim quando il corpo taglia il traguardo
      const finU = done && !ui.snapshot ? Math.min(1, Math.max(0, (s.t - tf) / 0.55)) : 1;
      const indW = finU < 1 ? rate.thereAndBack(finU) : 0;
      const tCol = done ? (indW > 0.02 ? mixHex(col, M.dark ? '#FFFF00' : '#b8860b', indW) : col) : M.muted;
      ctx.save(); ctx.globalAlpha = gT; ctx.fillStyle = col; glyph(ctx, b, x0, y, 7 + 1.8 * indW, col); ctx.restore();
      tex(P, x0 + 14, y, b.k ? `I=${b.kIn}\\,mR^2` : '\\text{non ruota}', { size: 15, color: M.text, halo: M.bg, align: 'left', alpha: gT });
      tex(P, x0 + 128, y, done ? `t=${uq('s', tf)}` : `t=${uq('s', s.t)}`, { size: 15 + 2.2 * indW, color: tCol, halo: M.bg, align: 'left', alpha: gT });
      if (p.showEnergy) {
        // Barra orizzontale: parte di traslazione (piena) e di rotazione (velata), sul totale m g h già convertito.
        const Et = 0.5 * vOf(s, b) ** 2, E = Et * (1 + b.k), Er = E - Et;
        const Emax = Math.max(G * p.L * Math.sin(p.alpha * deg), E), bw = 80, bx = x0 + 212;
        ctx.save(); ctx.globalAlpha = 0.3 * gT; ctx.strokeStyle = M.muted; ctx.strokeRect(bx, y - 6, bw, 12);
        ctx.globalAlpha = 0.9 * gT; ctx.fillStyle = col; ctx.fillRect(bx, y - 6, bw * Et / Emax, 12);
        ctx.globalAlpha = 0.4 * gT; ctx.fillRect(bx + bw * Et / Emax, y - 6, bw * Er / Emax, 12);
        ctx.restore();
      }
      row++;
    }
    if (p.showEnergy && row) {
      tex(P, x0 + 292, y0 + row * 30 - 6, '\\text{traslazione}', { size: 12, color: M.muted, halo: M.bg, align: 'right', alpha: gT });
      tex(P, x0 + 292, y0 + row * 30 + 10, '\\text{rotazione (velata)}', { size: 12, color: M.muted, halo: M.bg, align: 'right', alpha: gT });
    }
  },

  // La gara di lato: rampe parallele, corpi che rotolano, cicloide del punto sul bordo e velocità dei tre punti notevoli
  // (contatto fermo, centro v, cima 2v). In fondo a ogni rampa nome, tempo e divisione dell'energia.
  side(P, S, s, p, ui, a, L, h) {
    const M = S.M, { ctx } = P, sc = P.cam.scale, ca = Math.cos(a), sa = Math.sin(a), w = L * ca, Rp = R * sc;
    const act = BODIES.filter(b => on(p, b));
    if (!act.length) return;
    const vEnd = Math.max(...act.map(b => Math.sqrt(2 * acc(p, b) * p.L))), lead = act.reduce((m, b) => (sOf(s, b) > sOf(s, m) ? b : m), act[0]);
    const yTop = laneY(p, act[0]), at = (ss, up, y) => P.S(ss * ca + sa * up, h - ss * sa + ca * up + y);
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.45; ctx.strokeStyle = M.text; ctx.lineWidth = 1.4; ctx.setLineDash([3, 6]);
    { const [x, y0] = P.S(w, 0), [, y1] = P.S(w, yTop + 2 * R + 0.25); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
    ctx.restore();
    // Triangolo tenue sotto la rampa più bassa.
    P.poly([[0, 0], [w, 0], [0, h]], { fill: M.text, alpha: 0.05 });
    P.line([[0, 0], [0, h]], { color: 'muted', width: 1.2, alpha: 0.55 });
    act.forEach((b, i) => {
      const col = M.body[b.color], y = laneY(p, b), g = S.grow('lane:' + b.id, 0.7, i * 0.08), ss = Math.min(sOf(s, b), L), v = vOf(s, b), spin = -ss / R;
      if (g <= 0.01) return;
      const [x0, y0] = at(0, 0, y), [x1, y1] = at(L * S.grow('ramp:' + b.id, 0.8), 0, y);
      ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 1; ctx.strokeStyle = M.text; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      // Strada già fatta, nel colore del corpo.
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(...at(ss, 0, y)); if (ss > 0.01) ctx.stroke();
      // Cicloide: gli ultimi giri del punto segnato sul bordo.
      if (KIND[b.id] && p.showPts && ss > 0.05) {
        const from = Math.max(0, ss - 3 * Math.PI * R), n = 90;
        let q = null; ctx.lineWidth = 1.8;
        for (let j = 0; j <= n; j++) {
          const u = from + (ss - from) * j / n, f = -u / R, r = [u * ca + sa * R + R * Math.cos(f), h - u * sa + ca * R + y + R * Math.sin(f)], z = P.S(...r);
          if (q) { ctx.globalAlpha = 0.75 * (j / n) ** 1.4; ctx.beginPath(); ctx.moveTo(...q); ctx.lineTo(...z); ctx.stroke(); }
          q = z;
        }
      }
      ctx.restore();
      const [cx, cy] = at(ss, R, y);
      if (KIND[b.id]) roundBody(P, M, cx, cy, Rp * Math.min(1, 0.3 + 0.7 * g), KIND[b.id], col, spin, g);
      else {
        const e = R * 0.9, q = [at(ss - e, 0, y), at(ss + e, 0, y), at(ss + e, 2 * e, y), at(ss - e, 2 * e, y)];
        ctx.save(); ctx.globalAlpha = g; ctx.beginPath(); q.forEach((z, j) => (j ? ctx.lineTo(...z) : ctx.moveTo(...z))); ctx.closePath();
        ctx.fillStyle = flatFill(col, M.dark); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke(); ctx.restore();
      }
      if (p.showPts && v > 1e-3 && ui.sel !== b.id && Rp > 9) {
        // Profilo delle velocità: lineare dal punto di contatto (fermo) alla cima (2v); il blocco ha la stessa v ovunque.
        const len = 1.5 * Rp * v / vEnd, tip = (up, k) => { const [X, Y] = at(ss, up, y); return [X, Y, X + ca * len * k, Y + sa * len * k]; };
        const rows = KIND[b.id] ? [[2 * R, 2], [R, 1]] : [[1.8 * R, 1], [0.9 * R, 1]];
        const [bx, by] = at(ss, KIND[b.id] ? 0 : 0.02, y), T = tip(...rows[0]);
        if (KIND[b.id]) { ctx.save(); ctx.globalAlpha = 0.6 * g; ctx.strokeStyle = M.text; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(T[2], T[3]); ctx.stroke(); ctx.restore(); }
        for (const [up, k] of rows) arrowS(ctx, ...tip(up, k), M.text, { width: 2.2, tip: 9, alpha: g, halo: M.bg, glow: false });
        if (KIND[b.id]) {
          ctx.save(); ctx.globalAlpha = g; ctx.fillStyle = M.bg; ctx.strokeStyle = M.text; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
          if (b === lead && len > 16) {
            const C1 = tip(R, 1);
            tex(P, T[2] + 9, T[3] + 1, '2v', { size: 15, color: M.text, halo: M.bg, align: 'left', alpha: g });
            tex(P, C1[2] + 9, C1[3] + 2, 'v', { size: 15, color: M.text, halo: M.bg, align: 'left', alpha: g });
          }
        }
      }
      // In fondo alla rampa: nome e tempo, sotto la barra dell'energia (piena la traslazione, velata la rotazione).
      const tf = tFinish(s, p, b), fin = s.t >= tf, u = fin && !ui.snapshot ? Math.min(1, (s.t - tf) / 0.55) : 1, ind = u < 1 ? rate.thereAndBack(u) : 0;
      const [ex, ey] = P.S(w, y), lx = ex + 18, ly = ey - R * sc * 0.95, nm = b.id === 'block' ? 'blocco' : b.name.split(' ')[0].toLowerCase();
      tex(P, lx, ly, `\\text{${nm}}\\ \\ t=${uq('s', fin ? tf : s.t)}`, { size: 16 + 2 * ind, color: fin ? col : M.text, halo: M.bg, align: 'left', alpha: g });
      if (p.showEnergy) {
        const Et = 0.5 * v * v, Er = Et * b.k, Em = Math.max(G * p.L * Math.sin(p.alpha * deg), Et + Er), bw = 130, by = ly + 13;
        ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = M.muted; ctx.lineWidth = 1;
        ctx.globalAlpha = 0.95 * g; ctx.fillRect(lx, by, bw * Et / Em, 9); ctx.globalAlpha = 0.38 * g; ctx.fillRect(lx + bw * Et / Em, by, bw * Er / Em, 9);
        ctx.globalAlpha = 0.4 * g; ctx.strokeRect(lx, by, bw, 9); ctx.restore();
        if (i === act.length - 1) for (const [k, t] of ['pieno: traslazione', 'velato: rotazione'].entries()) tex(P, lx, by + 22 + 17 * k, `\\text{${t}}`, { size: 13, color: M.muted, halo: M.bg, align: 'left', alpha: g });
      }
    });
  },

  formulas(s, p) {
    const a = p.alpha * deg, h = p.L * Math.sin(a);
    const rows = BODIES.filter(b => on(p, b)).map(b => ({ tex: `${b.name === 'Blocco che scivola' ? '\\text{blocco}' : `\\text{${b.name.split(' ')[0].toLowerCase()}}`}:\\ a=\\dfrac{g\\sin\\alpha}{1+${b.kTeX}}=${uq('m/s²', acc(p, b))}\\quad t=${uq('s', tFinish(s, p, b))}` }));
    return [
      { h: 'Rotolamento senza strisciare' },
      { key: true, tex: `${C('vel', 'v')}=${C('vel', '\\omega')}R\\qquad I=${C('friction', 'k')}\\,mR^2` },
      { key: true, tex: `${C('acc', 'a')}=\\dfrac{${C('weight', 'g')}\\sin\\alpha}{1+${C('friction', 'k')}}` },
      { h: 'Energia' },
      { tex: `m g h=\\tfrac12 m v^2+\\tfrac12 I\\omega^2=\\tfrac12 m v^2\\,(1+k)` },
      { tex: `h=${uq('m', h)}` },
      // Senza abbastanza attrito striscerebbero: la simulazione suppone che ce ne sia.
      { tex: `\\text{non strisciano se }\\mu_s\\ge\\dfrac{k}{1+k}\\tan\\alpha\\text{: per l'anello }${tn(Math.tan(a) / 2, 2)}` },
      { h: 'In gara' },
      ...rows,
      { tex: `\\text{la massa e il raggio non contano: conta solo } k`, cls: 'warn' },
    ];
  },

  theory: `
<h2>Rotolamento sul piano inclinato</h2>
<p>Una sfera, un cilindro pieno e un anello, tutti con la stessa massa e lo stesso raggio, partono insieme da fermi lungo lo stesso piano inclinato e rotolano senza strisciare. Chi arriva prima?</p>

<h3>Rotolare costa energia</h3>
<p>Un corpo che rotola si muove in due modi insieme: il centro <b>trasla</b> e il corpo <b>ruota</b> attorno al centro. L'energia potenziale persa si divide tra i due moti:</p>
$$m g h = \\tfrac12 m v^2 + \\tfrac12 I \\omega^2$$
<p>Senza strisciamento il punto di contatto è fermo e $v = \\omega R$. Il <b>momento d'inerzia</b> si scrive $I = k\\,m R^2$, dove $k$ dipende solo dalla forma: $k = 2/5$ per la sfera piena, $1/2$ per il cilindro pieno, $1$ per l'anello, in cui tutta la massa sta lontano dall'asse.</p>
$$m g h = \\tfrac12 m v^2 (1 + k) \\qquad v = \\sqrt{\\frac{2 g h}{1 + k}}$$

<h3>L'accelerazione</h3>
$$a = \\frac{g \\sin\\alpha}{1 + k}$$
<p>Più grande è $k$, più energia finisce nella rotazione e meno nella traslazione: il corpo è più lento. La classifica è quindi sempre sfera, cilindro, anello, <b>qualunque</b> siano la massa, il raggio e l'inclinazione. Il blocco che scivola senza attrito ($k = 0$) batte tutti: non spende niente per ruotare.</p>
<div class="box">In fondo a ogni rampa le barre mostrano la divisione dell'energia: piena la parte di traslazione, velata quella di rotazione. Per l'anello metà e metà.</div>

<h3>Perché rotola?</h3>
<p>A far ruotare il corpo è l'<b>attrito statico</b> nel punto di contatto, l'unica forza con un momento rispetto al centro. È statico perché il punto di contatto non scivola: per questo non dissipa energia. Vale $f = \\dfrac{k}{1+k}\\,m g\\sin\\alpha$ e non può superare $\\mu_s m g\\cos\\alpha$: su un piano troppo ripido il corpo comincia a strisciare. Qui l'attrito è sempre sufficiente.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Prevedi l'ordine d'arrivo, poi avvia la gara. Guarda il punto di contatto: è fermo, mentre la cima va al doppio della velocità del centro.</li>
  <li>Cambia l'inclinazione: l'ordine cambia? E i rapporti tra i tempi?</li>
  <li>Aggiungi il blocco: di quanto arriva prima della sfera?</li>
  <li>Calcola il rapporto tra i tempi dell'anello e della sfera e confrontalo con $\\sqrt{2/1{,}4}$.</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un cilindro pieno rotola da un'altezza di 1,2 m. Con che velocità arriva in fondo?</summary>
<p>$v = \\sqrt{2 g h / 1{,}5} = \\sqrt{2 \\cdot 9{,}81 \\cdot 1{,}2 / 1{,}5} \\approx 3{,}96$ m/s.</p></details>
<details><summary>2. Su un piano inclinato di 30°, quanto vale l'accelerazione di una sfera piena?</summary>
<p>$a = 9{,}81 \\cdot 0{,}5 / 1{,}4 \\approx 3{,}50$ m/s².</p></details>
<details><summary>3. Che frazione dell'energia cinetica di un anello che rotola è rotazionale?</summary>
<p>Con $k = 1$: $\\tfrac12 I\\omega^2 = \\tfrac12 m v^2$, quindi metà.</p></details>
`,
};
