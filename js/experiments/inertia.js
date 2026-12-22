import { tn, clamp } from '../core/math.js';
import { tex, flatFill, shadedDisc } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, brace, symVal } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d, prism, cylinder, sphere } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';

const stage = new Stage();
const G = 9.81, H0 = 2.6, H = H0;                 // altezza dell'asse
const RW = 0.6, MW = 1, RH = 0.12;       // ruota: raggio, massa (disco sottile), raggio del mozzo su cui si avvolge la fune
const Y0 = 1.9;                          // quota iniziale della base del peso appeso
const deg = Math.PI / 180;
let V = null;

const Iof = p => 0.5 * MW * RW * RW + 4 * p.mm * p.r * p.r;
const accOf = p => p.mh * G / (p.mh + Iof(p) / (RH * RH));
const sizeH = p => 0.16 * Math.cbrt(p.mh / 0.3);
const tLand = p => Math.sqrt(2 * (Y0 - 0.02) / accOf(p));

// Yo-yo (ruota di Maxwell): la ruota stessa scende srotolando la fune fissata al soffitto; in fondo la fune passa
// dall'altra parte del mozzo e la ruota risale (urto ideale, nessuna perdita), girando sempre nello stesso verso.
const YC0 = 2.5, YTOP = 3.25, YCMIN = RW + 0.08, DYO = YC0 - YCMIN;
const isYo = p => p.scene === 'yoyo';
// Confronto: due ruote uguali con lo stesso peso appeso, A con le masse a distanza r e B a distanza r2.
const isPair = p => p.scene === 'pair', CX = 1.05;
const pB = p => ({ ...p, r: p.r2 }), sB = s => ({ y: s.y2, th: s.th2, w: s.w2, taut: s.taut2 });
const Myo = p => MW + 4 * p.mm;
const accYo = p => G / (1 + Iof(p) / (Myo(p) * RH * RH));
const tDown = p => Math.sqrt(2 * DYO / accYo(p));
function kinYo(p, t) {
  const a = accYo(p), td = tDown(p), V = a * td, n = Math.floor(t / td), u = t - n * td, down = n % 2 === 0;
  const d = down ? 0.5 * a * u * u : DYO - (V * u - 0.5 * a * u * u), v = down ? -a * u : V - a * u;
  const sPath = n * DYO + (down ? 0.5 * a * u * u : V * u - 0.5 * a * u * u);
  return { y: YC0 - d, v, th: -sPath / RH, w: -Math.abs(v) / RH, side: down ? -1 : 1, taut: true, down };
}

// Ruota con il peso: lo stato tiene y, th, w e taut. Finché il peso scende la ruota accelera; quando tocca terra
// la fune si allenta e la ruota gira a ω costante. Ad accelerazione costante il passo è esatto.
const Y1 = 0.02;
const tLeft = (s, p) => { const a = accOf(p), v = -s.w * RH; return (Math.sqrt(v * v + 2 * a * Math.max(0, s.y - Y1)) - v) / a; };
function stepWheel(s, dt, p) {
  let left = dt;
  if (s.taut) {
    const a = accOf(p), tl = tLeft(s, p), u = Math.min(left, tl), d = -s.w * RH * u + 0.5 * a * u * u;
    s.y -= d; s.th -= d / RH; s.w -= a / RH * u; left -= u;
    if (tl <= dt) { s.y = Y1; s.taut = false; }
  }
  if (!s.taut) s.th += s.w * left;
}
const notYo = (s, p) => !isYo(p);   // lo yo-yo a metà corsa riparte: la sua fune è già in parte srotolata

