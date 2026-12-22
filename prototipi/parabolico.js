// Prova «via di mezzo» (2026-12-22): l'esperimento vero, con i gesti nuovi sopra.
// 1. i simboli delle leggi orarie si trascinano; 2. nella Lezione, e solo lì, il primo passo chiede dove cadrà (parabola e graffe compaiono dopo);
// 3. cambiando un valore la parabola di prima resta in trasparenza. Usa window.fisica (?debug), senza toccare i file dell'app.
import { tex, palette, arrowS } from '../js/core/manim.js';
import { rk4 } from '../js/core/math.js';
import { icons } from '../js/core/icons.js';
import { setUnit, unitView, unitDec } from '../js/core/units.js';
import { store } from '../js/core/store.js';

while (!window.fisica?.app?.exp || !window.katex) await new Promise(r => setTimeout(r, 30));
const { app, cam, api, guide, derive } = window.fisica;
const $ = id => document.getElementById(id), exp = app.exp, KEYS = ['v0', 'theta', 'h0', 'g', 'k'];
const it = (v, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−'), rad = Math.PI / 180;
const M = () => palette({ bg: document.documentElement.dataset.theme === 'dark' ? '#0b0b0d' : '#f6f3ea' });
// Un colore per grandezza, lo stesso nella formula, nel valore, nel righello, sul disegno e sulle prove precedenti.
const COL = () => { const v = M().vec; return { v0: v.vel, theta: v.friction, h0: v.normal, g: v.weight, t: v.applied, k: v.tension }; };
const same = (a, b) => KEYS.every(k => a[k] === b[k]);
const bestAngle = p => Math.atan(p.v0 / Math.sqrt(p.v0 ** 2 + 2 * p.g * p.h0)) / rad;
const busy = () => derive.active, lesson = () => guide.active;

/* ---------- Unità: si cambiano dal righello ---------- */
// Lunghezze: è l'unità dell'app (cambiano anche assi, h max e R), ma la scelta fatta qui non resta negli altri esperimenti.
// f: valore mostrato = valore interno · f; step e big sono in unità mostrate.
const savedUnits = store.get('units', {});
const pick = { v0: 'm/s', theta: '°', g: 'm/s²', t: 's' };
const UNITS = {
  v0: () => [{ name: 'm/s', f: 1, d: 1, step: .5, big: 5 }, { name: 'km/h', f: 3.6, d: 0, step: 1, big: 20 }],
  theta: () => [{ name: '°', f: 1, d: 0, step: 1, big: 15 }, { name: 'rad', f: Math.PI / 180, d: 2, step: Math.PI / 180, big: Math.PI / 12 }],
  h0: () => [...new Set(['m', 'cm', unitView('m').name])].map(n => { const f = { m: 1, cm: 100, mm: 1000, km: .001 }[n]; return { name: n, f, d: unitDec(1, f), step: .5 * f, big: 5 * f }; }),
  g: () => [{ name: 'm/s²', f: 1, d: 2, step: .01, big: 5 }, { name: 'N/kg', f: 1, d: 2, step: .01, big: 5 }],
  t: () => [{ name: 's', f: 1, d: 2, step: .01 }, { name: 'ms', f: 1000, d: 0, step: 1 }],
};
const uOf = k => { const l = UNITS[k](), n = k === 'h0' ? unitView('m').name : pick[k]; return l.find(u => u.name === n) ?? l[0]; };
function choose(k, name) {
  if (k === 'h0') { setUnit('length', name); store.set('units', savedUnits); } else pick[k] = name;
  app.formulasDirty = true; sig = ''; regSig = null;
}
const PI = { 0: '0', 30: 'π/6', 45: 'π/4', 60: 'π/3', 90: 'π/2' };
const num = (k, v, d) => { const u = uOf(k); return u.name === 'rad' && PI[Math.round(v * 1e6) / 1e6] ? PI[v] : it(v * u.f, d ?? u.d); };
const txt = (k, v, d) => { const n = uOf(k).name; return num(k, v, d) + (n === '°' ? '°' : ' ' + n); };
const len = v => { const u = uOf('h0'); return `${it(v * u.f, u.d)} ${u.name}`; };
const angleTeX = a => { const d = Math.round(a / rad); return pick.theta === '°' ? `${d}°` : `${num('theta', d).replace(',', '{,}').replace('π', '\\pi ')}\\ \\mathrm{rad}`; };

const S = { guess: null, shown: false, ghosts: [], before: null, active: null };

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
const asking = () => lesson() && !!guide.step?.predict && !S.shown;
exp.draw = function (P, s, p, ui) {
  if (!ui.snapshot && !busy()) {
    const past = lesson() ? [] : [...S.ghosts]; if (!lesson() && S.before && !same(S.before, p)) past.push(S.before);
    past.forEach((q, i) => {
      const pts = q.pts ??= flight(q), al = .25 + .2 * (i + 1) / past.length, k = KEYS.find(k => q[k] !== (past[i + 1] ?? p)[k]);
      P.line(pts, { color: 'vel', width: 1.8, alpha: al }); P.circle(...pts.at(-1), 3, { fill: 'muted', alpha: al });
      const [a, b] = P.S(...pts[Math.round(pts.length * .8)]);   // sul ramo che scende: in cima c'è la graffa dell'altezza
      if (k) tex(P, a + 9, b - 6, k === 'k' ? `k=${it(q.k, 3)}`.replace(',', '{,}') : k === 'theta' ? `\\theta=${angleTeX(q.theta * rad)}` : `${{ v0: 'v_0', h0: 'h_0', g: 'g' }[k]}=${num(k, q[k]).replace(',', '{,}')}\\ \\mathrm{${uOf(k).name.replace('²', '^2')}}`, { size: 14, align: 'left', color: COL()[k], halo: M().bg, alpha: Math.min(1, al + .4) });
    });
    const g = S.guess;
    if (g) {
      { const d = 6 / cam.scale, o = { color: 'text', width: 2.2, alpha: S.shown ? .5 : 1 }; P.line([[g.x - d, -d], [g.x + d, d]], o); P.line([[g.x - d, d], [g.x + d, -d]], o); }
    }
  }
  this.tint = busy() ? null : { ...COL(), angle: angleTeX };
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
  if (busy() || p.showTrace || (lesson() && !asking())) return v;
  if (!asking()) return { ...v, ymax: v.ymax * 1.4 };   // spazio in alto per frase e formule
  const u = p.v0 ** 2 / p.g, R = Math.max(10, u * Math.sqrt(1 + 2 * p.g * p.h0 / p.v0 ** 2), p.scene === 'wall' ? p.xw + 2 : 0), top = Math.max(5, p.h0 + u / 2, p.scene === 'wall' ? p.hw : 0);
  return { ...v, xmax: R * 1.07 + 3, ymax: (top * 1.06 + 2) * 1.2 };
};
exp.regime = function (s, p) { return lesson() && !asking() ? orig.regime.call(this, s, p) : null; };   // la scrive la didascalia, così non si sovrappone agli assi
const paint = t => { const c = COL(), w = (k, x) => `\\textcolor{${c[k]}}{${x}}`; if (pick.theta === 'rad') t = t.replace(/(\d+(?:\{,\}\d+|,\d+)?)°/g, (_, n) => it(parseFloat(n.replace('{,}', '.').replace(',', '.')) * rad, 2).replace(',', '{,}') + '\\ \\mathrm{rad}');
  return t.replace(/t_\{\\text\{volo\}\}/g, x => w('t', x)).replace(/\\theta/g, x => w('theta', x)).replace(/(?<![a-z])h_0/g, x => w('h0', x)); };
exp.formulas = function (s, p) {
  const list = orig.formulas.call(this, s, p);
  if (busy()) return list;
  // Le leggi orarie le scrive la riga trascinabile: fra le formule chiave restano solo i risultati, e non prima del lancio.
  const out = list.map(f => (f.key && (asking() || /[xy]\(t\)|\\tau/.test(f.tex)) ? { ...f, key: false } : f.key ? { ...f, tex: paint(f.tex) } : f));
  return out.some(f => f.key) ? out : [{ key: true, tex: '{}' }, ...out];
};

/* ---------- Leggi orarie trascinabili ---------- */
const Q = {
  v0: { name: 'velocità iniziale', min: 1, max: 100, k: 7 },
  theta: { name: 'angolo di lancio', min: -85, max: 90, k: 4, notch: [0, 30, 45, 60, 90] },
  h0: { name: 'altezza iniziale', min: 0, max: 200, k: 9 },
  g: { name: 'gravità', min: 1, max: 25, log: 110, notch: [1.62, 3.73, 9.81, 24.8], names: ['Luna', 'Marte', 'Terra', 'Giove'] },
  t: { name: 'tempo', min: 0 },
};
const range = $('tlRange');
const tEnd = () => app.history.length > 1 ? app.sim.t : 0;
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
const spec = k => {
  const u = uOf(k), q = { ...Q[k], step: u.step / u.f, big: u.big / u.f };
  if (k === 'theta' && app.params.h0 <= 0) q.min = 0;
  if (k === 't') { q.max = Math.max(tEnd(), .01); q.k = 200 / q.max; q.big = nice(q.max / 3); }
  return q;
};
const U = (q, v) => (q.log ? q.log * Math.log(v) : q.k * v), INV = (q, u) => (q.log ? Math.exp(u / q.log) : u / q.k);
const get = k => (k === 't' ? api.view().t : app.params[k]);
function put(k, v) {
  const q = spec(k); v = Math.min(q.max, Math.max(q.min, v));
  if (k === 't') { range.value = Math.round(v / q.max * range.max); range.dispatchEvent(new Event('input')); }
  else {
    v = +(Math.round(v / q.step) * q.step).toFixed(5);
    if (v === app.params[k]) return;
    app.params[k] = v;
    if (app.params.h0 <= 0 && app.params.theta < 0) app.params.theta = 0;
    guide.hold(app.params);   // nella prova di una lezione si muovono solo i parametri richiesti
    api.reset(); api.refresh(); if (!S.demo) api.fit();
  }
  sync();
}
const snapTo = (q, u) => { for (const n of q.notch ?? []) if (Math.abs(U(q, n) - u) < 5) return n; return INV(q, u); };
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
    } else {
      // Tra un simbolo e l'altro il dito prende il più vicino: così i simboli possono stare stretti.
      el.className = 'st'; K(s, el);
      el.addEventListener('pointerdown', e => {
        const d = t => { const b = t.el.getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - e.clientX); };
        const t = toks.filter(t => t.el.parentNode === row).sort((a, b) => d(a) - d(b))[0];
        if (d(t) < 30) { e.preventDefault(); t.el.dispatchEvent(new PointerEvent('pointerdown', { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY, cancelable: true })); }
      });
    }
    row.appendChild(el);
  }
  now[id] = row.appendChild(document.createElement('span')); now[id].className = 'now';
}
document.querySelector('.insp-key').prepend(law);
function hook(el, k) {
  let g = null;
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); if (k === 't' && !tEnd()) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ }
    g = { x: e.clientX, u: U(spec(k), get(k)), moved: false }; S.active = k; openRuler(el, k); sync();
  });
  el.addEventListener('pointermove', e => {
    if (!g || (!g.moved && Math.abs(e.clientX - g.x) < 4)) return;
    g.moved = true; put(k, snapTo(spec(k), g.u + e.clientX - g.x));
  });
  const end = () => { if (!g) return; const m = g.moved; g = null; S.active = null; if (m) { linger(); store.set('prova.trascina', 9); if (k !== 't') api.fit(); } sync(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d || (k === 't' && !tEnd())) return;
    e.preventDefault(); e.stopPropagation(); begin(); put(k, get(k) + d * (k === 't' ? tEnd() / 40 : k === 'g' ? .1 : 1)); finish();
  });
}

