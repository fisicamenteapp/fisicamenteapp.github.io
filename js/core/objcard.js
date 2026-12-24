// Scheda dell'oggetto toccato: che cosa agisce su di lui, quanto fa la somma e che moto ne esce.
// La chiede l'esperimento mettendo `card` in un corpo di exp.bodies():
//   card: { title, forces: [{ key, sym, name, value, why, fx, fy, color, hidden? }], sum: { tex, text }, note?, params: ['m', …] }
// hidden: il valore non si dice ancora (la domanda aspetta una risposta). Sta al posto dei cursori rapidi, così non copre la scena.
import { mathHTML } from './mathlabel.js';
import { drawChain } from './forces.js';
import { buildKeyParams } from './keyparams.js';

const setHTML = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };

export class ObjCard {
  // defs(keys) → parametri; get/set: valore di un parametro; close(): deseleziona
  constructor(el, { defs, get, set, close }) {
    Object.assign(this, { el, defs, get, set, key: '', focus: null, syncs: [], sig: '' });
    el.innerHTML = '<div class="oc-head"><span class="oc-title"></span><button type="button" class="oc-close" aria-label="Chiudi la scheda">×</button></div><div class="oc-now"></div><div class="oc-forces"></div>'
      + '<div class="oc-sum"><canvas class="oc-chain" aria-hidden="true"></canvas><div class="oc-res"></div></div><p class="oc-note"></p><div class="oc-params"></div>';
    this.q = Object.fromEntries(['title', 'now', 'forces', 'sum', 'chain', 'res', 'note', 'params'].map(k => [k, el.querySelector('.oc-' + k)]));
    el.querySelector('.oc-close').onclick = close;
    for (const t of ['pointerdown', 'pointermove']) el.addEventListener(t, e => e.stopPropagation());
  }

  get open() { return !!this.key; }

  pick(key) { this.focus = this.focus === key ? null : key; this.sig = ''; }

  hide() {
    if (!this.key) return;
    this.key = ''; this.focus = null; this.el.classList.add('hidden');
    document.body.classList.remove('has-obj');
  }

  show(bodyKey, c, M, col) {
    const q = this.q, shape = bodyKey + '|' + c.forces.map(f => f.key).join() + '|' + c.params.join();
    if (shape !== this.key) {
      const params = this.key.split('|')[2] !== c.params.join() || this.key.split('|')[0] !== bodyKey;
      this.key = shape; this.sig = '';
      if (this.focus && !c.forces.some(f => f.key === this.focus)) this.focus = null;
      q.forces.innerHTML = '';
      this.rows = c.forces.map(f => {
        const r = document.createElement('button');
        r.type = 'button'; r.className = 'oc-force';
        r.innerHTML = '<span class="oc-line"><i></i><b></b><span></span><em></em></span><small></small>';
        r.onclick = () => this.pick(f.key);
        q.forces.appendChild(r);
        return r;
      });
      if (params) this.syncs = buildKeyParams(q.params, this.defs(c.params), this.get, this.set, { guided: true, forceOpen: true });
      this.el.classList.remove('hidden');
      document.body.classList.add('has-obj');
    }
    this.syncs.forEach(s => s());
    const sig = [M.dark, this.focus, c.title, c.sum?.tex, c.sum?.lines.join(), c.note, c.head?.title, c.head?.why, ...c.forces.map(f => f.value + f.why + f.hidden + (+f.fx).toFixed(2) + (+f.fy).toFixed(2))].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    setHTML(q.title, mathHTML(c.title));
    setHTML(q.now, c.head ? `<b style="color:${col(c.head.color)}">${mathHTML(c.head.title.replace(/\\text\{([^{}]*)\}/g, '$1'))}</b>` : '');
    c.forces.forEach((f, i) => {
      const r = this.rows[i], on = this.focus === f.key;
      r.style.setProperty('--fc', col(f.color)); r.classList.toggle('on', on); r.setAttribute('aria-expanded', String(on));
      setHTML(r.querySelector('b'), mathHTML(`$${f.sym}$`)); setHTML(r.querySelector('.oc-line span'), mathHTML(f.name));
      setHTML(r.querySelector('em'), f.hidden ? '?' : f.value); setHTML(r.querySelector('small'), on ? mathHTML(f.why) : '');
    });
    q.sum.classList.toggle('hidden', !c.sum);
    if (c.sum) {
      setHTML(q.res, `<div>${mathHTML(`$${c.sum.tex}$`)}</div>${c.sum.lines.map(t => `<div>${mathHTML(t)}</div>`).join('')}`);
      const cv = q.chain, w = cv.clientWidth || 96, h = cv.clientHeight || 96, k = devicePixelRatio || 1;
      if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
      const x = cv.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0);
      drawChain(x, w, h, c.forces.map(f => ({ ...f, color: col(f.color) })), col('acc'), M, this.focus);
    }
    setHTML(q.note, c.note ? mathHTML(c.note) : '');
    q.note.classList.toggle('hidden', !c.note);
  }
}
