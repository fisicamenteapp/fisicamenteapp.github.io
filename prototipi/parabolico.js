// Prova «via di mezzo» (2026-12-22): l'esperimento vero, con i gesti nuovi sopra.
// 1. i simboli delle leggi orarie si trascinano; 2. prima del lancio si tocca il punto in cui cadrà (parabola e graffe compaiono dopo);
// 3. cambiando un valore la parabola di prima resta in trasparenza. Usa window.fisica (?debug), senza toccare i file dell'app.
import { tex, palette, arrowS } from '../js/core/manim.js';
import { rk4 } from '../js/core/math.js';
import { icons } from '../js/core/icons.js';

while (!window.fisica?.app?.exp || !window.katex) await new Promise(r => setTimeout(r, 30));
const { app, cam, api, guide, derive } = window.fisica;
const $ = id => document.getElementById(id), exp = app.exp, KEYS = ['v0', 'theta', 'h0', 'g', 'k'];
const it = (v, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−'), rad = Math.PI / 180;
const M = () => palette({ bg: document.documentElement.dataset.theme === 'dark' ? '#0b0b0d' : '#f6f3ea' });
// Un colore per grandezza, lo stesso nella formula, nel valore, nel righello, sul disegno e sulle prove precedenti.
const COL = () => { const v = M().vec; return { v0: v.vel, theta: v.friction, h0: v.normal, g: v.weight, t: v.applied, k: v.tension }; };
const same = (a, b) => KEYS.every(k => a[k] === b[k]);
const bestAngle = p => Math.atan(p.v0 / Math.sqrt(p.v0 ** 2 + 2 * p.g * p.h0)) / rad;
const busy = () => guide.active || derive.active;

const S = { ask: true, guess: null, ghosts: [], before: null, active: null, sought: false };

/* ---------- Traiettoria per una configurazione (anche con l'aria) ---------- */
function flight(p) {
  const f = ([, , vx, vy]) => { const v = Math.hypot(vx, vy); return [vx, vy, -p.k * v * vx, -p.g - p.k * v * vy]; };
  const vy0 = p.v0 * Math.sin(p.theta * rad), T = (vy0 + Math.sqrt(Math.max(0, vy0 ** 2 + 2 * p.g * p.h0))) / p.g, h = Math.max(T, .02) / 160;
  let y = [0, p.h0, p.v0 * Math.cos(p.theta * rad), vy0]; const pts = [[0, p.h0]];
  for (let i = 0; i < 170; i++) {
    const n = rk4(y, h, f);
    if (n[1] < 0) { const u = y[1] > 0 ? y[1] / (y[1] - n[1]) : 0; pts.push([y[0] + (n[0] - y[0]) * u, 0]); break; }
    pts.push([n[0], n[1]]); y = n;
  }
  return pts;
}

/* ---------- L'esperimento, con tre aggiunte ---------- */
const orig = { draw: exp.draw, view: exp.view, regime: exp.regime, formulas: exp.formulas };
const asking = () => S.ask && !busy();
exp.draw = function (P, s, p, ui) {
  if (!ui.snapshot && !busy()) {
    const past = [...S.ghosts]; if (S.before && !same(S.before, p)) past.push(S.before);
    past.forEach((q, i) => {
      const pts = q.pts ??= flight(q), al = .25 + .2 * (i + 1) / past.length, k = KEYS.find(k => q[k] !== (past[i + 1] ?? p)[k]);
      P.line(pts, { color: 'vel', width: 1.8, alpha: al }); P.circle(...pts.at(-1), 3, { fill: 'muted', alpha: al });
      const [a, b] = P.S(...pts[Math.round(pts.length * .8)]);   // sul ramo che scende: in cima c'è la graffa dell'altezza
      if (k) tex(P, a + 9, b - 6, { v0: `v_0=${it(q.v0, 1)}`, theta: `\\theta=${it(q.theta)}°`, h0: `h_0=${it(q.h0, 1)}`, g: `g=${it(q.g, 1)}`, k: `k=${it(q.k, 3)}` }[k].replace(',', '{,}'), { size: 14, align: 'left', color: COL()[k], halo: M().bg, alpha: Math.min(1, al + .4) });
    });
    const g = S.guess;
    if (g) {
      { const d = 6 / cam.scale, o = { color: 'text', width: 2.2, alpha: S.ask ? 1 : .5 }; P.line([[g.x - d, -d], [g.x + d, d]], o); P.line([[g.x - d, d], [g.x + d, -d]], o); }
    }
  }
  this.tint = busy() ? null : COL();
  const mine = !ui.snapshot && !busy();
  orig.draw.call(this, P, s, mine ? { ...p, showIdeal: p.showIdeal && !asking(), showAcc: p.showAcc && S.active !== 'g' } : p, ui);
  if (!mine) return;
  const m = M(), col = COL(), [ox, oy] = P.S(0, p.h0), [, gy] = P.S(0, 0);
  if (p.h0 > 0) {
    P.line([[0, 0], [0, p.h0]], { color: col.h0, width: S.active === 'h0' ? 4.5 : 3 });
    if (gy - oy > 30) tex(P, ox + 9, oy + (gy - oy) * .8, 'h_0', { size: 18, align: 'left', color: col.h0, halo: m.bg });
  }
  // La gravità si vede mentre la si cambia, e in volo se le componenti (che la coprirebbero) sono spente.
  if (S.active === 'g' || (s.t > 0 && !s.landed && !p.showAcc && !p.showComp)) {
    const [a, b] = P.S(s.x, s.y), L = 16 + 30 * Math.sqrt(p.g / 9.81);
    arrowS(P.ctx, a, b, a, b + L, col.g, { width: 2.8, halo: m.bg }); tex(P, a - 14, b + L - 6, '\\vec g', { size: 16, color: col.g, halo: m.bg });
  }
};
// Mentre si prevede, l'inquadratura vale per qualsiasi angolo: così non svela dove cade.
exp.view = function (p, s) {
  const v = orig.view.call(this, p, s);
  if (busy() || p.showTrace) return v;
  if (!asking()) return { ...v, ymax: v.ymax * 1.4 };   // spazio in alto per frase e formule
  const u = p.v0 ** 2 / p.g, R = Math.max(10, u * Math.sqrt(1 + 2 * p.g * p.h0 / p.v0 ** 2), p.scene === 'wall' ? p.xw + 2 : 0), top = Math.max(5, p.h0 + u / 2, p.scene === 'wall' ? p.hw : 0);
  return { ...v, xmax: R * 1.07 + 3, ymax: (top * 1.06 + 2) * 1.2 };
};
exp.regime = function (s, p) { return busy() ? orig.regime.call(this, s, p) : null; };   // la scrive la didascalia, così non si sovrappone agli assi
const paint = t => { const c = COL(), w = (k, x) => `\\textcolor{${c[k]}}{${x}}`; return t.replace(/t_\{\\text\{volo\}\}/g, x => w('t', x)).replace(/\\theta/g, x => w('theta', x)).replace(/(?<![a-z])h_0/g, x => w('h0', x)); };
exp.formulas = function (s, p) {
  const list = orig.formulas.call(this, s, p);
  if (busy()) return list;
  // Le leggi orarie le scrive la riga trascinabile: fra le formule chiave restano solo i risultati, e non prima del lancio.
  const out = list.map(f => (f.key && (asking() || /[xy]\(t\)|\\tau/.test(f.tex)) ? { ...f, key: false } : f.key ? { ...f, tex: paint(f.tex) } : f));
  return out.some(f => f.key) ? out : [{ key: true, tex: '{}' }, ...out];
};

/* ---------- Leggi orarie trascinabili ---------- */
const Q = {
  v0: { name: 'velocità iniziale', unit: 'm/s', min: 1, max: 100, step: .5, d: 1, k: 7, big: 5 },
  theta: { name: 'angolo di lancio', unit: '°', min: -85, max: 90, step: 1, d: 0, k: 4, big: 15, notch: [[0, '0°'], [30, '30°'], [45, '45°'], [60, '60°'], [90, '90°']] },
  h0: { name: 'altezza iniziale', unit: 'm', min: 0, max: 200, step: .5, d: 1, k: 9, big: 5 },
  g: { name: 'gravità', unit: 'm/s²', min: 1, max: 25, step: .01, d: 2, log: 130, notch: [[1.62, 'Luna'], [3.73, 'Marte'], [9.81, 'Terra'], [24.8, 'Giove']] },
  t: { name: 'tempo', unit: 's', min: 0, step: .01, d: 2 },
};
const range = $('tlRange');
const tEnd = () => app.history.length > 1 ? app.sim.t : 0;
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
const spec = k => {
  if (k !== 't') return { ...Q[k], min: k === 'theta' && app.params.h0 <= 0 ? 0 : Q[k].min };
  const max = Math.max(tEnd(), .01);
  return { ...Q.t, max, k: 300 / max, big: nice(max / 4) };
};
const U = (q, v) => (q.log ? q.log * Math.log(v) : q.k * v), INV = (q, u) => (q.log ? Math.exp(u / q.log) : u / q.k);
const get = k => (k === 't' ? api.view().t : app.params[k]);
function put(k, v) {
  const q = spec(k); v = Math.min(q.max, Math.max(q.min, v));
  if (k === 't') { range.value = Math.round(v / q.max * range.max); range.dispatchEvent(new Event('input')); }
  else {
    v = +(Math.round(v / q.step) * q.step).toFixed(3);
    if (v === app.params[k]) return;
    app.params[k] = v;
    if (app.params.h0 <= 0 && app.params.theta < 0) app.params.theta = 0;
    api.reset(); api.refresh(); api.fit();
  }
  sync();
}
const snapTo = (q, u) => { for (const [n] of q.notch ?? []) if (Math.abs(U(q, n) - u) < 5) return n; return INV(q, u); };
const ROWS = [
  ['x', ['x(t)=', '@v0', '\\cos', '@theta', '@t']],
  ['y', ['y(t)=', '@h0', '+', '@v0', '\\sin', '@theta', '@t', '-\\tfrac12', '@g', '@t2']],
];
const SYM = { v0: 'v_0', theta: '\\theta', h0: 'h_0', g: 'g', t: 't', t2: 't^2' };
const law = document.createElement('div'), toks = [], now = {}; law.className = 'law';
const K = (s, el) => katex.render(s, el, { throwOnError: false });
for (const [id, parts] of ROWS) {
  const row = law.appendChild(document.createElement('div')); row.className = 'row';
  for (const s of parts) {
    const drag = s[0] === '@', el = document.createElement(drag ? 'button' : 'span');
    if (drag) {
      const key = s.slice(1), k = key === 't2' ? 't' : key;
      el.type = 'button'; el.className = 'tok'; el.dataset.k = k; el.setAttribute('role', 'slider'); el.setAttribute('aria-label', Q[k].name);
      K(SYM[key], el);
      toks.push({ el, k, val: id === 'y' && key !== 't2' ? el.appendChild(document.createElement('small')) : null });
      hook(el, k);
    } else { el.className = 'st'; K(s, el); }
    row.appendChild(el);
  }
  now[id] = row.appendChild(document.createElement('span')); now[id].className = 'now';
}
document.querySelector('.insp-key').prepend(law);
function hook(el, k) {
  let g = null;
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); if (k === 't' && !tEnd()) return;
    toks.forEach(t => t.el.classList.remove('hint'));
    try { el.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ }
    g = { x: e.clientX, u: U(spec(k), get(k)), moved: false }; S.active = k; openRuler(el, k); sync();
  });
  el.addEventListener('pointermove', e => {
    if (!g || (!g.moved && Math.abs(e.clientX - g.x) < 4)) return;
    g.moved = true; put(k, snapTo(spec(k), g.u + e.clientX - g.x));
  });
  const end = () => { if (!g) return; const m = g.moved; g = null; S.active = null; if (m) { closeRuler(); if (k !== 't') api.fit(); } sync(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d || (k === 't' && !tEnd())) return;
    e.preventDefault(); e.stopPropagation(); begin(); put(k, get(k) + d * (k === 't' ? tEnd() / 40 : k === 'g' ? .1 : 1)); finish();
  });
}