/* ---------- Righello: una riga sottile sopra le formule, con le unità da toccare ---------- */
const rl = document.body.appendChild(document.createElement('div')); rl.id = 'ruler'; rl.hidden = true;
rl.innerHTML = '<canvas></canvas><span class="units" role="group" aria-label="Unità di misura"></span>';
const rc = rl.firstChild, un = rl.lastChild, c = rc.getContext('2d'), RW = 190, RH = 42;
let R = null, bye = 0;
function openRuler(el, k) {
  clearTimeout(bye);
  const b = el.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  R = { k, u0: 0 }; rl.hidden = false; rl.classList.remove('bye');
  rl.style.color = COL()[k]; units();
  const w = rl.offsetWidth, x = Math.min(innerWidth - w - 8, Math.max(8, b.left + b.width / 2 - RW / 2));
  rl.style.left = x + 'px'; rl.style.top = Math.max(6, law.getBoundingClientRect().top - RH - 3) + 'px';
  R.u0 = U(spec(k), get(k)) - Math.min(RW - 30, Math.max(30, b.left + b.width / 2 - x));
  rc.width = RW * dpr; rc.height = RH * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); ruler();
}
function units() {
  un.innerHTML = '';
  for (const u of UNITS[R.k]()) {
    const b = un.appendChild(document.createElement('button')); b.type = 'button'; b.textContent = u.name; b.className = u.name === uOf(R.k).name ? 'on' : '';
    b.setAttribute('aria-pressed', b.className === 'on');
    b.onclick = () => { const v = get(R.k); choose(R.k, u.name); R.u0 += U(spec(R.k), v) - U(spec(R.k), get(R.k)); units(); sync(); linger(); };
  }
}
function closeRuler() { clearTimeout(bye); R = null; rl.hidden = true; }
function linger() { clearTimeout(bye); bye = setTimeout(() => { rl.classList.add('bye'); bye = setTimeout(closeRuler, 250); }, 2600); }   // il tempo di toccare un'unità
function ruler() {
  if (!R) return;
  const q = spec(R.k), v = get(R.k), m = M(), col = COL()[R.k], w = RW, base = 28;
  let n = U(q, v) - R.u0;
  if (n < 30) R.u0 += n - 30; if (n > w - 30) R.u0 += n - (w - 30);
  n = U(q, v) - R.u0; c.clearRect(0, 0, w, RH);
  const fade = x => Math.max(0, Math.min(1, x / 22, (w - x) / 22));
  const at = val => U(q, val) - R.u0, inside = x => x > 0 && x < w;
  const tick = (val, l) => { const x = at(val); if (!inside(x)) return; c.globalAlpha = .7 * fade(x); c.beginPath(); c.moveTo(x, base); c.lineTo(x, base - l); c.stroke(); };
  const lab = (val, s) => { const x = at(val); if (!inside(x)) return; c.globalAlpha = fade(x); c.fillStyle = Math.abs(v - val) < 1e-3 ? col : m.muted; c.fillText(s, x, base + 11); };
  c.strokeStyle = m.muted; c.lineWidth = 1; c.textAlign = 'center'; c.font = '500 10px -apple-system, system-ui, sans-serif';
  if (q.log) for (let i = 1; i <= q.max; i++) tick(i, i % 5 ? 3 : 6);
  else { const s = q.big / 5; for (let i = Math.ceil(q.min / s - 1e-9); i * s <= q.max + 1e-9; i++) tick(i * s, i % 5 ? 3 : 6); }
  if (q.notch) q.notch.forEach((val, i) => { if (val < q.min) return; c.lineWidth = 1.6; c.strokeStyle = col; tick(val, 7); lab(val, q.names?.[i] ?? num(R.k, val) + (uOf(R.k).name === '°' ? '°' : '')); });
  else { const u = uOf(R.k), f = u.f; for (let i = Math.ceil(q.min / q.big); i * q.big <= q.max + 1e-9; i++) lab(i * q.big, it(i * q.big * f, q.big * f < 1 ? 1 : 0)); }
  c.globalAlpha = 1; c.fillStyle = col; c.beginPath(); c.moveTo(n, base - 8); c.lineTo(n - 3.5, base - 13); c.lineTo(n + 3.5, base - 13); c.fill();
  c.font = '600 13px -apple-system, system-ui, sans-serif';
  c.fillText(num(R.k, v), n, 12);
}
{ let on = false; const move = e => put(R.k, snapTo(spec(R.k), e.clientX - rc.getBoundingClientRect().left + R.u0));
  rc.addEventListener('pointerdown', e => { if (!R) return; clearTimeout(bye); on = true; try { rc.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } move(e); });
  rc.addEventListener('pointermove', e => { if (on && R) move(e); });
  const end = () => { if (!on) return; on = false; linger(); if (R?.k !== 't') api.fit(); };
  rc.addEventListener('pointerup', end); rc.addEventListener('pointercancel', end); }

