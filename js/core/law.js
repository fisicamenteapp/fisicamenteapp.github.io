// Formula trascinabile: le leggi di un esperimento scritte in alto a destra, con i simboli che sono anche i comandi.
// Si trascina un simbolo in orizzontale e la grandezza cambia; un righello sottile mostra valore, tacche notevoli e unità.
//
// Un esperimento dichiara `law`:
//   rows   [{ parts, vals, now }] — parts: TeX fisso oppure '@chiave' (o '@chiave|tex') per un simbolo; vals: true se sotto i
//          simboli si scrivono i valori; now(s, p): il risultato in coda alla riga (testo, '' per niente)
//   syms   { chiave: { tex, dim, col, k | log, notch, names } } — dim: voce di DIMS; col: colore di M.vec; k: px per unità interna
//          (log: px per unità di logaritmo); notch: valori notevoli, a cui il dito si aggancia. La chiave 't' è il tempo già trascorso.
//   min(k, p)  minimo di una grandezza quando dipende dalle altre;  demo: la chiave che si muove da sola le prime volte
// Le formule chiave con `law: true` sono quelle che la riga sostituisce: main.js non le ripete sotto.
import { palette, isDark, reducedMotion } from './manim.js';
import { setUnit, unit, unitView, unitDec } from './units.js';
import { store } from './store.js';

const RAD = Math.PI / 180, RW = 190, RH = 42, LINGER = 2600;
const it = (v, d = 0) => v.toFixed(d).replace('.', ',').replace('-', '−');
const nice = x => { const e = 10 ** Math.floor(Math.log10(x)), m = x / e; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e; };
export const lawColors = () => palette({ bg: isDark() ? '#0b0b0d' : '#f6f3ea' });

/* ---------- Unità ---------- */
// f: valore mostrato = valore interno · f; step (passo) e big (tacca grande) in unità mostrate. Ogni scelta vale per la sua grandezza;
// per le lunghezze è l'unità dell'app, così cambiano anche assi e misure sulla scena, e uscendo dall'esperimento torna com'era.
const DIMS = {
  speed: () => [{ name: 'm/s', f: 1, d: 1, step: .5, big: 5 }, { name: 'km/h', f: 3.6, d: 0, step: 1, big: 20 }],
  angle: () => [{ name: '°', f: 1, d: 0, step: 1, big: 15 }, { name: 'rad', f: RAD, d: 2, step: RAD, big: Math.PI / 12 }],
  length: () => [...new Set(['m', 'cm', unitView('m').name])].map(n => { const f = { m: 1, cm: 100, mm: 1000, km: .001 }[n]; return { name: n, f, d: unitDec(1, f), step: .5 * f, big: 5 * f }; }),
  accel: () => [{ name: 'm/s²', f: 1, d: 2, step: .01, big: 5 }, { name: 'N/kg', f: 1, d: 2, step: .01, big: 5 }],
  time: () => [{ name: 's', f: 1, d: 2, step: .01 }, { name: 'ms', f: 1000, d: 0, step: 1 }],
};
const picked = {};
const unitOf = dim => { const l = DIMS[dim](), n = dim === 'length' ? unitView('m').name : picked[dim]; return l.find(u => u.name === n) ?? l[0]; };
let lengthWas = null, lengthMine = null;   // unità di lunghezza da rimettere all'uscita
function pickUnit(dim, name) {
  if (dim !== 'length') { picked[dim] = name; return; }
  if (lengthWas === null) lengthWas = unit('length');
  const saved = store.get('units', {});
  lengthMine = name; setUnit('length', name);
  store.set('units', saved);
}
function restoreLength() {
  if (lengthWas !== null && unit('length') === lengthMine) setUnit('length', lengthWas);
  lengthWas = lengthMine = null;
}
const PI = { 0: '0', 30: 'π/6', 45: 'π/4', 60: 'π/3', 90: 'π/2' };
// Numero e unità come li vuole il righello: symNum('speed', 20) → "72", symText → "72 km/h", symTeX per la scena e le formule.
export function symNum(dim, v, d) { const u = unitOf(dim); return u.name === 'rad' && PI[Math.round(v * 1e6) / 1e6] ? PI[Math.round(v)] : it(v * u.f, u.name === 'rad' ? 2 : d ?? u.d); }
export function symText(dim, v, d) { const n = unitOf(dim).name; return symNum(dim, v, d) + (n === '°' ? '°' : ' ' + n); }
export function symTeX(dim, v, d) {
  const n = unitOf(dim).name, s = symNum(dim, v, d).replace(',', '{,}').replace('π', '\\pi ').replace('−', '-');
  return n === '°' ? `${s}°` : `${s}\\ \\mathrm{${n.replace('²', '^2')}}`;
}
const shortDec = (dim, v) => { const u = unitOf(dim); return dim === 'time' && u.name === 's' ? 1 : Number.isInteger(+(v * u.f).toFixed(4)) ? 0 : u.d; };

