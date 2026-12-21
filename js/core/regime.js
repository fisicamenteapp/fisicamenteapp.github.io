import { tex, texBox } from './manim.js';

// Condizioni sulla scena: quando un parametro supera una soglia, il nome della nuova condizione sostituisce il precedente.
// L'esperimento espone regime(s, p) → { key, title, why, color } oppure null: key cambia solo al passaggio di soglia
// (i numeri dentro why possono aggiornarsi a ogni fotogramma), color è un colore di grandezza (M.vec) o assente.
const IN = 0.5, OUT = 0.22, SHIFT = 10;
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const smooth = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

export class RegimeNote {
  constructor() { this.reset(); }
  reset() { this.cur = null; this.old = null; }

  draw(P, c, now = performance.now() / 1000) {
    if (c?.key !== this.cur?.c.key) {
      // Quella che esce sfuma dalla trasparenza che aveva: cambi rapidi col cursore non lampeggiano.
      if (this.cur) this.old = { c: this.cur.c, t0: now, a: this.alpha(now) };
      this.cur = c ? { c, t0: now + (this.old && now - this.old.t0 < OUT ? OUT * 0.6 : 0) } : null;
    } else if (c) this.cur.c = c;
    const still = calm();
    if (this.old && !still) {
      const a = this.old.a * (1 - smooth((now - this.old.t0) / OUT));
      if (a > 0.01) this.lines(P, this.old.c, a, 0); else this.old = null;
    }
    if (this.cur) { const a = still ? 1 : this.alpha(now); if (a > 0.01) this.lines(P, this.cur.c, a, (1 - a) * SHIFT); }
  }

  alpha(now) { return this.cur ? smooth((now - this.cur.t0) / IN) : 0; }

  // In basso a sinistra nell'area libera, sopra «Annota»: in alto ci sono cursori e formule chiave. Su schermi stretti la scritta rimpicciolisce per starci.
  lines(P, c, alpha, dy) {
    const M = P.M, pad = P.cam.padFn?.() ?? { bottom: 124, left: 24, right: 24 }, x = pad.left + 8, w = P.cam.w - pad.right - x - 8;
    if (w < 120) return;
    const rows = [[c.title, 19, M.vec[c.color] ?? M.text], [c.why, 15, M.text]].filter(r => r[0]).map(([src, size, color]) => {
      const B = texBox(P, src, size), k = Math.min(1, w / B.w);
      return { src, size: size * k, color, w: B.w * k, top: B.top * k, bot: B.bot * k };
    });
    // Impilate dal basso secondo l'ingombro vero: una frazione alta spinge in su il titolo invece di finire sotto «Annota».
    let y = P.cam.h - pad.bottom - 26 + dy;
    for (const r of [...rows].reverse()) { r.y = y - r.bot; y = r.y + r.top - 8; }
    // Velo del colore di fondo: il testo resta leggibile sopra terreno, onde e pianeti.
    const { ctx } = P, h = P.cam.h - pad.bottom - 26 + dy - y;
    ctx.save();
    ctx.globalAlpha *= 0.78 * alpha; ctx.fillStyle = M.bg; ctx.beginPath();
    const box = [x - 8, y - 1, Math.max(...rows.map(r => r.w)) + 16, h + 8];
    ctx.roundRect ? ctx.roundRect(...box, 8) : ctx.rect(...box);
    ctx.fill(); ctx.restore();
    for (const r of rows) tex(P, x, r.y, r.src, { size: r.size, color: r.color, align: 'left', halo: M.bg, alpha });
  }
}