/* ---------- Come si fa: le prime volte θ si muove da solo, con un dito disegnato ---------- */
function demo() {
  const seen = store.get('prova.trascina', 0);
  if (seen >= 3 || matchMedia('(prefers-reduced-motion: reduce)').matches || lesson() || busy() || app.running || app.sim.t > 0) return;
  store.set('prova.trascina', seen + 1);
  const t = toks.find(t => t.k === 'theta' && t.val).el, from = app.params.theta, b = t.getBoundingClientRect(), t0 = performance.now(), T = 3200;
  const dot = document.body.appendChild(document.createElement('i')); dot.className = 'demo-dot';
  S.demo = true; S.active = 'theta'; openRuler(t, 'theta');
  const stop = () => {
    if (!S.demo) return;
    S.demo = false; S.active = null; dot.remove(); removeEventListener('pointerdown', stop, true);
    app.params.theta = from; api.reset(); api.refresh(); closeRuler(); sync();
  };
  addEventListener('pointerdown', stop, true);   // al primo tocco la dimostrazione si ferma e il valore torna com'era
  const run = now => {
    if (!S.demo) return;
    const x = (now - t0) / T; if (x >= 1) { stop(); return; }
    const d = 26 * Math.sin(2 * Math.PI * Math.min(1, Math.max(0, (x - .12) / .76))) * (from > 60 ? -1 : 1);
    put('theta', from + d / 2);
    dot.style.transform = `translate(${b.left + b.width / 2 + d}px, ${b.top + b.height / 2 + 17}px)`; dot.style.opacity = Math.min(1, x / .1, (1 - x) / .1);
    requestAnimationFrame(run);
  };
  requestAnimationFrame(run);
}