/* ---------- Righello ---------- */
const rl = document.body.appendChild(document.createElement('canvas')), c = rl.getContext('2d'); rl.id = 'ruler'; rl.hidden = true;
let R = null;
function openRuler(el, k) {
  const b = el.getBoundingClientRect(), w = Math.min(340, innerWidth - 16), h = 80, dpr = devicePixelRatio || 1, mid = b.left + b.width / 2;
  const x = Math.min(innerWidth - w - 8, Math.max(8, mid - w / 2));
  R = { k, w, h, x, u0: U(spec(k), get(k)) - (mid - x) };
  Object.assign(rl.style, { left: x + 'px', top: Math.max(6, law.getBoundingClientRect().top - h - 4) + 'px', width: w + 'px', height: h + 'px' });
  rl.width = w * dpr; rl.height = h * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); rl.hidden = false; ruler();
}
function closeRuler() { R = null; rl.hidden = true; }
function ruler() {
  if (!R) return;
  const q = spec(R.k), v = get(R.k), { w, h } = R, m = M(), col = COL()[R.k], base = 54;
  let n = U(q, v) - R.u0;
  if (n < 40) R.u0 += n - 40; if (n > w - 40) R.u0 += n - (w - 40);
  n = U(q, v) - R.u0; c.clearRect(0, 0, w, h);
  const fade = x => Math.max(0, Math.min(1, (x - 6) / 26, (w - 6 - x) / 26));
  const tick = (val, len) => { const x = U(q, val) - R.u0; if (x < 0 || x > w) return; c.globalAlpha = .75 * fade(x); c.beginPath(); c.moveTo(x, base); c.lineTo(x, base - len); c.stroke(); };
  const lab = (val, s) => { const x = U(q, val) - R.u0; if (x < 0 || x > w) return; c.globalAlpha = fade(x); c.fillStyle = Math.abs(v - val) < 1e-3 ? col : m.muted; c.fillText(s, x, base + 16); };
  c.strokeStyle = m.muted; c.lineWidth = 1.2; c.textAlign = 'center'; c.font = '500 12px -apple-system, system-ui, sans-serif';
  if (q.log) for (let i = 1; i <= q.max; i++) tick(i, i % 5 ? 5 : 9);
  else { const s = q.big / 5; for (let i = Math.ceil(q.min / s - 1e-9); i * s <= q.max + 1e-9; i++) tick(i * s, i % 5 ? 5 : 9); }
  if (q.notch) for (const [val, s] of q.notch) { if (val < q.min) continue; c.lineWidth = 2; c.strokeStyle = col; tick(val, 11); lab(val, s); }
  else for (let i = Math.ceil(q.min / q.big); i * q.big <= q.max + 1e-9; i++) lab(i * q.big, it(i * q.big, q.big < 1 ? 1 : 0));
  c.globalAlpha = 1; c.fillStyle = col; c.beginPath(); c.moveTo(n, base - 11); c.lineTo(n - 5, base - 20); c.lineTo(n + 5, base - 20); c.fill();
  c.font = '600 21px -apple-system, system-ui, sans-serif';
  const s = it(v, q.d) + (q.unit === '°' ? '°' : ' ' + q.unit), half = c.measureText(s).width / 2 + 8;
  c.fillText(s, Math.max(half, Math.min(w - half, n)), 27);
}
{ let on = false; const move = e => put(R.k, snapTo(spec(R.k), e.clientX - R.x + R.u0));
  rl.addEventListener('pointerdown', e => { if (!R) return; on = true; try { rl.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } move(e); });
  rl.addEventListener('pointermove', e => { if (on && R) move(e); });
  const end = () => { if (on && R?.k !== 't') api.fit(); on = false; };
  rl.addEventListener('pointerup', end); rl.addEventListener('pointercancel', end); }