/* ---------- La riga e il righello ---------- */
export const lawState = { on: false, active: null };   // active: la grandezza che si sta trascinando (la scena la evidenzia)

export class Law {
  // host: { params(), view(), tEnd(), set(k, v), scrub(frazione), fit(), dirty(), busy(): bool, quiet(): bool, goalKeys() }
  constructor(home, host) {
    this.host = host; this.exp = null; this.toks = []; this.rows = [];
    this.el = document.createElement('div'); this.el.className = 'law'; this.el.hidden = true;
    home.prepend(this.el);
    const rl = this.rl = document.body.appendChild(document.createElement('div'));
    rl.id = 'ruler'; rl.hidden = true;
    rl.innerHTML = '<canvas></canvas><span class="units" role="group" aria-label="Unità di misura"></span>';
    this.cv = rl.firstChild; this.un = rl.lastChild; this.c = this.cv.getContext('2d');
    let on = false;
    const move = e => { const q = this.spec(this.R.k); this.put(this.R.k, this.snap(q, e.clientX - this.cv.getBoundingClientRect().left + this.R.u0)); };
    this.cv.addEventListener('pointerdown', e => { if (!this.R) return; clearTimeout(this.bye); on = true; try { this.cv.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } move(e); });
    this.cv.addEventListener('pointermove', e => { if (on && this.R) move(e); });
    const end = () => { if (!on) return; on = false; this.linger(); if (this.R?.k !== 't') host.fit(); };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
    // Un tocco altrove chiude il righello.
    addEventListener('pointerdown', e => { if (this.R && !rl.contains(e.target) && !e.target.closest?.('.tok')) this.closeRuler(); }, true);
  }

  leave() { this.stopDemo?.(); this.closeRuler(); restoreLength(); clearTimeout(this.demoT); }

  setExperiment(exp) {
    this.exp = exp.law ? exp : null;
    this.el.innerHTML = ''; this.toks = []; this.rows = []; this.sig = ''; this.theme = '';
    if (this.exp && window.katex) this.build();
    this.tick();
    if (this.exp?.law.demo) this.demoT = setTimeout(() => this.demo(), 1600);
  }

  get spc() { return this.exp.law; }
  sym(k) { return this.spc.syms[k]; }
  get(k) { return k === 't' ? this.host.view().t : this.host.params()[k]; }
  spec(k) {
    const s = this.sym(k), u = unitOf(s.dim), d = this.exp.params.find(d => d.key === k), p = this.host.params();
    const q = { ...s, min: this.spc.min?.(k, p) ?? d?.min ?? 0, max: d?.max, step: u.step / u.f, big: u.big / u.f };
    if (k === 't') { q.max = Math.max(this.host.tEnd(), .01); q.k = 200 / q.max; q.big = nice(q.max / 3); }
    return q;
  }
  U(q, v) { return q.log ? q.log * Math.log(v) : q.k * v; }
  snap(q, u) { for (const n of q.notch ?? []) if (Math.abs(this.U(q, n) - u) < 5) return n; return q.log ? Math.exp(u / q.log) : u / q.k; }
  put(k, v) {
    const q = this.spec(k);
    v = Math.min(q.max, Math.max(q.min, v));
    if (k === 't') this.host.scrub(v / q.max);
    else {
      v = +(Math.round(v / q.step) * q.step).toFixed(5);
      if (v === this.get(k)) return;
      this.host.set(k, v);
      if (!this.stopDemo) this.host.fit();
    }
    this.sync();
  }