/* ---------- Prova precedente: qualunque gesto cambi il lancio (formula, freccia, pannello) ---------- */
function begin() { S.before = lesson() ? null : Object.fromEntries(KEYS.map(k => [k, app.params[k]])); }
function finish() {
  const b = S.before; S.before = null;
  if (!b || same(b, app.params)) return;
  S.ghosts = S.ghosts.filter(q => !same(q, b)); S.ghosts.push(b); if (S.ghosts.length > 3) S.ghosts.shift();
  api.fit();
}
const fingers = new Set();   // per identificativo: un tocco girato al simbolo vicino non conta due volte
let picked = false;
addEventListener('pointerdown', e => {
  if (R && !rl.contains(e.target) && !e.target.closest?.('.tok')) closeRuler();
  if (document.body.classList.contains('qb-open') && !e.target.closest?.('.quickbar, .show-btn')) document.body.classList.remove('qb-open');
  picked = !!e.target.closest?.('#casesBar, #scenarioPop, .kp-preset-pop, .insp-scn, #crumbBtn');
  if (!fingers.size && !picked) begin();
  fingers.add(e.pointerId);
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (fingers.delete(e.pointerId) && !fingers.size) setTimeout(() => { if (picked) S.before = null; else finish(); }); }, true);

/* ---------- Solo in Lezione: primo passo «Dove cade?», un tocco sul terreno e il corpo parte ---------- */
exp.lesson = { ...exp.lesson, steps: [{
  title: 'Dove cade?', predict: true,
  say: 'Il corpo parte a 18 m/s, con un angolo di 50°.',
  goal: {
    ask: 'Tocca il terreno nel punto in cui pensi che cada.', only: [], test: () => S.shown && !!S.guess,
    get ok() { const x = app.sim.x, g = S.guess?.x ?? x; return Math.abs(g - x) < .03 * x ? `Preciso: ${len(x)}.` : `Avevi detto ${len(g)}, cade a ${len(x)}. Vediamo perché.`; },
  },
}, ...exp.lesson.steps.map(st => st.goal ? { ...st, goal: { ...st.goal, ask: { 'La gittata massima': 'Trascina $[friction \\theta]$ nella formula finché $R$ è la più grande possibile.', 'Due angoli, stessa gittata': 'Trascina $[friction \\theta]$ nella formula: trova un altro angolo che arriva nello stesso punto.' }[st.title] ?? st.goal.ask } } : st)] };
const stage = $('stage');
let tap = null;
stage.addEventListener('pointerdown', e => { tap = !tap && asking() && !app.running && app.sim.t === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; }, true);
stage.addEventListener('pointerup', e => {
  const g = tap; tap = null;
  if (!g || g.id !== e.pointerId || Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) return;
  S.guess = { x: Math.max(0, cam.toWorld(e.clientX, e.clientY)[0]) };
  setTimeout(() => { if (asking() && !app.running) $('playBtn').click(); }, 350);
}, true);
stage.addEventListener('pointercancel', () => { tap = null; }, true);

