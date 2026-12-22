// Formula trascinabile: le leggi di un esperimento scritte in alto a destra, con i simboli che sono anche i comandi.
// Si trascina un simbolo in orizzontale e la grandezza cambia; un righello sottile mostra valore, tacche notevoli e unità.
//
// Un esperimento dichiara `law`:
//   rows   [{ parts, vals, now }] — parts: TeX fisso oppure '@chiave' (o '@chiave|tex') per un simbolo; vals: true se sotto i
//          simboli si scrivono i valori; now(s, p): il risultato in coda alla riga (testo, '' per niente)
//   syms   { chiave: { tex, dim, col, k | log, notch, names } } — dim: voce di DIMS; col: colore di M.vec; k: px per unità interna
//          (log: px per unità di logaritmo); notch: valori notevoli, a cui il dito si aggancia. La chiave 't' è il tempo già trascorso.
//   min(k, p)  minimo di una grandezza quando dipende dalle altre;  demo: la chiave che si muove da sola le prime volte
// Tutti gli altri esperimenti prendono le righe da js/experiments/laws.js: lì una riga è una formula TeX intera (frazioni e radici
// comprese) con i parametri segnati <così>; unità, passo, corsa e colore si ricavano dal parametro e dalle formule dell'esperimento.
// Le formule chiave con `law: true` sono quelle che la riga sostituisce: main.js non le ripete sotto.
import { palette, isDark, reducedMotion } from './manim.js';
import { setUnit, unit, unitView, unitDec } from './units.js';
import { store } from './store.js';
import { decimalsOf } from './math.js';
import { setSymColors } from './annot.js';
import { LAWS, HUES as SCENE } from '../experiments/laws.js';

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
// Le altre unità hanno una voce sola, 'u:unità:decimali'; i parametri in cm possono passare a metri.
const DYN = {
  cm: () => [...new Set(['cm', 'm', unitView('cm').name])].map(n => { const f = { m: .01, cm: 1, mm: 10, km: 1e-5 }[n]; return { name: n, f, d: unitDec(1, f), step: .5 * f, big: 5 * f }; }),
};
const isLen = dim => dim === 'length' || dim === 'cm';
const units = dim => {
  if (DIMS[dim] ?? DYN[dim]) return (DIMS[dim] ?? DYN[dim])();
  const [, u, d] = dim.split(':'), V = unitView(u);
  return [{ name: V.name, f: V.f, d: unitDec(+d, V.f), step: 1, big: 5 }];
};
const DIM_OF = { m: 'length', cm: 'cm', 'm/s': 'speed', '°': 'angle', s: 'time' };
const picked = {};
const unitOf = dim => { const l = units(dim), n = isLen(dim) ? unitView(dim === 'cm' ? 'cm' : 'm').name : picked[dim]; return l.find(u => u.name === n) ?? l[0]; };
let lengthWas = null, lengthMine = null;   // unità di lunghezza da rimettere all'uscita
function pickUnit(dim, name) {
  if (!isLen(dim)) { picked[dim] = name; return; }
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
export function symText(dim, v, d) { const n = unitOf(dim).name; return symNum(dim, v, d) + (n === '°' ? '°' : n && ' ' + n); }
export function symTeX(dim, v, d) {
  const n = unitOf(dim).name, s = symNum(dim, v, d).replace(',', '{,}').replace('π', '\\pi ').replace('−', '-');
  return n === '°' ? `${s}°` : `${s}\\ \\mathrm{${n.replace('²', '^2')}}`;
}
const shortDec = (dim, v) => { const u = unitOf(dim); return dim === 'time' && u.name === 's' ? 1 : Number.isInteger(+(v * u.f).toFixed(4)) ? 0 : u.d; };

// Meno decimali possibile senza cambiare il numero (al massimo 3).
const fewDec = x => { for (let d = 0; d < 3; d++) if (Math.abs(+x.toFixed(d) - x) < 1e-6 * Math.max(1, Math.abs(x))) return d; return 3; };

/* ---------- Parametri degli esperimenti (js/experiments/laws.js) ---------- */
const NAMES = { alpha: '\\alpha', theta: '\\theta', phi: '\\varphi', lam: '\\lambda', lambda: '\\lambda', mus: '\\mu_s', mud: '\\mu_d', muk: '\\mu_d',
  rho: '\\rho', rhoc: '\\rho_c', rhof: '\\rho_f', eps: '\\varepsilon', delta: '\\delta', emf: '\\varepsilon', at: 'a_t', vp: "v'", TH: 'T_H', TC: 'T_C' };
const nameOf = k => NAMES[k] ?? k.replace(/^([A-Za-z])(\d+)$/, '$1_$2');
// Colore di una grandezza che l'esperimento non colora già nelle sue formule.
const HUES = { kg: 'weight', m: 'normal', cm: 'normal', '°': 'acc', 'm/s': 'vel', s: 'applied', 'm/s²': 'text', 'N/m': 'spring', N: 'applied', Hz: 'vel', K: 'weight', L: 'normal', mol: 'tension',
  V: 'tension', 'Ω': 'friction', 'kg/m³': 'spring', T: 'vel', mT: 'vel' };
const SPARE = ['vel', 'friction', 'normal', 'applied', 'tension', 'weight'];
// Formula senza graffe, spazi e colori: serve a riconoscere quale formula chiave una riga sostituisce.
const bare = t => t.replace(/\\(text)?color\{#\w+\}/g, '').replace(/\\(mathrm|text|left|right)(?![a-z])/g, m => (m === '\\left' || m === '\\right' ? m : '')).replace(/\\[ ,;:!]/g, '').replace(/[{}\s]/g, '');
// Colora le altre volte in cui un simbolo trascinabile compare in una formula (P⊥ = mg cosα): wrap(s, colore) lo avvolge.
// Restano come sono i pezzi già colorati, i testi, le unità, i vettori, le variazioni (Δt), la x delle funzioni, gli altri indici (m₂ non è m) e gli accenti (v₁′ non è v₁).
function tint(tex, syms, wrap) {
  const esc = x => x.replace(/[\\^$.*+?()[\]|]/g, '\\$&');
  const list = Object.values(syms).filter(s => !/[\^']|^x$/.test(s.tex)).sort((a, b) => b.tex.length - a.tex.length).map(s => {
    const [b, sub] = s.tex.split('_'), n = sub?.replace(/[{}]/g, '');
    return [new RegExp(`^${esc(b)}${sub ? `_(?:\\{${esc(n)}\\}|${esc(n)}${n.length > 1 ? '(?!)' : ''})` : ''}(?!\\s*[_'])${/^\\/.test(b) && !sub ? '(?![A-Za-z])' : ''}`), s];
  });
  const group = i => { let d = 0; do { d += tex[i] === '{' ? 1 : tex[i] === '}' ? -1 : 0; i++; } while (d && i < tex.length); return i; };
  let out = '', i = 0;
  while (i < tex.length) {
    const r = tex.slice(i), last = tex[i - 1];
    if (last === '_' && !/\\int_$/.test(tex.slice(0, i))) { const j = r[0] === '{' ? group(i) : r[0] === '\\' ? i + r.match(/^\\[A-Za-z]+/)[0].length : i + 1; out += tex.slice(i, j); i = j; continue; }
    const s = !(r[0] === 't' && last === '(' && r[1] === ')') && list.find(([re]) => re.test(r));
    if (s) { const m = r.match(s[0])[0]; out += /[\^_]/.test(last ?? '') ? `{${wrap(m, s[1])}}` : wrap(m, s[1]); i += m.length; continue; }
    const cmd = r.match(/^\\([A-Za-z]+|.)/);
    if (!cmd) { out += tex[i++]; continue; }
    let j = i + cmd[0].length;
    if (/^(text|mathrm|operatorname|begin|end|vec|hat|bar|dot|ddot|Delta|textcolor|color|htmlData)$/.test(cmd[1])) {
      for (let n = /^(textcolor|color|htmlData)$/.test(cmd[1]) ? 2 : 1; n--;) {
        while (tex[j] === ' ') j++;
        if (tex[j] === '{') j = group(j);
        else if (/^(vec|hat|bar|dot|ddot|Delta)$/.test(cmd[1])) j += (tex.slice(j).match(/^\\[A-Za-z]+/)?.[0] ?? ' ').length;
      }
      if (/^(vec|hat|bar|dot|ddot)$/.test(cmd[1])) { const q = tex.slice(j).match(/^_(\w|\{[^}]*\})/); if (q) j += q[0].length;
        // Un vettore ha il colore del suo simbolo: \vec v_1 come v_1.
        const v = tex.slice(i + cmd[0].length, j).replace(/[{}\s]/g, ''), o = cmd[1] === 'vec' && tex[j] !== "'" && list.find(([, x]) => x.tex.replace(/[{}\s]/g, '') === v);
        if (o) { out += wrap(tex.slice(i, j), o[1]); i = j; continue; } }
    } else if (/^[dt]?frac$|^sqrt$/.test(cmd[1])) while (/[^{\s[]/.test(tex[j] ?? '{')) j++;   // argomenti senza graffe: \frac12
    out += tex.slice(i, j); i = j;
  }
  return out;
}
// La coda «= numero unità» di una formula chiave, se c'è.
function tail(t) {
  let d = 0, at = -1;
  for (let i = 0; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}') d--; else if (t[i] === '=' && !d) at = i; }
  if (at < 0) return '';
  const end = t.slice(at + 1), x = end.replace(/\\(text)?color\{#\w+\}/g, '').replace(/\\(mathrm|text)\{[^}]*(\{[^}]*\}[^}]*)*\}/g, '').replace(/\\(pi|cdot|dfrac|frac|Omega|mu|infty|approx)(?![a-z])/g, '');
  return /\d/.test(x) && !/[A-Za-z]/.test(x) ? '=' + end : /^\s*\\infty\s*$/.test(end) ? '=' + end : '';
}
// Unità, passo e corsa di un parametro: i valori su più ordini di grandezza vanno in scala logaritmica.
function autoSym(d, tex) {
  const u = d.unit ?? '', range = d.max - d.min, log = d.min > 0 && d.max / d.min >= 30;
  const dim = d.key === 'g' && u === 'm/s²' ? 'accel' : DIM_OF[u] ?? `u:${u}:${decimalsOf(d.step ?? 1)}`;
  const k = Math.min(40 / (d.step || 1), Math.max(320 / range, Math.min(120 / (Math.abs(d.value) || range), 900 / range)));
  return { auto: true, tex, dim, k, log: log ? 340 / Math.log(d.max / d.min) : 0,
    notch: u === '°' ? [0, 30, 45, 60, 90, 180].filter(v => v >= d.min && v <= d.max) : d.key === 'g' && u === 'm/s²' ? [1.62, 3.73, 9.81, 24.8] : undefined,
    names: d.key === 'g' && u === 'm/s²' ? ['Luna', 'Marte', 'Terra', 'Giove'] : undefined };
}

/* ---------- La riga e il righello ---------- */
export const lawState = { on: false, active: null, room: false, keys: new Set() };   // active: la grandezza che si sta trascinando (la scena la evidenzia); keys: i parametri
// nella formula, che non servono più tra i cursori; room: la legge è quella propria dell'esperimento, con spazio riservato in alto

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
    this.cv.addEventListener('pointerdown', e => { if (!this.R) return; clearTimeout(this.bye); on = this.sliding = true; try { this.cv.setPointerCapture(e.pointerId); } catch { /* già rilasciato */ } move(e); });
    this.cv.addEventListener('pointermove', e => { if (on && this.R) move(e); });
    const end = () => { if (!on) return; on = this.sliding = false; this.linger(); if (!(this.R && this.isT(this.R.k))) host.fit(); };
    this.cv.addEventListener('pointerup', end); this.cv.addEventListener('pointercancel', end);
    // Un tocco altrove chiude il righello.
    addEventListener('pointerdown', e => { if (this.R && !rl.contains(e.target) && !e.target.closest?.('.tok')) this.closeRuler(); }, true);
  }

  leave() { this.stopDemo?.(); this.closeRuler(); restoreLength(); clearTimeout(this.demoT); }

  setExperiment(exp) {
    this.flags(false);
    this.exp = exp.law || LAWS[exp.id] ? exp : null;
    this.own = !!exp.law; this.spc = exp.law ?? { rows: [], syms: {} }; this.shape = ''; this.hues = {}; setSymColors({});
    this.el.innerHTML = ''; this.toks = []; this.rows = []; this.sig = ''; this.theme = '';
    if (this.exp && window.katex) this.build();
    this.tick();
    if (this.exp) this.demoT = setTimeout(() => this.demo(), 1600);
  }

  // Le formule chiave dell'esperimento, a ogni loro aggiornamento: { lines (con tex), all }. Restituisce quelle che restano da disegnare.
  take(lines, all) {
    this.src = lines.map(l => ({ tex: l.tex, bare: bare(l.tex) })); this.all = all;
    if (!lawState.on || this.own) return lines;
    this.resolve();
    const M = lawColors();
    return lines.filter((l, i) => !this.src[i].used).map(l => (l.tex ? { ...l, tex: tint(l.tex, this.spc.syms, (x, s) => `\\textcolor{${M.vec[s.col] ?? M[s.col]}}{${x}}`) } : l));
  }
  def(k) { return this.exp.params?.find(d => d.key === k); }
  isT(k) { return k === 't' && !this.def('t'); }
  // Righe valide adesso, dalla tabella: cambiano con la situazione e con le formule che l'esperimento mostra.
  resolve() {
    const p = this.host.params(), out = [], src = this.src ?? [];
    src.forEach(l => { l.used = false; });
    const live = k => { const d = this.def(k); return this.isT(k) || (d && !d.hidden && !d.type && d.max > d.min && (!d.showIf || d.showIf(p))); };
    for (const [tex, of, o = {}] of LAWS[this.exp.id](p) ?? []) {
      const hit = of === undefined ? [] : [of].flat().map(f => src.find(l => (f instanceof RegExp ? f.test(l.bare) : l.bare.startsWith(f)))).filter(Boolean);
      if (of !== undefined && !hit.length && !o.keep) continue;
      const keys = [];
      const t = tex.replace(/<(\w+)(?:\|([^>]*))?>/g, (_, k, x) => {
        if (!live(k)) return x ?? nameOf(k);
        keys.push([k, x ?? nameOf(k)]);
        return `\\htmlData{i=${keys.length - 1}}{${x ?? nameOf(k)}}`;
      });
      if (!keys.some(([k]) => !this.isT(k))) continue;
      hit.forEach(l => { l.used = true; });
      out.push({ tex: t, keys, now: o.now, res: o.no || o.now ? '' : tail(hit[0]?.tex ?? '') });
    }
    this.next = out;
    return out;
  }
  // Mentre si trascina la riga non si ricostruisce: il simbolo sotto il dito deve restare quello.
  refresh() {
    if (this.own || !this.exp || !window.katex) return;
    const rows = this.resolve();
    const held = this.g || this.stopDemo || this.sliding, shape = rows.map(r => r.tex).join('\n');
    if (shape !== this.shape && !(held && this.rows.length)) {
      this.shape = shape; this.spc = { rows, syms: {} };
      for (const r of rows) for (const [k, tex] of r.keys) this.spc.syms[k] ??= this.isT(k) ? { dim: 'time', col: this.scene('t') ?? 'applied', tex: 't' } : { ...autoSym(this.def(k), tex), col: this.hue(k, tex) };
      setSymColors(Object.fromEntries(Object.values(this.spc.syms).map(s => [s.tex.replace(/[{}\s]/g, ''), s.col])));
      this.el.innerHTML = ''; this.toks = []; this.rows = []; this.theme = '';
      this.closeRuler(); this.build();
      if (lawState.on) this.flags(true);
      this.host.reshaped();
    } else if (shape === this.shape) rows.forEach((r, i) => { this.rows[i].def = r; });
  }
  // Colore: quello che la grandezza ha già nelle formule dell'esperimento, altrimenti uno per tipo di grandezza.
  scene(k) { const h = SCENE[this.exp.id]; return (typeof h === 'function' ? h(this.host.params()) : h)?.[k]; }
  hue(k, tex) {
    const fixed = this.scene(k);
    if (fixed) return (this.hues[k] = fixed);
    if (k === 'g') return (this.hues[k] = 'text');   // una costante: come nei video di Manim resta nel colore del testo
    if (this.hues[k]) return this.hues[k];
    const M = lawColors(), flat = x => x.replace(/\\vec|[{}\s]|_[xy]$|\^[2n]$/g, ''), t = flat(tex);
    // Pezzi colorati delle formule: [colore, contenuto]. Prima quello identico, poi quello che comincia così o lo contiene («m₁v₁»).
    const bits = (this.all ?? '').split('\\textcolor{').slice(1).map(x => {
      let i = x.indexOf('{') + 1, d = 1; const a = i;
      while (i < x.length && (d += x[i] === '{' ? 1 : x[i] === '}' ? -1 : 0)) i++;
      return [x.slice(0, x.indexOf('}')), flat(x.slice(a, i))];
    });
    const hex = (bits.find(b => b[1] === t) ?? (t.length > 1 ? bits.find(b => b[1].startsWith(t)) ?? bits.find(b => b[1].includes(t)) : null))?.[0];
    const own = hex && (Object.keys(M.vec).find(c => M.vec[c] === hex) ?? Object.keys(M).find(c => M[c] === hex));
    const taken = Object.values(this.hues), u = this.def(k).unit ?? '';
    return (this.hues[k] = own || (k !== 'g' && u === 'm/s²' ? 'acc' : HUES[u]) || SPARE.find(c => !taken.includes(c)) || 'vel');
  }

  sym(k) { return this.spc.syms[k]; }
  get(k) { return this.isT(k) ? this.host.view().t : this.host.params()[k]; }
  spec(k) {
    const s = this.sym(k), u = unitOf(s.dim), d = this.def(k), p = this.host.params();
    const q = { ...s, min: this.spc.min?.(k, p) ?? d?.min ?? 0, max: d?.max, step: u.step / u.f, big: u.big / u.f };
    if (s.auto) { const v = Math.abs(p[k]) || d.step; q.step = s.log ? Math.max(d.step ?? 0, 10 ** (Math.floor(Math.log10(v)) - 1)) : d.step ?? 1; q.big = nice(52 / s.k); }
    if (this.isT(k)) { q.max = Math.max(this.host.tEnd(), .01); q.k = 200 / q.max; q.big = nice(q.max / 3); }
    return q;
  }
  U(q, v) { return q.log ? q.log * Math.log(v) : q.k * v; }
  snap(q, u) { for (const n of q.notch ?? []) if (Math.abs(this.U(q, n) - u) < 5) return n; return q.log ? Math.exp(u / q.log) : u / q.k; }
  put(k, v) {
    const q = this.spec(k);
    v = Math.min(q.max, Math.max(q.min, v));
    if (this.isT(k)) this.host.scrub(v / q.max);
    else {
      v = +(Math.round(v / q.step) * q.step).toFixed(5);
      if (v === this.get(k)) return;
      this.host.set(k, v);
      if (!this.stopDemo && this.own) this.host.fit();
    }
    this.sync();
  }

  build() {
    const K = (s, el) => window.katex.render(s, el, { throwOnError: false });
    for (const r of this.spc.rows) {
      const row = this.el.appendChild(document.createElement('div')); row.className = 'row';
      if (r.keys) { this.buildTeX(r, row); continue; }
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
        el.setAttribute('aria-label', this.isT(k) ? 'Tempo' : this.exp.params.find(d => d.key === k)?.label ?? k);
        K(tx ?? this.sym(k).tex, el);
        const t = { el, k, row, val: r.vals && !tx ? el.appendChild(document.createElement('small')) : null };
        this.toks.push(t); this.hook(t);
      }
      const now = row.appendChild(document.createElement('span')); now.className = 'now';
      this.rows.push({ row, now, def: r });
    }
  }

  // Riga scritta per intero da KaTeX: sopra ogni simbolo sta un comando trasparente, col suo cursore in miniatura e il valore.
  buildTeX(r, row) {
    row.classList.add('eq');
    const eq = row.appendChild(document.createElement('span')); eq.className = 'tx';
    window.katex.render(tint(r.tex, this.spc.syms, (x, s) => `\\htmlData{c=${s.col}}{${x}}`), eq, { throwOnError: false, trust: true, strict: false });
    const now = row.appendChild(document.createElement('span')); now.className = 'now';
    r.keys.forEach(([k, tex], i) => {
      const el = row.appendChild(document.createElement('button')); el.type = 'button'; el.className = 'tok x'; el.dataset.k = k;
      el.setAttribute('role', 'slider'); el.setAttribute('aria-label', this.isT(k) ? 'Tempo' : this.def(k).label ?? k);
      const t = { el, k, row, at: eq.querySelector(`[data-i="${i}"]`), val: this.toks.some(t => t.k === k && t.val) || (this.isT(k) && tex !== 't') ? null : el.appendChild(document.createElement('small')) };
      this.toks.push(t); this.hook(t);
    });
    this.rows.push({ row, now, eq, def: r, last: null });
  }
  // Posti dei comandi: numeratori ed esponenti hanno cursore e valore sopra, il resto sotto; i valori vicini si scostano.
  place(r) {
    const { row, eq } = r, toks = this.toks.filter(t => t.row === row && t.at), strut = eq.querySelector('.strut');
    const fs = parseFloat(getComputedStyle(eq.querySelector('.katex')).fontSize), box = () => [...eq.querySelectorAll('.base')].map(b => b.getBoundingClientRect());
    const axis = strut.getBoundingClientRect().bottom + (parseFloat(strut.style.verticalAlign) || 0) * fs - .25 * fs;
    for (const t of toks) { const b = t.at.getBoundingClientRect(), y = (b.top + b.bottom) / 2; t.side = y < axis - .38 * fs ? -1 : y > axis + .38 * fs ? 1 : 0; }
    const up = toks.some(t => t.side < 0);
    row.style.paddingTop = (up ? 22 : 4) + 'px'; row.style.paddingBottom = (toks.some(t => t.side >= 0) ? 24 : 4) + 'px';
    const R = row.getBoundingClientRect(), bs = box(), top = Math.min(...bs.map(b => b.top)) - R.top, bot = Math.max(...bs.map(b => b.bottom)) - R.top;
    const ax = strut.getBoundingClientRect().bottom + (parseFloat(strut.style.verticalAlign) || 0) * fs - .25 * fs - R.top;
    const c = t => { const b = t.at.getBoundingClientRect(); return (b.left + b.right) / 2 - R.left; };
    for (const t of toks) {
      t.x = c(t);
      const near = Math.min(...toks.filter(o => o !== t && (o.side < 0) === (t.side < 0)).map(o => Math.abs(c(o) - t.x)), 44), w = Math.max(18, near);
      const y0 = t.side < 0 ? 0 : t.side > 0 ? ax : up ? ax - 14 : 0, y1 = t.side < 0 ? ax : R.height, b = t.at.getBoundingClientRect();
      t.w = w;
      Object.assign(t.el.style, { left: t.x - w / 2 + 'px', width: w + 'px', top: y0 + 'px', height: y1 - y0 + 'px' });
      const mid = ax + .55 * fs, low = Math.max(b.bottom - R.top - 2, mid);
      t.el.style.setProperty('--sy', (t.side < 0 ? top - 6 : t.side > 0 ? bot + 1 : Math.min(low, bot + 1)) - y0 + 'px');
      if (t.val) { t.val.style.top = (t.side < 0 ? 0 : bot + 9) - y0 + 'px'; }
    }
    for (const band of [toks.filter(t => t.val && t.side < 0), toks.filter(t => t.val && t.side >= 0)]) {
      const l = band.filter(t => t.val.textContent).sort((a, b) => a.x - b.x), W = l.map(t => t.val.offsetWidth), X = l.map(t => t.x);
      for (let n = 0; n < 24; n++) for (let i = 1; i < l.length; i++) { const miss = (W[i] + W[i - 1]) / 2 + 7 - (X[i] - X[i - 1]); if (miss > .1) { X[i - 1] -= miss / 2; X[i] += miss / 2; } }
      l.forEach((t, i) => { t.val.style.left = X[i] - t.x + t.w / 2 + 'px'; t.edge = R.left + X[i] + W[i] / 2; });
    }
  }

  grab(e, t) {
    if (this.isT(t.k) && !this.host.tEnd()) return;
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
      if (g.moved) { this.linger(); store.set('law.drag', 9); if (!this.isT(k)) this.host.fit(); }   // un tocco semplice lascia il righello aperto
      this.sync();
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d || (this.isT(k) && !this.host.tEnd())) return;
      e.preventDefault(); e.stopPropagation();
      this.host.key(() => this.put(k, this.sym(k).auto ? this.get(k) + d * this.spec(k).step : this.get(k) + d * (this.isT(k) ? this.host.tEnd() / 40 : this.sym(k).log ? .1 : 1)));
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
    for (const u of units(dim)) {
      if (!u.name) continue;
      const b = this.un.appendChild(document.createElement('button')), on = u.name === unitOf(dim).name;
      b.type = 'button'; b.textContent = u.name; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', on);
      b.onclick = () => { pickUnit(dim, u.name); this.sig = ''; this.host.dirty(); this.units(); this.sync(); this.linger(); };
    }
  }
  closeRuler() { clearTimeout(this.bye); this.R = null; this.rl.hidden = true; }
  // Dopo il gesto resta il tempo di toccare un'unità, poi svanisce.
  linger() { clearTimeout(this.bye); this.bye = setTimeout(() => { this.rl.classList.add('bye'); this.bye = setTimeout(() => this.closeRuler(), 250); }, LINGER); }
  col(k) { const M = lawColors(), c = this.sym(k).col; return M.vec[c] ?? M[c]; }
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
    if (q.auto && q.log) {
      // Scala logaritmica: tacche 1…9 per ogni decade, numeri a 1, 2, 5.
      for (let e = Math.floor(Math.log10(q.min)); 10 ** e <= q.max; e++) for (let m = 1; m < 10; m++) {
        const x = m * 10 ** e;
        if (x < q.min * .999 || x > q.max * 1.001) continue;
        tick(x, m === 1 ? 6 : 3); if (!q.notch && (m === 1 || m === 2 || m === 5)) lab(x, it(x * u.f, fewDec(x * u.f)));
      }
    } else if (q.log) for (let i = 1; i <= q.max; i++) tick(i, i % 5 ? 3 : 6);
    else { const s = q.big / 5; for (let i = Math.ceil(q.min / s - 1e-9); i * s <= q.max + 1e-9; i++) tick(i * s, i % 5 ? 3 : 6); }
    if (q.notch) q.notch.forEach((val, i) => { if (val < q.min) return; c.lineWidth = 1.6; c.strokeStyle = col; tick(val, 7); lab(val, q.names?.[i] ?? symNum(q.dim, val) + (u.name === '°' ? '°' : '')); });
    else if (!(q.auto && q.log)) for (let i = Math.ceil(q.min / q.big); i * q.big <= q.max + 1e-9; i++) lab(i * q.big, it(i * q.big * u.f, q.auto ? fewDec(q.big * u.f) : q.big * u.f < 1 ? 1 : 0));
    c.globalAlpha = 1; c.fillStyle = col;
    c.beginPath(); c.moveTo(n, base - 8); c.lineTo(n - 3.5, base - 13); c.lineTo(n + 3.5, base - 13); c.fill();
    c.font = '600 13px -apple-system, system-ui, sans-serif';
    c.fillText(symNum(q.dim, v, q.auto ? fewDec(v * u.f) : undefined), n, 12);
  }

  /* ---------- Come si fa: le prime volte un simbolo si muove da solo, con un dito disegnato ---------- */
  demo() {
    const seen = store.get('law.drag', 0), { host } = this, k = this.spc?.demo ?? this.toks.find(t => t.val && !this.isT(t.k))?.k;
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
      if (this.own) this.put(k, from + d / 2);
      else { const q = this.spec(k), u = this.U(q, from) + d; this.put(k, q.log ? Math.exp(u / q.log) : u / q.k); }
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
      const l = this.toks.filter(t => t.row === row && t.val && !t.at);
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
      const v = this.get(k), q = this.spec(k), off = this.isT(k) && !tEnd;
      if (val) { const s2 = off ? '' : symText(q.dim, v, q.auto ? fewDec(v * unitOf(q.dim).f) : shortDec(q.dim, v)); if (val.textContent !== s2) val.textContent = s2; }
      el.style.setProperty('--f', Math.max(0, Math.min(1, (this.U(q, v) - this.U(q, q.min)) / (this.U(q, q.max) - this.U(q, q.min)))).toFixed(3));
      el.setAttribute('aria-valuetext', symText(q.dim, v));
      el.setAttribute('aria-valuenow', v);
      el.classList.toggle('on', lawState.active === k); el.classList.toggle('off', off);
    }
    for (const r of this.rows) {
      if (!r.eq) { r.now.textContent = r.def.now?.(s, p) ?? ''; continue; }
      const t = r.def.now?.(s, p) ?? r.def.res;
      if (t !== r.last) { r.last = t; if (t) window.katex.render(t, r.now, { throwOnError: false }); else r.now.textContent = ''; }
    }
    // Con le unità lunghe le righe non escono dallo schermo: prima rimpiccioliscono, poi rinunciano al risultato, poi partono più a sinistra.
    this.el.classList.remove('tight'); this.el.style.marginLeft = '';
    this.rows.forEach(r => { r.now.style.display = ''; });
    this.spread(); this.rows.forEach(r => r.eq && this.place(r));
    const right = r => r.eq ? Math.max(r.now.getBoundingClientRect().right, ...this.toks.filter(t => t.row === r.row).map(t => t.edge ?? 0)) : Math.max(...[...r.row.children].slice(-2).map(e => e.getBoundingClientRect().right)), wide = r => right(r) > innerWidth - 8;
    if (this.rows.some(wide)) { this.el.classList.add('tight'); this.spread(); this.rows.forEach(r => r.eq && this.place(r)); }
    for (const r of this.rows) if (!r.eq && wide(r)) r.now.style.display = 'none';
    const over = Math.max(...this.rows.map(right)) - (innerWidth - 10);
    if (over > 0) this.el.style.marginLeft = -over + 'px';
    this.ruler();
  }
  flags(on) {
    lawState.on = on; lawState.room = on && this.own; lawState.keys = new Set(on ? this.toks.map(t => t.k) : []);
    const c = document.body.classList;
    c.toggle('has-law', on); c.toggle('law-own', on && this.own); c.toggle('law-t', on && this.toks.some(t => this.isT(t.k)));
  }
  // A ogni fotogramma: compare e sparisce con dimostrazioni e schermi stretti, e si aggiorna solo se qualcosa è cambiato.
  tick() {
    if (this.own && this.exp && !this.toks.length && window.katex) this.build();   // KaTeX arriva con uno script «defer»
    if (this.exp && !this.own) this.refresh();
    const on = !!this.exp && this.toks.length > 0 && innerWidth > 680 && !this.host.busy();
    if (on !== lawState.on) {
      this.el.hidden = !on; this.sig = '';
      this.flags(on);
      if (!on) this.closeRuler();
      this.host.toggled();
    }
    if (!on) return;
    const theme = document.documentElement.dataset.theme;
    if (theme !== this.theme) {
      this.theme = theme; this.sig = '';
      for (const t of this.toks) { t.el.style.color = this.col(t.k); if (t.at) t.at.style.color = this.col(t.k); }
      const M = lawColors();
      this.el.querySelectorAll('[data-c]').forEach(e => { e.style.color = M.vec[e.dataset.c] ?? M[e.dataset.c]; });
      if (this.sym('t')) document.body.style.setProperty('--c-time', this.col('t'));
    }
    const keys = this.host.goalKeys(), p = this.host.params();
    const sig = [...Object.keys(this.spc.syms).map(k => this.get(k)?.toFixed(4)), this.host.tEnd(), lawState.active, innerWidth, document.body.className, unit('length'), keys, Object.values(p).join(), this.rows.map(r => r.def.now?.(this.host.view(), p) ?? r.def.res).join('~')].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    for (const t of this.toks) t.el.classList.toggle('hint', !!keys?.includes(t.k));
    this.sync();
  }
}
