import { tn, clamp } from '../core/math.js';
import { uq } from '../core/units.js';
import { Stage, brace, C, symVal } from '../core/annot.js';
import { wallM, scopeTrace } from '../core/osc.js';
import { palette } from '../core/manim.js';
import { camera3d, background3d, orbit3d } from '../core/view3d.js';
import { solidScene } from '../core/solid3d.js';
import { softRibbon } from '../core/wave3d.js';

const stage = new Stage();
const backs = [true, 'x'].map(labels => background3d('string', { default3d: true, labels }));   // in lezione i numeri dell'asse y finirebbero sotto la condizione
let view3 = null;   // ultima camera 3D, per trascinare a camera girata
const guided = () => document.body.classList.contains('guided');   // lezione in corso (core/guide.js)
const TWO_PI = 2 * Math.PI;
const N = 320;   // punti della corda disegnata

// Segnale imposto all'estremo sinistro (la "mano" o il vibratore) all'istante tau.
function source(p, tau) {
  if (tau < 0) return 0;
  if (p.mode === 'pulse') return tau < p.tp ? p.A * Math.sin(Math.PI * tau / p.tp) ** 2 : 0;
  return p.A * Math.sin(TWO_PI * p.f * tau);
}

// Spostamento della corda nel punto x all'istante t (soluzione di d'Alembert con le immagini):
// l'onda parte da x = 0, si riflette in L (r = −1 estremo fisso, +1 libero) e poi sul vibratore (che si comporta
// come un estremo fisso), e così via. A ogni metro l'onda perde una frazione dell'ampiezza (smorzamento).
function disp(p, x, t) {
  const L = p.L, v = p.v, r = p.end === 'fixed' ? -1 : 1, a = 1 - p.loss / 100;
  const k = Math.log(Math.max(a, 1e-6)) / L;   // attenuazione per metro (logaritmica)
  let y = 0, sg = 1;
  for (let n = 0; n < 400; n++) {
    const d1 = 2 * n * L + x, d2 = 2 * n * L + 2 * L - x;
    if (d1 > v * t) break;
    const e = Math.exp(k * d1);
    if (e < 1e-4) break;
    y += sg * (e * source(p, t - d1 / v) + r * Math.exp(k * d2) * source(p, t - d2 / v));
    sg *= -r;
  }
  return y;
}

// Ampiezza a regime dell'onda continua nel punto x (somma geometrica di tutte le riflessioni): l'inviluppo.
function envelope(p, x) {
  const L = p.L, kw = TWO_PI * p.f / p.v, r = p.end === 'fixed' ? -1 : 1, a = 1 - p.loss / 100;
  const at = d => a ** (d / L);
  // Z = A [a^{x/L} e^{-ikx} + r a^{(2L-x)/L} e^{-ik(2L-x)}] / (1 - q),  q = -r a² e^{-2ikL}
  const re1 = at(x) * Math.cos(kw * x), im1 = -at(x) * Math.sin(kw * x);
  const d2 = 2 * L - x, re2 = r * at(d2) * Math.cos(kw * d2), im2 = -r * at(d2) * Math.sin(kw * d2);
  const qre = -r * a * a * Math.cos(2 * kw * L), qim = r * a * a * Math.sin(2 * kw * L);
  const dre = 1 - qre, dim = -qim, den = Math.hypot(dre, dim);
  return p.A * Math.hypot(re1 + re2, im1 + im2) / den;
}

// Frequenze proprie della corda: n v/2L con due estremi fissi, (2n − 1) v/4L con uno libero.
const f1Of = p => (p.end === 'fixed' ? p.v / (2 * p.L) : p.v / (4 * p.L));
const modes = p => (f1Of(p) < 0.12 ? [] : Array.from({ length: 12 }, (_, i) => f1Of(p) * (p.end === 'fixed' ? i + 1 : 2 * i + 1)));   // aggancio del cursore, se non sono troppo fitte
const modeOf = p => { const n = p.end === 'fixed' ? p.f / f1Of(p) : (p.f / f1Of(p) + 1) / 2, k = Math.round(n); return k >= 1 && Math.abs(n - k) < 0.04 ? k : null; };

function maxEnv(p) {
  if (p.mode === 'pulse') return p.A * 2;
  let m = 0;
  for (let i = 0; i <= 80; i++) m = Math.max(m, envelope(p, p.L * i / 80));
  return Math.max(m, p.A);
}