/* ---------- La condizione attuale (gittata massima, tiro teso…), con gli stessi colori ---------- */
const box = document.body.appendChild(document.createElement('div')); box.className = 'say';
let regSig = null;
function condition() {
  const r = busy() || lesson() ? null : orig.regime.call(exp, api.view(), app.params), c = r ? M().vec[r.color] ?? M().text : '';
  const src = r ? `\\textcolor{${c}}{${r.title}}\\\\[2pt] \\small ${paint(r.why)}` : '';
  if (src === regSig) return; regSig = src;
  if (src) K(`\\begin{array}{l}${src}\\end{array}`, box); else box.textContent = '';
}

/* ---------- «Mostra» ---------- */
const show = document.body.appendChild(document.createElement('button')); show.type = 'button'; show.className = 'show-btn';
show.innerHTML = `Mostra ${icons.chevron}`; show.onclick = () => { show.blur(); document.body.classList.toggle('qb-open'); };

// Accanto a «Mostra», solo se sulla scena c'è almeno una prova precedente.
const wipe = document.body.appendChild(document.createElement('button')); wipe.type = 'button'; wipe.className = 'show-btn wipe-btn'; wipe.textContent = 'Pulisci tracce';
wipe.onclick = () => { wipe.blur(); S.ghosts = []; };

