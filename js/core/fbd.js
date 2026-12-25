// Diagramma di corpo libero per gli esperimenti pronti, come nel costruttore.
// Un esperimento dichiara i suoi corpi con exp.bodies(s, p, { scale, size }):
//   [{ key, name, x, y, rPx, m, forces: [{ name, fx, fy, color }], a: [ax, ay], v: [vx, vy],
//      proj?: (x, y, z) → [X, Y], z?, noResize?, note? }]
// (x, y) è il centro disegnato (in 3D già proiettato), rPx il raggio d'ingombro per il tocco. proj, se c'è,
// proietta le direzioni delle forze (vista 3D): le componenti restano nel piano dell'esperimento.
// Toccando un corpo, main.js lo seleziona e qui si disegnano le sue forze, la velocità e la scia a richiesta.
import { palette, tex, arrowS, glowStroke } from './manim.js';
import { arrowPx } from './annot.js';
import { tn } from './math.js';
import { uq } from './units.js';
import { fc } from './annot.js';

// Punta di un vettore lungo L px nella direzione (ux, uy) del piano, tenendo conto dell'eventuale proiezione 3D.
function tipPx(P, b, ux, uy, L) {
  const [a, c] = P.S(b.x, b.y);
  if (!b.proj) return [a + ux * L, c - uy * L];
  // Direzione proiettata: si proietta un piccolo passo e si normalizza sullo schermo.
  const z = b.z ?? 0, [x0, y0] = b.proj(b.wx ?? 0, b.wy ?? 0, z), [x1, y1] = b.proj((b.wx ?? 0) + ux * 0.01, (b.wy ?? 0) + uy * 0.01, z);
  const dx = (x1 - x0) * P.cam.scale, dy = -(y1 - y0) * P.cam.scale, n = Math.hypot(dx, dy) || 1;
  return [a + dx / n * L, c + dy / n * L];
}

// Le forze sul corpo selezionato: frecce dal centro, scala compressa comune (la più intensa è la più lunga).
// Simboli da accendere sul corpo toccato, per gli esperimenti che dichiarano solo `forces` (chi ha `picks` suoi disegna da sé).
// st = { off, on }: forze spente e voci in più accese ('sum', 'v', 'trail'). Le forze partono accese.
// `scene: ['v']` nel corpo = quella freccia è già sulla scena, niente simbolo doppio.
export const pickState = () => ({ off: new Set(), on: new Set() });
export function autoPicks(b, st, { hue, trail }) {
  const fs = (b.forces ?? []).filter(f => Math.hypot(f.fx, f.fy) > 1e-9), own = b.scene ?? [];
  const flip = (set, k) => () => { set.has(k) ? set.delete(k) : set.add(k); };
  const out = fs.map(f => ({ id: f.name, tex: f.name, color: hue(f.color), on: !st.off.has(f.name), run: flip(st.off, f.name) }));
  if (fs.length > 1) out.push({ id: 'sum', tex: '\\Sigma F', color: hue('acc'), on: st.on.has('sum'), run: flip(st.on, 'sum') });
  if (b.v && !own.includes('v')) out.push({ id: 'v', tex: 'v', color: hue('vel'), on: st.on.has('v'), run: flip(st.on, 'v') });
  if (!b.noTrail) out.push({ id: 'trail', tex: '\\text{scia}', color: hue('text'), on: trail.on, run: trail.run });
  return out;
}
// Frecce accese: tutte le forze del corpo nella stessa scala, così si confrontano a occhio.
export function drawPicks(P, b, st) {
  const fs = (b.forces ?? []).filter(f => Math.hypot(f.fx, f.fy) > 1e-9), show = fs.filter(f => !st.off.has(f.name));
  const sx = fs.reduce((q, f) => q + f.fx, 0), sy = fs.reduce((q, f) => q + f.fy, 0), top = Math.max(...fs.map(f => Math.hypot(f.fx, f.fy)), 1e-12);
  const sum = fs.length > 1 && st.on.has('sum') && Math.hypot(sx, sy) > 1e-3 * top ? [{ name: '\\Sigma F', fx: sx, fy: sy, color: 'acc', wide: true }] : [];
  drawFBD(P, { ...b, forces: [...sum, ...show] }, { top });
  if (st.on.has('v') && !(b.scene ?? []).includes('v')) drawVel(P, b);
}