/* ---------- Prova precedente: qualunque gesto cambi il lancio (formula, freccia, pannello) ---------- */
function begin() { S.before = asking() ? null : Object.fromEntries(KEYS.map(k => [k, app.params[k]])); }
function finish() {
  const b = S.before; S.before = null;
  if (!b || same(b, app.params)) return;
  S.guess = null;
  S.ghosts = S.ghosts.filter(q => !same(q, b)); S.ghosts.push(b); if (S.ghosts.length > 3) S.ghosts.shift();
  if (b.theta !== app.params.theta) S.sought = true;
  api.fit(); speak();
}
let down = 0, picked = false;
addEventListener('pointerdown', e => {
  if (R && e.target !== rl && !e.target.closest?.('.tok')) closeRuler();
  if (document.body.classList.contains('qb-open') && !e.target.closest?.('.quickbar, .show-btn')) document.body.classList.remove('qb-open');
  picked = !!e.target.closest?.('#casesBar, #scenarioPop, .kp-preset-pop, .insp-scn, #crumbBtn');
  if (!down++ && !picked) begin();
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { down = Math.max(0, down - 1); if (!down) setTimeout(() => { if (picked) S.before = null; else finish(); }); }, true);

/* ---------- Previsione: un tocco sul punto in cui cadrà (il trascinamento resta all'app) ---------- */
const stage = $('stage');
let tap = null;
stage.addEventListener('pointerdown', e => { tap = !tap && asking() && !app.running && app.sim.t === 0 && app.tool === 'hand' ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; }, true);
stage.addEventListener('pointerup', e => {
  const g = tap; tap = null;
  if (!g || g.id !== e.pointerId || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) return;
  const near = (x, y, d) => { const [a, b] = cam.toScreen(x, y); return Math.hypot(a - e.clientX, b - e.clientY) < d; };
  if (near(0, app.params.h0, 30)) { $('playBtn').click(); return; }   // un tocco sulla palla la lancia
  if (exp.handles(app.sim, app.params).some(h => near(h.x, h.y, 32))) return;
  S.guess = { x: Math.max(0, cam.toWorld(e.clientX, e.clientY)[0]) }; speak();
}, true);
stage.addEventListener('pointercancel', () => { tap = null; }, true);

/* ---------- Una frase ---------- */
const box = document.body.appendChild(document.createElement('div')); box.className = 'say'; box.innerHTML = '<p id="sayText" aria-live="polite"></p><p id="sayReg"></p>';
let say = $('sayText'), regSig = null;
// Sotto la frase, la condizione attuale (gittata massima, tiro teso…) con gli stessi colori.
function condition() {
  const r = asking() || busy() ? null : orig.regime.call(exp, api.view(), app.params), c = r ? M().vec[r.color] ?? M().text : '';
  const src = r ? `\\textcolor{${c}}{${r.title}}\\\\[2pt] \\small ${paint(r.why)}` : '';
  if (src === regSig) return; regSig = src;
  if (src) K(`\\begin{array}{l}${src}\\end{array}`, $('sayReg')); else $('sayReg').textContent = '';
}
function speak(first = false) {
  const p = app.params; let s = '', why = false; say = $('sayText');
  if (S.ask) s = app.running ? '' : S.guess ? 'Ora lancia, e vediamo.' : { wall: 'Supera il muro? Tocca il punto in cui cade.', comp: 'Due lanci: quale va più lontano?' }[p.scene] ?? 'Dove cade? Tocca il punto.';
  else if (first) {
    const x = app.sim.x;
    if (S.guess && !app.sim.hitWall) s = Math.abs(S.guess.x - x) < .03 * Math.max(x, 1) ? `Preciso: ${it(x, 1)} m. ` : `Avevi detto ${it(S.guess.x, 1)} m, cade a ${it(x, 1)}. `;
    if (p.scene === 'free') s += !p.k && Math.abs(p.theta - bestAngle(p)) <= .5 ? 'È già il lancio più lungo: trascina θ nella formula e guarda.' : 'Ora trascina θ nella formula: qual è il lancio più lungo?';
  } else if (S.sought && p.scene === 'free' && !p.k && Math.abs(p.theta - bestAngle(p)) <= .5) { s = `Eccolo: ${it(p.theta)}°${p.h0 > 0 ? ', meno di 45° perché parti dall’alto' : ''}.`; why = true; }
  say.textContent = s;
  if (why && !$('deriveBtn').classList.contains('hidden')) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Perché?'; b.onclick = () => $('deriveBtn').click(); say.appendChild(b); }
}

/* ---------- «Mostra» ---------- */
const show = document.body.appendChild(document.createElement('button')); show.type = 'button'; show.className = 'show-btn';
show.innerHTML = `Mostra ${icons.chevron}`; show.onclick = () => { show.blur(); document.body.classList.toggle('qb-open'); };

/* ---------- Allineamento a ogni fotogramma ---------- */
let sig = '', scene = '', wasRun = false, theme = '';
function sync() {
  const s = api.view(), t = tEnd();
  for (const { el, k, val } of toks) {
    const v = get(k), q = Q[k], txt = it(v, k === 't' ? 1 : Number.isInteger(v) ? 0 : q.d) + (q.unit === '°' ? '°' : ' ' + q.unit);
    if (val && val.textContent !== txt) val.textContent = txt;
    el.classList.toggle('on', S.active === k); el.classList.toggle('off', k === 't' && !t);
  }
  now.x.textContent = s.t > 0 ? `= ${it(s.x, 1)} m` : ''; now.y.textContent = s.t > 0 ? `= ${it(Math.max(0, s.y), 1)} m` : '';
  ruler();
}
function tick() {
  requestAnimationFrame(tick);
  document.body.classList.toggle('asking', asking() && app.exp === exp);
  law.hidden = app.exp !== exp || busy(); show.hidden = app.exp !== exp;
  box.hidden = app.exp !== exp; if (app.exp !== exp) return;
  // Un caso nuovo è una domanda nuova.
  const now2 = KEYS.map(k => app.params[k]).join() + app.params.scene;
  if (picked && now2 !== scene && !busy()) { Object.assign(S, { ask: true, guess: null, ghosts: [], sought: false }); app.formulasDirty = true; api.fit(); speak(); }
  scene = now2; if (!down) picked = false;
  if (app.running !== wasRun) { wasRun = app.running; if (S.ask) speak(); }
  if (S.ask && !busy() && app.sim.landed && (!app.sim.b2 || app.sim.b2.landed)) {
    S.ask = false; app.formulasDirty = true; api.fit(); speak(true);
    if (!S.hinted) { S.hinted = true; toks.filter(t => t.k === 'theta').forEach(t => t.el.classList.add('hint')); }
  }
  const s2 = now2 + api.view().t.toFixed(2) + tEnd() + S.active + S.ask;
  if (s2 !== sig) { sig = s2; sync(); condition(); }
  if (theme !== document.documentElement.dataset.theme) {
    theme = document.documentElement.dataset.theme; const c = COL(); sig = '';
    for (const t of toks) t.el.style.color = c[t.k];
    document.body.style.setProperty('--c-time', c.t); app.formulasDirty = true;
  }
}
if (busy()) guide.close?.();
if (new URLSearchParams(location.search).has('prova')) window.proto = S;
app.formulasDirty = true; api.fit(); speak(); tick();
