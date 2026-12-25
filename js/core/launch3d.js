// Pezzi comuni alle scene di lancio in 3D (moto parabolico, esplosione in volo) e righello sul bordo di un piano d'appoggio.
import { tn, niceStep } from './math.js';
import { tex, isAxesShown } from './manim.js';
import { unitView } from './units.js';

export const FIELD = ['#4c6a50', '#93a67b'];   // terreno: tema scuro, tema chiaro

// Lanciatore: cassa dietro la palla, due bracci col perno all'altezza del centro della palla, due guide ai lati e uno spintore. La palla non tocca le guide.
export function launcher(out, r, y, th, z, dark) {
  const color = dark ? '#59627a' : '#7d7a72', c = Math.cos(th), n = Math.sin(th), at = (u, w) => [u * c, y + u * n, z + w];
  out.boxes.push({ c: [-3.1 * r, y + 0.1 * r, z], s: [3 * r, 2.2 * r, 3.9 * r], color });
  for (const k of [-1, 1]) {
    out.rods.push({ a: [-2 * r, y, z + k * 1.62 * r], b: [0.35 * r, y, z + k * 1.62 * r], r: 0.26 * r, color: 'steel' }, { a: [0, y, z + k * 1.5 * r], b: [0, y, z + k * 2 * r], r: 0.52 * r, color });
    out.rods.push({ a: at(-1.1 * r, k * 1.22 * r), b: at(4.6 * r, k * 1.22 * r), r: 0.28 * r, color: dark ? '#a4adc2' : '#b3aea2' });
  }
  out.rods.push({ a: at(-1.32 * r, 0), b: at(-1.02 * r, 0), r: 0.75 * r, color: 'steel' });
}

// Righe di x sul piano di quota y, dal bordo dietro (zb) a quello davanti (z), con i numeri incisi sulla faccia davanti, alta h.
//   from: prima x segnata; mark: una riga più forte a quella x. Chiede P.flat (proiezione piatta) e P.S già sulla camera 3D.
export function ruler(P, V, { y, h, z, zb, from = -1e9, to = 1e9, mark = 0, lines = true }) {
  const { cam, ctx } = P, M = P.M;
  if (!isAxesShown() || !cam.padFn || document.body.classList.contains('deriving')) return;
  const pad = cam.padFn(), st = niceStep(80 / cam.scale), U = unitView('m'), { x0, x1 } = cam.bounds(), dec = Math.max(0, -Math.floor(Math.log10(st * U.f) + 1e-9));
  const across = (x, o) => P.line([zb, z].map(w => V.unproject(...V.p(x, y, w), 0)), o);
  for (let i = Math.ceil(Math.max(from, x0 - st) / st - 1e-9); i * st <= Math.min(to, x1 + st) + 1e-9; i++) {
    const a = P.flat(...V.p(i * st, y, z)), b = P.flat(...V.p(i * st, y - h, z)), at = k => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    if (lines) across(i * st, { color: 'text', width: 1, alpha: 0.22 });   // la riga attraversa il piano: si legge la x anche in prospettiva
    if (a[0] < pad.left + 14 || a[0] > cam.w - pad.right - 14) continue;
    ctx.save(); ctx.strokeStyle = M.text; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...at(0.22)); ctx.stroke(); ctx.restore();
    tex(P, ...at(0.62), `${tn(i * st * U.f, dec)}${i === 0 ? `\\ \\mathrm{${U.name}}` : ''}`, { size: 13, color: M.text, alpha: 0.9 });
  }
  if (mark) across(mark, { color: 'text', width: 2, alpha: 0.7 });
}