export function drawFBD(P, b, { alpha = 1, top = 0 } = {}) {
  const M = P.M ?? palette(P.c), ctx = P.ctx;
  const fs = (b.forces ?? []).filter(f => Math.hypot(f.fx, f.fy) > 1e-9);
  if (!fs.length) return;
  const Fmax = Math.max(...fs.map(f => Math.hypot(f.fx, f.fy)));
  const [a, c] = P.S(b.x, b.y), placed = [];
  for (const f of fs) {
    const F = Math.hypot(f.fx, f.fy), L = (top ? Math.max(18, 100 * F / top) : Math.max(30, arrowPx(F, Fmax, { min: 30, max: 110 }))) + b.rPx * 0.2;
    const [ex, ey] = tipPx(P, b, f.fx / F, f.fy / F, L), col = P.col(f.color);
    arrowS(ctx, a, c, ex, ey, col, { width: f.wide ? 6 : 3, tip: f.wide ? 16 : 12, alpha: f.wide ? 0.55 * alpha : alpha, halo: M.bg });
    // Nome oltre la punta; se si sovrappone a uno già scritto scivola di lato.
    const ux = (ex - a) / L, uy = (ey - c) / L;
    let lx = ex + ux * 16, ly = ey + uy * 16;
    for (let k = 0; k < 4 && placed.some(([px, py]) => Math.hypot(px - lx, py - ly) < 30); k++) { lx += -uy * 16; ly += ux * 16; }
    placed.push([lx, ly]);
    tex(P, lx, ly, f.wide ? '\\Sigma\\vec F' : `\\vec ${f.name.length > 1 && !f.name.startsWith('\\') ? `{${f.name}}` : f.name}`, { size: 17, color: col, halo: M.bg, alpha });
  }
}

// Velocità di un corpo (a richiesta), tratteggiata per distinguerla dalle forze.
export function drawVel(P, b, vref = 5) {
  const v = Math.hypot(b.v?.[0] ?? 0, b.v?.[1] ?? 0);
  if (v < 1e-3) return;
  const M = P.M ?? palette(P.c), L = arrowPx(v, vref, { min: 30, max: 110 }) + b.rPx * 0.2;
  const [a, c] = P.S(b.x, b.y), [ex, ey] = tipPx(P, b, b.v[0] / v, b.v[1] / v, L);
  arrowS(P.ctx, a, c, ex, ey, M.vec.vel, { width: 2.4, tip: 11, dash: [6, 4], halo: M.bg });
  tex(P, ex + (ex - a) / L * 14, ey + (ey - c) / L * 14, '\\vec v', { size: 16, color: M.vec.vel, halo: M.bg });
}

// Scia morbida: le posizioni passate (in coordinate disegnate), che sfumano verso il passato.
export function drawTrail(P, pts, color) {
  if (pts.length < 2) return;
  const col = P.col(color), dark = document.documentElement.dataset.theme === 'dark';
  const screen = pts.map(([x, y]) => P.S(x, y));
  const n = screen.length, chunk = Math.max(2, Math.ceil(n / 26));
  for (let i = 0; i < n - 1; i += chunk) {
    glowStroke(P.ctx, screen.slice(i, Math.min(n, i + chunk + 1)), col, { width: 2.1, alpha: 0.14 + 0.58 * (i / n), dark });
  }
}

// Righe per le formule: forze in componenti, risultante e confronto con m·a.
export function fbdFormulas(b) {
  const fs = (b.forces ?? []).filter(f => Math.hypot(f.fx, f.fy) > 1e-9);
  const sx = fs.reduce((s, f) => s + f.fx, 0), sy = fs.reduce((s, f) => s + f.fy, 0);
  const col = f => fc(f.color) ?? f.color;
  const comp = (x, y) => `(${tn(x, 2)};\\ ${tn(y, 2)})\\ \\mathrm{N}`;
  // Il titolo è testo dell'interfaccia: via l'eventuale \text{...} usato per la scena.
  const title = (b.title ?? 'corpo selezionato').replace(/\\text\{([^}]*)\}/g, '$1');
  const rows = [{ h: `Corpo libero: ${title}` }];
  for (const f of fs) rows.push({ tex: `\\textcolor{${col(f)}}{\\vec ${f.name.length > 1 && !f.name.startsWith('\\') ? `{${f.name}}` : f.name}}=${comp(f.fx, f.fy)}` });
  rows.push({ tex: `\\sum\\vec F=${comp(sx, sy)}` });
  if (b.a && b.m) rows.push({ tex: `m\\vec a=${uq('kg', b.m)}\\cdot(${tn(b.a[0], 2)};\\ ${tn(b.a[1], 2)})\\ \\mathrm{m/s^2}=${comp(b.m * b.a[0], b.m * b.a[1])}` });
  if (b.note) rows.push({ tex: b.note, cls: 'warn' });
  return rows;
}
