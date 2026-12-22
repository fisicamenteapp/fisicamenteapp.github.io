// Prototipo (2026-12-22): il disegno e la formula sono i comandi. Moto del proiettile, pagina separata dall'app.
// Si trascinano i simboli della formula, la punta di v₀, l'altezza e la palla lungo la traiettoria (il tempo).
// Tre momenti: guarda (prevedi), prova (confronta con le prove precedenti), capisci (quattro passi).
import { palette, arrowS, tex, glowStroke, shadedDisc, fontsReady, reducedMotion, isDark } from '../js/core/manim.js';

const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d'), P = { ctx };
const M = palette({ bg: isDark() ? '#0b0b0d' : '#f6f3ea' });
const COL = { v: M.vec.vel, a: M.vec.friction, h: M.vec.normal, g: M.vec.weight, t: M.vec.applied };
const it = (v, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−');
const rad = d => d * Math.PI / 180;

/* ---------- Fisica ---------- */
const START = { v: 20, a: 60, h: 5, g: 9.8 };
const p = { ...START };
const flight = q => { const vy = q.v * Math.sin(rad(q.a)); return (vy + Math.sqrt(vy * vy + 2 * q.g * q.h)) / q.g; };
const at = (q, t) => [q.v * Math.cos(rad(q.a)) * t, q.h + q.v * Math.sin(rad(q.a)) * t - q.g * t * t / 2];
const range = q => at(q, flight(q))[0];
const bestAngle = q => Math.atan2(q.v, Math.sqrt(q.v * q.v + 2 * q.g * q.h)) * 180 / Math.PI;

/* ---------- Stato ---------- */
const S = {
  mode: 'guarda', step: 0, t: 0, seen: 0, running: false,   // seen: fin dove la traiettoria è già stata scoperta
  guess: null, ghosts: [], before: null, active: null, found: false, hinted: false,
};
const landed = () => S.t >= flight(p) - 1e-6;
const whole = () => S.mode !== 'guarda';

/* ---------- Grandezze: come si trascinano ---------- */
// u: valore → pixel del righello; inv: il contrario; notch: valori notevoli.
const Q = {
  v: { name: 'velocità iniziale', unit: 'm/s', min: 5, max: 50, step: 0.5, d: 1, k: 9, big: 5 },
  a: { name: 'angolo di lancio', unit: '°', min: 0, max: 90, step: 1, d: 0, k: 4, big: 10, notch: [[30, '30°'], [45, '45°'], [60, '60°']] },
  h: { name: 'altezza di partenza', unit: 'm', min: 0, max: 50, step: 0.5, d: 1, k: 10, big: 5 },
  g: { name: 'gravità', unit: 'm/s²', min: 1, max: 30, step: 0.1, d: 1, log: 130, notch: [[1.6, 'Luna'], [3.7, 'Marte'], [9.8, 'Terra'], [24.8, 'Giove']] },
  t: { name: 'tempo', unit: 's', min: 0, step: 0.01, d: 2, time: true },
};
const spec = k => {
  const q = Q[k];
  if (!q.time) return q;
  const max = flight(p);
  return { ...q, max, k: 340 / max, big: nice(max / 4), notch: [[p.v * Math.sin(rad(p.a)) / p.g, 'in cima'], [max, 'a terra']].filter(n => n[0] > max * 0.08) };
};
const U = (q, v) => q.log ? q.log * Math.log(v) : q.k * v;
const INV = (q, u) => q.log ? Math.exp(u / q.log) : u / q.k;
const get = k => k === 't' ? S.t : p[k];
function put(k, v) {
  const q = spec(k);
  v = Math.min(q.max, Math.max(q.min, v));
  if (k === 't') { S.running = false; S.t = v; S.seen = Math.max(S.seen, v); }
  else {
    const end = landed(), f = S.t / flight(p);
    p[k] = +(Math.round(v / q.step) * q.step).toFixed(4);
    S.t = end ? flight(p) : Math.min(S.t, f * flight(p));
    if (S.mode === 'guarda') S.seen = S.t;
  }
  refresh();
}
const fromRuler = (q, u) => { for (const [n] of q.notch ?? []) if (Math.abs(U(q, n) - u) < 5) return n; return INV(q, u); };
function nice(x) { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; }

// Prima di cambiare una grandezza si ricorda la prova appena fatta: resta in trasparenza.
function grab(k) {
  S.active = k; document.body.classList.add('dragging');
  if (k !== 't') { S.before = whole() ? { ...p } : null; if (S.running) S.running = false; if (whole()) S.seen = flight(p); }
  refresh();
}
function drop() {
  const b = S.before;
  const same = q => q && ['v', 'a', 'h', 'g'].every(k => q[k] === p[k]);
  if (b && !same(b)) {
    S.ghosts = S.ghosts.filter(q => !['v', 'a', 'h', 'g'].every(k => q[k] === b[k]));
    const k = ['v', 'a', 'h', 'g'].find(k => b[k] !== p[k]);
    S.ghosts.push({ ...b, label: k }); if (S.ghosts.length > 3) S.ghosts.shift();
  }
  if (S.mode === 'prova' && !S.found && b && b.a !== p.a && Math.abs(p.a - bestAngle(p)) <= 0.6) S.found = true;
  S.before = null; S.active = null; document.body.classList.toggle('dragging', !!R);
  refresh(); speak();
}

/* ---------- Formule ---------- */
const eq = $('eq'), toks = [];
const K = (s, el) => katex.render(s, el, { throwOnError: false });
const LINES = [
  ['y', ['y\\,=', '@h', '+', '@v', '\\sin', '@a', '@t', '-\\,\\tfrac12', '@g', '@t2']],
  ['x', ['x\\,=', '@v', '\\cos', '@a', '@t']],
];
const SYM = { v: 'v_0', a: '\\theta', h: 'h', g: 'g', t: 't', t2: 't^2' };
const res = {}, rows = {};
function buildEq() {
  for (const [id, parts] of LINES) {
    const row = document.createElement('div'); row.className = 'line ' + id;
    for (const s of parts) {
      const el = document.createElement(s[0] === '@' ? 'button' : 'span');
      if (s[0] === '@') {
        const key = s.slice(1), k = key[0], q = Q[k];
        el.type = 'button'; el.className = 'tok'; el.style.color = COL[k]; el.dataset.k = k;
        el.setAttribute('role', 'slider'); el.setAttribute('aria-label', q.name);
        K(SYM[key], el);
        const val = id === 'y' && key !== 't2' ? el.appendChild(document.createElement('small')) : null;
        toks.push({ el, k, val }); dragToken(el, k);
      } else { el.className = 'st'; K(s, el); }
      row.appendChild(el);
    }
    res[id] = row.appendChild(document.createElement('span')); res[id].className = 'res';
    eq.appendChild(rows[id] = row);
  }
  rows.extra = document.createElement('div'); rows.extra.className = 'line extra'; rows.extra.hidden = true; eq.appendChild(rows.extra);
}
function dragToken(el, k) {
  let g = null;
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); toks.forEach(t => t.el.classList.remove('hint'));
    try { el.setPointerCapture(e.pointerId); } catch { /* puntatore già rilasciato */ }
    g = { x: e.clientX, u: U(spec(k), get(k)), moved: false };
    grab(k); openRuler(el, k);
  });
  el.addEventListener('pointermove', e => {
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dx) < 4) return;
    g.moved = true;
    const q = spec(k);
    put(k, fromRuler(q, g.u + dx));
  });
  const end = () => { if (!g) return; const m = g.moved; g = null; drop(); if (m) closeRuler(); };   // un tocco semplice lascia il righello aperto
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); grab(k); put(k, get(k) + d * (k === 't' ? flight(p) / 40 : Math.max(Q[k].step, k === 'v' || k === 'h' ? 1 : 0))); drop();
  });
}