  build() {
    const K = (s, el) => window.katex.render(s, el, { throwOnError: false });
    for (const r of this.spc.rows) {
      const row = this.el.appendChild(document.createElement('div')); row.className = 'row';
      for (const s of r.parts) {
        const drag = s[0] === '@', el = row.appendChild(document.createElement(drag ? 'button' : 'span'));
        if (!drag) {
          // Tra un simbolo e l'altro il dito prende il più vicino: così i simboli possono stare stretti.
          el.className = 'st'; K(s, el);
          el.addEventListener('pointerdown', e => {
            const d = t => { const b = t.el.getBoundingClientRect(); return Math.abs(b.left + b.width / 2 - e.clientX); };
            const t = this.toks.filter(t => t.el.parentNode === row).sort((a, b) => d(a) - d(b))[0];
            if (t && d(t) < 30) { e.preventDefault(); this.grab(e, t); }
          });
          continue;
        }
        const [k, tx] = s.slice(1).split('|');
        el.type = 'button'; el.className = 'tok'; el.dataset.k = k;
        el.setAttribute('role', 'slider');
        el.setAttribute('aria-label', k === 't' ? 'Tempo' : this.exp.params.find(d => d.key === k)?.label ?? k);
        K(tx ?? this.sym(k).tex, el);
        const t = { el, k, row, val: r.vals && !tx ? el.appendChild(document.createElement('small')) : null };
        this.toks.push(t); this.hook(t);
      }
      const now = row.appendChild(document.createElement('span')); now.className = 'now';
      this.rows.push({ row, now, def: r });
    }
  }

