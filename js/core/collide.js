// Strumenti comuni del modulo "Sistemi e urti".
//   contact:  contatto molla-smorzatore tarato per dare esattamente il coefficiente di restituzione e scelto;
//   momentumRows: i vettori quantità di moto messi coda-punta, "prima" e "ora", con la somma tratteggiata;
//   energyBars: barre orizzontali dell'energia cinetica (più l'energia elastica del contatto), "prima" e "ora";
//   closeUp, windowOn: la camera che si avvicina all'urto e poi tiene i corpi nel quadro;
//   slowmo:   fattore del rallentatore vicino all'urto.
import { palette, tex, arrowS } from './manim.js';

const TC = 0.06;   // durata del contatto (s): breve rispetto al moto, abbastanza lunga da vedere le forze al rallentatore

// Contatto lineare molla-smorzatore tra due corpi di masse m1, m2. La soluzione esatta della compenetrazione
// δ(t) = A e^{−ζωt} sin(ω_d t) torna a zero dopo π/ω_d con velocità relativa e volte quella iniziale.
// Per e = 0 lo smorzamento è critico: i corpi restano uniti.
export function contact(m1, m2, e) {
  const mu = m1 * m2 / (m1 + m2);
  let zeta;
  if (e >= 0.999) zeta = 0;
  else if (e <= 0.001) zeta = 1;
  else { const l = Math.log(e); zeta = -l / Math.sqrt(Math.PI * Math.PI + l * l); }
  const wd = Math.PI / TC, wn = zeta < 1 ? wd / Math.sqrt(1 - zeta * zeta) : wd;
  return { k: mu * wn * wn, c: 2 * zeta * mu * wn };
}

// Rallentatore: 1 lontano dall'urto, `slow` durante il contatto e nel breve tratto che lo precede o lo segue.
// ttc: tempo che manca al contatto (s, alla velocità attuale; Infinity se si allontanano); since: tempo trascorso
// dalla fine del contatto (Infinity se non c'è stato).
export function slowmo(inContact, ttc, since, slow = 0.08) {
  if (inContact) return slow;
  const near = Math.min(ttc, since);
  if (!(near < 0.35)) return 1;
  const u = near / 0.35, s = u * u * (3 - 2 * u);
  return slow + (1 - slow) * s;
}

// Righe di vettori coda-punta in coordinate schermo. rows: [{ label, origin: [x, y], vecs: [{ x, y, color }] }],
// componenti in px (y verso l'alto); dy scosta una freccia che tornerebbe sopra la precedente; fan: tutte dalla stessa origine. Sotto ogni riga la somma, tratteggiata: se la quantità di moto si conserva
// è identica in tutte le righe.
export function momentumRows(P, rows, { title = '\\vec p', alpha = 1, sumColor } = {}) {
  const M = P.M ?? palette(P.c), ctx = P.ctx, sc = sumColor ?? M.text;
  for (const row of rows) {
    const [ox, oy] = row.origin;
    let x = ox, y = oy;
    for (const v of row.vecs) {
      const d = v.dy ?? 0, a = row.fan ? ox : x, b = (row.fan ? oy : y) + d;
      if (Math.hypot(v.x, v.y) > 1.5) arrowS(ctx, a, b, a + v.x, b - v.y, v.color, { width: 3, tip: 11, alpha, halo: M.bg });
      x += v.x; y -= v.y;
    }
    // Somma: dalla coda del primo alla punta dell'ultimo, appena staccata (nel 1D sta sotto la riga).
    const off = row.sumOffset ?? [0, 0];
    if (Math.hypot(x - ox, y - oy) > 1.5) arrowS(ctx, ox + off[0], oy + off[1], x + off[0], y + off[1], sc, { width: 1.6, tip: 9, alpha: 0.85 * alpha, dash: [5, 4] });
    ctx.save(); ctx.globalAlpha = 0.6 * alpha; ctx.fillStyle = M.text;
    ctx.beginPath(); ctx.arc(ox, oy, 2.5, 0, 2 * Math.PI); ctx.fill(); ctx.restore();
    if (row.label) tex(P, row.labelAt?.[0] ?? ox - 12, row.labelAt?.[1] ?? oy, row.label, { size: 15, color: M.muted, halo: M.bg, align: 'right', alpha });
  }
  if (rows[0] && title) tex(P, rows[0].titleAt?.[0] ?? rows[0].origin[0], rows[0].titleAt?.[1] ?? rows[0].origin[1] - 26, title, { size: 17, color: M.text, halo: M.bg, align: 'left', alpha });
}