/* ---------- Righello: compare sopra il simbolo ---------- */
const rl = $('ruler'), rc = rl.getContext('2d');
let R = null;
function openRuler(el, k) {
  const b = el.getBoundingClientRect(), w = Math.min(380, innerWidth - 16), h = 74, dpr = devicePixelRatio || 1;
  const x = Math.min(innerWidth - w - 8, Math.max(8, b.left + b.width / 2 - w / 2));
  R = { k, w, h, x, needle: b.left + b.width / 2 - x, u0: 0 };
  R.u0 = U(spec(k), get(k)) - R.needle;
  Object.assign(rl.style, { left: x + 'px', top: eq.getBoundingClientRect().top - h - 2 + 'px', width: w + 'px', height: h + 'px' });
  rl.width = w * dpr; rl.height = h * dpr; rc.setTransform(dpr, 0, 0, dpr, 0, 0);
  rl.hidden = false; document.body.classList.add('dragging'); drawRuler();
}
function closeRuler() { if (!R) return; R = null; rl.hidden = true; if (!S.active) document.body.classList.remove('dragging'); }
function drawRuler() {
  if (!R) return;
  const q = spec(R.k), col = COL[R.k], v = get(R.k), { w, h } = R, c = rc;
  let n = U(q, v) - R.u0;
  // La lancetta segue il dito; vicino al bordo è il righello che scorre.
  if (n < 40) R.u0 += n - 40; if (n > w - 40) R.u0 += n - (w - 40);
  n = U(q, v) - R.u0;
  c.clearRect(0, 0, w, h);
  const base = 52, fade = x => Math.max(0, Math.min(1, x / 30, (w - x) / 30));
  const tick = (val, len, a) => { const x = U(q, val) - R.u0; if (x < 0 || x > w) return; c.globalAlpha = a * fade(x); c.beginPath(); c.moveTo(x, base); c.lineTo(x, base - len); c.stroke(); };
  c.strokeStyle = M.muted; c.lineWidth = 1.2;
  if (q.log) for (let i = 1; i <= 30; i++) tick(i, i % 10 === 0 || i === 5 ? 9 : 5, .7);
  else { const s = q.big / 5; for (let i = Math.ceil(q.min / s - 1e-9); i * s <= q.max + 1e-9; i++) tick(i * s, i % 5 ? 5 : 9, .7); }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '500 12px -apple-system, system-ui, sans-serif';
  const lab = (val, s, strong) => { const x = U(q, val) - R.u0; if (x < 0 || x > w) return; c.globalAlpha = fade(x) * (strong ? 1 : .8); c.fillStyle = strong ? col : M.muted; c.fillText(s, x, base + 16); };
  if (q.notch) for (const [val, s] of q.notch) { c.strokeStyle = col; c.lineWidth = 2; tick(val, 11, 1); lab(val, s, Math.abs(v - val) < 1e-3); }
  else for (let i = Math.ceil(q.min / q.big); i * q.big <= q.max; i += 1) lab(i * q.big, it(i * q.big), false);
  c.globalAlpha = 1; c.fillStyle = col;
  c.beginPath(); c.moveTo(n, base - 11); c.lineTo(n - 5, base - 20); c.lineTo(n + 5, base - 20); c.fill();
  const txt = `${it(v, q.d)}${q.unit === '°' ? '' : ' '}${q.unit}`;
  c.font = '600 22px -apple-system, system-ui, sans-serif';
  const half = c.measureText(txt).width / 2;
  c.fillText(txt, Math.max(half + 2, Math.min(w - half - 2, n)), 24);
}
{ let on = false;
  const move = e => { const q = spec(R.k); put(R.k, fromRuler(q, e.clientX - R.x + R.u0)); };
  rl.addEventListener('pointerdown', e => { if (!R) return; on = true; try { rl.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } grab(R.k); move(e); });
  rl.addEventListener('pointermove', e => { if (on && R) move(e); });
  const end = () => { if (!on) return; on = false; drop(); };
  rl.addEventListener('pointerup', end); rl.addEventListener('pointercancel', end);
}
// Un tocco altrove chiude il righello.
addEventListener('pointerdown', e => { if (R && e.target !== rl && !e.target.closest?.('.tok')) closeRuler(); }, true);