  grab(e, t) {
    if (t.k === 't' && !this.host.tEnd()) return;
    try { t.el.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ }
    this.g = { t, id: e.pointerId, x: e.clientX, u: this.U(this.spec(t.k), this.get(t.k)), moved: false };
    lawState.active = t.k; this.openRuler(t); this.sync();
  }
  hook(t) {
    const { el, k } = t;
    el.addEventListener('pointerdown', e => { e.preventDefault(); this.grab(e, t); });
    el.addEventListener('pointermove', e => {
      const g = this.g;
      if (!g || g.id !== e.pointerId || (!g.moved && Math.abs(e.clientX - g.x) < 4)) return;
      g.moved = true; this.put(k, this.snap(this.spec(k), g.u + e.clientX - g.x));
    });
    const end = e => {
      const g = this.g;
      if (!g || g.id !== e.pointerId) return;
      this.g = null; lawState.active = null;
      if (g.moved) { this.linger(); store.set('law.drag', 9); if (k !== 't') this.host.fit(); }   // un tocco semplice lascia il righello aperto
      this.sync();
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d || (k === 't' && !this.host.tEnd())) return;
      e.preventDefault(); e.stopPropagation();
      this.host.key(() => this.put(k, this.get(k) + d * (k === 't' ? this.host.tEnd() / 40 : this.sym(k).log ? .1 : 1)));
    });
  }

  /* ---------- Righello: una riga sottile sopra le formule, con le unità da toccare ---------- */
  openRuler({ el, k }) {
    clearTimeout(this.bye);
    const b = el.getBoundingClientRect(), dpr = devicePixelRatio || 1, mid = b.left + b.width / 2;
    this.R = { k, u0: 0 }; this.rl.hidden = false; this.rl.classList.remove('bye');
    this.rl.style.color = this.col(k); this.units();
    const x = Math.min(innerWidth - this.rl.offsetWidth - 8, Math.max(8, mid - RW / 2));
    this.rl.style.left = x + 'px'; this.rl.style.top = Math.max(6, this.el.getBoundingClientRect().top - RH - 3) + 'px';
    this.R.u0 = this.U(this.spec(k), this.get(k)) - Math.min(RW - 30, Math.max(30, mid - x));
    this.cv.width = RW * dpr; this.cv.height = RH * dpr; this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ruler();
  }
  units() {
    const { k } = this.R, dim = this.sym(k).dim;
    this.un.innerHTML = '';
    for (const u of DIMS[dim]()) {
      const b = this.un.appendChild(document.createElement('button')), on = u.name === unitOf(dim).name;
      b.type = 'button'; b.textContent = u.name; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on);
      b.onclick = () => { pickUnit(dim, u.name); this.sig = ''; this.host.dirty(); this.units(); this.sync(); this.linger(); };
    }
  }
  closeRuler() { clearTimeout(this.bye); this.R = null; this.rl.hidden = true; }
  // Dopo il gesto resta il tempo di toccare un'unità, poi svanisce.
  linger() { clearTimeout(this.bye); this.bye = setTimeout(() => { this.rl.classList.add('bye'); this.bye = setTimeout(() => this.closeRuler(), 250); }, LINGER); }
  col(k) { return lawColors().vec[this.sym(k).col]; }
  ruler() {
    const { R, c } = this;
    if (!R) return;
    const q = this.spec(R.k), v = this.get(R.k), u = unitOf(q.dim), muted = lawColors().muted, col = this.col(R.k), w = RW, base = 28;
    // La lancetta segue il dito; vicino al bordo è il righello che scorre.
    let n = this.U(q, v) - R.u0;
    if (n < 30) R.u0 += n - 30; if (n > w - 30) R.u0 += n - (w - 30);
    n = this.U(q, v) - R.u0;
    c.clearRect(0, 0, w, RH);
    const at = val => this.U(q, val) - R.u0, inside = x => x > 0 && x < w, fade = x => Math.max(0, Math.min(1, x / 22, (w - x) / 22));
    const tick = (val, l) => { const x = at(val); if (!inside(x)) return; c.globalAlpha = .7 * fade(x); c.beginPath(); c.moveTo(x, base); c.lineTo(x, base - l); c.stroke(); };
    const lab = (val, s) => { const x = at(val); if (!inside(x)) return; c.globalAlpha = fade(x); c.fillStyle = Math.abs(v - val) < 1e-3 ? col : muted; c.fillText(s, x, base + 11); };
    c.strokeStyle = muted; c.lineWidth = 1; c.textAlign = 'center'; c.font = '500 10px -apple-system, system-ui, sans-serif';
    if (q.log) for (let i = 1; i <= q.max; i++) tick(i, i % 5 ? 3 : 6);
    else { const s = q.big / 5; for (let i = Math.ceil(q.min / s - 1e-9); i * s <= q.max + 1e-9; i++) tick(i * s, i % 5 ? 3 : 6); }
    if (q.notch) q.notch.forEach((val, i) => { if (val < q.min) return; c.lineWidth = 1.6; c.strokeStyle = col; tick(val, 7); lab(val, q.names?.[i] ?? symNum(q.dim, val) + (u.name === '°' ? '°' : '')); });
    else for (let i = Math.ceil(q.min / q.big); i * q.big <= q.max + 1e-9; i++) lab(i * q.big, it(i * q.big * u.f, q.big * u.f < 1 ? 1 : 0));
    c.globalAlpha = 1; c.fillStyle = col;
    c.beginPath(); c.moveTo(n, base - 8); c.lineTo(n - 3.5, base - 13); c.lineTo(n + 3.5, base - 13); c.fill();
    c.font = '600 13px -apple-system, system-ui, sans-serif';
    c.fillText(symNum(q.dim, v), n, 12);
  }

  /* ---------- Come si fa: le prime volte un simbolo si muove da solo, con un dito disegnato ---------- */
  demo() {
    const seen = store.get('law.drag', 0), { host } = this, k = this.exp?.law.demo;
    if (!lawState.on || seen >= 3 || reducedMotion() || host.quiet() || host.tEnd() > 0) return;
    const t = this.toks.find(t => t.k === k && t.val);
    if (!t) return;
    store.set('law.drag', seen + 1);
    const from = this.get(k), b = t.el.getBoundingClientRect(), t0 = performance.now(), T = 3200, turn = from > 60 ? -1 : 1;
    const dot = document.body.appendChild(document.createElement('i')); dot.className = 'demo-dot';
    // Al primo tocco (o tasto) la dimostrazione si ferma e il valore torna com'era.
    const stop = this.stopDemo = () => {
      this.stopDemo = null; lawState.active = null; dot.remove();
      removeEventListener('pointerdown', stop, true); removeEventListener('keydown', stop, true);
      host.set(k, from); this.closeRuler(); this.sync();
    };
    addEventListener('pointerdown', stop, true); addEventListener('keydown', stop, true);
    lawState.active = k; this.openRuler(t);
    const run = now => {
      if (this.stopDemo !== stop) return;
      const x = (now - t0) / T;
      if (x >= 1 || !lawState.on) { stop(); return; }
      const d = 26 * Math.sin(2 * Math.PI * Math.min(1, Math.max(0, (x - .12) / .76))) * turn;
      this.put(k, from + d / 2);
      dot.style.transform = `translate(${b.left + b.width / 2 + d}px, ${b.top + b.height / 2 + 17}px)`;
      dot.style.opacity = Math.max(0, Math.min(1, x / .1, (1 - x) / .1));
      requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  }

  /* ---------- Allineamento ---------- */
  // I simboli stanno vicini come in una formula scritta; si allontanano solo dove due valori si toccherebbero.
  spread() {
    const edge = t => { const g = document.createRange(); g.selectNodeContents(t.val); return g.getBoundingClientRect(); };
    for (const { row } of this.rows) {
      const l = this.toks.filter(t => t.row === row && t.val);
      l.forEach(t => { t.el.style.margin = ''; });
      const on = l.filter(t => t.val.textContent);
      for (let i = 1; i < on.length; i++) {
        const miss = 7 - (edge(on[i]).left - edge(on[i - 1]).right);
        if (miss > 0) { on[i - 1].el.style.marginRight = miss / 2 + 'px'; on[i].el.style.marginLeft = miss / 2 + 'px'; }
      }
    }
  }
  sync() {
    if (!lawState.on) return;
    const s = this.host.view(), p = this.host.params(), tEnd = this.host.tEnd();
    for (const { el, k, val } of this.toks) {
      const v = this.get(k), q = this.spec(k), off = k === 't' && !tEnd;
      if (val) { const s2 = off ? '' : symText(q.dim, v, shortDec(q.dim, v)); if (val.textContent !== s2) val.textContent = s2; }
      el.style.setProperty('--f', Math.max(0, Math.min(1, (this.U(q, v) - this.U(q, q.min)) / (this.U(q, q.max) - this.U(q, q.min)))).toFixed(3));
      el.setAttribute('aria-valuetext', symText(q.dim, v));
      el.setAttribute('aria-valuenow', v);
      el.classList.toggle('on', lawState.active === k); el.classList.toggle('off', off);
    }
    for (const r of this.rows) r.now.textContent = r.def.now?.(s, p) ?? '';
    // Con le unità lunghe le righe non escono dallo schermo: prima rimpiccioliscono, poi rinunciano al risultato, poi partono più a sinistra.
    this.el.classList.remove('tight'); this.el.style.marginLeft = '';
    this.rows.forEach(r => { r.now.style.display = ''; });
    this.spread();
    const right = r => Math.max(...[...r.row.children].slice(-2).map(e => e.getBoundingClientRect().right)), wide = r => right(r) > innerWidth - 8;
    if (this.rows.some(wide)) { this.el.classList.add('tight'); this.spread(); }
    for (const r of this.rows) if (wide(r)) r.now.style.display = 'none';
    const over = Math.max(...this.rows.map(right)) - (innerWidth - 10);
    if (over > 0) this.el.style.marginLeft = -over + 'px';
    this.ruler();
  }
  // A ogni fotogramma: compare e sparisce con dimostrazioni e schermi stretti, e si aggiorna solo se qualcosa è cambiato.
  tick() {
    if (this.exp && !this.toks.length && window.katex) this.build();   // KaTeX arriva con uno script «defer»
    const on = !!this.exp && this.toks.length > 0 && innerWidth > 680 && !this.host.busy();
    if (on !== lawState.on) {
      lawState.on = on; this.el.hidden = !on; this.sig = '';
      document.body.classList.toggle('has-law', on);
      if (!on) this.closeRuler();
      this.host.toggled();
    }
    if (!on) return;
    const theme = document.documentElement.dataset.theme;
    if (theme !== this.theme) {
      this.theme = theme; this.sig = '';
      for (const t of this.toks) t.el.style.color = this.col(t.k);
      if (this.sym('t')) document.body.style.setProperty('--c-time', this.col('t'));
    }
    const keys = this.host.goalKeys(), p = this.host.params();
    const sig = [...Object.keys(this.spc.syms).map(k => this.get(k)?.toFixed(4)), this.host.tEnd(), lawState.active, innerWidth, document.body.className, unit('length'), keys, Object.values(p).join()].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    for (const t of this.toks) t.el.classList.toggle('hint', !!keys?.includes(t.k));
    this.sync();
  }
}
