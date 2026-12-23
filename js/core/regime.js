import { tex, texBox } from './manim.js';
import { freeStrip } from './strip.js';

// Condizioni sulla scena: quando un parametro supera una soglia, il nome della nuova condizione sostituisce il precedente.
// L'esperimento espone regime(s, p) → { key, title, why, color } oppure null: key cambia solo al passaggio di soglia
// (i numeri dentro why possono aggiornarsi a ogni fotogramma), color è un colore di grandezza (M.vec), un #rrggbb o assente;
// up (px, facoltativo) alza la scritta dove in basso passa già un asse; strip: true la mette in alto, tra i cursori e le formule
// (quando in basso c'è un corpo pieno, come la Terra); se lì non c'è posto torna in basso.
const IN = 0.5, OUT = 0.22, SHIFT = 10;
const hueOf = (M, k) => M.vec[k] ?? (k?.[0] === '#' ? k : M.text);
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

  // In alto a sinistra (c.top: y in px), dove la formula trascinabile ha preso il posto dei cursori; a destra dei numeri dell'asse.
  head(P, c, alpha, dy, w, x = (P.cam.padFn?.().left ?? 24) + 68) {
    const M = P.M;
    let y = c.top - dy;
    for (const [src, size, color] of [[c.title, 19, hueOf(M, c.color)], [c.why, 15, M.text]]) {
      if (!src) continue;
      const B = texBox(P, src, size), k = Math.min(1, (w - 68) / B.w);
      tex(P, x, y - B.top * k, src, { size: size * k, color, align: 'left', halo: M.bg, alpha });
      y += (B.bot - B.top) * k + 9;
    }
  }

  // In basso a sinistra nell'area libera, sopra «Annota»: in alto ci sono cursori e formule chiave. Su schermi stretti la scritta rimpicciolisce per starci.
  lines(P, c, alpha, dy) {
    const M = P.M, pad = P.cam.padFn?.() ?? { bottom: 124, left: 24, right: 24 }, x = pad.left + 8, w = P.cam.w - pad.right - x - 8;
    if (w < 120) return;
    if (c.strip) {
      const Z = freeStrip(P.cam), room = Z.x1 - Z.x0 - 24;
      if (room >= 170) { this.head(P, { ...c, top: Z.top + 14 }, alpha, dy, room + 68, Z.x0 + 12); return; }
    }
    if (c.top != null && !c.strip) { this.head(P, c, alpha, dy, w); return; }
    const rows = [[c.title, 19, hueOf(M, c.color)], [c.why, 15, M.text]].filter(r => r[0]).map(([src, size, color]) => {
      const B = texBox(P, src, size), k = Math.min(1, w / B.w);
      return { src, size: size * k, color, w: B.w * k, top: B.top * k, bot: B.bot * k };
    });
    // Impilate dal basso secondo l'ingombro vero: una frazione alta spinge in su il titolo invece di finire sotto «Annota».
    let y = P.cam.h - pad.bottom - 26 - (c.up ?? 0) + dy;
    for (const r of [...rows].reverse()) { r.y = y - r.bot; y = r.y + r.top - 8; }
    for (const r of rows) tex(P, x, r.y, r.src, { size: r.size, color: r.color, align: 'left', halo: M.bg, alpha });
  }
}