/* ---------- Voce: una frase alla volta, con il prossimo gesto ---------- */
const STEPS = [
  ['In orizzontale nessuno spinge la palla: avanza sempre dello stesso passo.', 'x'],
  ['In verticale c’è solo g: sale sempre più piano, poi cade sempre più in fretta.', 'y'],
  ['Tocca terra quando y vale zero. Da lì si ricava il tempo di volo.', 'tv'],
  ['Partendo dall’alto resti in aria di più, e conviene tirare sotto i 45°. Trascina h e guarda l’angolo migliore.', 'best'],
];
function speak() {
  const el = $('say'); let s, btn = null;
  const r = range(p);
  if (S.mode === 'guarda') s = S.running ? '' : S.guess ? 'Vediamo se hai ragione.' : 'Dove cade? Tocca il punto, oppure disegna il percorso.';
  else if (S.mode === 'prova') {
    if (S.found) { s = `Eccolo: ${it(p.a)}°${p.h > 0 ? ', non 45°' : ''}. Da qui più lontano non si arriva.`; btn = ['Perché?', () => go('capisci')]; }
    else if (S.ghosts.length) s = `Ora cade a ${it(r, 1)} m. Qual è l’angolo che la manda più lontano?`;
    else {
      const d = S.guess ? Math.abs(S.guess.x - r) : 0;
      s = !S.guess ? `Cade a ${it(r, 1)} m.` : d < r * 0.03 ? `Preciso: cade a ${it(r, 1)} m.` : `Avevi detto ${it(S.guess.x, 1)} m, cade a ${it(r, 1)}: ${S.guess.x < r ? 'arriva più lontano' : 'si ferma prima'}.`;
      s += ' Trascina θ nella formula e cerca il lancio più lungo.';
    }
  } else { s = STEPS[S.step][0]; btn = S.step < STEPS.length - 1 ? ['Avanti', () => { S.step++; refresh(); speak(); }] : null; }
  el.textContent = s;
  if (btn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = btn[0]; b.onclick = btn[1]; el.appendChild(b); }
}
function go(m) {
  closeRuler();
  S.mode = m; S.running = false; S.step = 0;
  if (m === 'guarda') { S.t = S.seen = 0; S.guess = null; S.ghosts = []; S.found = false; }
  else { S.t = S.seen = flight(p); }
  refresh(); speak();
}
let extraSig = '';
function refresh() {
  const [x, y] = at(p, S.t);
  for (const { el, k, val } of toks) {
    const q = Q[k], v = get(k);
    if (val) val.textContent = `${it(v, k === 't' ? (cam.w < 600 ? 1 : 2) : k === 'g' ? q.d : Number.isInteger(v) ? 0 : q.d)}${q.unit === '°' ? '' : ' '}${q.unit}`;
    el.classList.toggle('on', S.active === k);
    el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', `${it(v, q.d)} ${q.unit}`);
  }
  res.y.textContent = `= ${it(Math.max(0, y), 1)} m`; res.x.textContent = `= ${it(x, 1)} m`;
  document.querySelectorAll('#filo button').forEach(b => { const on = b.dataset.m === S.mode; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'step' : 'false'); });
  const st = S.mode === 'capisci' ? STEPS[S.step][1] : null, extra = st === 'tv' || st === 'best';
  rows.extra.hidden = !extra; rows.x.hidden = extra;
  rows.y.classList.toggle('dim', st === 'x'); rows.x.classList.toggle('dim', st === 'y');
  if (extra) {
    const c = (k, s) => `\\textcolor{${COL[k]}}{${s}}`, n = s => s.replace(',', '{,}');
    const src = st === 'tv'
      ? `${c('t', 't')}=\\frac{${c('v', 'v_0')}\\sin${c('a', '\\theta')}+\\sqrt{${c('v', 'v_0^2')}\\sin^2${c('a', '\\theta')}+2${c('g', 'g')}${c('h', 'h')}}}{${c('g', 'g')}}=${c('t', n(it(flight(p), 2)) + '\\,\\mathrm s')}`
      : `\\tan${c('a', '\\theta')}=\\frac{${c('v', 'v_0')}}{\\sqrt{${c('v', 'v_0^2')}+2${c('g', 'g')}${c('h', 'h')}}}\\;\\Rightarrow\\;${c('a', '\\theta')}=${c('a', n(it(bestAngle(p), 1)) + '^\\circ')}`;
    if (src !== extraSig) { extraSig = src; K(src, rows.extra); }
  }
  $('play').innerHTML = S.running ? '<svg viewBox="0 0 24 24"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 4.8v14.4L19.5 12z"/></svg>';
  $('play').setAttribute('aria-label', S.running ? 'Ferma' : 'Lancia');
  $('reset').hidden = Object.keys(START).every(k => p[k] === START[k]);
  $('clear').hidden = !S.ghosts.length;
  drawRuler();
}
function play() {
  closeRuler();
  if (S.running) S.running = false;
  else { if (landed()) S.t = 0; S.running = true; }
  refresh(); speak();
}
$('play').onclick = e => { e.currentTarget.blur(); play(); };
$('reset').onclick = () => { grab('v'); Object.assign(p, START); S.t = S.mode === 'guarda' ? 0 : flight(p); S.found = false; drop(); };
$('clear').onclick = () => { S.ghosts = []; refresh(); speak(); };
document.querySelectorAll('#filo button').forEach(b => b.onclick = () => go(b.dataset.m));
addEventListener('keydown', e => { if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); play(); } if (e.key === 'Escape') closeRuler(); });

