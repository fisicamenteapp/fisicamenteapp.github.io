// Fa girare un esperimento vero dell'app dentro una finestrella della teca: stesso init, step e draw, senza il resto dell'interfaccia.
// Serve sia ad animare l'oggetto scelto sia a preparare le immagini ferme (landing-genera.py teca), così le due cose coincidono.
import { Camera } from '../js/core/camera.js';
import { Painter, readColors } from '../js/core/render.js';
import { drawGrid } from '../js/core/render.js';
import { store } from '../js/core/store.js';
import * as m3 from '../js/core/manim3d.js';
import { solidKit } from '../js/core/solid3d.js';
import { SCENE } from './landing-b-scene.js';

const noop = () => {};
// Alcuni esperimenti salvano la scena dell'utente (costruttore, cariche, campi): qui si lavora in una memoria a parte, la sua non si tocca.
const mem = {}; store.get = (k, d) => mem[k] ?? d; store.set = (k, v) => { mem[k] = v; };
const api = cam => new Proxy({ cam, ink: { strokes: [], draw: noop }, running: true, areas: [], isFresh: () => false, view: () => null, live: () => null, has: () => false }, { get: (o, k) => (k in o ? o[k] : noop) });

const FLAT = v => !v.p.show3d && !['charges', 'bfield', 'stars'].includes(v.exp.id);   // va su una lastra, che è più stretta della figura
// Il pavimento delle scene piene qui è quasi del colore della pagina: resta l'ombra, sparisce il riquadro.
solidKit.COL.ground = ['#101115', '#f0ebde'];

export class Vivo {
  constructor(gl, ink) { this.gl = gl; this.ink = ink; this.ctx = ink.getContext('2d'); this.cam = new Camera(); this.api = api(this.cam); this.exp = null;
    // Qualche esperimento aggiunge pulsanti alla pagina: qui non servono.
    new MutationObserver(l => { for (const r of l) for (const n of r.addedNodes) if (n.nodeType === 1) n.style.display = 'none'; }).observe(document.body, { childList: true });
  }

  async load(id) {
    const { default: exp } = await import(`../js/experiments/${id}.js`);
    return exp;
  }
  open(exp) {
    this.close();
    const set = this.set = SCENE[exp.id] ?? {};
    this.exp = exp; this.p = Object.fromEntries((exp.params ?? []).map(q => [q.key, q.value]));
    if ('show3d' in this.p) this.p.show3d = true;
    Object.assign(this.p, set.p);
    if (exp.flatKey && this.p.show3d) this.p[exp.flatKey] = false;
    for (const k in set.p ?? {}) exp.coerce?.(this.p, k);
    this.colors = readColors(); exp.mount?.(this.api); if (set.preset) { exp.presets.find(q => q.label.startsWith(set.preset)).apply(this.api); } set.after?.(mem); this.restart(); this.fitted = false;
  }
  restart() { this.s = this.exp.init(this.p); this.acc = 0; this.rest = 0; this.advance(this.set.t ?? 0); }
  close() { try { this.exp?.unmount?.(this.api); } catch (e) { console.warn(e); } this.exp = null; m3.begin3dFrame(); m3.hide3d(); }

  size(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr; this.ink.width = w * dpr; this.ink.height = h * dpr; this.cam.setViewport(w, h); m3.resize3d(w, h, dpr); this.fitted = false;
  }
  fit() {
    const pad = { top: 14, right: 14, bottom: 14, left: 14, ...(FLAT(this) ? { left: 58, right: 58, top: 26 } : {}), ...this.set.pad }; this.cam.padFn = () => pad;
    const v = this.set.box ? { xmin: this.set.box[0], xmax: this.set.box[1], ymin: this.set.box[2], ymax: this.set.box[3] } : this.exp.view(this.p, this.s);
    this.cam.fit(v); this.cam.fly = null; const t = this.cam.target(v); Object.assign(this.cam, { cx: t.cx, cy: t.cy, scale: t.scale, cz: t.cz ?? 0, fitted: true, baseScale: t.scale }); this.fitted = true;
  }
  advance(dt) {
    const e = this.exp; if (!e?.step) return;
    const h = e.dt ?? 1 / 240; this.acc += dt * (e.timeScale?.(this.s, this.p) ?? 1); let n = 0;
    while (this.acc >= h && n++ < 4000) { e.step(this.s, h, this.p); this.acc -= h; if (e.done?.(this.s, this.p)) { this.acc = 0; this.ended = true; break; } }
  }
  // Un fotogramma. Finita una corsa, l'oggetto resta fermo un momento e riparte da capo.
  frame(dt) {
    const e = this.exp; if (!e) return;
    if (dt) { if (this.ended) { this.rest += dt; if (this.rest > 1.4) { this.ended = false; this.restart(); e.mount?.(this.api); } } else this.advance(dt); }
    if (!this.fitted) this.fit();
    const { ctx, cam, dpr, colors, set } = this;
    m3.begin3dFrame(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, this.w, this.h);
    if (e.drawBackground) e.drawBackground(ctx, cam, colors); else drawGrid(ctx, cam, colors, false);
    const P = new Painter(ctx, cam, colors); P.handleAlpha = () => 0; P.handle = P.sizeHandle = noop;
    const ink = set.ink ?? false;
    e.draw(P, this.s, this.p, { active: null, api: this.api, size: () => 1, sel: null, past: [], sym: null, deriving: null });
    set.sketch?.(P, this.w, this.h);
    this.solid = m3.is3dActive(); m3.end3dFrame();
    if (this.solid && !ink) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.ink.width, this.ink.height); }   // sul modello pieno niente quote né etichette: qui si guarda l'oggetto
  }
}