// Forze, verso di rotazione e vettori dello yo-yo: peso al centro, tensione sul lato della fune.
function drawYoForces(P, W, S, s, p, ui, k, sc, tilt) {
  const M = S.M, Mt = Myo(p), a = accYo(p), T = Mt * (G - a), Pw = Mt * G, x = k.side * RH;
  if (p.showForce && ui.sel !== 'yo') {
    const L = f => arrowPx(f, Pw, { min: 30, max: 90 }) / sc;
    W.arrow(P, [0, k.y, 0.1], [0, k.y - L(Pw), 0.1], { color: 'weight', key: 'P', width: 3, label: 'P' });
    W.arrow(P, [x, k.y, 0.1], [x, k.y + L(T), 0.1], { color: 'tension', key: 'T', width: 3, label: 'T' });
  }
  const gArc = S.grow('wArc', 0.7), aStart = k.th + Math.PI * 0.62;
  W.arcArrow(P, [0, k.y, 0.08], RW + 0.14, aStart, aStart - 0.82 * gArc, { axis: 'z', color: 'vel', width: 2.3, tip: 10.5, alpha: 0.85 });
  if (tilt > 0.02) {
    const wmax = a * tDown(p) / RH, Lw = arrowPx(k.w, wmax, { min: 24, max: 110 }) / sc * tilt;
    if (Math.abs(k.w) > 1e-6) {
      W.arrow(P, [0, k.y, -0.26], [0, k.y, -0.26 - Lw], { color: 'vel', key: 'wz', width: 3.2 });
      const [la, lb] = W.S(P, 0, k.y, -0.26 - Lw);
      tex(P, la + 18, lb - 12, '\\vec\\omega', { size: 17, color: M.vec.vel, halo: M.bg, alpha: tilt });
    }
    // Momento della tensione rispetto al centro: concorde con ω in discesa (accelera), opposto in salita (frena).
    const Lt = 70 / sc * tilt, z0 = k.side < 0 ? -0.26 : 0.14, z1 = z0 + k.side * Lt;
    W.arrow(P, [0.12, k.y + 0.12, z0], [0.12, k.y + 0.12, z1], { color: 'tension', key: 'tz', width: 2.4, dash: [5, 4] });
    const [la, lb] = W.S(P, 0.12, k.y + 0.12, z1);
    tex(P, la + 16, lb, '\\vec\\tau', { size: 17, color: M.vec.tension, halo: M.bg, alpha: tilt });
  }
}