/* ---------- Inquadratura: dipende da v₀, h e g, non dall'angolo, così non svela dove cade ---------- */
const cam = { s: 0, ox: 0, oy: 0, w: 0, h: 0, hold: false };
function target() {
  const top = eq.getBoundingClientRect().bottom + 26, left = cam.w < 600 ? 40 : 84;
  const X = p.v / p.g * Math.sqrt(p.v * p.v + 2 * p.g * p.h), Y = p.h + p.v * p.v / (2 * p.g);
  const gx = Math.max(X, ...S.ghosts.map(range)), gy = Math.max(Y, ...S.ghosts.map(q => q.h + (q.v * Math.sin(rad(q.a))) ** 2 / (2 * q.g)));
  const oy = cam.h - (cam.w < 600 ? 132 : 118);
  return { ox: left, oy, s: Math.min((cam.w - left - 44) / gx, (oy - top) / gy) };
}
const X = x => cam.ox + x * cam.s, Y = y => cam.oy - y * cam.s;
function resize() {
  const d = devicePixelRatio || 1;
  cam.w = innerWidth; cam.h = innerHeight; cv.width = cam.w * d; cv.height = cam.h * d; cv.style.width = cam.w + 'px'; cv.style.height = cam.h + 'px';
  ctx.setTransform(d, 0, 0, d, 0, 0); cam.s = 0; closeRuler(); refresh();
}
const vk = () => Math.min(6, cam.w / 110);   // pixel per ogni m/s: la freccia non dipende dallo zoom
const tipOf = () => [X(0) + p.v * vk() * Math.cos(rad(p.a)), Y(p.h) - p.v * vk() * Math.sin(rad(p.a))];