/* ---------------- Modello pieno ---------------- */

const NR = 239;   // punti della corda piena (il tubo ne regge 240)
// Misure in frazioni di L: la scena resta la stessa a ogni lunghezza. hh = mezza corsa di guide e asta; il piano sta appena sotto.
function rig(p) { const L = p.L, hh = Math.max(maxEnv(p) * 1.2, 0.04 * L); return { L, hh, top: -hh - 0.02 * L, slab: 0.022 * L, z0: -0.115 * L, z1: 0.065 * L, x0: -0.075 * L, x1: 1.045 * L, r: 0.0042 * L }; }
function solids(p, t, xp, M) {
  const G = rig(p), { L, hh, top, slab, z0, z1, x0, x1, r } = G, y0 = source(p, t), yL = disp(p, L, t), pts = [];
  for (let i = 0; i <= NR; i++) { const x = L * i / NR; pts.push([x, disp(p, x, t)]); }
  const box = (c, s, color) => ({ c, s, color }), H = hh - top;
  const boxes = [box([(x0 + x1) / 2, top - slab / 2, (z0 + z1) / 2], [x1 - x0, slab, z1 - z0], 'solid'),
    box([-0.026 * L, top + 0.012 * L, 0], [0.066 * L, 0.024 * L, 0.075 * L], 'solid'),          // base del vibratore
    box([-0.018 * L, y0, 0], [0.034 * L, 0.036 * L, 0.036 * L], 'blue')];                       // la parte che si muove: tiene il capo della corda
  const bars = [{ a: [-0.026 * L, top, 0], b: [-0.026 * L, hh, 0], r: 0.0045 * L, color: 'steel' }], posts = [];
  if (p.end === 'fixed') boxes.push(box([L + 0.015 * L, top + H / 2, 0], [0.03 * L, H, 0.09 * L], 'solid'), box([L - 0.002 * L, 0, 0], [0.014 * L, 0.026 * L, 0.03 * L], 'steel'));   // montante e morsetto
  else {
    boxes.push(box([L, top + 0.009 * L, 0], [0.05 * L, 0.018 * L, 0.06 * L], 'solid'));
    bars.push({ a: [L, top, 0], b: [L, hh, 0], r: 0.0042 * L, color: 'steel' }); posts.push({ c: [L, yL, 0], r: 0.0125 * L, ri: 0.0062 * L, h: 0.013 * L, color: 'yellow' });   // anello che scorre sull'asta
  }
  const cut = p.end === 'fixed' ? pts : pts.filter(q => q[0] <= L - 0.009 * L);   // la corda si ferma sull'anello, non lo attraversa
  solidScene({ unit: 0.12 * L, floor: top - slab, cx: L / 2, far: 12, boxes, bars, posts, rope: { pts: cut, r }, balls: [{ c: [xp, disp(p, xp, t), 0], r: 0.0105 * L, color: M.vec.weight }], bound: [x0, x1, z0, z1] });
  softRibbon({ pts: cut, w: 0.011 * L, y: top, rect: [x0, z0, x1, z1] });
  return G;
}