export default {
  id: 'inertia',
  title: 'Momento d\'inerzia',
  subtitle: 'Stessa spinta, masse vicine o lontane dall\'asse',

  params: [
    { key: 'scene', type: 'select', label: 'Situazione', value: 'pair', refit: true,
      options: [{ value: 'pair', label: 'Due ruote, stessa spinta' }, { value: 'wheel', label: 'Ruota con un peso appeso' }, { value: 'yoyo', label: 'Yo-yo (ruota di Maxwell)' }] },
    { key: 'mh', showIf: p => !isYo(p), label: 'Massa appesa m', unit: 'kg', min: 0.01, max: 20, step: 0.05, value: 0.3, tune: notYo },
    { key: 'mm', label: 'Masse sui raggi (ognuna)', unit: 'kg', min: 0, max: 10, step: 0.05, value: 0.5, tune: notYo },
    { key: 'r', label: 'Distanza delle masse dall\'asse r', unit: 'm', min: 0.1, max: 0.55, step: 0.01, value: 0.5, tune: notYo },
    { key: 'r2', showIf: isPair, label: 'Distanza delle masse sulla ruota B  r₂', short: 'r₂', unit: 'm', min: 0.1, max: 0.55, step: 0.01, value: 0.15, tune: true },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: ω e τ come vettori', value: false, live: true },
    { key: 'showForce', type: 'toggle', label: 'Forze e momento', value: true, live: true },
  ],

  presets: [
    { label: 'Masse lontane e vicine', values: { scene: 'pair', mh: 0.3, mm: 0.5, r: 0.5, r2: 0.15 } },
    { label: 'Metà distanza', values: { scene: 'pair', mh: 0.3, mm: 1.5, r: 0.5, r2: 0.25 } },
    { label: 'Masse leggere', values: { scene: 'pair', mh: 0.3, mm: 0.05, r: 0.5, r2: 0.15 } },
    { label: 'Masse lontane dall\'asse', values: { scene: 'wheel', mh: 0.3, mm: 0.5, r: 0.5 } },
    { label: 'Masse vicine all\'asse', values: { scene: 'wheel', mh: 0.3, mm: 0.5, r: 0.12 } },
    { label: 'Ruota scarica', values: { scene: 'wheel', mh: 0.3, mm: 0, r: 0.3 } },
    { label: 'Peso pesante', values: { scene: 'wheel', mh: 1.5, mm: 0.5, r: 0.45 } },
    { label: 'Yo-yo (disco senza masse)', values: { scene: 'yoyo', mm: 0, r: 0.3 } },
    { label: 'Yo-yo con masse lontane', values: { scene: 'yoyo', mm: 0.5, r: 0.5 } },
    { label: 'Yo-yo con masse vicine', values: { scene: 'yoyo', mm: 0.5, r: 0.12 } },
  ],

  view(p) { return isPair(p) ? { xmin: -2.7, xmax: 3.3, ymin: -1.05, ymax: 3.85 } : { xmin: -2.4, xmax: 2.4, ymin: -0.4, ymax: 3.5 }; },

  dragTune: true,   // le masse si trascinano lungo i raggi anche mentre la ruota gira
  init(p) {
    const s = { t: 0, y: Y0, th: 0, w: 0, taut: true, y2: Y0, th2: 0, w2: 0, taut2: true, f1: null, f2: null };
    s.tEnd = isYo(p) ? 6 * tDown(p) : isPair(p) ? Math.max(tLand(p), tLand(pB(p))) + 1.5 : tLand(p) + 3;
    return s;
  },
  step(s, dt, p) {
    if (!isYo(p)) stepWheel(s, dt, p);
    if (isPair(p)) { const b = sB(s); stepWheel(b, dt, pB(p)); s.y2 = b.y; s.th2 = b.th; s.w2 = b.w; s.taut2 = b.taut; }
    s.t += dt;
    if (!s.taut) s.f1 ??= s.t;
    if (!s.taut2) s.f2 ??= s.t;
  },
  // In corsa, spostando o cambiando le masse sui raggi si conserva il momento angolare (con il peso, se la fune è tesa).
  retune(s, p, old) {
    if (isYo(p)) return;
    const J = q => Iof(q) + (s.taut ? p.mh * RH * RH : 0);
    s.w *= J(old) / J(p);
    if (isPair(p)) {
      const JB = q => Iof(pB(q)) + (s.taut2 ? p.mh * RH * RH : 0);
      s.w2 *= JB(old) / JB(p);
      s.tEnd = s.t + Math.max(s.taut ? tLeft(s, p) : 0, s.taut2 ? tLeft(sB(s), pB(p)) : 0) + 1.5;
      return;
    }
    s.tEnd = s.taut ? s.t + tLeft(s, p) + 3 : Math.max(s.tEnd, s.t + 3);
  },
  done: s => s.t >= s.tEnd,
  // Rallentamento dolce automatico quando la caduta del peso è rapida (~7 s reali).
  timeScale: s => clamp((s?.tEnd ?? 7) / 7, 0.35, 1),

  sample(s, p) {
    if (isYo(p)) {
      const k = kinYo(p, s.t);
      return { t: s.t, w: -k.w, th: -k.th / (2 * Math.PI), y: k.y, T: Myo(p) * (G - accYo(p)) };
    }
    if (isPair(p)) return { t: s.t, w: -s.w, w2: -s.w2, th: -s.th / (2 * Math.PI), th2: -s.th2 / (2 * Math.PI), y: s.y, y2: s.y2 };
    const k = s, a = k.taut ? accOf(p) : 0;
    return { t: s.t, w: -k.w, th: -k.th / (2 * Math.PI), y: k.y, T: k.taut ? p.mh * (G - a) : 0 };
  },

  graphs(s, p) {
    if (isPair(p)) return [
      { title: 'Velocità angolare: A e B', series: [{ key: 'w', label: 'ω_A (rad/s)', color: 'vel' }, { key: 'w2', label: 'ω_B (rad/s)', color: 'weight' }] },
      { title: 'Giri compiuti: A e B', series: [{ key: 'th', label: 'giri A', color: 'vel' }, { key: 'th2', label: 'giri B', color: 'weight' }] },
      { title: 'Quota dei pesi', series: [{ key: 'y', label: 'y_A (m)', color: 'vel' }, { key: 'y2', label: 'y_B (m)', color: 'weight' }] },
    ];
    return [
      { title: 'Velocità angolare', series: [{ key: 'w', label: 'ω (rad/s)', color: 'vel' }] },
      { title: 'Giri compiuti', series: [{ key: 'th', label: 'giri', color: 'vel' }] },
      { title: 'Quota del peso (o del centro dello yo-yo)', series: [{ key: 'y', label: 'y (m)', color: 'weight' }] },
      { title: 'Tensione della fune', series: [{ key: 'T', label: 'T (N)', color: 'tension' }] },
    ];
  },

  // Le masse sui raggi si trascinano lungo il raggio (cambia r).
  handles(s, p) {
    if (!V || p.mm <= 0) return [];
    if (isPair(p)) return [['r', p.r, s.th, -CX], ['r2', p.r2, s.th2, CX]].map(([id, r, th, cx]) => {
      const [x, y] = V.p(cx + r * Math.cos(th + Math.PI / 4), H + r * Math.sin(th + Math.PI / 4), 0.06);
      return { id, x, y };
    });
    const k = isYo(p) ? kinYo(p, s.t) : s, th = k.th + Math.PI / 4, yc = isYo(p) ? k.y : H;
    const [x, y] = V.p(p.r * Math.cos(th), yc + p.r * Math.sin(th), 0.06);
    return [{ id: 'r', x, y }];
  },
  drag(id, sx, sy, p) {
    // Dal punto sullo schermo al piano della ruota, anche a camera girata.
    const [wx, wy] = V ? V.unproject(sx, sy, 0.06) : [sx, sy];
    if (isPair(p)) { p[id] = clamp(Math.round(Math.hypot(wx - (id === 'r2' ? CX : -CX), wy - H) * 100) / 100, 0.1, 0.55); return; }
    if (id === 'r') p.r = clamp(Math.round(Math.hypot(wx, wy - (isYo(p) ? YC0 : H)) * 100) / 100, 0.1, 0.55);
  },

  // Il peso appeso per il diagramma di corpo libero: peso e tensione (minore del peso finché la ruota accelera).
  bodies(s, p, { scale }) {
    if (!V) return [];
    if (isYo(p)) {   // lo yo-yo intero: peso al centro, tensione sul mozzo (minore del peso)
      const k = kinYo(p, s.t), a = accYo(p), M = Myo(p), T = M * (G - a), [X, Y] = V.p(0, k.y, 0);
      return [{ key: 'yo', title: '\\text{lo yo-yo}', x: X, y: Y, wx: 0, wy: k.y, z: 0, proj: (x, y, z) => V.p(x, y, z),
        rPx: RW * scale, m: M, color: 'blue', noResize: true, a: [0, -a], v: [0, k.v],
        forces: [{ name: 'P', fx: 0, fy: -M * G, color: 'weight' }, { name: 'T', fx: 0, fy: T, color: 'tension' }],
        note: '\\text{l\'accelerazione è sempre verso il basso, anche mentre risale}' }];
    }
    if (isPair(p)) return [this.weight(s, p, scale, -CX, 'A'), this.weight(sB(s), pB(p), scale, CX, 'B')];
    return [this.weight(s, p, scale, 0, '')];
  },
  weight(k, p, scale, cx, id) {
    const a = k.taut ? accOf(p) : 0, T = k.taut ? p.mh * (G - a) : 0, hs = sizeH(p), cy = k.y + hs / 2, s = k;
    const [X, Y] = V.p(cx + RH, cy, 0.04), v = k.taut ? s.w * RH : 0;
    const forces = [{ name: 'P', fx: 0, fy: -p.mh * G, color: 'weight' }];
    if (T > 0) forces.push({ name: 'T', fx: 0, fy: T, color: 'tension' });
    else forces.push({ name: 'N', fx: 0, fy: p.mh * G, color: 'normal' });
    return { key: 'mh' + id, title: `\\text{il peso appeso${id && ' ad ' + id}}`, x: X, y: Y, wx: cx + RH, wy: cy, z: 0.04, proj: (x, y, z) => V.p(x, y, z),
      rPx: hs * scale * 0.75, m: p.mh, forces, a: [0, -a], v: [0, v], color: 'weight', noResize: true };
  },

  mount() { stage.reset(); },
  drawBackground: background3d('inertia'),
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('inertia', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, sc = P.cam.scale, ctx = P.ctx;
    const W = camera3d(S, 'inertia', p.show3d, 18 * deg, -38 * deg, { up: 'y' }), tilt = W.tilt();
    space3d(P, W, { origin: [-2, 0, 0], up: 'y', step: 1 });   // griglia a perdita d'occhio, fissa nel mondo
    if (!ui.snapshot) V = W;
    if (W.tilt() < 0.05) P.ground(0);   // in 3D il suolo è un piano perpendicolare: la linea piatta taglierebbe la scena
    if (isPair(p)) {
      this.wheel(P, W, S, s, p, ui, -CX, 'A', M.body.blue); this.wheel(P, W, S, sB(s), pB(p), ui, CX, 'B', M.body.red);
      this.compare(P, W, S, s, p, tilt);
    } else this.wheel(P, W, S, s, p, ui, 0, '', M.body.blue);

    if (s.t === 0) for (const h of this.handles(s, p)) P.handle(h.x, h.y, ui.active === h.id);
    axes3d(P, W, { origin: [-2, 0, 0], lx: 4.2, ly: 3.4, lz: 2 });
  },

  // Una ruota con il suo peso (o lo yo-yo), con il centro a x = cx; id distingue le frecce di A e B, col è il colore delle masse.
  wheel(P, W, S, s, p, ui, cx, id, col) {
    const M = S.M, sc = P.cam.scale, ctx = P.ctx, tilt = W.tilt(), flat = tilt < 0.05;
    const yo = isYo(p), k = yo ? kinYo(p, s.t) : s, th = k.th, H = yo ? k.y : H0;
    if (yo) {
      // Soffitto: una sbarra da cui pende la fune; la fune scende tangente al mozzo, dal lato in cui è avvolta.
      prism(P, W, [[-0.7, YTOP], [0.7, YTOP], [0.7, YTOP + 0.08], [-0.7, YTOP + 0.08]], -0.2, 0.2, { fill: M.solid, stroke: M.solidEdge, alpha: 0.95 });
      W.line(P, [[k.side * RH, YTOP, 0.04], [k.side * RH, H, 0.04]], { color: 'text', width: 1.6, alpha: 0.9 });
    } else {
      // Supporto: colonna dietro la ruota.
      prism(P, W, [[cx - 0.08, 0], [cx + 0.08, 0], [cx + 0.08, H], [cx - 0.08, H]], -0.32, -0.16, { fill: M.solid, stroke: M.solidEdge, alpha: 0.95 });
      W.line(P, [[cx, H, -0.24], [cx, H, 0.12]], { color: 'text', width: 2.5 });
    }

    // Ruota: disco sottile velato, raggi e masse che girano con lei; mozzo su cui si avvolge la fune.
    cylinder(P, W, [cx, H, 0], RW, 0.05, { color: M.muted, edge: M.text, alpha: flat ? 0.12 : 0.35, spin: th, mark: false });
    for (let i = 0; i < 4; i++) {
      const a = th + Math.PI / 4 + i * Math.PI / 2;
      W.line(P, [[cx, H, 0.03], [cx + RW * Math.cos(a), H + RW * Math.sin(a), 0.03]], { color: 'text', width: 1.4, alpha: 0.7 });
    }
    cylinder(P, W, [cx, H, 0.04], RH, 0.08, { color: M.solid, edge: M.text, alpha: 0.95, spin: th });
    // La circonferenza percorsa dalle masse: è la loro distanza dall'asse che conta, al quadrato.
    if (flat && p.mm > 0) { const [x, y] = P.S(cx, H); ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(x, y, p.r * sc, 0, 7); ctx.stroke(); ctx.restore(); }
    if (p.mm > 0) for (let i = 0; i < 4; i++) {
      const a = th + Math.PI / 4 + i * Math.PI / 2, rr = 0.07 * Math.cbrt(p.mm / 0.5);
      if (flat) { const [x, y] = P.S(cx + p.r * Math.cos(a), H + p.r * Math.sin(a)); shadedDisc(ctx, x, y, rr * sc, col, M.dark); ctx.globalAlpha = 1; }
      else sphere(P, W, [cx + p.r * Math.cos(a), H + p.r * Math.sin(a), 0.06], rr, { color: col, alpha: 1, spin: th });
    }

    if (yo) { drawYoForces(P, W, S, s, p, ui, k, sc, tilt); return; }
    // Fune e peso appeso.
    const hs = sizeH(p), yTop = k.y + hs;
    W.line(P, [[cx + RH, H, 0.04], [cx + RH, yTop, 0.04]], { color: 'text', width: 1.4, alpha: k.taut ? 0.9 : 0.4, dash: k.taut ? null : [3, 4] });
    prism(P, W, [[cx + RH - hs / 2, k.y], [cx + RH + hs / 2, k.y], [cx + RH + hs / 2, yTop], [cx + RH - hs / 2, yTop]], 0.04 - hs / 2, 0.04 + hs / 2,
      { fill: id ? M.solid : flat ? flatFill(M.body.red, M.dark) : M.body.red, stroke: id ? M.text : M.body.red, alpha: 1 });

    // Forze: peso e tensione sul blocco, tensione sul mozzo; braccio r_h e verso di rotazione.
    const a = k.taut ? accOf(p) : 0, T = k.taut ? p.mh * (G - a) : 0, Pw = p.mh * G;
    if (p.showForce && ui.sel !== 'mh' + id) {   // con il peso selezionato parla il diagramma di corpo libero
      const ref = Math.max(Pw, 1), L = f => arrowPx(f, ref, id ? { min: 24, max: 56 } : { min: 30, max: 90 }) / sc;
      W.arrow(P, [cx + RH, k.y, 0.04], [cx + RH, k.y - L(Pw), 0.04], { color: 'weight', key: 'P' + id, width: 3, label: 'P' });
      if (T > 0) {
        W.arrow(P, [cx + RH, yTop, 0.04], [cx + RH, yTop + L(T), 0.04], { color: 'tension', key: 'T' + id, width: 3, label: 'T' });
        if (!id) W.arrow(P, [cx + RH, H, 0.04], [cx + RH, H - L(T), 0.04], { color: 'tension', key: 'Th' + id, width: 3 });
        if (tilt < 0.1 && !id) brace(P, [cx, H], [cx + RH, H], symVal(P, 'r_h', uq('m', RH)), { side: 1, gap: 4, size: 13, grow: S.grow('rh', 0.6), color: M.text, alpha: 0.8 });
      }
    }

    // Verso di rotazione della ruota (arco curvo 3D attorno al bordo esterno, concorde con ω).
    if (Math.abs(k.w) > 1e-4 || T > 0) {
      const sg = Math.sign(k.w || -1), gArc = S.grow('wArc' + id, 0.7);
      // L'arco è tanto più lungo quanto più la ruota va veloce.
      const aStart = th + Math.PI * 0.62, span = id ? 0.3 + 1.7 * Math.min(1, Math.abs(k.w) / 14) : 0.82;
      W.arcArrow(P, [cx, H, 0.08], RW + 0.14, aStart, aStart + sg * span * gArc, {
        axis: 'z', color: id === 'B' ? 'weight' : 'vel', width: 2.3, tip: 10.5, alpha: 0.85,
      });
    }

    // Vista 3D: velocità angolare e momento come vettori lungo l'asse (regola della mano destra: orario = verso −z).
    if (tilt > 0.02) {
      const wmax = Math.max(accOf(p) / RH * tLand(p), Math.abs(k.w), 1e-6), Lw = arrowPx(k.w, wmax, { min: 24, max: 110 }) / sc * tilt;
      if (Math.abs(k.w) > 1e-6) {
        const z0 = k.w < 0 ? -0.26 : 0.14, z1 = z0 + Math.sign(k.w) * Lw;
        W.arrow(P, [cx, H, z0], [cx, H, z1], { color: 'vel', key: 'wz' + id, width: 3.2 });
        const [la, lb] = W.S(P, cx, H, z1);
        tex(P, la + (k.w < 0 ? 18 : -20), lb - 12, '\\vec\\omega', { size: 17, color: M.vec.vel, halo: M.bg, alpha: tilt });
      }
      if (T > 0) {
        const Lt = 70 / sc * tilt;
        W.arrow(P, [cx + 0.12, H + 0.12, 0.14], [cx + 0.12, H + 0.12, 0.14 - Lt], { color: 'tension', key: 'tz' + id, width: 2.4, dash: [5, 4] });
        const [la, lb] = W.S(P, cx + 0.12, H + 0.12, 0.14 - Lt);
        tex(P, la + 16, lb, '\\vec\\tau', { size: 17, color: M.vec.tension, halo: M.bg, alpha: tilt });
      }
    }
  },

  // Confronto: di quanto sono scesi i due pesi, I e ω di ogni ruota, e chi è arrivato prima.
  compare(P, W, S, s, p, tilt) {
    const M = S.M, g = S.grow('cmp', 0.7), al = g * (1 - tilt), hs = sizeH(p);
    for (const [id, cx, k, q, col, f] of [['A', -CX, s, p, 'vel', s.f1], ['B', CX, sB(s), pB(p), 'weight', s.f2]]) {
      const [x, y] = W.S(P, cx, H + RW + 0.5, 0), c = M.vec[col];
      tex(P, x, y, `${id}:\\ I=${uq('kg·m²', Iof(q), 2)}`, { size: 17, color: c, halo: M.bg, alpha: g });
      const [x2, y2] = W.S(P, cx + 0.3, 0.2, 0);
      tex(P, x, y + 24, `\\omega=${uq('rad/s', Math.abs(k.w), 1)}`, { size: 17, color: c, halo: M.bg, alpha: g });
      if (f != null) tex(P, x2, y2, `\\text{a terra: }${uq('s', f)}`, { size: 15, color: c, halo: M.bg, align: 'left', alpha: g });
      if (al <= 0.02) continue;
      // Riga di partenza e strada percorsa dal peso.
      const xr = cx + RH + hs / 2 + 0.16;
      P.line([[cx - 0.12, Y0], [xr + 0.1, Y0]], { color: 'muted', width: 1.2, dash: [4, 5], alpha: 0.7 * al });
      if (Y0 - k.y > 0.02) P.line([[xr, Y0], [xr, k.y]], { color: c, width: 3.5, alpha: 0.85 * al });
    }
  },

  regime(s, p) {
    if (!isPair(p)) return null;
    const a = Iof(p), b = Iof(pB(p)), k = Math.max(a, b) / Math.min(a, b);
    return { key: 'pair' + (a > b), color: a > b ? 'weight' : 'vel', title: Math.abs(a - b) < 1e-6 ? '\\text{Ruote identiche}' : `\\text{${a > b ? 'B' : 'A'} parte più in fretta}`,
      why: `\\text{stesso peso, stesse masse: }\\dfrac{I_{${a > b ? 'A' : 'B'}}}{I_{${a > b ? 'B' : 'A'}}}=${tn(k, 1)}` };
  },

  formulas(s, p) {
    if (isPair(p)) {
      const q = pB(p), IA = Iof(p), IB = Iof(q), aA = accOf(p) / RH, aB = accOf(q) / RH;
      return [
        { h: 'Momento d\'inerzia' },
        { key: true, tex: `I_A=I_{\\text{ruota}}+4\\,m_r r^2=${uq('kg·m²', IA, 3)}` },
        { key: true, tex: `I_B=I_{\\text{ruota}}+4\\,m_r r_2^2=${uq('kg·m²', IB, 3)}` },
        { h: 'Secondo principio per le rotazioni' },
        { key: true, tex: `${C('tension', '\\tau')}=I\\,\\alpha\\qquad \\alpha=\\dfrac{m g\\,r_h}{I+m r_h^2}` },
        { key: true, tex: `${C('vel', '\\alpha_A')}=${uq('rad/s²', aA, 2)}\\qquad ${C('weight', '\\alpha_B')}=${uq('rad/s²', aB, 2)}` },
        { h: 'Istante attuale' },
        { tex: `t=${uq('s', s.t)}\\qquad ${C('vel', '\\omega_A')}=${uq('rad/s', Math.abs(s.w), 2)}\\qquad ${C('weight', '\\omega_B')}=${uq('rad/s', Math.abs(s.w2), 2)}` },
        { tex: `\\text{giri: }${C('vel', 'A')}\\ ${tn(-s.th / (2 * Math.PI), 1)}\\qquad ${C('weight', 'B')}\\ ${tn(-s.th2 / (2 * Math.PI), 1)}` },
      ];
    }
    if (isYo(p)) {
      const I = Iof(p), Mt = Myo(p), a = accYo(p), T = Mt * (G - a), k = kinYo(p, s.t), vb = a * tDown(p);
      return [
        { h: 'Yo-yo: momento d\'inerzia' },
        { tex: `M=${uq('kg', Mt, 2)}\\qquad I=\\tfrac12 M_{\\text{ruota}}R^2+4\\,${C('vel', 'm_r')}r^2=${uq('kg·m²', I, 3)}` },
        { h: 'Traslazione e rotazione insieme' },
        { key: true, tex: `M g-${C('tension', 'T')}=M ${C('weight', 'a')}\\qquad ${C('tension', 'T')}\\,r_h=I\\,\\dfrac{${C('weight', 'a')}}{r_h}` },
        { key: true, tex: `${C('weight', 'a')}=\\dfrac{g}{1+I/(M r_h^2)}=${uq('m/s²', a, 3)}\\qquad ${C('tension', 'T')}=${uq('N', T, 2)}` },
        { h: 'Energia in fondo alla discesa' },
        { tex: `M g h=\\tfrac12 M v^2+\\tfrac12 I\\omega^2\\qquad h=${uq('m', DYO, 2)}` },
        { tex: `v=\\sqrt{2 a h}=${uq('m/s', vb, 2)}\\qquad \\omega=\\dfrac{v}{r_h}=${uq('rad/s', vb / RH, 1)}` },
        { h: k.down ? 'Scende' : 'Risale' },
        { tex: `t=${uq('s', s.t)}\\qquad v=${uq('m/s', Math.abs(k.v), 2)}\\qquad \\omega=${uq('rad/s', Math.abs(k.w), 1)}` },
        !k.down && { tex: `\\text{la fune è passata dall'altra parte: } ${C('tension', '\\tau')} \\text{ ora frena la rotazione}`, cls: 'warn' },
      ].filter(Boolean);
    }
    const I = Iof(p), a = accOf(p), al = a / RH, k = s, T = p.mh * (G - a);
    const Iw = 0.5 * MW * RW * RW;
    return [
      { h: 'Momento d\'inerzia' },
      { key: true, tex: `I=I_{\\text{ruota}}+4\\,${C('vel', 'm_r')}r^2=${tn(Iw, 3)}+4\\cdot${tn(p.mm, 2)}\\cdot${tn(p.r, 2)}^2=${uq('kg·m²', I, 3)}` },
      { h: 'Secondo principio per le rotazioni' },
      { key: true, tex: `${C('tension', '\\tau')}=I${C('vel', '\\alpha')}\\qquad ${C('tension', 'T')}\\,r_h=I\\,\\dfrac{${C('weight', 'a')}}{r_h}` },
      { tex: `m g-${C('tension', 'T')}=m a\\ \\Rightarrow\\ a=\\dfrac{m g}{m+I/r_h^2}=${uq('m/s²', a, 3)}` },
      { tex: `\\alpha=\\dfrac{a}{r_h}=${uq('rad/s²', al, 2)}\\qquad ${C('tension', 'T')}=${uq('N', T, 2)}` },
      { h: k.taut ? 'Istante attuale' : 'Il peso ha toccato terra' },
      { tex: `t=${uq('s', s.t)}\\qquad \\omega=${uq('rad/s', Math.abs(k.w), 2)}\\qquad ${tn(-k.th / (2 * Math.PI), 2)}\\ \\text{giri}` },
      !k.taut && { tex: `\\text{fune lenta: niente momento, } \\omega \\text{ resta costante}`, cls: 'warn' },
    ].filter(Boolean);
  },

  theory: `
<h2>Momento d'inerzia</h2>
<p>Una fune avvolta sul mozzo di una ruota regge un peso. Lasciato libero, il peso scende e la ruota comincia a girare sempre più veloce. Quanto in fretta? Dipende da come è distribuita la massa della ruota.</p>

<h3>Il secondo principio per le rotazioni</h3>
<p>Per un corpo che ruota attorno a un asse fisso vale l'analogo di $F = m a$:</p>
$$\\tau = I\\,\\alpha$$
<p>Il momento $\\tau$ prende il posto della forza, l'accelerazione angolare $\\alpha$ quello dell'accelerazione e il <b>momento d'inerzia</b> $I$ quello della massa: misura quanto il corpo «resiste» a cambiare la sua rotazione.</p>

<h3>Che cos'è $I$</h3>
$$I = \\sum m_i\\, r_i^2$$
<p>Ogni pezzetto di massa conta per il <b>quadrato</b> della sua distanza dall'asse. Avvicinando le masse sui raggi all'asse, $I$ diminuisce molto e la ruota accelera più in fretta, anche se la massa totale è la stessa.</p>

<h3>Il conto completo</h3>
<p>Sul peso: $m g - T = m a$. Sulla ruota: $T r_h = I \\alpha$. Senza strisciamento della fune $a = \\alpha\\, r_h$. Mettendo insieme:</p>
$$a = \\frac{m g}{m + I / r_h^2}$$
<p>La tensione è sempre minore del peso: se fosse uguale, il peso non accelererebbe.</p>

<h3>Il momento e la velocità angolare sono vettori</h3>
<p>Accendi «Vista 3D». La velocità angolare $\\vec\\omega$ e il momento $\\vec\\tau$ stanno sull'asse di rotazione, con il verso dato dalla regola della mano destra. Il momento della tensione è concorde con $\\vec\\omega$: per questo la fa crescere. Quando il peso tocca terra la fune si allenta, $\\vec\\tau$ sparisce e $\\vec\\omega$ resta costante.</p>

<h3>Lo yo-yo (ruota di Maxwell)</h3>
<p>Ora la ruota non è imperniata: è lei a scendere, srotolando la fune fissata al soffitto. Le equazioni sono due, una per la traslazione e una per la rotazione attorno al centro:</p>
$$M g - T = M a \\qquad T\\, r_h = I\\,\\frac{a}{r_h}$$
$$a = \\frac{g}{1 + I/(M r_h^2)}$$
<p>Il mozzo è sottile, quindi $I/(M r_h^2)$ è grande e lo yo-yo scende piano: quasi tutta l'energia potenziale diventa energia di <b>rotazione</b>. Per un disco pieno con la fune avvolta sul bordo ($r_h = R$) si ottiene $a = \\tfrac23 g$.</p>
<p>In fondo la fune passa dall'altro lato del mozzo: la ruota continua a girare nello stesso verso e si riarrotola, risalendo. Durante la salita il momento della tensione è opposto a $\\vec\\omega$ e la frena; l'accelerazione del centro resta $a$, verso il basso.</p>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Con «Due ruote, stessa spinta» prevedi quale peso arriva prima a terra, poi avvia. Trascina le masse sui raggi: quando arrivano insieme?</li>
  <li>Dimezza $r$: di quanto cambia la parte di $I$ dovuta alle masse?</li>
  <li>Con la ruota scarica, perché il peso non cade comunque in caduta libera?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Quattro masse da 0,5 kg a 0,4 m dall'asse: quanto vale il loro momento d'inerzia? E se le porti a 0,2 m?</summary>
<p>$4 \\cdot 0{,}5 \\cdot 0{,}16 = 0{,}32$ kg·m²; a 0,2 m diventa $0{,}08$ kg·m², un quarto.</p></details>
<details><summary>2. Una ruota con $I = 0{,}2$ kg·m² riceve un momento di 0,5 N·m. Quanto vale $\\alpha$? Dopo 4 s, che $\\omega$ ha?</summary>
<p>$\\alpha = 2{,}5$ rad/s²; $\\omega = 10$ rad/s.</p></details>
<details><summary>3. Uno yo-yo è un disco pieno di massa 0,2 kg e raggio 3 cm; la fune è avvolta su un mozzo di raggio 1 cm. Quanto valgono l'accelerazione e la tensione?</summary>
<p>$I/(M r_h^2) = \\tfrac12 (R/r_h)^2 = 4{,}5$, quindi $a = g/5{,}5 \\approx 1{,}78$ m/s² e $T = M(g-a) \\approx 1{,}61$ N.</p></details>
<details><summary>4. Lo stesso yo-yo scende di 80 cm partendo da fermo. Con che velocità arriva in fondo? Quanti giri al secondo fa?</summary>
<p>$v = \\sqrt{2 a h} = \\sqrt{2 \\cdot 1{,}78 \\cdot 0{,}8} \\approx 1{,}69$ m/s; $\\omega = v/r_h \\approx 169$ rad/s, circa 27 giri/s.</p></details>
`,
};