/* ---------- Tocchi sulla scena ---------- */
let G = null;
const near = (e, [a, b], r) => Math.hypot(e.clientX - a, e.clientY - b) < r;
const onPole = e => p.h * cam.s > 50 && Math.abs(e.clientX - X(0)) < 26 && e.clientY > Y(p.h) + 24 && e.clientY < cam.oy + 10;
const ballPt = () => { const [x, y] = at(p, S.t); return [X(x), Y(y)]; };
cv.addEventListener('pointerdown', e => {
  if (G) return;
  try { cv.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ }
  const id = e.pointerId, base = { id, x: e.clientX, y: e.clientY, moved: false };
  if (near(e, tipOf(), 34)) { const [a, b] = tipOf(); G = { ...base, type: 'v', dx: a - e.clientX, dy: b - e.clientY }; }
  else if (S.t > 0 && near(e, ballPt(), 36)) G = { ...base, type: 'ball' };
  // Mentre si prevede, un tratto che parte dalla palla è un disegno: l'altezza si prende dal segmento h (o dalla formula).
  else if (S.mode === 'guarda' ? onPole(e) : near(e, [X(0), Y(p.h)], 34) || onPole(e)) G = { ...base, type: 'h', h: p.h };
  else if (S.mode === 'guarda' && !S.running) G = { ...base, type: 'draw', ball: near(e, [X(0), Y(p.h)], 34), pts: [[e.clientX, e.clientY]] };
  if (G) cam.hold = true;
});
cv.addEventListener('pointermove', e => {
  if (!G || e.pointerId !== G.id) {
    if (!G && e.pointerType === 'mouse') cv.style.cursor = near(e, tipOf(), 34) || onPole(e) || (S.mode !== 'guarda' && near(e, [X(0), Y(p.h)], 34)) || (S.t > 0 && near(e, ballPt(), 36)) ? 'grab' : S.mode === 'guarda' ? 'crosshair' : 'default';
    return;
  }
  if (!G.moved) { if (Math.hypot(e.clientX - G.x, e.clientY - G.y) < 5) return; G.moved = true; if (G.type !== 'draw') grab(G.type === 'ball' ? 't' : G.type); }
  if (G.type === 'v') {
    const a = e.clientX + G.dx - X(0), b = Y(p.h) - e.clientY - G.dy;
    put('a', Math.max(0, Math.min(90, Math.atan2(b, a) * 180 / Math.PI))); put('v', Math.hypot(a, Math.max(0, b)) / vk());
    toks.forEach(t => t.el.classList.toggle('on', t.k === 'v' || t.k === 'a'));
  } else if (G.type === 'h') put('h', G.h + (G.y - e.clientY) / cam.s);
  else if (G.type === 'ball') {
    let best = 0, d = 1e9; const T = flight(p);
    for (let i = 0; i <= 200; i++) { const t = T * i / 200, [x, y] = at(p, t), q = Math.hypot(X(x) - e.clientX, Y(y) - e.clientY); if (q < d) { d = q; best = t; } }
    put('t', best);
  } else { const l = e.getCoalescedEvents?.() ?? []; for (const c of l.length ? l : [e]) G.pts.push([c.clientX, c.clientY]); }
});
function endG(e) {
  if (!G || e.pointerId !== G.id) return;
  const g = G; G = null; cam.hold = false;
  if (g.type === 'draw') {
    if (e.type === 'pointercancel') return;
    if (g.ball && !g.moved) { play(); return; }
    const w = g.pts.map(([a, b]) => [(a - cam.ox) / cam.s, (cam.oy - b) / cam.s]);
    let x = Math.max(0, w.at(-1)[0]);
    if (g.moved) for (let i = 1; i < w.length; i++) if (w[i - 1][1] > 0 && w[i][1] <= 0 && w[i][0] > 0) { x = w[i][0]; break; }
    S.guess = { x, pts: g.moved ? w : null }; speak(); return;
  }
  if (g.moved) drop();
  else if (g.type === 'ball' || g.type === 'h') play();   // un tocco sulla palla la lancia
}
cv.addEventListener('pointerup', endG); cv.addEventListener('pointercancel', endG);

