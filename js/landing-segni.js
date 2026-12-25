// Miniature degli argomenti che in piccolo non si leggerebbero (grafici, onde, campi): un solo segno per argomento, tratto spesso, senza numeri né etichette.
// Si disegnano qui, con i colori del tema (classi s-*), così non pesano e restano nitidi. Riquadro 120 × 90, appoggiato in basso sullo scaffale.
const P = pts => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
const curve = (f, a, b, n = 48) => P(Array.from({ length: n + 1 }, (_, i) => { const x = a + (b - a) * i / n; return [x, f(x)]; }));
const path = (d, c = 'text', w = 4.5, more = '') => `<path d="${d}" class="s-${c}" stroke-width="${w}" ${more}/>`;
const line = (x0, y0, x1, y1, c, w, more) => path(`M${x0} ${y0}L${x1} ${y1}`, c, w, more);
const dot = (x, y, r = 6, c = 'text') => `<circle cx="${x}" cy="${y}" r="${r}" class="f-${c}"/>`;
const ring = (x, y, r, c = 'text', w = 4, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="s-${c}" stroke-width="${w}" ${more}/>`;
const fill = (d, c, o = 0.22) => `<path d="${d}" class="f-${c}" opacity="${o}"/>`;
const arrow = (x0, y0, x1, y1, c, w = 5) => {
  const l = Math.hypot(x1 - x0, y1 - y0), u = (x1 - x0) / l, v = (y1 - y0) / l, h = 13, k = 6.5;
  return line(x0, y0, x1 - u * h * 0.8, y1 - v * h * 0.8, c, w) + `<path class="f-${c}" d="M${x1} ${y1}L${x1 - u * h - v * k} ${y1 - v * h + u * k}L${x1 - u * h + v * k} ${y1 - v * h - u * k}Z"/>`;
};
const axes = (x, y) => line(10, y, 110, y, 'soft', 2.5) + line(x, 10, x, 84, 'soft', 2.5);
const dash = 'stroke-dasharray="1 8"', { sin, cos, exp, PI } = Math;
const arcs = (x, y, rs, c, a = 1.05) => rs.map((r, i) => path(P(Array.from({ length: 21 }, (_, k) => { const t = -a + 2 * a * k / 20; return [x + r * cos(t), y + r * sin(t)]; })), c, 4.2, `opacity="${1 - i * 0.2}"`)).join('');

const S = {
  board: () => path('M16 64C26 30 38 30 38 50S52 72 60 48', 'vel', 5.5) + `<path d="M64 42 92 12l11 10-28 30-15 5z" class="f-acc"/><path d="M64 42l11 10-15 5z" class="f-text"/>`,
  builder: () => fill('M12 82H88V34Z', 'text', 0.3) + `<rect x="-11" y="-17" width="22" height="17" rx="2" class="f-vel" transform="translate(52 57) rotate(-32)"/>` + line(63, 43, 88, 26, 'soft', 3) + ring(94, 26, 8, 'text', 4) + line(102, 27, 102, 52, 'soft', 3) + `<rect x="93" y="52" width="18" height="17" rx="2" class="f-weight"/>`,
  uniform: () => line(8, 72, 112, 72, 'soft', 3) + `<g opacity=".28">${dot(18, 61, 9, 'vel')}</g><g opacity=".5">${dot(42, 61, 9, 'vel')}</g>` + dot(66, 61, 9, 'vel') + arrow(76, 61, 108, 61, 'vel'),
  projectile: () => line(8, 80, 112, 80, 'soft', 3) + path(curve(x => 80 - 60 * (1 - ((x - 60) / 46) ** 2), 14, 106), 'soft', 4, dash + ' stroke-linecap="round"') + path(curve(x => 80 - 60 * (1 - ((x - 60) / 46) ** 2), 14, 76), 'vel', 5.5) + dot(76, 27.3, 8, 'weight'),
  relative: () => arrow(16, 74, 72, 74, 'friction') + arrow(75, 72, 104, 20, 'vel') + arrow(16, 70, 98, 18, 'normal'),
  masscenter: () => line(26, 58, 96, 32, 'text', 5) + dot(28, 57, 17, 'vel') + dot(98, 31, 9, 'weight') + ring(48, 49.8, 7, 'acc', 4) + dot(48, 49.8, 2.6, 'acc'),
  string: () => path(curve(x => 45 + 24 * sin((x - 10) / 50 * PI), 10, 110), 'vel', 5.5) + path(curve(x => 45 - 24 * sin((x - 10) / 50 * PI), 10, 110), 'soft', 3.5, dash + ' stroke-linecap="round"') + dot(10, 45, 5) + dot(60, 45, 5) + dot(110, 45, 5),
  sources: () => [12, 24, 36].map((r, i) => ring(42, 45, r, 'vel', 4, `opacity="${1 - i * 0.24}"`) + ring(78, 45, r, 'friction', 4, `opacity="${1 - i * 0.24}"`)).join('') + dot(42, 45, 5, 'vel') + dot(78, 45, 5, 'friction'),
  slit1: () => [10, 22, 34].map(x => line(x, 16, x, 74, 'vel', 4)).join('') + line(48, 6, 48, 36, 'text', 6) + line(48, 54, 48, 84, 'text', 6) + arcs(48, 45, [16, 31, 46, 61], 'vel', 0.8),
  slit2: () => [10, 22].map(x => line(x, 16, x, 74, 'vel', 4)).join('') + line(38, 4, 38, 21, 'text', 6) + line(38, 35, 38, 55, 'text', 6) + line(38, 69, 38, 86, 'text', 6) + arcs(38, 28, [16, 31, 46, 61], 'vel', 0.62) + arcs(38, 62, [16, 31, 46, 61], 'friction', 0.62),
  cannon: () => `<circle cx="60" cy="58" r="25" class="f-vel" opacity=".55"/><path class="f-text" d="M52 35 60 20l8 15z"/>` + path('M60 18C92 18 102 40 98 62', 'weight', 4.5) + path('M60 18C80 18 88 32 86 46', 'soft', 3.5, dash + ' stroke-linecap="round"') + dot(98, 64, 5.5, 'weight'),
  threebody: () => { const e = t => { const k = 1 + sin(t) ** 2; return [60 + 47 * cos(t) / k, 45 + 62 * sin(t) * cos(t) / k]; }; const q = [0.1, 2.0, 4.35].map(e); return path(P(Array.from({ length: 81 }, (_, i) => e(i / 80 * 2 * PI))), 'soft', 3.5) + dot(...q[0], 9, 'vel') + dot(...q[1], 9, 'weight') + dot(...q[2], 9, 'normal'); },
  refraction: () => fill('M6 46H114V88H6Z', 'vel', 0.24) + line(6, 46, 114, 46, 'soft', 3) + line(60, 12, 60, 80, 'soft', 2.5, 'stroke-dasharray="5 6"') + line(20, 12, 60, 46, 'acc', 5.5) + arrow(60, 46, 80, 86, 'acc', 5.5),
  lenses: () => `<path class="f-vel" opacity=".42" d="M54 6Q70 45 54 84 38 45 54 6"/>` + [18, 45, 72].map(y => path(`M6 ${y}H54L112 ${(45 + (45 - y) * 0.45).toFixed(1)}`, 'acc', 4.5)).join('') + dot(94, 45, 5.5, 'weight'),
  mirrors: () => path('M88 6Q112 45 88 84', 'text', 6) + [[20, 95.5], [70, 95.5]].map(([y, x]) => path(`M8 ${y}H${x}L46 ${y < 45 ? 58 : 32}`, 'acc', 4.5)).join('') + dot(62, 45, 5.5, 'weight'),
  numbers: () => line(6, 48, 114, 48, 'text', 5) + [18, 39, 81, 102].map(x => dot(x, 48, 7, 'vel')).join('') + `<circle cx="60" cy="48" r="8" class="hole s-weight" stroke-width="4.5"/>`,
  functions: () => axes(60, 62) + path(curve(x => 76 - ((x - 60) / 5.2) ** 2, 18, 102), 'vel', 5.5),
  explog: () => line(18, 84, 100, 8, 'soft', 3, 'stroke-dasharray="5 6"') + path(P(Array.from({ length: 40 }, (_, i) => { const t = -2.4 + i / 39 * 4.05; return [44 + t * 15, 60 - 10.5 * exp(t)]; })), 'vel', 5.5) + path(P(Array.from({ length: 40 }, (_, i) => { const t = -2.4 + i / 39 * 4.05; return [44 + 11.3 * exp(t), 60 - t * 14]; })), 'friction', 5.5),
  trig: () => ring(32, 45, 23, 'soft', 3.5) + line(32, 45, 32 + 23 * cos(1), 45 - 23 * sin(1), 'acc', 5) + line(32 + 23 * cos(1), 45, 32 + 23 * cos(1), 45 - 23 * sin(1), 'vel', 5) + path(curve(x => 45 - 23 * sin((x - 62) / 50 * 2 * PI), 62, 112), 'vel', 5.5),
  sequences: () => fill('M8 38H112V58H8Z', 'normal', 0.26) + line(8, 48, 112, 48, 'normal', 3) + Array.from({ length: 8 }, (_, i) => dot(16 + i * 13, 48 + (i % 2 ? 1 : -1) * 38 * 0.7 ** i, 5.5, 'vel')).join(''),
  limits: () => line(60, 84, 60, 48, 'soft', 3, 'stroke-dasharray="5 6"') + line(10, 40, 51, 40, 'soft', 3, 'stroke-dasharray="5 6"') + path(curve(x => 40 - (x - 60) * 0.5 - ((x - 60) / 17) ** 3 * 0.9, 12, 52), 'vel', 5.5) + path(curve(x => 40 - (x - 60) * 0.5 - ((x - 60) / 17) ** 3 * 0.9, 68, 106), 'vel', 5.5) + `<circle cx="60" cy="40" r="8" class="hole s-weight" stroke-width="4.5"/>`,
  derivatives: () => path(curve(x => 82 - ((x - 14) / 11.2) ** 2, 14, 108), 'vel', 5.5) + line(36, 85.3, 108, 25.6, 'normal', 4.5) + dot(66, 60.4, 7, 'acc'),
  expderiv: () => line(8, 82, 112, 82, 'soft', 3) + path(curve(x => 82 - 5 * exp((x - 20) / 30), 8, 102), 'vel', 5.5) + line(76, 82, 76, 50, 'acc', 6) + line(47, 82, 100, 23.4, 'normal', 4.5) + dot(76, 49.7, 6, 'text'),
  integrals: () => { const f = x => 74 - 52 * sin((x - 4) / 118 * PI) ** 1.2; return [22, 37, 52, 67, 82].map(x => `<rect x="${x}" y="${f(x + 7.5).toFixed(1)}" width="13" height="${(82 - f(x + 7.5)).toFixed(1)}" class="f-acc" opacity=".55"/>`).join('') + line(8, 83, 112, 83, 'soft', 3) + path(curve(f, 10, 112), 'vel', 5.5); },
  odemeth: () => [[-26, 'soft'], [-13, 'soft'], [0, 'vel'], [13, 'soft'], [26, 'soft']].map(([k, c]) => path(curve(x => 45 + k - 14 * sin((x - 10) / 100 * 2 * PI), 10, 110), c, c === 'vel' ? 6 : 3.5)).join(''),
  odes: () => { const m = y => (1 - ((y - 45) / 36) ** 2) * -1.25; let o = ''; for (let x = 14; x < 114; x += 18) for (let y = 11; y < 86; y += 17) { const a = Math.atan(m(y)); o += line((x - 6 * cos(a)).toFixed(1), (y - 6 * sin(a)).toFixed(1), (x + 6 * cos(a)).toFixed(1), (y + 6 * sin(a)).toFixed(1), 'soft', 3); } return o + path(curve(x => 45 - 36 * Math.tanh((x - 58) / 29), 6, 114), 'vel', 6); },
  odes2: () => line(8, 45, 112, 45, 'soft', 3) + path(curve(x => 45 - 36 * exp(-(x - 10) / 42) * cos((x - 10) / 27 * 2 * PI), 10, 112, 90), 'spring', 5.5),
  taylor: () => path(curve(x => 45 - 20 * sin((x - 60) / 14), 6, 114, 80), 'soft', 4.5) + path(curve(x => { const t = (x - 60) / 14; return 45 - 20 * (t - t ** 3 / 6 + t ** 5 / 120); }, 11.5, 108.5, 80), 'acc', 5.5) + dot(60, 45, 6, 'normal'),
  complex: () => ring(56, 48, 35, 'soft', 3) + arrow(56, 48, 56 + 35 * cos(0.35), 48 - 35 * sin(0.35), 'vel') + arrow(56, 48, 56 + 35 * cos(1.9), 48 - 35 * sin(1.9), 'friction') + path(P(Array.from({ length: 15 }, (_, i) => { const t = 0.5 + i / 14 * 1.2; return [56 + 17 * cos(t), 48 - 17 * sin(t)]; })), 'acc', 4.5),
  // Modelli 3D fatti di linee sottili: belli in grande, illeggibili in piccolo.
  orbits: () => { const e = t => [60 + 48 * cos(t), 46 - 30 * sin(t)]; return fill(P([[96, 46], ...Array.from({ length: 11 }, (_, i) => e(0.35 + i * 0.065))]) + 'Z', 'vel', 0.35) + `<ellipse cx="60" cy="46" rx="48" ry="30" class="s-soft" stroke-width="3.5"/>` + dot(96, 46, 10, 'acc') + dot(...e(1.0), 6.5, 'vel'); },
  gfield: () => dot(60, 45, 13, 'vel') + [0, 1, 2, 3, 4, 5].map(i => { const a = i * PI / 3 + PI / 6, c = cos(a), q = sin(a); return arrow(60 + 42 * c, 45 + 42 * q, 60 + 19 * c, 45 + 19 * q, 'normal', 4.5); }).join(''),
  cycles: () => line(14, 8, 14, 82, 'soft', 3) + line(14, 82, 110, 82, 'soft', 3) + `<path d="M28 16Q42 34 68 40 80 56 100 66 66 62 48 54 34 40 28 16Z" class="f-acc" opacity=".25"/>` + path('M28 16Q42 34 68 40', 'weight', 5.5) + path('M68 40Q80 56 100 66', 'soft', 5) + path('M100 66Q66 62 48 54', 'vel', 5.5) + path('M48 54Q34 40 28 16', 'soft', 5),
  charges: () => [0, 17, 34].map(h => (h ? [-1, 1] : [1]).map(k => path(`M28 45Q60 ${45 - k * h * 2} 92 45`, 'friction', 4)).join('')).join('') + dot(28, 45, 13, 'weight') + dot(92, 45, 13, 'vel') + `<path class="hole-s" stroke-width="4" d="M22 45H34M28 39V51M86 45H98"/>`,
  bfield: () => [[52, 15], [33, 9.5]].map(([a, b]) => `<ellipse cx="60" cy="50" rx="${a}" ry="${b}" class="s-tension" stroke-width="4.5"/>`).join('') + line(60, 84, 60, 40, 'weight', 6) + arrow(60, 50, 60, 6, 'weight', 6) + path('M27 50A33 9.5 0 0 0 93 50M8 50A52 15 0 0 0 112 50', 'tension', 4.5),
  lorentz: () => [16, 45, 74].flatMap(y => [14, 43, 77, 106].map(x => `<circle cx="${x}" cy="${y}" r="3" class="f-tension" opacity=".75"/>`)).join('') + ring(60, 45, 30, 'soft', 4) + dot(86, 30, 8.5, 'weight') + arrow(80, 33.5, 62, 44, 'normal') + arrow(83, 24, 70, 3, 'vel'),
  emwave: () => line(6, 45, 114, 45, 'soft', 3) + path(curve(x => 45 - 32 * sin((x - 8) / 52 * 2 * PI), 8, 112, 80), 'friction', 5.5) + path(P(Array.from({ length: 81 }, (_, i) => { const x = 8 + i * 1.3, k = sin(i * 1.3 / 52 * 2 * PI); return [x - 13 * k, 45 + 13 * k]; })), 'tension', 5),
  circuits: () => path('M50 20H12V74H36M54 74H108V20H98', 'text', 4.5) + path('M50 20l4-9 8 18 8-18 8 18 8-18 8 18 4-9', 'friction', 4.5) + line(38, 60, 38, 88, 'weight', 5) + line(52, 67, 52, 81, 'vel', 7),
};
export const segno = id => (S[id] ? `<svg class="segno" viewBox="0 0 120 90" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${S[id]()}</svg>` : null);
