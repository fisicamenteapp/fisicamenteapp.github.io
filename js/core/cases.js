// Striscia dei casi (#casesBar), sempre visibile sotto la barra in alto: ogni situazione seguita dai suoi casi, da scorrere col dito.
// Durante lezione guidata, dimostrazione e modalità Spiega sparisce, e così sul telefono col pannello aperto (css: --cases-h); lì resta il menu #scenarioBtn.
import { mathHTML } from './mathlabel.js';
import { findSceneParam } from './navpop.js';
import { reducedMotion } from './manim.js';

export const CASES_H = 50;   // px, come --cases-h in css/style.css

// Altezza occupata adesso dalla striscia: la usa cam.padFn.
export function casesHeight() {
  const b = document.body.classList;
  return b.contains('has-cases') && !b.contains('guided') && !b.contains('deriving') && !b.contains('lesson') && innerHeight > 480
    && !(innerWidth <= 680 && b.contains('insp-open')) ? CASES_H : 0;
}

export class CasesBar {
  constructor({ el, onPickScene, onPickPreset }) {
    Object.assign(this, { el, onPickScene, onPickPreset });
    this.items = [];
    // Con la rotella del mouse si scorre in orizzontale.
    el.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    el.addEventListener('scroll', () => this.edges(), { passive: true });
    // Nascosta perde lo scorrimento: quando ricompare (fine della lezione, pannello chiuso) torna sulla situazione attuale.
    let shown = false;
    new ResizeObserver(() => {
      const now = el.clientWidth > 0;
      if (now && !shown) this.toScene('auto');
      shown = now;
      this.edges();
    }).observe(el);
  }

  setExperiment(exp, params) {
    const def = findSceneParam(exp), presets = exp.presets ?? [];
    this.el.innerHTML = ''; this.items = []; this.scene = undefined; this.cur = null;
    document.body.classList.toggle('has-cases', !!def || presets.length > 0);
    const add = (cls, label, click, on) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cs-btn ' + cls;
      b.innerHTML = `<span>${mathHTML(label)}</span>`;
      b.onclick = click;
      this.el.appendChild(b);
      if (on) this.items.push({ b, on, cls });
    };
    const addCase = pr => add('cs-case', pr.label, () => this.onPickPreset(pr), pr.values && (p => Object.keys(pr.values).every(k => p[k] === pr.values[k])));
    // Un caso senza situazione dichiarata vale per quella di partenza (come in ScenarioMenu); quelli costruiti con apply() stanno in fondo.
    for (const o of def?.options ?? []) {
      add('cs-scene', o.label, () => this.onPickScene(def, o.value), p => String(p[def.key]) === String(o.value));
      presets.filter(pr => !pr.apply && String(pr.values?.[def.key] ?? def.value) === String(o.value)).forEach(addCase);
    }
    presets.filter(pr => !def || pr.apply).forEach(addCase);
    if (exp.params?.length) add('cs-reset', 'Valori iniziali', () => this.onPickPreset(null));
    this.el.scrollLeft = 0;
    this.sync(params);
    this.edges();
  }

  // Accende la situazione e il caso attuali; se la situazione cambia, la porta all'inizio della striscia.
  sync(params) {
    let found = null, scene = null;
    for (const { b, on, cls } of this.items) {
      const yes = on(params) && (cls === 'cs-scene' || !found);
      if (yes && cls === 'cs-scene') scene = b;
      if (yes && cls === 'cs-case') found = b;
      if (b.classList.contains('on') !== yes) { b.classList.toggle('on', yes); b.setAttribute('aria-pressed', String(yes)); }
    }
    const was = this.cur;
    this.cur = found;
    if (scene === this.scene) {
      // Stessa situazione: scorre solo se il caso appena scelto è tagliato da un bordo.
      if (found && found !== was) {
        const el = this.el, l = found.offsetLeft - 64, r = found.offsetLeft + found.offsetWidth + 64 - el.clientWidth;
        const left = Math.min(Math.max(el.scrollLeft, r), l);
        if (Math.abs(left - el.scrollLeft) > 1) el.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
      return;
    }
    const first = this.scene === undefined;
    this.scene = scene;
    this.toScene(first || reducedMotion() ? 'auto' : 'smooth');
  }

  // La situazione all'inizio della striscia, ma scorrendo oltre se il caso acceso resterebbe fuori a destra.
  toScene(behavior) {
    const el = this.el, on = el.querySelector('.cs-case.on');
    if (!this.scene && !on) return;
    const left = Math.max(this.scene ? this.scene.offsetLeft - 12 : 0, on ? on.offsetLeft + on.offsetWidth + 64 - el.clientWidth : 0);
    el.scrollTo({ left, behavior });
  }

  // I bordi sfumati dicono che c'è altro da scorrere.
  edges() {
    const { scrollLeft: x, scrollWidth: w, clientWidth: c } = this.el;
    this.el.classList.toggle('more-l', x > 4);
    this.el.classList.toggle('more-r', x < w - c - 4);
  }
}