/* ---------- Disegno ---------- */
const path = (q, t1 = flight(q), n = 90) => Array.from({ length: n + 1 }, (_, i) => { const [x, y] = at(q, t1 * i / n); return [X(x), Y(y)]; });
const line = (a, b, c, d, col, w = 1.4, al = 1, dash = []) => { ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.restore(); };
const poly = (pts, col, w, al, dash = []) => { ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = ctx.lineCap = 'round'; ctx.setLineDash(dash); ctx.beginPath(); pts.forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.stroke(); ctx.restore(); };
const dot = (a, b, r, col, al = 1) => { ctx.save(); ctx.globalAlpha = al; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); ctx.restore(); };
const lab = (a, b, s, col, o = {}) => tex(P, a, b, s, { size: 17, color: col, halo: M.bg, ...o });
const num = (v, d) => it(v, d).replace(',', '{,}').replace('−', '-');
function draw() {
  ctx.clearRect(0, 0, cam.w, cam.h);
  const gy = cam.oy, T = flight(p), mode = S.mode, st = mode === 'capisci' ? STEPS[S.step][1] : null;
  // Terreno con le distanze
  line(0, gy, cam.w, gy, M.muted, 1.5, .8);
  const s = nice(90 / cam.s);
  for (let x = s; X(x) < cam.w - 16; x += s) { line(X(x), gy, X(x), gy + 6, M.muted, 1.3, .8); lab(X(x), gy + 20, num(x, s < 1 ? 1 : 0), M.muted, { size: 14, halo: null }); }
  lab(X(0), gy + 20, '0\\ \\mathrm m', M.muted, { size: 14, halo: null });
  // Altezza
  const [sx, sy] = [X(0), Y(p.h)], hot = k => S.active === k;
  if (p.h > 0) { line(sx, gy, sx, sy, COL.h, hot('h') ? 5 : 3); lab(sx - 12, (gy + sy) / 2, 'h', COL.h, { align: 'right' }); }
  // Previsione
  const gs = S.guess, live = G?.type === 'draw' && G.moved ? G.pts : null;
  if (live) poly(live, M.text, 2.4, .8);
  if (gs) {
    const al = mode === 'guarda' ? .8 : .4;
    if (gs.pts) poly(gs.pts.map(([x, y]) => [X(x), Y(y)]), M.text, 2.4, al);
    if (mode !== 'capisci') { const a = X(gs.x); line(a - 7, gy - 7, a + 7, gy + 7, M.text, 2.4, al + .2); line(a - 7, gy + 7, a + 7, gy - 7, M.text, 2.4, al + .2); }
  }
  // Prove precedenti, in trasparenza
  const past = S.before ? [...S.ghosts, { ...S.before, label: S.active === 't' ? null : S.active }] : S.ghosts;
  if (mode === 'prova' || st === 'best') past.forEach((q, i) => {
    const al = .22 + .16 * (i + 1) / past.length, pts = path(q);
    poly(pts, COL.v, 2, al); dot(...pts.at(-1), 3.5, COL.v, al + .1);
    if (q.label) { const k = q.label, top = pts.reduce((a, b) => b[1] < a[1] ? b : a); lab(top[0], top[1] - 13, `${SYM[k]}=${num(q[k], Number.isInteger(q[k]) ? 0 : 1)}${k === 'a' ? '°' : ''}`, COL[k], { size: 14, alpha: al + .25 }); }
  });
  // Traiettoria scoperta finora
  if (S.seen > 0) glowStroke(ctx, path(p, Math.min(T, whole() ? T : S.seen)), COL.v, { width: 3 });
  if (st === 'best') { const q = { ...p, a: bestAngle(p) }, pts = path(q); poly(pts, COL.a, 2.2, .9, [7, 6]); dot(...pts.at(-1), 4, COL.a); }
  // Le due ombre del moto: passi uguali in x, disuguali in y
  if (st === 'x' || st === 'y') {
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const [x, y] = at(p, T * i / n), a = X(x), b = Y(Math.max(0, y));
      if (st === 'x') { line(a, b, a, gy, COL.v, 1.2, .45, [4, 5]); dot(a, gy, 4.5, COL.v); } else { line(sx, b, a, b, COL.g, 1.2, .45, [4, 5]); dot(sx, b, 4.5, COL.g); }
      dot(a, b, 3.5, M.text, .8);
    }
  }
  // Velocità iniziale e angolo
  const [tx, ty] = tipOf(), r = 40;
  line(sx, sy, sx + r + 26, sy, M.muted, 1.2, .7, [4, 5]);
  ctx.save(); ctx.strokeStyle = COL.a; ctx.lineWidth = hot('a') ? 4 : 2.4; ctx.beginPath(); ctx.arc(sx, sy, r, -rad(p.a), 0); ctx.stroke(); ctx.restore();
  if (p.a >= 8) lab(sx + (r + 15) * Math.cos(rad(p.a / 2)), sy - (r + 15) * Math.sin(rad(p.a / 2)), '\\theta', COL.a);
  arrowS(ctx, sx, sy, tx, ty, COL.v, { width: hot('v') ? 4.4 : 3.2, halo: M.bg });
  ctx.save(); ctx.strokeStyle = COL.v; ctx.globalAlpha = .55; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(tx, ty, 13, 0, 7); ctx.stroke(); ctx.restore();
  lab(tx + 24 * Math.cos(rad(p.a)) - 6 * Math.sin(rad(p.a)), ty - 24 * Math.sin(rad(p.a)) - 4, '\\vec v_0', COL.v);
  // Palla, con la gravità che la tira
  const [bx, by] = at(p, S.t), a = X(bx), b = Y(Math.max(0, by));
  if (S.t > 0 && !landed() || hot('g')) { const L = 14 + 26 * Math.sqrt(p.g / 9.8); arrowS(ctx, a, b, a, b + L, COL.g, { width: 2.8, halo: M.bg }); lab(a + 14, b + L - 4, 'g', COL.g); }
  shadedDisc(ctx, a, b, 11, M.vec.applied, isDark());
  // Dove cade davvero
  if (mode === 'prova' && !S.running) { const a = X(range(p)), r = a + 90 < cam.w; lab(r ? a + 18 : cam.w - 10, r ? gy - 20 : gy - 34, `${num(range(p), 1)}\\ \\mathrm m`, M.text, { size: 18, align: r ? 'left' : 'right' }); }
}

/* ---------- Ciclo ---------- */
let last = 0;
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (S.running) {
    const T = flight(p);
    S.t = Math.min(T, S.t + dt * Math.max(1, T / 4)); S.seen = Math.max(S.seen, S.t);   // sulla Luna il volo è lungo: al massimo 4 s
    if (S.t >= T) {
      S.running = false;
      if (S.mode === 'guarda') {
        S.mode = 'prova';
        if (!S.hinted) { S.hinted = true; toks.find(t => t.k === 'a').el.classList.add('hint'); }
      }
      speak();
    }
    refresh();
  }
  if (!cam.hold) {
    const c = target(), f = cam.s && !reducedMotion() ? 1 - Math.exp(-dt * 9) : 1;
    for (const k of ['s', 'ox', 'oy']) cam[k] += (c[k] - cam[k]) * f;
  }
  draw();
  requestAnimationFrame(frame);
}
if (location.search.includes('debug')) window.proto = { p, S, cam, tipOf, ballPt, X, Y };
addEventListener('load', async () => { await fontsReady; buildEq(); resize(); addEventListener('resize', resize); speak(); requestAnimationFrame(frame); });
