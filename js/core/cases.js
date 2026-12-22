// Striscia dei casi (#casesBar), sempre visibile sotto la barra in alto: ogni situazione seguita dai suoi casi, da scorrere col dito, con la rotella, trascinando o con le frecce ai lati.
// Durante lezione guidata, dimostrazione e modalità Spiega sparisce, e così sul telefono col pannello aperto (css: --cases-h); lì resta il menu #scenarioBtn.
import { mathHTML } from './mathlabel.js';
import { findSceneParam } from './navpop.js';
import { reducedMotion } from './manim.js';
import { icons } from './icons.js';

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
    // Rotella del mouse: scorre in orizzontale (il trackpad lo fa già da sé).
    el.addEventListener('wheel', e => {
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      el.scrollLeft += e.deltaY * (e.deltaMode ? 30 : 1); e.preventDefault();
    }, { passive: false });
    this.mouseDrag();
    this.keys();
    // Frecce ai lati: solo dove c'è un mouse o un trackpad (css), e solo se da quella parte c'è altro.
    const arrow = (cls, label, dir) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cs-arrow ' + cls; b.innerHTML = icons.chevron; b.title = label; b.tabIndex = -1;
      b.setAttribute('aria-label', label);
      b.onclick = () => { b.blur(); el.scrollBy({ left: dir * Math.max(160, el.clientWidth - 200), behavior: reducedMotion() ? 'auto' : 'smooth' }); };
      el.after(b);
      return b;
    };
    this.prev = arrow('prev', 'Casi precedenti', -1);
    this.next = arrow('next', 'Altri casi', 1);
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

  // Col mouse la striscia si afferra e si trascina, come col dito; dopo un trascinamento il clic non sceglie il caso.
  mouseDrag() {
    const el = this.el;
    let g = null, moved = false;
    el.addEventListener('pointerdown', e => {
      moved = false;
      if (e.pointerType === 'mouse' && e.button === 0) g = { x: e.clientX, left: el.scrollLeft };
    });
    el.addEventListener('pointermove', e => {
      if (!g) return;
      if (!(e.buttons & 1)) { g = null; return; }
      const dx = e.clientX - g.x;
      if (!moved && Math.abs(dx) > 5) { moved = true; el.classList.add('dragging'); try { el.setPointerCapture(e.pointerId); } catch { /* puntatore già rilasciato */ } }
      if (moved) el.scrollLeft = g.left - dx;
    });
    const end = () => { if (moved) document.activeElement?.blur?.(); g = null; el.classList.remove('dragging'); setTimeout(() => { moved = false; }); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', e => {
      if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); return; }
      if (e.detail > 0) document.activeElement?.blur?.();   // dopo un clic frecce e spazio tornano alla simulazione
    }, true);
  }

  // Con Tab si entra nella striscia, con ← → ci si muove, con Invio si sceglie.
  keys() {
    const el = this.el;
    el.addEventListener('keydown', e => {
      const list = [...el.children], i = list.indexOf(document.activeElement);
      if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); return; }
      const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: list.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); e.stopPropagation();
      list[Math.min(list.length - 1, Math.max(0, to))].focus({ preventScroll: true });
    });
    el.addEventListener('focusin', e => { if (e.target.matches('.cs-btn:focus-visible')) this.reveal(e.target); });
  }

  // Caso successivo o precedente (tasti C e Maiusc+C): in giro per tutte le situazioni; una situazione senza casi conta come un caso.
  step(dir) {
    if (!casesHeight()) return;
    const all = [...this.el.querySelectorAll('.cs-scene, .cs-case')];
    const list = all.filter((b, i) => b.classList.contains('cs-case') || !all[i + 1]?.classList.contains('cs-case'));
    if (!list.length) return;
    let i = list.indexOf(this.free ?? this.cur ?? this.scene);
    if (i < 0) {
      // Nessun caso acceso (parametri cambiati a mano): si riparte dal primo della situazione attuale.
      const from = this.scene ? all.indexOf(this.scene) : -1;
      i = list.findIndex(b => all.indexOf(b) > from);
      if (i < 0) i = 0;
      if (dir < 0) i = (i + list.length - 1) % list.length;
    } else i = (i + dir + list.length) % list.length;
    list[i].click();
    this.reveal(list[i]);
  }

  // Porta un pulsante in vista solo se è tagliato da un bordo.
  reveal(b) {
    const el = this.el, l = b.offsetLeft - 64, r = b.offsetLeft + b.offsetWidth + 64 - el.clientWidth;
    const left = Math.min(Math.max(el.scrollLeft, r), l);
    if (Math.abs(left - el.scrollLeft) > 1) el.scrollTo({ left, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  setExperiment(exp, params) {
    const def = findSceneParam(exp), presets = exp.presets ?? [];
    this.el.innerHTML = ''; this.items = []; this.scene = undefined; this.cur = null; this.free = null;
    document.body.classList.toggle('has-cases', !!def || presets.length > 0);
    const add = (cls, label, click, on) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cs-btn ' + cls;
      b.innerHTML = `<span>${mathHTML(label)}</span>`;
      b.onclick = () => { this.free = on ? null : b; click(); };   // free: caso costruito con apply(), che non si riconosce dai parametri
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
      if (found && found !== was) this.reveal(found);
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
    const left = Math.max(this.scene ? this.scene.offsetLeft - (this.scene.previousSibling ? 60 : 12) : 0, on ? on.offsetLeft + on.offsetWidth + 64 - el.clientWidth : 0);
    el.scrollTo({ left, behavior });
  }

  // I bordi sfumati dicono che c'è altro da scorrere.
  edges() {
    const { scrollLeft: x, scrollWidth: w, clientWidth: c } = this.el;
    const l = x > 4, r = x < w - c - 4;
    this.el.classList.toggle('more-l', l); this.prev.classList.toggle('show', l);
    this.el.classList.toggle('more-r', r); this.next.classList.toggle('show', r);
  }
}