export default {
  id: 'string',
  title: 'Onde su una corda',
  subtitle: 'Impulsi, riflessione, onde stazionarie',
  dt: 1 / 240,
  drawBackground(ctx, cam, colors) {
    if (ctx.canvas.isConnected) { backs[guided() ? 1 : 0](ctx, cam, colors); return; }
    ctx.fillStyle = palette(colors).bg; ctx.fillRect(0, 0, cam.w, cam.h);   // istantanee: disegno piatto su fondo pieno
  },
  orbit(dx, dy, p) { return orbit3d('string', !!p.show3d, dx, dy); },
  sweepHorizon: 30,

  params: [
    { key: 'mode', type: 'select', label: 'Sorgente', value: 'wave',
      options: [{ label: 'Onda continua', value: 'wave' }, { label: 'Impulso singolo', value: 'pulse' }] },
    { key: 'end', type: 'select', label: 'Estremo destro', value: 'fixed',
      options: [{ label: 'Fisso', value: 'fixed' }, { label: 'Libero', value: 'free' }] },
    { key: 'v', label: 'Velocità dell\'onda v', unit: 'm/s', min: 0.5, max: 100, step: 0.1, value: 5, refit: true, tune: true },
    { key: 'f', label: 'Frequenza f', unit: 'Hz', min: 0.05, max: 20, step: 0.01, value: 0.75, snap: modes,
      get snapR() { return guided() ? 0.4 : 0.04; }, refit: true, tune: true },   // in lezione un pixel del cursore vale 0,1 Hz
    { key: 'A', label: 'Ampiezza della sorgente A', unit: 'm', min: 0.01, max: 2, step: 0.01, value: 0.1, refit: true, tune: true },
    { key: 'tp', label: 'Durata dell\'impulso', unit: 's', min: 0.1, max: 2, step: 0.05, value: 0.4, tune: true },
    { key: 'L', label: 'Lunghezza della corda L', unit: 'm', min: 1, max: 100, step: 0.5, value: 10, refit: true, tune: true },
    { key: 'loss', label: 'Smorzamento (per lunghezza)', unit: '%', min: 0, max: 50, step: 1, value: 8, refit: true, tune: true },
    { key: 'xp', label: 'Punto segnato', short: 'Punto', unit: 'm', min: 0, max: 100, step: 0.1, value: 6, live: true },
    { key: 'tMax', label: 'Durata della simulazione', unit: 's', min: 5, max: 300, step: 5, value: 60 },
    { key: 'show3d', type: 'toggle', label: 'Vista 3D', value: true, live: true, refit: true },
    { key: 'showEnv', type: 'toggle', label: 'Inviluppo (nodi e ventri)', value: false, live: true },
    { key: 'showTrace', type: 'toggle', label: 'Traccia del punto segnato', value: true, live: true, refit: true },
  ],

  presets: [
    { label: 'Impulso su estremo fisso', values: { mode: 'pulse', end: 'fixed', v: 5, A: 0.3, tp: 0.4, L: 10, loss: 3 } },
    { label: 'Impulso su estremo libero', values: { mode: 'pulse', end: 'free', v: 5, A: 0.3, tp: 0.4, L: 10, loss: 3 } },
    { label: 'Stazionaria, 2ª armonica', values: { mode: 'wave', end: 'fixed', v: 5, f: 0.5, A: 0.05, L: 10, loss: 8, showEnv: true } },
    { label: 'Stazionaria, 3ª armonica', values: { mode: 'wave', end: 'fixed', v: 5, f: 0.75, A: 0.05, L: 10, loss: 8, showEnv: true } },
    { label: 'Estremo libero, 2º modo (3 quarti d’onda)', values: { mode: 'wave', end: 'free', v: 5, f: 0.375, A: 0.05, L: 10, loss: 8, showEnv: true } },
  ],

  view(p) {
    // Sotto la corda, se accesa, la traccia del punto segnato (alta quanto l'oscillazione più ampia).
    const h = Math.max(1.35 * maxEnv(p), 0.08 * p.L);
    if (guided()) return { xmin: -0.08 * p.L, xmax: 1.06 * p.L, ymin: -3.4 * h, ymax: 0.42 * p.L };   // più in basso: la graffa di λ non finisce sotto i cursori
    if (p.show3d) return { xmin: -0.1 * p.L, xmax: 1.09 * p.L, ymin: (p.showTrace ? -3.6 * h : -h) - 0.08 * p.L, ymax: Math.max(h * 1.25, (innerWidth > 680 && innerWidth <= 1100 ? 0.88 : 0.45) * p.L) };   // la corda sta sotto le formule
    return { xmin: -0.08 * p.L, xmax: 1.06 * p.L, ymin: p.showTrace ? -3.6 * h : -h, ymax: Math.max(h * 1.25, 0.27 * p.L) };   // la corda sta sotto i cursori
  },

  init(p) { return { t: 0, tEnd: p.tMax }; },
  step(s, dt) { s.t += dt; },
  done: s => s.t >= s.tEnd,

  sample(s, p) {
    const xp = Math.min(p.xp, p.L);
    return { t: s.t, yp: disp(p, xp, s.t), y0: source(p, s.t) };
  },

  graphs: [
    { title: 'Punto segnato', series: [{ key: 'yp', label: 'y (m)', color: 'weight' }] },
    { title: 'Sorgente', series: [{ key: 'y0', label: 'y sorgente (m)', color: 'vel' }] },
  ],

  handles(s, p) { const xp = Math.min(p.xp, p.L), y = disp(p, xp, s.t), q = p.show3d && view3 ? view3.p(xp, y, 0) : [xp, y]; return [{ id: 'xp', x: q[0], y: q[1] }]; },

  drag(id, wx, wy, p) {
    if (id !== 'xp') return;
    if (p.show3d && view3) [wx] = view3.unproject(wx, wy, 0);
    p.xp = clamp(Math.round(wx * 10) / 10, 0, p.L);
    return 'live';   // spostare il punto segnato non cambia il moto della corda
  },

  mount() { stage.reset(); },

  draw(P, s, p, ui) {
    const S = stage.begin(P, ui), S0 = P.S, deg = Math.PI / 180;
    const V3 = S.snap ? null : camera3d(S, 'string', !!p.show3d, 17 * deg, -4 * deg, { up: 'y' }), V = V3?.tilt() > 0.001 ? V3 : null;
    if (!S.snap) view3 = V;
    P.flat = S0.bind(P);
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, 0));
    this.scene(P, S, s, p, ui, V);
    P.S = S0;
  },

  scene(P, S, s, p, ui, V) {
    const M = S.M, sc = P.cam.scale, t = s.t, G = V ? solids(p, t, Math.min(p.xp, p.L), M) : null;
    const L = p.L, yAt = x => disp(p, x, t);

    // Corda a riposo (tenue) e inviluppo dell'onda stazionaria.
    P.line([[0, 0], [L, 0]], { color: 'muted', width: 1, dash: [3, 5], alpha: 0.45 });
    if (p.showEnv && p.mode === 'wave') {
      const g = S.grow('env', 0.8), up = [], dn = [];
      for (let i = 0; i <= 200; i++) { const x = L * i / 200, e = envelope(p, x) * g; up.push([x, e]); dn.push([x, -e]); }
      P.line(up, { color: 'acc', width: 1.2, dash: [5, 5], alpha: 0.7 });
      P.line(dn, { color: 'acc', width: 1.2, dash: [5, 5], alpha: 0.7 });
    }

    // Estremo destro: parete (fisso) o anello su un'asta (libero).
    const hh = V ? G.hh : Math.max(maxEnv(p) * 1.2, 30 / sc);
    if (V) { /* montante o asta con l'anello sono già pieni */ }
    else if (p.end === 'fixed') wallM(P, [L, -hh], [L, hh], { nx: 1, ny: 0 });
    else {
      P.line([[L, -hh], [L, hh]], { color: 'muted', width: 1.6, alpha: 0.8 });
      P.circle(L, yAt(L), 6, { stroke: 'text', width: 1.8 });
    }

    if (!V) {
      // La corda.
      const pts = [];
      for (let i = 0; i <= N; i++) { const x = L * i / N; pts.push([x, yAt(x)]); }
      P.line(pts, { color: 'text', width: 2.2 });

      // Vibratore: un piccolo blocco su una guida verticale.
      const y0 = source(p, t), bw = 14 / sc, bh = 22 / sc;
      P.line([[-bw * 1.2, -hh], [-bw * 1.2, hh]], { color: 'muted', width: 1, alpha: 0.5 });
      P.poly([[-bw * 2, y0 - bh / 2], [0, y0 - bh / 2], [0, y0 + bh / 2], [-bw * 2, y0 + bh / 2]], { fill: M.body.blue, stroke: M.text, width: 1.4, alpha: 0.85 });
    }

    // Lunghezza d'onda: graffa sopra la corda, dal vibratore, quando l'onda ha già percorso almeno λ.
    if (p.mode === 'wave') {
      const lam = p.v / p.f;
      if (lam < L * 0.98 && p.v * t > lam) {
        const yb = hh * 0.95;
        brace(P, [0, yb], [lam, yb], symVal(P, '\\lambda', uq('m', lam)), { side: 1, gap: 4, grow: S.grow('lam', 0.8), color: M.text, alpha: 0.85 });
      }
    }
    const yL0 = V ? G.top - G.slab : -hh;

    // Punto segnato: si muove solo in su e in giù.
    const xp = Math.min(p.xp, L), yp = yAt(xp);
    P.line([[xp, -hh * 0.9], [xp, hh * 0.9]], { color: 'weight', width: 1, dash: [2, 5], alpha: 0.35 });
    if (p.showTrace) {
      // Traccia y(t) del punto segnato sotto la corda, alla stessa scala verticale: il pennino è sotto il punto.
      const Hpx = Math.max(18, maxEnv(p) * sc * 1.05), a = P.S(xp, 0)[0], yb = V ? P.flat(...V.p(xp, yL0, G.z1))[1] : P.S(xp, -hh)[1], b = yb + 46 + Hpx;
      const g = S.grow('trace', 0.8);
      P.ctx.save(); P.ctx.globalAlpha = 0.4 * g; P.ctx.strokeStyle = M.vec.weight; P.ctx.setLineDash([2, 4]); P.ctx.lineWidth = 1;
      P.ctx.beginPath(); P.ctx.moveTo(a, yb + 4); P.ctx.lineTo(a, b - Hpx - 12); P.ctx.stroke(); P.ctx.restore();
      const win = p.mode === 'pulse' ? Math.max(4, 3 * p.L / p.v) : Math.min(20, 4 / p.f);
      scopeTrace(P, a, b, tt => disp(p, xp, tt), t, { win, Hpx, valPx: z => z * sc, color: M.vec.weight, grow: g, gap: 0 });
    }
    // Lunghezza della corda, dopo la traccia: il suo riquadro non deve coprire il valore.
    const inPlane = P.S;
    if (V) P.S = (x, y) => P.flat(...V.p(x, y, G.z1));   // sul bordo davanti del piano
    brace(P, [L, yL0], [0, yL0], symVal(P, 'L', uq('m', L)), { side: 1, gap: 6, grow: S.grow('L', 0.8), color: M.text, alpha: 0.55 });
    P.S = inPlane;
    if (!V) { P.circle(xp, yp, 6, { fill: 'weight' }); P.handle(xp, yp, ui.active === 'xp'); }
  },

  // Condizione mostrata sulla scena: risonanza oppure no, e come torna l'impulso (solo dopo la riflessione).
  regime(s, p) { const c = this.condition(s, p); return c && { up: guided() ? 24 : 0, ...c }; },   // in lezione sopra i numeri dell'asse
  condition(s, p) {
    if (p.mode === 'pulse') {
      if (s.t * p.v < p.L + p.v * p.tp / 2) return null;
      return p.end === 'fixed'
        ? { key: 'inv', color: 'weight', title: '\\text{Estremo fisso: torna capovolto}' }
        : { key: 'same', color: 'normal', title: '\\text{Estremo libero: torna dritto}' };
    }
    if (guided() && !p.showEnv) return null;   // la risonanza arriva solo negli ultimi passi, con l'inviluppo
    const n = modeOf(p);
    return n
      ? { key: 'res', color: 'acc', title: '\\text{Risonanza: onda stazionaria ampia}', why: `f=f_{${n}}` }
      : { key: 'off', title: '\\text{Fuori risonanza}', why: 'f\\ne f_n\\text{: ampiezza piccola}' };
  },

  formulas(s, p) {
    const lam = p.v / p.f, T = 1 / p.f, fixed = p.end === 'fixed';
    const f1 = f1Of(p);
    const nRes = p.mode === 'wave' ? modeOf(p) : null, onRes = nRes != null;
    const W = t => C('vel', t);
    return [
      { h: 'Onda' },
      { tex: `v=${uq('m/s', p.v)}\\qquad f=${uq('Hz', p.f)}\\qquad T=\\dfrac1f=${uq('s', T)}` },
      { key: true, tex: `${W('\\lambda')}=\\dfrac{v}{${C('acc', 'f')}}=${uq('m', lam)}` },
      p.mode === 'pulse' && { key: true, tex: `${W('t_{\\text{andata e ritorno}}')}=\\dfrac{2L}{v}=${uq('s', 2 * p.L / p.v)}` },
      { h: fixed ? 'Onde stazionarie (estremi fissi)' : 'Onde stazionarie (un estremo libero)' },
      fixed
        ? { key: p.mode === 'wave', tex: `f_n=n\\,\\dfrac{v}{2L}=n\\cdot${uq('Hz', f1, 3)}\\qquad L=n\\,\\dfrac{\\lambda}{2}` }
        : { key: p.mode === 'wave', tex: `f_n=(2n-1)\\,\\dfrac{v}{4L}=(2n-1)\\cdot${uq('Hz', f1, 3)}` },
      p.mode === 'wave' && { tex: onRes ? `f=f_{${nRes}}:\\ \\text{risonanza, onda stazionaria}` : `f\\neq f_n:\\ \\text{fuori risonanza, ampiezza più piccola}`, cls: onRes ? 'warn' : '' },
      { h: 'Istante attuale' },
      { tex: `t=${uq('s', s.t)}\\qquad ${C('weight', 'y')}(${tn(Math.min(p.xp, p.L), 1)})=${uq('m', disp(p, Math.min(p.xp, p.L), s.t))}` },
    ].filter(Boolean);
  },

  // Le prove sulla frequenza usano v = 20 m/s: le f_n distano 1 Hz e sul cursore si prendono a mano.
  lesson: {
    base: { mode: 'wave', end: 'fixed', v: 5, f: 0.75, A: 0.05, tp: 0.4, L: 10, loss: 8, xp: 6, tMax: 60, showEnv: false, showTrace: true },
    steps: [
      { title: 'Viaggia la forma, non la corda', play: true, set: { mode: 'pulse', A: 0.3, loss: 3 }, stop: s => s.t >= 1.8,
        say: 'L’impulso corre verso destra, ma il punto rosso sale, scende e torna dov’era. Ogni pezzo di corda si muove solo in verticale: è un’onda trasversale.' },
      { title: 'Contro una parete', play: true, set: { mode: 'pulse', A: 0.3, loss: 3 }, stop: s => s.t >= 3.6,
        say: 'L’ultimo punto è legato e non può muoversi. La parete tira la corda dalla parte opposta e l’impulso torna capovolto.' },
      { title: 'Se l’estremo è libero', play: true, set: { mode: 'pulse', end: 'free', A: 0.3, loss: 3 }, stop: s => s.t >= 3.6,   // prima che arrivi al vibratore e si capovolga
        say: 'Ora l’ultimo punto scorre lungo l’asta. Quando arriva l’impulso si alza quasi il doppio degli altri, e l’impulso torna dritto.' },
      { title: 'La lunghezza d’onda', play: true, set: { f: 1, A: 0.2, loss: 50 }, stop: s => s.t >= 1.95, sym: 'f',
        say: 'Se la sorgente continua a oscillare, le creste si susseguono a distanza $\\lambda$. In un periodo $T = \\frac{1}{f}$ l’onda avanza proprio di $\\lambda$, quindi $v = \\lambda f$: qui $\\lambda = 5$ m.' },
      { title: 'Più in fretta, più fitte', play: true, set: { f: 0.5, A: 0.2, loss: 50 }, sym: 'f',
        say: 'La sorgente fa mezza oscillazione al secondo e l’onda è lunga 10 m, quanto tutta la corda.',
        goal: { ask: 'Prova tu: cambia $f$ finché $\\lambda$ è più corta di 2,5 m.', only: ['f'], test: p => p.v / p.f < 2.5 - 1e-9,
          ok: 'Serve più di 2 Hz. La velocità è rimasta la stessa, 5 m/s: la decide la corda, non chi la scuote.' } },
      { title: 'L’onda che non viaggia', play: true, set: { v: 20, f: 3, xp: 5 },
        say: 'L’onda che va e quella riflessa che torna si sommano. Dopo qualche riflessione le creste non avanzano più: ogni punto oscilla sul posto. È un’onda stazionaria.' },
      { title: 'Nodi e ventri', play: true, set: { v: 20, f: 3, xp: 5 },
        say: 'Il punto rosso ora è su un ventre, dove l’oscillazione è massima. Fra un ventre e l’altro c’è un nodo, che resta fermo.',
        goal: { ask: 'Prova tu: trascina il punto rosso su un nodo, lontano dagli estremi.', only: ['xp'], test: p => [10 / 3, 20 / 3].some(x => Math.abs(p.xp - x) <= 0.2),
          ok: 'La traccia si appiattisce. Due nodi vicini distano mezza lunghezza d’onda: qui 3,33 m.' } },
      { title: 'Le frequenze giuste', play: true, set: { v: 20, f: 2.5, showEnv: true }, sym: 'f',
        say: 'I due estremi sono nodi, quindi nella corda deve starci un numero intero di mezze onde: $L = n\\,\\frac{\\lambda}{2}$. Solo allora le riflessioni si rinforzano.',
        goal: { ask: 'Prova tu: cambia $f$ finché l’onda è ampia e ha due ventri.', only: ['f'], test: p => modeOf(p) === 2,
          ok: 'A 2 Hz. La corda risuona a 1, 2, 3 Hz e così via: sono le sue armoniche, $f_n = n\\,\\frac{v}{2L}$' } },
      { title: 'Un estremo libero cambia le note', play: true, set: { end: 'free', v: 20, f: 1.5, showEnv: true },
        say: 'All’estremo libero c’è un ventre, non un nodo. Nella corda ci sta un numero dispari di quarti d’onda: qui tre, a 1,5 Hz.' },
    ],
  },

  theory: `
<h2>Onde su una corda</h2>
<p>Se scuoti l'estremo di una corda tesa, la perturbazione si propaga lungo la corda con velocità $v$: ogni punto si muove solo <b>su e giù</b>, mentre la forma viaggia in orizzontale. È un'onda <b>trasversale</b>. Segui il punto rosso: non avanza mai.</p>
<p>La velocità dipende solo dalla corda: dalla tensione $T$ e dalla massa per unità di lunghezza $\\mu$,</p>
$$v = \\sqrt{\\frac{T}{\\mu}}$$

<h3>Onde periodiche</h3>
<p>Se la sorgente oscilla di moto armonico con frequenza $f$, sulla corda compare un'onda sinusoidale. La distanza tra due creste è la <b>lunghezza d'onda</b> $\\lambda$: in un periodo $T = 1/f$ l'onda avanza proprio di $\\lambda$, quindi</p>
$$v = \\lambda f \\qquad \\lambda = \\frac{v}{f}$$

<h3>Riflessione</h3>
<p>Quando un impulso arriva in fondo alla corda torna indietro:</p>
<ul>
  <li>su un <b>estremo fisso</b> torna <b>capovolto</b> (la parete tira la corda in verso opposto);</li>
  <li>su un <b>estremo libero</b> torna <b>dritto</b>, e nell'istante della riflessione l'estremo si alza il doppio.</li>
</ul>

<h3>Sovrapposizione e onde stazionarie</h3>
<p>Due onde che si incontrano si <b>sommano</b> punto per punto (principio di sovrapposizione), poi proseguono come se nulla fosse. L'onda che va e quella riflessa che torna si sovrappongono e danno un'<b>onda stazionaria</b>, con punti sempre fermi (<b>nodi</b>) e punti che oscillano al massimo (<b>ventri</b>). Per frequenze particolari ogni riflessione arriva in accordo con la precedente e l'ampiezza cresce molto: è la <b>risonanza</b>. Accendi «Inviluppo».</p>
<p>Con due estremi fissi in ciascun estremo c'è un nodo, e nella corda devono stare un numero intero di mezze lunghezze d'onda:</p>
$$L = n\\,\\frac{\\lambda}{2} \\qquad f_n = n\\,\\frac{v}{2L} \\qquad n = 1, 2, 3, \\dots$$
<p>Con un estremo libero (un ventre) ci stanno un numero dispari di quarti d'onda: $f_n = (2n - 1)\\,v/(4L)$.</p>
<div class="box">Con due estremi fissi le $f_n$ sono le <b>armoniche</b> della corda, quelle che suona una corda di chitarra. Due nodi consecutivi distano $\\lambda/2$.</div>

<h3>Prova con la simulazione</h3>
<ol>
  <li>Manda un impulso su un estremo fisso e poi su uno libero: come torna?</li>
  <li>Raddoppia la frequenza: cosa succede a $\\lambda$? E alla velocità?</li>
  <li>Con $v = 5$ m/s e $L = 10$ m, quali frequenze fanno risuonare la corda? Verifica con l'inviluppo.</li>
  <li>Metti il punto segnato su un nodo: cosa mostra il grafico?</li>
</ol>

<h3>Esercizi</h3>
<details><summary>1. Un'onda ha frequenza 4 Hz e lunghezza d'onda 0,5 m. Quanto è veloce?</summary>
<p>$v = \\lambda f = 2$ m/s.</p></details>
<details><summary>2. Una corda di chitarra lunga 65 cm vibra in fondamentale a 110 Hz. Quanto vale $v$?</summary>
<p>$\\lambda_1 = 2L = 1{,}3$ m; $v = \\lambda_1 f_1 = 143$ m/s.</p></details>
<details><summary>3. Nella corda dell'esercizio 2, a che frequenza vibra la terza armonica? Quanti nodi ha?</summary>
<p>$f_3 = 330$ Hz; 4 nodi (i due estremi più due interni).</p></details>
`,
};
