// Fascia libera in alto al centro della scena, tra i cursori (a sinistra) e le formule chiave (a destra):
// qui stanno la condizione attuale e le indicazioni «quale parametro cambia cosa».
import { tex, texBox } from './manim.js';
import { rate01 } from './annot.js';

let memo = null;
const rectOf = id => {
  const e = document.getElementById(id);
  if (!e || e.classList.contains('hidden')) return null;
  const r = e.getBoundingClientRect();
  return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' ? r : null;
};
// { x0, x1: lati della fascia · top: inizio · clear: quota sotto cui la scena è libera a tutta larghezza } in px.
// Senza pannelli sullo schermo (istantanee) la fascia è tutta la larghezza. Le misure del DOM si rifanno ogni 0,15 s.
export function freeStrip(cam, snap = false) {
  const pad = cam.padFn?.() ?? { top: 16, right: 16, bottom: 16, left: 16 };
  const all = { x0: pad.left, x1: cam.w - pad.right, top: pad.top, clear: pad.top };
  if (snap || !cam.padFn || typeof document === 'undefined') return all;
  const now = performance.now(), key = `${cam.w}|${cam.h}|${pad.left}|${pad.right}|${pad.top}`;
  if (memo && memo.key === key && now - memo.t < 150) return memo.v;
  const v = { ...all };
  const L = rectOf('keyParams');
  if (L && L.left < cam.w * 0.4 && L.top < cam.h * 0.5) { v.x0 = Math.max(v.x0, L.right + 14); v.clear = Math.max(v.clear, L.bottom + 10); }
  for (const id of ['inspector', 'teachRow', 'pins']) {
    const r = rectOf(id);
    // Ispettore aperto: lo spazio è già tolto da padFn, quindi non è un ostacolo.
    if (!r || r.left >= cam.w - pad.right - 4 || r.top > cam.h * 0.5 || r.bottom > cam.h * 0.7) continue;
    if (r.left > cam.w * 0.4) v.x1 = Math.min(v.x1, r.left - 14);
    v.clear = Math.max(v.clear, r.bottom + 10);
  }
  memo = { t: now, key, v };
  return v;
}

// Righe centrate nella fascia: [{ tex, size, color, key }]. Una riga troppo larga rimpicciolisce per starci.
// Restituisce la quota (px) sotto l'ultima riga.
export function stripLines(P, S, Z, rows, y = Z.top + 4) {
  const w = Z.x1 - Z.x0 - 8, x = (Z.x0 + Z.x1) / 2;
  for (const r of rows) {
    const B = texBox(P, r.tex, r.size), k = Math.min(1, w / B.w), h = (B.bot - B.top) * k;
    tex(P, x, y - B.top * k, r.tex, { size: r.size * k, color: r.color ?? P.M.text, halo: P.M.bg, alpha: rate01(S.grow('strip:' + (r.key ?? r.tex), 0.5)) });
    y += h + 9;
  }
  return y;
}
// Indicazione su un parametro: simbolo nel suo colore, poi l'effetto in parole.
export const hint = (P, sym, color, text) => ({ tex: `\\color{${color}}{${sym}}\\text{: ${text}}`, size: 13, color: P.M.text, key: 'h:' + sym });