/* ---------- Allineamento a ogni fotogramma ---------- */
let sig = '', scene = '', theme = '', stepWas = null;
// I simboli stanno vicini come in una formula scritta; si allontanano solo dove due valori si toccherebbero.
function spread() {
  const l = toks.filter(t => t.val); l.forEach(t => { t.el.style.margin = ''; });
  const edge = t => { const g = document.createRange(); g.selectNodeContents(t.val); return g.getBoundingClientRect(); };
  const on = l.filter(t => t.val.textContent);
  for (let i = 1; i < on.length; i++) {
    const miss = 7 - (edge(on[i]).left - edge(on[i - 1]).right);
    if (miss > 0) { on[i - 1].el.style.marginRight = miss / 2 + 'px'; on[i].el.style.marginLeft = miss / 2 + 'px'; }
  }
}
function sync() {
  const s = api.view(), t = tEnd();
  for (const { el, k, val } of toks) {
    const v = get(k), q = spec(k), u = uOf(k), s2 = txt(k, v, k === 't' && u.name === 's' ? 1 : Number.isInteger(+(v * u.f).toFixed(4)) ? 0 : undefined);
    if (val) {
      const shown = k === 't' && !t ? '' : s2;
if (val.textContent !== shown) val.textContent = shown;
    }
    el.style.setProperty('--f', ((U(q, v) - U(q, q.min)) / (U(q, q.max) - U(q, q.min))).toFixed(3));
    el.setAttribute('aria-valuetext', txt(k, v));
    el.classList.toggle('on', S.active === k); el.classList.toggle('off', k === 't' && !t);
  }
  now.x.textContent = s.t > 0 ? `= ${len(s.x)}` : ''; now.y.textContent = s.t > 0 ? `= ${len(Math.max(0, s.y))}` : '';
  spread();
  // Con le unità lunghe la riga non esce dallo schermo: prima rimpicciolisce, poi rinuncia al risultato.
  const row = now.y.parentNode, wide = () => { const l = row.lastChild.getBoundingClientRect(), t2 = row.children[row.children.length - 2].getBoundingClientRect(); return Math.max(l.right, t2.right) > innerWidth - 8; };
  now.y.style.display = ''; law.classList.remove('tight'); law.style.marginLeft = '';
  if (wide()) { law.classList.add('tight'); spread(); }
  if (wide()) now.y.style.display = 'none';
  if (wide()) law.style.marginLeft = innerWidth - 10 - row.children[row.children.length - 2].getBoundingClientRect().right + 'px';
  ruler();
}
function tick() {
  requestAnimationFrame(tick);
  document.body.classList.toggle('asking', asking() && app.exp === exp);
  law.hidden = app.exp !== exp || busy(); show.hidden = app.exp !== exp; wipe.hidden = show.hidden || !S.ghosts.length;
  box.hidden = app.exp !== exp; if (app.exp !== exp) return;
  const now2 = KEYS.map(k => app.params[k]).join() + app.params.scene;
  if (picked && now2 !== scene) S.ghosts = [];   // un caso nuovo riparte pulito
  scene = now2; if (!fingers.size) picked = false;
  const step = lesson() ? guide.step : null;
  if (step !== stepWas) {
    stepWas = step; S.guess = null; S.shown = false; closeRuler(); app.formulasDirty = true; api.fit();
    for (const t of toks) t.el.classList.toggle('hint', !!step?.goal?.only?.includes(t.k));
  }
  if (asking() && app.sim.landed) { S.shown = true; app.formulasDirty = true; api.fit(); }
  const s2 = now2 + api.view().t.toFixed(2) + tEnd() + S.active + S.shown + lesson() + innerWidth + document.body.classList.contains('insp-open');
  if (s2 !== sig) { sig = s2; sync(); condition(); }
  if (theme !== document.documentElement.dataset.theme) {
    theme = document.documentElement.dataset.theme; const c = COL(); sig = '';
    for (const t of toks) t.el.style.color = c[t.k];
    document.body.style.setProperty('--c-time', c.t); app.formulasDirty = true;
  }
}
if (new URLSearchParams(location.search).has('prova')) window.proto = S;
app.formulasDirty = true; api.fit(); tick(); setTimeout(demo, 1600);
