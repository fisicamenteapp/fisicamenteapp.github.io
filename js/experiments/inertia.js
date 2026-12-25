import { tn, clamp } from '../core/math.js';
import { tex, texBox, flatFill, shadedDisc, palette } from '../core/manim.js';
import { uq } from '../core/units.js';
import { Stage, C, arrowPx, brace, symVal, rate01 } from '../core/annot.js';
import { forceScale, scaleBar } from '../core/forces.js';
import { camera3d, background3d, orbit3d, axes3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';

const stage = new Stage(), back = background3d('inertia', { default3d: true, labels: false });
const G = 9.81, H0 = 2.6, H = H0;                 // altezza dell'asse
const RW = 0.6, MW = 1, RH = 0.12;       // ruota: raggio, massa (disco sottile), raggio del mozzo su cui si avvolge la fune
const Y0 = 1.9;                          // quota iniziale della base del peso appeso
const deg = Math.PI / 180, PI = Math.PI;
let view3 = null, ink = null;            // camera 3D e palette dell'ultima scena, per toccare e trascinare
const narrow = () => typeof innerWidth === 'number' && innerWidth <= 680;   // formule sopra la scena, non di fianco
const tiny = () => narrow() && document.body.classList.contains('insp-open');   // foglio dei parametri aperto su schermo stretto: restano solo gli oggetti e le barre
const lessonOn = () => ['guided', 'lesson', 'deriving', 'clean-capture'].some(c => document.body.classList.contains(c));

const Iof = p => 0.5 * MW * RW * RW + 4 * p.mm * p.r * p.r;
const accOf = p => p.mh * G / (p.mh + Iof(p) / (RH * RH));
const sizeH = p => 0.16 * Math.cbrt(p.mh / 0.3);
const tLand = p => Math.sqrt(2 * (Y0 - 0.02) / accOf(p));

// Yo-yo (ruota di Maxwell): la ruota stessa scende srotolando la fune fissata al soffitto; in fondo la fune passa
// dall'altra parte del mozzo e la ruota risale (urto ideale, nessuna perdita) girando nello stesso verso. In cima si ferma e
// riparte srotolandosi: da lì il verso è opposto.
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
  // La fune cambia lato solo in fondo; in cima la ruota si ferma e riparte srotolandosi, quindi nel verso opposto.
  const m = n % 4, side = m === 0 || m === 3 ? -1 : 1, path = m < 2 ? m * DYO + (down ? d : DYO - d) : (4 - m) * DYO - (down ? d : DYO - d);
  return { y: YC0 - d, v, th: -path / RH, w: -side * v / RH, side, taut: true, down, n };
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

// La fune dello yo-yo pende dritta dal soffitto: è il centro della ruota a stare di fianco, a un raggio del mozzo. In fondo passa dall'altra parte.
const at3 = (...q) => (view3 ? view3.p(...q) : [q[0], q[1]]);
function yoX(p, k) {
  const u = clamp((DYO - YC0 + k.y) / 0.07, 0, 1);
  return -k.side * RH * u * u * (3 - 2 * u);
}

/* ---------------- Frecce accese e spente ---------------- */

// All'inizio solo peso e tensione sul corpo che scende: la loro differenza decide il moto. Il resto si accende dai simboli.
const flip = new Set(), START = ['P', 'T', 'w', 'r'];
const lit = id => START.includes(id) !== flip.has(id);

/* ---------------- Modello pieno ---------------- */

// La fune sta nel piano z = 0, davanti a tutto: dietro vengono le masse, il disco e la colonna, tutti sullo stesso asse.
const BAND = 0.1, DW = 0.05, ROPE = 0.014;   // fasce da 10 cm sul disco: la distanza dall'asse si legge contandole
const massR = p => 0.07 * Math.cbrt(p.mm / 0.5);
function depths(p) {
  const tm = Math.max(0.05, massR(p) * 1.2), gap = Math.max(0.13, isYo(p) ? 0 : sizeH(p) / 2 + 0.03), front = -gap - Math.max(0.09, tm);
  return { tm, gap, front, disc: front - DW / 2, mass: front + tm / 2, face: front + tm, col: front - DW - 0.15 };
}
// La fune in tensione fa un giro sul tamburo e scende; l'ascissa si conta dal peso, così la treccia si muove con lui.
const ropeOf = (pts, end) => ({ pts, r: ROPE, from: end - pts.slice(1).reduce((L, q, i) => L + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0) });
const turn = (cx, cy, a0, a1, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + RH * Math.cos(a), cy + RH * Math.sin(a)]; });
const tautRope = (x, y) => ropeOf([...turn(x - RH, H0, 2 * PI, 0), [x, y]], 10);
// Peso a terra: la fune, tutta srotolata, si sfila dal tamburo e cade ripiegandosi accanto al peso (la lunghezza resta la stessa).
function slackRope(x, y, hs, tau) {
  const R = (hs / 2 + 0.05) / 2, top = Math.max(y + 0.015, H0 - R - G * tau * tau / 2), f = ROPE, xe = x + 2 * R, pts = [[x, y], [x, top]];
  for (let i = 1; i <= 12; i++) { const a = PI - PI * i / 12; pts.push([x + R + R * Math.cos(a), top + R * Math.sin(a)]); }
  pts.push([xe, 0.05]); for (let i = 1; i <= 6; i++) { const a = PI + PI / 2 * i / 6; pts.push([xe + 0.036 + 0.036 * Math.cos(a), 0.05 + 0.036 * Math.sin(a)]); }
  for (let k = 0, yy = f; k < 6; k++, yy += 2 * f) {
    const a = k % 2 ? xe + 0.5 : xe + 0.12, b = k % 2 ? xe + 0.12 : xe + 0.5; pts.push([a, yy], [b, yy], [b + (b > a ? f : -f), yy + f]);
  }
  let left = H0 - y; const out = [pts[0]];   // si taglia alla lunghezza vera
  for (let i = 1; i < pts.length && left > 0; i++) { const [a, b] = [out.at(-1), pts[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]), q = Math.min(1, left / (d || 1)); out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]); left -= d; }
  return ropeOf(out.reverse(), 10);
}
// Una ruota completa: disco a fasce, raggi, masse, tamburo con la fune avvolta, asse che sporge davanti, e il suo sostegno.
function solids(p, k, cx, id, tau, M) {
  const yo = isYo(p), H = yo ? k.y : H0, z = depths(p), th = k.th, col = id === 'B' ? 'red' : 'blue', at = zz => [cx, H, zz], hs = sizeH(p), end = 0.11;
  const cyls = [{ c: at(z.disc), r: RW, w: DW, spin: th, color: M.dark ? '#949db2' : '#eadfc8', bands: BAND }], bars = [], boxes = [], ropes = [];
  for (let i = 0; i < 4; i++) { const a = th + PI / 4 + i * PI / 2; bars.push({ a: at(z.front + 0.008), b: [cx + (RW - 0.03) * Math.cos(a), H + (RW - 0.03) * Math.sin(a), z.front + 0.008], r: 0.014, color: M.dark ? '#4a4f5c' : '#8d846f', cast: false }); }
  if (p.mm > 0) cyls.push({ c: at(z.mass), r: massR(p), w: z.tm, around: p.r, spin: th, color: col });
  // Tamburo: la fune avvolta si accorcia man mano che si srotola.
  const z0 = -z.gap + 0.005, left = Math.max(0, (yo ? DYO - (YC0 - k.y) : k.taut ? k.y - Y1 : 0) / (2 * PI * RH));
  cyls.push({ c: at((z0 + 0.03) / 2), r: RH - ROPE, w: 0.03 - z0, spin: th, color: 'wood' });
  for (let i = 0; i < Math.ceil(left) && i < 4; i++) cyls.push({ c: at(-0.03 * (i + 1)), r: RH + ROPE, w: Math.max(0.006, 0.005 * Math.round(5 * Math.min(1, left - i))), color: 'rope', cast: false });
  bars.push({ a: at(yo ? z.disc - 0.12 : z.col - 0.1), b: at(end), r: 0.032, color: 'steel', cast: false });
  if (yo) {
    boxes.push({ c: [0, YTOP + 0.05, z.front / 2], s: [1.5, 0.1, 0.55], color: 'solid' });
    ropes.push({ pts: [[0, YTOP], [0, H], ...(Math.abs(Math.abs(cx) - RH) < 1e-3 ? turn(cx, H, cx < 0 ? 0 : PI, cx < 0 ? -2 * PI : 3 * PI) : [])], r: ROPE });
  } else {
    boxes.push({ c: [cx, (H + 0.09) / 2, z.col], s: [0.17, H + 0.09, 0.13], color: 'solid' }, { c: [cx, 0.035, z.col], s: [0.78, 0.07, 0.5], color: 'solid', cast: false });
    boxes.push({ c: [cx + RH, k.y + hs / 2, 0], s: [hs, hs, hs], color: 'yellow' });
    ropes.push(k.taut ? tautRope(cx + RH, k.y + hs) : slackRope(cx + RH, k.y + hs, hs, tau));
  }
  return { cyls, bars, boxes, ropes };
}
const merge = (a, b) => Object.fromEntries(Object.keys(a).map(k => [k, [...a[k], ...b[k]]]));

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
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showVec', type: 'toggle', label: 'ω e τ come vettori', short: 'Vettori ω, τ', icon: 'axesProj', value: false, live: true, showIf: p => p.show3d },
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

  view(p) {
    const pair = isPair(p), y = { ymin: -0.2, ymax: isYo(p) ? 3.45 : 3.4 };
    if (narrow()) return { xmin: pair ? -2.1 : -1.6, xmax: pair ? 1.95 : 1.4, ...y, room: document.body.classList.contains('insp-open') ? null : { top: pair ? 235 : 185 } };
    if (pair && innerWidth < 1180) return { xmin: -3.6, xmax: 4.4, ymin: -0.2, ymax: 4.1 };   // iPad: le ruote stanno fra cursori e formule
    return pair ? { xmin: -2.35, xmax: 2.6, ...y } : { xmin: -2.1, xmax: 2, ...y };
  },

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

  // Le masse sui raggi si trascinano lungo il raggio (cambia r): si può prendere una qualunque delle quattro.
  handles(s, p) {
    if (p.mm <= 0) return [];
    return this.wheels(s, p).flatMap(({ k, q, cx, id }) => [0, 1, 2, 3].map(i => {
      const a = k.th + PI / 4 + i * PI / 2, [x, y] = at3(cx + q.r * Math.cos(a), (isYo(p) ? k.y : H0) + q.r * Math.sin(a), depths(p).face);
      return { id: id === 'B' ? 'r2' : 'r', x, y };
    }));
  },
  drag(id, sx, sy, p) {
    // Dal punto sullo schermo al piano delle masse, anche a camera girata.
    const [wx, wy] = view3 ? view3.unproject(sx, sy, depths(p).face) : [sx, sy], cx = isPair(p) ? (id === 'r2' ? CX : -CX) : isYo(p) ? RH : 0;
    p[id] = clamp(Math.round(Math.hypot(wx - cx, wy - (isYo(p) ? YC0 : H0)) * 100) / 100, 0.1, 0.55);
  },
  // Le ruote della scena: stato, parametri, centro, nome, istante in cui il peso ha toccato terra.
  wheels(s, p) {
    if (isPair(p)) return [{ k: s, q: p, cx: -CX, id: 'A', f: s.f1 }, { k: sB(s), q: pB(p), cx: CX, id: 'B', f: s.f2 }];
    const k = isYo(p) ? kinYo(p, s.t) : s;
    return [{ k, q: p, cx: isYo(p) ? yoX(p, k) : 0, id: '', f: s.f1 }];
  },

  // Corpi da toccare: accanto compaiono solo i simboli, che accendono e spengono le frecce.
  bodies(s, p, { scale }) {
    const out = [], o = { noResize: true }, pos = (...q) => { const [x, y] = at3(...q); return { x, y }; };
    const pick = (id, tex, c) => ({ id, tex, color: ink?.vec[c], on: lit(id), run: () => { flip.has(id) ? flip.delete(id) : flip.add(id); } });
    for (const { k, q, cx, id } of this.wheels(s, p)) {
      const z = depths(p), sd = id === 'A' ? -1 : 1, wcol = id === 'B' ? 'weight' : 'vel';
      if (isYo(p)) {   // lo yo-yo intero: peso al centro, tensione sul mozzo (minore del peso)
        const a = accYo(p), Mt = Myo(p);
        out.push({ ...o, key: 'yo', title: '\\text{lo yo-yo}', ...pos(cx, k.y, z.face), rPx: RW * scale, m: Mt, color: wcol, a: [0, -a], v: [0, k.v], pickAt: narrow() ? [0, RW * scale + 40] : [RW * scale + 110, 0],
          picks: [pick('P', 'P', 'weight'), pick('T', 'T', 'tension'), pick('r', 'r', wcol), pick('w', '\\omega', wcol)],
          forces: [{ name: 'P', fx: 0, fy: -Mt * G, color: 'weight' }, { name: 'T', fx: 0, fy: Mt * (G - a), color: 'tension' }] });
        continue;
      }
      const a = k.taut ? accOf(q) : 0, T = p.mh * (G - a), hs = sizeH(p);
      out.push({ ...o, key: 'mh' + id, title: `\\text{il peso appeso${id && ' ad ' + id}}`, ...pos(cx + RH, k.y + hs / 2, 0), rPx: Math.max(22, hs * scale * 0.75), m: p.mh, color: 'weight', params: ['mh'], a: [0, -a], v: [0, k.taut ? k.w * RH : 0],
        pickAt: narrow() ? [0, hs * scale / 2 + 96] : [hs * scale / 2 + 84, 0], picks: [pick('P', 'P', 'weight'), pick('T', k.taut ? 'T' : 'N', k.taut ? 'tension' : 'normal')],
        forces: [{ name: 'P', fx: 0, fy: -p.mh * G, color: 'weight' }, { name: k.taut ? 'T' : 'N', fx: 0, fy: T, color: k.taut ? 'tension' : 'normal' }] });
      out.push({ ...o, key: 'wheel' + id, title: `\\text{la ruota${id && ' ' + id}}`, ...pos(cx, H0, z.face), rPx: RW * scale, m: Myo(p), color: wcol, params: ['mm', id === 'B' ? 'r2' : 'r'], a: [0, 0], v: [0, 0],
        pickAt: [narrow() ? 0 : sd * (RW * scale + 84), narrow() ? RW * scale + 150 : 0], picks: [...(k.taut ? [pick('Th', 'T', 'tension'), pick('rh', 'r_h', 'tension')] : []), pick('r', id === 'B' ? 'r_2' : 'r', wcol), pick('w', '\\omega', wcol)], forces: [] });
    }
    return out;
  },

  mount() { stage.reset(); },
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { back(ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('inertia', !!p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, S0 = P.S, vec = p.showVec, z = depths(p), ws = this.wheels(s, p);
    // Quasi di fronte, perché le distanze dall'asse si devono leggere; di sbieco solo quando ω e τ sono vettori lungo l'asse.
    const V3 = S.snap ? null : camera3d(S, 'inertia', !!p.show3d, (vec ? 16 : 8) * deg, (vec ? -52 : -11) * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    ink = M; P.flat = S0.bind(P);
    let face = 0;   // piano z in cui si disegna: 0 per fune e peso, la faccia delle masse per le distanze
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, face));
    const on = (zz, fn) => { face = zz; fn(); face = 0; };
    if (V) {
      const xs = ws.map(w => w.cx), R = Math.max(RW, massR(p) + Math.max(p.r, p.r2)), back = isYo(p) ? z.disc - 0.2 : z.col - 0.07;
      solidScene({ ...ws.map(w => solids(w.q, w.k, w.cx, w.id, Math.max(0, s.t - (w.f ?? s.t)), M)).reduce(merge), unit: 0.6, far: 9,
        bound: [Math.min(...xs, isYo(p) ? -0.15 : 9) - R, Math.max(...xs, isYo(p) ? 0.15 : -9) + Math.max(R, RH + sizeH(p) / 2), back, isYo(p) ? 0.3 : sizeH(p) / 2] });
    }
    else { P.ground(0); for (const w of ws) this.flat(P, S, p, w, s); }

    // Forze, tutte nella stessa scala. Le frecce restano corte: fra il peso e il mozzo all'inizio c'è mezzo metro.
    const shrink = clamp(P.cam.scale / 130, 0.45, 1);   // scena piccola: frecce più corte, tutte nello stesso rapporto (anche la tacca)
    const F = ws.map(({ k, q }) => { const Mt = isYo(p) ? Myo(p) : p.mh, a = isYo(p) ? accYo(p) : k.taut ? accOf(q) : 0; return { P: Mt * G, T: Mt * (G - a) }; });
    const fs = forceScale(S, F.flatMap(f => [f.P, f.T]), { ticks: 1.25 }), kf = fs.k * shrink / P.cam.scale;
    ws.forEach((w, i) => {
      if (vec && V) this.vectors(P, S, p, w, F[i], V, z);
      else {
        if (lit('r')) on(z.face, () => this.radius(P, S, w, V));
        if (lit('w')) this.spin(P, S, w, F[i], V, z);
      }
      if (p.showForce) this.forces(P, S, p, ui, w, F[i], kf, V);
      this.panel(P, S, p, w, s);
    });
    if (p.showForce && !S.snap && !lessonOn() && (lit('P') || lit('T') || lit('Th'))) scaleBar(P, { k: fs.k * shrink, u: fs.u }, { alpha: 0.9 });
    if (s.t === 0 && !V) this.handles(s, p).forEach((h, i) => { if (i % 4 === 0) P.handle(h.x, h.y, ui.active === h.id); });
    P.S = S0;
    if (V && vec) axes3d(P, V, { origin: [-2, 0, 0], lx: 4.2, ly: 3.4, lz: 2 });
  },

  // Disegno piatto: vista 3D spenta e istantanee.
  flat(P, S, p, { k, q, cx, id, f }, s) {
    const M = S.M, ctx = P.ctx, sc = P.cam.scale, yo = isYo(p), H = yo ? k.y : H0, col = M.body[id === 'B' ? 'red' : 'blue'], [x, y] = P.S(cx, H), o = { fill: M.solid, stroke: M.solidEdge, alpha: 0.95 };
    if (yo) { P.poly([[-0.75, YTOP], [0.75, YTOP], [0.75, YTOP + 0.1], [-0.75, YTOP + 0.1]], o); }
    else P.poly([[cx - 0.08, 0], [cx + 0.08, 0], [cx + 0.08, H], [cx - 0.08, H]], o);
    const disc = (r, fill, alpha, stroke) => { ctx.save(); ctx.beginPath(); ctx.arc(x, y, r * sc, 0, 7); ctx.globalAlpha = alpha; ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.globalAlpha = 0.9; ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); } ctx.restore(); };
    disc(RW, M.bg, 0.8); disc(RW, M.muted, 0.14, M.text);
    for (let i = 0; i < 4; i++) { const a = k.th + PI / 4 + i * PI / 2; P.line([[cx, H], [cx + RW * Math.cos(a), H + RW * Math.sin(a)]], { color: 'text', width: 1.4, alpha: 0.7 }); }
    disc(RH, M.solid, 0.95, M.text);
    if (q.mm > 0) for (let i = 0; i < 4; i++) { const a = k.th + PI / 4 + i * PI / 2, [u, v] = P.S(cx + q.r * Math.cos(a), H + q.r * Math.sin(a)); shadedDisc(ctx, u, v, massR(p) * sc, col, M.dark); ctx.globalAlpha = 1; }
    P.circle(cx, H, 3, { fill: M.text });
    if (yo) { P.line([[0, YTOP], [0, H]], { color: 'text', width: 1.6, alpha: 0.9 }); return; }
    const hs = sizeH(p), xw = cx + RH, y1 = k.y + hs;
    P.line(k.taut ? [[xw, H], [xw, y1]] : slackRope(xw, y1, hs, Math.max(0, s.t - (f ?? s.t))).pts, { color: 'text', width: 1.4, alpha: 0.9 });
    P.poly([[xw - hs / 2, k.y], [xw + hs / 2, k.y], [xw + hs / 2, y1], [xw - hs / 2, y1]], { fill: flatFill(M.body.yellow, M.dark), stroke: M.body.yellow, alpha: 1 });
  },

  // Distanza delle masse dall'asse: la circonferenza che percorrono e il suo raggio, fermo mentre la ruota gira.
  radius(P, S, { k, q, cx, id }) {
    if (!(q.mm > 0)) return;
    const M = S.M, H = isYo(q) ? k.y : H0, col = M.vec[id === 'B' ? 'weight' : 'vel'], g = S.grow('rad' + id, 0.7), a = PI * 0.75;
    P.line(Array.from({ length: 65 }, (_, i) => [cx + q.r * Math.cos(i * PI / 32), H + q.r * Math.sin(i * PI / 32)]), { color: col, width: 1.8, dash: [5, 6], alpha: 0.9 * g });
    P.line([[cx, H], [cx + q.r * g * Math.cos(a), H + q.r * g * Math.sin(a)]], { color: col, width: 3 });
    if (tiny()) return;   // il valore è già sul cursore
    // La misura sta fuori dal disco, collegata alla circonferenza: sulla ruota la coprirebbero le masse.
    const out = RW + 0.1, [x0, y0] = P.S(cx + q.r * Math.cos(a), H + q.r * Math.sin(a)), [x1, y1] = P.S(cx + out * Math.cos(a), H + out * Math.sin(a));
    P.line([[cx + q.r * Math.cos(a), H + q.r * Math.sin(a)], [cx + out * Math.cos(a), H + out * Math.sin(a)]], { color: col, width: 1.2, dash: [2, 4], alpha: 0.8 * g });
    P.circle(cx + q.r * Math.cos(a), H + q.r * Math.sin(a), 3.5, { fill: col });
    tex(P, x1 + 4, y1 - 5, `${id === 'B' ? 'r_2' : 'r'}=${id && narrow() ? tn(q.r, 2) : uq('m', q.r)}`, { size: 17, color: col, halo: M.bg, align: 'right', alpha: g });
  },

  // Verso di rotazione: l'arco parte sempre dallo stesso punto ed è tanto più lungo quanto più la ruota va veloce.
  spin(P, S, { k, q, cx, id }, F, V, z) {
    const yo = isYo(q), H = yo ? k.y : H0;
    if (!(Math.abs(k.w) > 1e-4 || (k.taut && F.T > 0))) return;
    const top = yo ? accYo(q) * tDown(q) / RH : 14, sg = Math.sign(k.w || -1), a0 = PI * 0.3, span = 0.35 + 1.5 * Math.min(1, Math.abs(k.w) / top), c = [cx, H, V ? z.front : 0];
    (V ?? { arcArrow: () => 0 }).arcArrow(P, c, RW + 0.11, a0, a0 + sg * span * S.grow('wArc' + id, 0.7), { axis: 'z', color: id === 'B' ? 'weight' : 'vel', width: 3, tip: 12, alpha: 0.95 });
    if (!V) {
      const pts = Array.from({ length: 25 }, (_, i) => { const a = a0 + sg * span * i / 24; return [cx + (RW + 0.11) * Math.cos(a), H + (RW + 0.11) * Math.sin(a)]; }), col = S.M.vec[id === 'B' ? 'weight' : 'vel'];
      P.line(pts, { color: col, width: 2.4 }); P.arrow(...pts.at(-3), ...pts.at(-1), { color: col, width: 2.4 });
    }
  },

  forces(P, S, p, ui, { k, q, cx, id }, F, kf, V) {
    const M = S.M, yo = isYo(p), hs = sizeH(p), x = yo ? 0 : cx + RH;
    const arrow = (key, x0, y0, L, color, sym, val, sd) => {
      if (Math.abs(L) * P.cam.scale < 3) return;
      P.arrow(x0, y0, x0, y0 + L, { color, key: key + id, width: 3.6 });
      if (S.snap) return;
      const lb = ui.sel && ui.sel === (yo ? 'yo' : (key === 'Th' ? 'wheel' : 'mh') + id) ? `${sym}=${uq('N', val, 1)}` : `\\vec ${sym}`, B = texBox(P, lb, 16), [a, b] = P.S(x0, y0 + L);
      tex(P, a + sd * (B.w / 2 + 11), b + (L < 0 ? 6 : -4), lb, { size: 16, color: M.vec[color], halo: M.bg, alpha: rate01(S.grow('arr:' + key + id)) });
    };
    const low = yo ? k.y : k.y - (V ? hs / 2 * Math.sin(V.pitch) : 0);
    if (lit('P')) arrow('P', yo ? cx : x, low, -F.P * kf, 'weight', 'P', F.P, yo ? Math.sign(cx || 1) : 1);
    if (yo) { if (lit('T')) arrow('T', x, k.y, F.T * kf, 'tension', 'T', F.T, -Math.sign(cx || 1)); return; }
    if (lit('T')) k.taut ? arrow('T', x, k.y + hs, F.T * kf, 'tension', 'T', F.T, -1) : arrow('N', x, k.y + hs, F.P * kf, 'normal', 'N', F.P, -1);
    if (!k.taut) return;
    if (lit('Th')) arrow('Th', x, H0, -F.T * kf, 'tension', 'T', F.T, 1);
    if (lit('rh')) brace(P, [cx, H0], [x, H0], symVal(P, 'r_h', uq('m', RH)), { side: -1, gap: 6, size: 16, grow: S.grow('rh' + id, 0.6), color: M.vec.tension });
  },

  // A sinistra del sostegno: il momento d'inerzia come barra (grigio il disco, a colori le quattro masse) e la velocità angolare.
  // La scala è quella delle masse in fondo ai raggi: spostandole cambia solo la barra, e a metà distanza la parte colorata è un quarto.
  panel(P, S, p, { k, q, cx, id, f }, s) {
    const M = S.M, ctx = P.ctx, g = S.grow('cmp' + id, 0.7), c = M.vec[id === 'B' ? 'weight' : 'vel'], small = narrow(), mini = tiny(), pair = isPair(p), hs = sizeH(p);
    const sc = P.cam.scale, W = pair ? Math.min(190, (2 * CX - 0.95) * sc) : small ? 130 : 210, Id = 0.5 * MW * RW * RW, Im = Iof(q) - Id, kI = W / Math.max(Iof({ ...q, r: 0.55 }), Id * 1.6);
    const [xr0, yc] = P.S(isYo(p) ? -0.85 : cx - 0.22, isYo(p) ? 0.42 : 1.25), x0 = xr0 - W, h = mini ? 10 : 13, size = mini || small ? 15 : 17;
    ctx.save(); ctx.globalAlpha = 0.92 * g;
    ctx.fillStyle = M.muted; ctx.beginPath(); ctx.roundRect(x0, yc - h / 2, Id * kI - 1, h, 3); ctx.fill();
    if (Im > 0) { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x0 + Id * kI, yc - h / 2, Math.max(1, Im * kI * g), h, 3); ctx.fill(); }
    ctx.restore();
    const tight = small || (innerWidth < 1180 && document.body.classList.contains('insp-open'));   // tra le due ruote manca il posto per l'unità, che resta nelle formule
    const lbI = mini ? `I${id && '_' + id}` : `I${id && '_' + id}=${pair && tight ? tn(Iof(q), 3) : uq('kg·m²', Iof(q), 3)}`;
    tex(P, small ? x0 : Math.min(x0, xr0 + 4 - texBox(P, lbI, size).w), yc - (mini ? 15 : 21), lbI, { size, color: M.text, halo: M.bg, align: 'left', alpha: g });
    if (!mini) tex(P, x0, yc + 26, `\\omega${id && '_' + id}=${uq('rad/s', Math.abs(k.w), 1)}`, { size, color: c, halo: M.bg, align: 'left', alpha: g });
    if (!pair) return;
    // Riga di partenza, strada percorsa dal peso e istante d'arrivo.
    const xr = cx + RH + hs / 2 + 0.1;
    if (Y0 - k.y > 0.02) { P.line([[cx + RH - hs / 2, Y0], [xr + 0.06, Y0]], { color: 'muted', width: 1.3, dash: [4, 5], alpha: 0.8 * g }); P.line([[xr, Y0], [xr, k.y]], { color: c, width: 3.5, alpha: 0.85 * g }); }
    if (f != null) { const [x, y] = P.S(xr, 0.62); tex(P, x + 10, y, uq('s', f), { size: 17, color: c, halo: M.bg, align: 'left', alpha: g }); }
  },

  // ω e τ lungo l'asse (regola della mano destra: verso orario = verso −z), dietro la ruota perché il disco non li copra.
  vectors(P, S, p, { k, q, cx, id }, F, W, z) {
    const M = S.M, sc = P.cam.scale, tilt = W.tilt(), yo = isYo(p), H = yo ? k.y : H0, back = yo ? z.disc - 0.13 : z.col - 0.11;
    const wmax = yo ? accYo(p) * tDown(p) / RH : Math.max(accOf(q) / RH * tLand(q), Math.abs(k.w), 1e-6), Lw = arrowPx(k.w, wmax, { min: 24, max: 130 }) / sc * tilt;
    if (Math.abs(k.w) > 1e-6) {
      const z1 = back + Math.sign(k.w) * Lw; W.arrow(P, [cx, H, back], [cx, H, z1], { color: 'vel', key: 'wz' + id, width: 3.6 });
      const [a, b] = W.p(cx, H, z1), [x, y] = P.flat(a, b); tex(P, x + 16, y + 4, '\\vec\\omega', { size: 18, color: M.vec.vel, halo: M.bg, alpha: tilt });
    }
    // Momento della tensione rispetto al centro: concorde con ω se la fa crescere, opposto quando lo yo-yo risale.
    if (!k.taut || !(F.T > 0)) return;
    const up = yo && k.side > 0, z0 = up ? 0.14 : back, z1 = z0 + (up ? 1 : -1) * 80 / sc * tilt, y0 = H + (up ? 0 : 0.16);
    W.arrow(P, [cx, y0, z0], [cx, y0, z1], { color: 'tension', key: 'tz' + id, width: 3 });
    const [x, y] = P.flat(...W.p(cx, y0, z1)); tex(P, x + (up ? -16 : 16), y - 6, '\\vec\\tau', { size: 18, color: M.vec.tension, halo: M.bg, alpha: tilt });
  },

  regime(s, p) {
    if (!isPair(p)) return null;
    const a = Iof(p), b = Iof(pB(p)), k = Math.max(a, b) / Math.min(a, b);
    if (narrow() && document.body.classList.contains('insp-open')) return null;
    return { ...(narrow() ? { top: 170 } : {}), key: 'pair' + (a > b), color: a > b ? 'weight' : 'vel', title: Math.abs(a - b) < 1e-6 ? '\\text{Ruote identiche}' : `\\text{${a > b ? 'B' : 'A'} parte più in fretta}`,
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
<p>Accendi «ω e τ come vettori». La velocità angolare $\\vec\\omega$ e il momento $\\vec\\tau$ stanno sull'asse di rotazione, con il verso dato dalla regola della mano destra. Il momento della tensione è concorde con $\\vec\\omega$: per questo la fa crescere. Quando il peso tocca terra la fune si allenta, $\\vec\\tau$ sparisce e $\\vec\\omega$ resta costante.</p>

<h3>Lo yo-yo (ruota di Maxwell)</h3>
<p>Ora la ruota non è imperniata: è lei a scendere, srotolando la fune fissata al soffitto. Le equazioni sono due, una per la traslazione e una per la rotazione attorno al centro:</p>
$$M g - T = M a \\qquad T\\, r_h = I\\,\\frac{a}{r_h}$$
$$a = \\frac{g}{1 + I/(M r_h^2)}$$
<p>Il mozzo è sottile, quindi $I/(M r_h^2)$ è grande e lo yo-yo scende piano: quasi tutta l'energia potenziale diventa energia di <b>rotazione</b>. Per un disco pieno con la fune avvolta sul bordo ($r_h = R$) si ottiene $a = \\tfrac23 g$.</p>
<p>In fondo la fune passa dall'altro lato del mozzo: la ruota continua a girare nello stesso verso e si riarrotola, risalendo. Durante la salita il momento della tensione è opposto a $\\vec\\omega$ e la frena; l'accelerazione del centro resta $a$, verso il basso. In cima la ruota si ferma un istante e riparte srotolandosi, quindi gira nel verso opposto.</p>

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