// Barre orizzontali impilate in coordinate schermo, una riga per istante. rows: [{ label, parts: [{ v, color }], lost }];
// Eref: energia lunga w. La tacca tratteggiata segna l'energia della prima riga; lost: il pezzo che manca resta a contorno, col suo nome.
export function energyBars(P, rows, Eref, { x, y, w, h = 14, gap = 10, alpha = 1, title = 'K', titleX = x - 80 } = {}) {
  const M = P.M ?? palette(P.c), ctx = P.ctx;
  if (!(Eref > 0)) return;
  const X = v => Math.max(0, v) / Eref * w, sum = r => r.parts.reduce((a, q) => a + Math.max(0, q.v), 0);
  const ref = X(sum(rows[0])), H = rows.length * (h + gap) - gap;
  ctx.save();
  rows.forEach((r, i) => {
    const b = y + i * (h + gap);
    let a = x;
    for (const q of r.parts) { const d = X(q.v); ctx.globalAlpha = 0.85 * alpha; ctx.fillStyle = q.color; ctx.fillRect(a, b, d, h); a += d; }
    r.end = a - x;
    if (r.lost && ref - r.end > 3) {
      ctx.globalAlpha = 0.6 * alpha * r.lost; ctx.strokeStyle = M.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.strokeRect(a + .5, b + .5, ref - r.end - 1, h - 1); ctx.setLineDash([]);
    }
  });
  ctx.globalAlpha = 0.6 * alpha; ctx.strokeStyle = M.text; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(x + ref, y - 4); ctx.lineTo(x + ref, y + H + 4); ctx.stroke();
  ctx.setLineDash([]); ctx.globalAlpha = 0.45 * alpha; ctx.strokeStyle = M.muted;
  ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + H + 4); ctx.stroke();
  ctx.restore();
  rows.forEach((r, i) => {
    const c = y + i * (h + gap) + h / 2;
    tex(P, x - 10, c, r.label, { size: 14, color: M.muted, halo: M.bg, align: 'right', alpha });
    if (r.lost && ref - r.end > 52) tex(P, x + (r.end + ref) / 2, c, '\\text{persa}', { size: 13, color: M.muted, halo: M.bg, alpha: alpha * r.lost });
  });
  if (title) tex(P, titleX, y + H / 2, title, { size: 18, color: M.text, halo: M.bg, align: 'left', alpha });
}

const ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); };
// Quanto la camera è vicina all'urto (0 lontana, 1 addosso): entra prima del contatto, resta finché dura, poi si allontana.
// ttc e since come in slowmo (s).
export const closeUp = (inContact, ttc, since) => (inContact ? 1 : ttc < 0.6 ? ease(1 - ttc / 0.6) : since < 0.5 ? ease(1 - since / 0.5) : 0);
export const mix = (a, b, u) => a + (b - a) * u;
export { ease };

// Finestra larga almeno W che contiene [lo, hi], spostata il meno possibile rispetto a quella che parte da a0.
export function windowOn(a0, W, lo, hi, maxOut = 5) {
  const w = Math.min(Math.max(W, hi - lo), W * maxOut);
  if (hi - lo > w) { const c = (lo + hi) / 2; return [c - w / 2, c + w / 2]; }
  const a = Math.min(Math.max(a0, hi - w), lo);
  return [a, a + w];
}
