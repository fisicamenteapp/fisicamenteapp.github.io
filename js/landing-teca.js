// Fa girare un esperimento vero dell'app dentro la teca della Home: stesso init, step e draw, senza il resto dell'interfaccia.
// L'inquadratura è quella delle miniature (landing-pose.js): il passaggio dalla figura ferma a quella che si muove non si nota.
import { Camera } from './core/camera.js';
import { Painter, readColors, drawGrid } from './core/render.js';
import { setAxesShown, setGrid2d } from './core/manim.js';
import { store } from './core/store.js';
import * as m3 from './core/manim3d.js';
import { solidKit } from './core/solid3d.js';
import { SCENE } from './landing-pose.js';

const noop = () => {};
// Alcuni esperimenti salvano la scena dell'utente (costruttore, cariche, campi) e le preferenze di vista: qui si lavora in una memoria a parte.
const mem = {}; store.get = (k, d) => mem[k] ?? d; store.set = (k, v) => { mem[k] = v; };
solidKit.COL.ground = ['#0c0c0e', '#f2ede1'];   // pavimento quasi del colore della pagina: resta l'ombra, sparisce il riquadro

export class Teca {
  constructor(box, gl, ink) {
    this.box = box; this.gl = gl; this.ink = ink; this.ctx = ink.getContext('2d'); this.exp = null; const cam = this.cam = new Camera();
    this.api = new Proxy({ cam, ink: { strokes: [], draw: noop }, running: true, areas: [], isFresh: () => false, view: () => null, live: () => null, has: () => false }, { get: (o, k) => (k in o ? o[k] : noop) });
    // Qualche esperimento aggiunge pulsanti alla pagina: qui non servono.
    new MutationObserver(l => { for (const r of l) for (const n of r.addedNodes) if (n.nodeType === 1) n.style.display = 'none'; }).observe(document.body, { childList: true });
  }

  async load(id) { return (await import(`./experiments/${id}.js`)).default; }

  open(e) {
    this.close(); const set = this.set = SCENE[e.id] ?? {}, pre = set.pre && e.presets.find(q => q.label.startsWith(set.pre));
    const p = this.p = Object.fromEntries((e.params ?? []).map(q => [q.key, q.value])); this.exp = e;
    setAxesShown(!!set.assi); setGrid2d(!!set.griglia);
    if ('show3d' in p) p.show3d = true; Object.assign(p, pre?.values, set.p); if (e.flatKey && p.show3d) p[e.flatKey] = false;
    for (const k in { ...pre?.values, ...set.p }) e.coerce?.(p, k);
    this.colors = readColors(); e.mount?.(this.api); pre?.apply?.(this.api); set.dopo?.(mem);
    // Solo la parte di tela che si vede nella miniatura: le due tele si allargano e si spostano dentro il riquadro.
    const [cx, cy, z] = set.taglio ?? [0.5, 0.5, 1]; this.zoom = z;
    for (const c of [this.gl, this.ink]) Object.assign(c.style, { width: `${100 / z}%`, height: `${100 / z}%`, left: `${-(cx - z / 2) / z * 100}%`, top: `${-(cy - z / 2) / z * 100}%` });
    this.restart();
  }
  restart() {
    const { exp: e, p } = this, h = e.dt ?? 1 / 240, s = this.s = e.init(p), T = (this.set.t ?? 0) * (e.timeScale?.(s, p) ?? 1);
    for (let t = 0; t < T && !e.done?.(s, p); t += h) e.step(s, h, p);
    this.acc = this.rest = 0; this.ended = false;
  }
  close() { try { this.exp?.unmount?.(this.api); } catch (err) { console.warn(err); } this.exp = null; m3.begin3dFrame(); m3.hide3d(); }

  size(cssWidth, dpr) {
    const w = this.w = this.set.vis ?? 340, h = this.h = Math.round(w * 0.75), k = this.k = Math.min(cssWidth / this.zoom * dpr, 1500) / w;
    this.ink.width = w * k; this.ink.height = h * k; this.cam.setViewport(w, h); m3.resize3d(w, h, k);
    const pad = { top: 8, right: 8, bottom: 8, left: 8 }, b = this.set.box, v = b ? { xmin: b[0], xmax: b[1], ymin: b[2], ymax: b[3] } : this.exp.view(this.p, this.s);
    this.cam.padFn = () => pad; Object.assign(this.cam, { cz: 0 }, this.cam.target(v, pad), { fly: null, fitted: true }); this.cam.cz ??= 0; this.cam.baseScale = this.cam.scale;
  }

  // Un fotogramma. Finita una corsa, l'oggetto resta fermo un momento e riparte da capo.
  frame(dt) {
    const { exp: e, s, p, ctx, cam, k, colors } = this; if (!e) return;
    if (dt && this.ended) { this.rest += dt; if (this.rest > 1.4) { this.restart(); return this.frame(0); } }
    else if (dt && e.step) {
      const h = e.dt ?? 1 / 240; this.acc += dt * (e.timeScale?.(s, p) ?? 1); let n = 0;
      while (this.acc >= h && n++ < 4000) { e.step(s, h, p); this.acc -= h; if (e.done?.(s, p)) { this.acc = 0; this.ended = true; } }
    }
    m3.begin3dFrame(); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, this.w, this.h);
    if (e.drawBackground) e.drawBackground(ctx, cam, colors); else drawGrid(ctx, cam, colors, false);
    const P = new Painter(ctx, cam, colors); P.handleAlpha = () => 0; P.handle = P.sizeHandle = noop;
    e.draw(P, s, p, { active: null, api: this.api, size: () => 1, sel: null, past: [], sym: null, deriving: null });
    const solid = m3.is3dActive(); m3.end3dFrame();
    this.box.classList.toggle('solid', solid); this.ink.style.visibility = solid && !this.set.ink ? 'hidden' : '';   // sul modello pieno niente quote: qui si guarda l'oggetto
  }
}
