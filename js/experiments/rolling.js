import { tn, clamp } from '../core/math.js';
import { tex, mixHex, flatFill, arrowS } from '../core/manim.js';
import { rate } from '../core/anim.js';
import { roundBody } from '../core/rigid.js';
import { uq } from '../core/units.js';
import { Stage, C, angleMark, symVal, degTeX, brace } from '../core/annot.js';
import { camera3d, background3d, orbit3d, axes3d, prism, cylinder, sphere } from '../core/view3d.js';
import { space3d } from '../core/space3d.js';
import { freeStrip } from '../core/strip.js';

const stage = new Stage();
let CAM = null;   // camera dell'ultima scena (per i corpi selezionabili)
const G = 9.81, R = 0.25, W = 0.32;          // raggio e spessore dei corpi (m)
const deg = Math.PI / 180;

// I corpi in gara: I = k m R². Il blocco scivola senza attrito (nessuna rotazione): è il riferimento.
const BODIES = [
  { id: 'sphere', name: 'Sfera piena', k: 2 / 5, kTeX: '\\tfrac25', kIn: '2/5', color: 'blue', lane: -0.75 },
  { id: 'cyl', name: 'Cilindro pieno', k: 1 / 2, kTeX: '\\tfrac12', kIn: '1/2', color: 'green', lane: 0 },
  { id: 'ring', name: 'Anello', k: 1, kTeX: '1', kIn: '1', color: 'red', lane: 0.75 },
  { id: 'block', name: 'Blocco che scivola', k: 0, kTeX: '0', kIn: '0', color: 'yellow', lane: 1.5 },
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
function laneY(p, b, tilt) {
  const act = BODIES.filter(q => on(p, q));
  return (act.length - 1 - act.indexOf(b)) * rampGap(p) * (1 - tilt);
}
const KIND = { sphere: 'ball', cyl: 'full', ring: 'ring' };
function zBounds(p) {
  const zLanes = BODIES.filter(b => on(p, b)).map(b => b.lane);
  return [Math.min(-0.5, ...zLanes) - 0.4, Math.max(0.5, ...zLanes) + 0.4];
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
    { key: 'show3d', type: 'toggle', label: 'Vista 3D: i corpi affiancati', value: false, live: true },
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
    const a = p.alpha * deg, w = p.L * Math.cos(a), h = p.L * Math.sin(a);
    if (p.show3d) return { xmin: -1.2, xmax: w + 2.2, ymin: -0.8, ymax: h + 1.6 };
    const n = BODIES.filter(b => on(p, b)).length, H = h + Math.max(0, n - 1) * rampGap(p);
    return { xmin: -1.9, xmax: w + Math.max(2.2, 0.36 * w), ymin: -0.7, ymax: H + 0.9 };
  },

  // Carrellata a scala costante lungo il piano inclinato seguendo il corpo in testa (anche in vista 3D).
  follow(s, p) {
    const a = p.alpha * deg, h = p.L * Math.sin(a), active = BODIES.filter(b => on(p, b));
    if (!active.length) return null;
    const lead = active.reduce((best, b) => (sOf(s, b) > sOf(s, best) ? b : best), active[0]);
    const sl = sOf(s, lead);
    const lx = sl * Math.cos(a) + Math.sin(a) * R, ly = h - sl * Math.sin(a) + Math.cos(a) * R + laneY(p, lead, p.show3d ? 1 : 0);
    if (p.show3d) {
      if (!CAM) return null;
      return { mode: 'pan3d', point: [lx, ly, lead.lane * CAM.tilt()], V: CAM, padPx: 14, margin: p.L > 15 ? 0.04 : 0.09 };
    }
    const pts = active.map(b => {
      const ss = sOf(s, b);
      return [ss * Math.cos(a) + Math.sin(a) * R, h - ss * Math.sin(a) + Math.cos(a) * R + laneY(p, b, 0)];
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

  // I corpi in gara per il diagramma di corpo libero: peso, reazione del piano, attrito statico (che li fa ruotare).
  bodies(s, p, { scale }) {
    if (!CAM) return [];
    const a = p.alpha * deg, w = p.L * Math.cos(a), h = p.L * Math.sin(a), tilt = CAM.tilt(), m = 1;
    return BODIES.filter(b => on(p, b)).map(b => {
      const ss = sOf(s, b), cx = ss * Math.cos(a) + Math.sin(a) * R, cy = h - ss * Math.sin(a) + Math.cos(a) * R + laneY(p, b, tilt), z = b.lane * tilt;
      const [X, Y] = CAM.p(cx, cy, z), N = m * G * Math.cos(a), f = m * G * Math.sin(a) * b.k / (1 + b.k), ac = ss < p.L ? acc(p, b) : 0;
      const forces = [{ name: 'P', fx: 0, fy: -m * G, color: 'weight' }, { name: 'N', fx: N * Math.sin(a), fy: N * Math.cos(a), color: 'normal' }];
      if (b.k > 0) forces.push({ name: 'f_s', fx: -f * Math.cos(a), fy: f * Math.sin(a), color: 'friction' });
      return { key: b.id, title: `\\text{${b.name.toLowerCase()}}`, x: X, y: Y, wx: cx, wy: cy, z, proj: (x, y, zz) => CAM.p(x, y, zz),
        rPx: R * scale, m, forces, a: [ac * Math.cos(a), -ac * Math.sin(a)], v: [vOf(s, b) * Math.cos(a), -vOf(s, b) * Math.sin(a)],
        color: M_COL[b.color], noResize: true, note: b.k > 0 ? '\\text{massa di riferimento 1 kg: le accelerazioni non dipendono dalla massa}' : '\\text{il blocco scivola senza attrito}' };
    });
  },

  handles(s, p) {
    if (!CAM || s.t > 0) return [];
    const a = p.alpha * deg, w = p.L * Math.cos(a), h = p.L * Math.sin(a), z = zBounds(p)[1] * CAM.tilt();
    const [ax, ay] = CAM.p(0, h, z), [lx, ly] = CAM.p(w, 0, z);
    return [{ id: 'alpha', x: ax, y: ay }, { id: 'L', x: lx, y: ly }];
  },

  drag(id, sx, sy, p) {
    const [, z1] = zBounds(p);
    const [wx, wy] = CAM ? CAM.unproject(sx, sy, z1 * CAM.tilt()) : [sx, sy];
    if (id === 'alpha') p.alpha = clamp(Math.round(Math.asin(clamp(wy / p.L, 0, 1)) / deg), 1, 80);
    if (id === 'L') p.L = clamp(Math.round(wx / Math.cos(p.alpha * deg) * 2) / 2, 1, 100);
  },

  mount() { stage.reset(); },
  drawBackground: background3d('rolling'),
  // In vista 3D un dito sullo spazio vuoto fa girare la camera invece di spostare la scena.
  orbit(dx, dy, p) { return orbit3d('rolling', p.show3d, dx, dy); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), M = S.M, ctx = P.ctx;
    const [alpha, L] = S.smooth('geo', [p.alpha, p.L], 0.15, !!ui.active);
    const a = alpha * deg, w = L * Math.cos(a), h = L * Math.sin(a);
    const V = camera3d(S, 'rolling', p.show3d, 18 * deg, -32 * deg, { up: 'y' }), tilt = V.tilt();
    if (!ui.snapshot) CAM = V;
    space3d(P, V, { origin: [-1, 0, 0], up: 'y', step: 1 });   // griglia a perdita d'occhio, fissa nel mondo
    const [z0, z1] = zBounds(p);

    if (tilt < 0.05) P.ground(0);   // in 3D la linea del suolo taglierebbe la rampa
    if (tilt < 0.98) this.side(P, S, s, p, ui, a, L, h, tilt);
    // Piano inclinato: un prisma (in vista frontale è il solito triangolo).
    if (tilt > 0.02) prism(P, V, [[0, 0], [w, 0], [0, h]], z0, z1, { fill: M.solid, stroke: M.solidEdge, alpha: 0.95 * tilt });
    if (tilt > 0.02) V.line(P, [[0, h, z1 * tilt], [w, 0, z1 * tilt]], { color: 'text', width: 2.2 });
    if (tilt > 0.02) {
      // Faccia superiore un po' più chiara e una corsia per ogni corpo: sollevate di 5 mm per evitare z-fighting.
      const ox = Math.sin(a) * 0.005, oy = Math.cos(a) * 0.005;
      V.poly(P, [[ox, h + oy, z0], [w + ox, oy, z0], [w + ox, oy, z1], [ox, h + oy, z1]], { fill: M.text, alpha: 0.08 * tilt });
      for (const b of BODIES) if (on(p, b)) V.line(P, [[ox, h + oy, b.lane * tilt], [w + ox, oy, b.lane * tilt]], { color: M.body[b.color], width: 1.2, alpha: 0.65 * tilt, dash: [5, 5] });
    }
    if (tilt < 0.5) {
      angleMark(P, w, 0, 46, Math.PI, Math.PI - a, symVal(P, '\\alpha', degTeX(a)), { color: M.text, alpha: 1 - 2 * tilt });
      const yT = laneY(p, BODIES.find(b => on(p, b)) ?? BODIES[0], tilt);
      brace(P, [0, h + yT], [w, yT], symVal(P, 'L', uq('m', L)), { side: 1, gap: 2 * R * P.cam.scale + 20, grow: S.grow('L', 0.7), color: M.text, alpha: 0.75 * (1 - 2 * tilt) });
    }
    // Traguardo.
    V.line(P, [[w, 0, z0 * Math.max(tilt, 0.3)], [w, 0, z1 * Math.max(tilt, 0.3)]], { color: 'text', width: 1, alpha: 0.4 * tilt });

    // I corpi: in vista frontale sovrapposti e semitrasparenti (in dissolvenza l'uno sull'altro);
    // girando la camera ognuno scivola sulla sua corsia.
    const nrm = [Math.sin(a), Math.cos(a)];
    const list = BODIES.filter(b => on(p, b)).map(b => {
      const ss = Math.min(sOf(s, b), L), cx = ss * Math.cos(a) + nrm[0] * R, cy = h - ss * Math.sin(a) + nrm[1] * R + laneY(p, b, tilt);
      return { b, ss, c: [cx, cy, b.lane * tilt], g: S.grow('body:' + b.id, 0.6) };
    });
    list.sort((u, v) => V.depth(...u.c) - V.depth(...v.c));
    if (tilt > 0.02) for (const { b, ss, c, g } of list) {
      const col = M.body[b.color], spin = -ss / R, al = 0.9 * g;
      if (b.id === 'sphere') sphere(P, V, c, R, { color: col, alpha: al, spin, mesh: true });
      else if (b.id === 'cyl') cylinder(P, V, c, R, W, { color: col, alpha: al, spin });
      else if (b.id === 'ring') cylinder(P, V, c, R, W, { color: col, alpha: al, spin, hollow: true });
      else {
        // Il blocco scivola: un cubo appoggiato al piano (la sua base, non il suo centro, sta sulla superficie).
        const hs = R * 0.9, bx = c[0] - nrm[0] * (R - hs), by = c[1] - nrm[1] * (R - hs), tx = Math.cos(a), ty = -Math.sin(a);
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [bx + (u * tx + v * nrm[0]) * hs, by + (u * ty + v * nrm[1]) * hs]);
        prism(P, V, pts, c[2] - hs, c[2] + hs, { fill: col, stroke: col, alpha: al });
      }
    }

    // Di lato tempi ed energia stanno in fondo a ogni rampa (side); in 3D serve il tabellone.
    // Tabellone in alto a destra: corpo, momento d'inerzia, tempo all'arrivo; sotto, la divisione dell'energia.
    const pad = P.cam.padFn?.() ?? { top: 70, right: 20 }, x0 = P.cam.w - pad.right - 300, y0 = Math.max(pad.top + (x0 < 440 ? 78 : 26), freeStrip(P.cam, ui.snapshot).clear + 18);   // sotto le formule chiave
    const gT = tilt > 0.5 ? S.grow('board', 0.7) : 0;
    let row = 0;
    for (const b of BODIES) {
      if (!on(p, b) || !gT) continue;
      const col = M.body[b.color], y = y0 + row * 30, tf = tFinish(s, p, b), done = s.t >= tf;
      // Lampo dorato Indicate alla Manim quando il corpo taglia il traguardo
      const finU = done && !ui.snapshot ? Math.min(1, Math.max(0, (s.t - tf) / 0.55)) : 1;
      const indW = finU < 1 ? rate.thereAndBack(finU) : 0;
      const tCol = done ? (indW > 0.02 ? mixHex(col, M.dark ? '#FFFF00' : '#b8860b', indW) : col) : M.muted;
      ctx.save(); ctx.globalAlpha = gT; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x0, y, 6 + 1.8 * indW, 0, 7); ctx.fill(); ctx.restore();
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
    axes3d(P, V, { origin: [-1, 0, 0], lx: 8, ly: 3.4, lz: 1.6 });
    if (!ui.snapshot && s.t === 0) {
      P.handle(...V.p(0, h, z1 * tilt), ui.active === 'alpha');
      P.handle(...V.p(w, 0, z1 * tilt), ui.active === 'L');
    }
  },

  // La gara di lato: rampe parallele, corpi che rotolano, cicloide del punto sul bordo e velocità dei tre punti notevoli
  // (contatto fermo, centro v, cima 2v). In fondo a ogni rampa nome, tempo e divisione dell'energia.
  side(P, S, s, p, ui, a, L, h, tilt) {
    const M = S.M, { ctx } = P, sc = P.cam.scale, al = 1 - tilt, ca = Math.cos(a), sa = Math.sin(a), w = L * ca, Rp = R * sc;
    const act = BODIES.filter(b => on(p, b));
    if (!act.length) return;
    const vEnd = Math.max(...act.map(b => Math.sqrt(2 * acc(p, b) * p.L))), lead = act.reduce((m, b) => (sOf(s, b) > sOf(s, m) ? b : m), act[0]);
    const yTop = laneY(p, act[0], tilt), at = (ss, up, y) => P.S(ss * ca + sa * up, h - ss * sa + ca * up + y);
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.45 * al; ctx.strokeStyle = M.text; ctx.lineWidth = 1.4; ctx.setLineDash([3, 6]);
    { const [x, y0] = P.S(w, 0), [, y1] = P.S(w, yTop + 2 * R + 0.25); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
    ctx.restore();
    // Triangolo tenue sotto la rampa più bassa.
    P.poly([[0, 0], [w, 0], [0, h]], { fill: M.text, alpha: 0.05 * al });
    P.line([[0, 0], [0, h]], { color: 'muted', width: 1.2, alpha: 0.55 * al });
    act.forEach((b, i) => {
      const col = M.body[b.color], y = laneY(p, b, tilt), g = S.grow('lane:' + b.id, 0.7, i * 0.08) * al, ss = Math.min(sOf(s, b), L), v = vOf(s, b), spin = -ss / R;
      if (g <= 0.01) return;
      const [x0, y0] = at(0, 0, y), [x1, y1] = at(L * S.grow('ramp:' + b.id, 0.8), 0, y);
      ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = al; ctx.strokeStyle = M.text; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      // Strada già fatta, nel colore del corpo.
      ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(...at(ss, 0, y)); if (ss > 0.01) ctx.stroke();
      // Cicloide: gli ultimi giri del punto segnato sul bordo.
      if (KIND[b.id] && p.showPts && ss > 0.05) {
        const from = Math.max(0, ss - 3 * Math.PI * R), n = 90;
        let q = null; ctx.lineWidth = 1.8;
        for (let j = 0; j <= n; j++) {
          const u = from + (ss - from) * j / n, f = -u / R, r = [u * ca + sa * R + R * Math.cos(f), h - u * sa + ca * R + y + R * Math.sin(f)], z = P.S(...r);
          if (q) { ctx.globalAlpha = 0.75 * al * (j / n) ** 1.4; ctx.beginPath(); ctx.moveTo(...q); ctx.lineTo(...z); ctx.stroke(); }
          q = z;
        }
      }
      ctx.restore();
      const [cx, cy] = at(ss, R, y);
      if (KIND[b.id]) roundBody(P, M, cx, cy, Rp * Math.min(1, 0.3 + 0.7 * g / al), KIND[b.id], col, spin, g);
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
