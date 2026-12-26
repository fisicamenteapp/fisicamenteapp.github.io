// Catalogo esperimenti unificato (#crumbPop, da #crumbBtn) e menu Situazione / Casi notevoli (#scenarioBtn).
// Permette di cercare e lanciare un esperimento in 1 tocco (2 colonne: aree + ricerca a sinistra, card a destra)
// e di cambiare la situazione fisica o applicare un caso notevole senza appesantire l'ispettore.
import { icons } from './icons.js';
import { mathHTML, setMathText } from './mathlabel.js';
import { norm, searchKey, searchWords, searchHit } from './cerca.js';

const SEARCH_ICON = `<svg class="i" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>`;

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

// Rileva le capacità principali dell'esperimento per i badge del catalogo.
function expBadges(exp) {
  const out = [];
  const has3d = typeof exp.orbit === 'function' || (exp.params ?? []).some(p => p.key === 'show3d');
  if (has3d) out.push(['3D', 'nav-badge-3d']);
  if (exp.derivation) out.push(['Dimostra', 'nav-badge-derive']);
  if (exp.lesson) out.push(['Lezione', 'nav-badge-lesson']);
  return out;
}

// Parametro `scene` (type: 'select') dell'esperimento, se presente e visibile.
export function findSceneParam(exp) {
  return (exp?.params ?? []).find(p => p.key === 'scene' && p.type === 'select' && !p.hidden && p.options?.length) ?? null;
}

export class QuickNav {
  constructor({ areas, onPickExp, onPickPreset = null }) {
    this.areas = areas;
    this.onPickExp = onPickExp;
    this.onPickPreset = onPickPreset;
    this.curArea = null;
    this.curExp = null;
    this.viewArea = null;
    this.subject = 'fisica';
    this.anchor = null;
    this.query = '';

    const el = this.el = document.createElement('div');
    el.id = 'crumbPop';
    el.className = 'nav-pop nav-catalog hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Catalogo esperimenti');

    // Struttura stabile a 2 colonne: la barra di ricerca non viene ricreata durante la digitazione.
    el.innerHTML = `
      <div class="nav-cat-grid">
        <div class="nav-cat-side">
          <div class="nav-subj-seg" role="tablist" aria-label="Materia">
            <button type="button" class="nav-subj-btn on" role="tab" data-subj="fisica" aria-selected="true">Fisica</button>
            <button type="button" class="nav-subj-btn" role="tab" data-subj="matematica" aria-selected="false">Matematica</button>
          </div>
          <div class="nav-search-wrap">
            <span class="nav-search-ic" aria-hidden="true">${SEARCH_ICON}</span>
            <input type="search" class="nav-search" placeholder="Cerca esperimento…" aria-label="Cerca esperimento" autocomplete="off" spellcheck="false">
            <button type="button" class="nav-search-clear hidden" aria-label="Pulisci ricerca" title="Pulisci ricerca">${icons.close}</button>
          </div>
          <div class="nav-areas" role="tablist" aria-label="Aree"></div>
        </div>
        <div class="nav-cat-main"></div>
      </div>
      <div class="nav-cat-foot">
        <a class="nav-home-link" href="./">
          <span class="nav-home-ic" aria-hidden="true">${icons.home}</span>
          <span>← Schermata Home</span>
        </a>
      </div>`;
    document.body.appendChild(el);

    this.subjBtns = [...el.querySelectorAll('.nav-subj-btn')];
    this.searchEl = el.querySelector('.nav-search');
    this.clearEl = el.querySelector('.nav-search-clear');
    this.areasEl = el.querySelector('.nav-areas');
    this.mainEl = el.querySelector('.nav-cat-main');

    for (const b of this.subjBtns) {
      b.onclick = () => {
        const s = b.dataset.subj;
        if (this.subject === s && !this.query) return;
        this.subject = s;
        if (this.query) {
          this.query = '';
          this.searchEl.value = '';
          this.clearEl.classList.add('hidden');
        }
        const list = this.subjectAreas();
        this.viewArea = (this.curArea && (this.curArea.subject ?? 'fisica') === s) ? this.curArea : (list[0] ?? this.areas[0]);
        this.render();
      };
    }

    this.searchEl.addEventListener('input', () => {
      this.query = this.searchEl.value;
      this.clearEl.classList.toggle('hidden', !this.query.length);
      this.renderAreas();
      this.renderMain();
    });
    this.searchEl.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (this.query) {
          this.query = '';
          this.searchEl.value = '';
          this.clearEl.classList.add('hidden');
          this.renderAreas();
          this.renderMain();
          e.stopPropagation();
        } else {
          this.close();
        }
        return;
      }
      if (e.key === 'Enter') {
        const first = this.mainEl.querySelector('.nav-card');
        if (first) { first.click(); e.preventDefault(); }
      }
    });
    this.clearEl.onclick = () => {
      this.query = '';
      this.searchEl.value = '';
      this.clearEl.classList.add('hidden');
      this.renderAreas();
      this.renderMain();
      this.searchEl.focus?.();
    };

    document.addEventListener('pointerdown', e => {
      if (!this.open) return;
      if (e.target.closest('#crumbPop, #crumbBtn')) return;
      this.close();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.open) this.close();
    });
    addEventListener('resize', () => { if (this.open) this.place(); });
  }

  get open() { return !this.el.classList.contains('hidden'); }

  subjectAreas() {
    return this.areas.filter(a => (a.subject ?? 'fisica') === this.subject);
  }

  setCurrent(area, exp) {
    this.curArea = area;
    this.curExp = exp;
    this.subject = area?.subject ?? 'fisica';
    this.viewArea = area;
    if (this.open) this.render();
  }

  place() {
    const anchor = this.anchor ?? document.getElementById('crumbBtn');
    const r = anchor ? anchor.getBoundingClientRect() : { left: 12, bottom: 52 };
    const w = Math.min(760, innerWidth - 20);
    const top = Math.min(innerHeight - 160, r.bottom + 8);
    this.el.style.width = w + 'px';
    this.el.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left)) + 'px';
    this.el.style.top = top + 'px';
    this.el.style.maxHeight = Math.max(240, innerHeight - top - 16) + 'px';
  }

  toggle(anchor) {
    if (this.open) { this.close(); return; }
    this.anchor = anchor ?? null;
    this.subject = this.curArea?.subject ?? 'fisica';
    this.viewArea = this.curArea ?? this.subjectAreas()[0] ?? this.areas[0];
    this.query = '';
    this.searchEl.value = '';
    this.clearEl.classList.add('hidden');
    this.render();
    this.el.classList.remove('hidden');
    this.place();
  }

  close() { this.el.classList.add('hidden'); }

  render() {
    this.renderSubject();
    this.renderAreas();
    this.renderMain();
  }

  renderSubject() {
    for (const b of this.subjBtns) {
      const on = b.dataset.subj === this.subject;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
  }

  renderAreas() {
    const list = this.subjectAreas();
    const area = list.includes(this.viewArea) ? this.viewArea : list[0];
    const searching = this.query.trim().length > 0;
    this.areasEl.innerHTML = '';
    for (const a of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      const active = !searching && a === area;
      b.className = 'nav-area-btn' + (active ? ' on' : '') + (a.experiments.length ? '' : ' is-soon');
      b.setAttribute('aria-selected', String(active));
      const count = a.experiments.length ? String(a.experiments.length) : 'presto';
      b.innerHTML = `<span class="nav-area-name">${esc(a.title)}</span><span class="nav-area-count">${count}</span>`;
      b.onclick = () => {
        this.viewArea = a;
        if (this.query) {
          this.query = '';
          this.searchEl.value = '';
          this.clearEl.classList.add('hidden');
        }
        this.renderAreas();
        this.renderMain();
      };
      this.areasEl.appendChild(b);
    }
  }

  renderMain() {
    const q = this.query.trim().toLowerCase();
    const main = this.mainEl;
    main.innerHTML = '';

    let heading = '';
    let countText = '';
    let exps = [];
    let soonItems = [];

    if (q) {
      heading = 'Risultati ricerca';
      const words = searchWords(q);
      for (const a of this.areas) {
        for (const e of a.experiments) {
          if (searchHit(searchKey(e.id, e.title, a.title, e.subtitle ?? '', a.subject ?? 'fisica'), words)) exps.push({ exp: e, area: a });
        }
        for (const s of (a.soon ?? [])) {
          if (s.toLowerCase().includes(q)) soonItems.push(`${s} · ${a.title}`);
        }
      }
      // Prima chi ha le parole nel titolo.
      const inTitle = x => (searchHit(' ' + norm(x.exp.title).replace(/[^a-z0-9 ]+/g, ' '), words) ? 0 : 1);
      exps.sort((x, y) => inTitle(x) - inTitle(y));
      countText = exps.length === 1 ? '1 esperimento' : `${exps.length} esperimenti`;
    } else {
      const list = this.subjectAreas();
      const area = list.includes(this.viewArea) ? this.viewArea : (list[0] ?? this.areas[0]);
      heading = area.title;
      exps = area.experiments.map(e => ({ exp: e, area }));
      soonItems = [...(area.soon ?? [])];
      countText = exps.length === 1 ? '1 esperimento' : `${exps.length} esperimenti`;
    }

    const head = document.createElement('div');
    head.className = 'nav-main-head';
    head.innerHTML = `<span class="nav-main-title">${esc(heading)}</span><span class="nav-main-count">${esc(countText)}</span>`;
    main.appendChild(head);

    if (exps.length) {
      const grid = document.createElement('div');
      grid.className = 'nav-exps';
      for (const { exp: e, area: a } of exps) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'nav-card' + (e === this.curExp ? ' on' : '');
        const badges = expBadges(e)
          .map(([label, cls]) => `<span class="nav-badge ${cls}">${label}</span>`)
          .join('');
        const areaTag = q ? `<span class="nav-card-area">${esc(a.title)}</span>` : '';
        b.innerHTML = `
          <div class="nav-card-top">
            <strong>${mathHTML(e.title)}</strong>
            ${badges ? `<span class="nav-badges">${badges}</span>` : ''}
          </div>
          <small>${mathHTML(e.subtitle ?? '')}</small>
          ${areaTag}`;
        b.onclick = () => { this.onPickExp(e.id); this.close(); };
        grid.appendChild(b);
      }
      main.appendChild(grid);
    } else {
      const empty = document.createElement('div');
      empty.className = 'nav-empty';
      empty.textContent = q
        ? `Nessun esperimento trovato per «${this.query.trim()}».`
        : 'Nuovi esperimenti in arrivo per quest’area.';
      main.appendChild(empty);
    }

    if (soonItems.length) {
      const soon = document.createElement('div');
      soon.className = 'nav-soon';
      soon.innerHTML = `<div class="nav-soon-title">In arrivo</div><div class="nav-soon-list">${
        soonItems.map(s => `<span class="nav-soon-item">${mathHTML(s)}</span>`).join('')
      }</div>`;
      main.appendChild(soon);
    }
  }
}

// Menu Situazione / Casi notevoli legato a #scenarioBtn nella topbar.
// Mostra la scelta diretta di `scene` (se presente) e i `presets` dell'esperimento in 1 tocco.
export class ScenarioMenu {
  constructor({ btn = null, pop = null, onPickScene = null, onPickPreset = null } = {}) {
    this.btn = btn ?? document.getElementById('scenarioBtn');
    this.onPickScene = onPickScene;
    this.onPickPreset = onPickPreset;
    this.exp = null;
    this.params = null;
    this.sceneDef = null;

    if (pop) {
      this.el = pop;
    } else {
      this.el = document.getElementById('scenarioPop');
      if (!this.el) {
        this.el = document.createElement('div');
        this.el.id = 'scenarioPop';
        this.el.className = 'scenario-pop hidden';
        document.body.appendChild(this.el);
      }
    }
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Situazione e casi notevoli');

    if (this.btn) {
      this.btn.setAttribute('aria-haspopup', 'true');
      this.btn.setAttribute('aria-expanded', 'false');
      this.btn.onclick = () => this.toggle();
    }

    document.addEventListener('pointerdown', e => {
      if (!this.open) return;
      if (e.target.closest('#scenarioPop, #scenarioBtn')) return;
      this.close();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.open) { this.close(); this.btn?.focus?.(); }
    });
    addEventListener('resize', () => { if (this.open) this.place(); });
  }

  get open() { return !this.el.classList.contains('hidden'); }
  isOpen() { return this.open; }

  hasContent(exp = this.exp) {
    return !!(findSceneParam(exp) || exp?.presets?.length);
  }

  setExperiment(exp, params = {}) {
    this.exp = exp;
    this.params = params;
    this.sceneDef = findSceneParam(exp);
    const has = this.hasContent(exp);
    if (this.btn) {
      this.btn.classList.toggle('hidden', !has);
      this.syncBtnLabel();
    }
    if (!has) { this.close(); return; }
    if (this.open) this.render();
  }

  sync(params = this.params) {
    this.params = params;
    this.syncBtnLabel();
    if (!this.open || !this.sceneDef) return;
    const cur = String(params?.[this.sceneDef.key] ?? '');
    this.el.querySelectorAll('.sc-pill').forEach(b => {
      const on = b.dataset.v === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  syncBtnLabel() {
    if (!this.btn) return;
    const lab = this.btn.querySelector('.sc-label');
    if (!lab) return;
    if (this.sceneDef && this.params) {
      const opt = this.sceneDef.options.find(o => String(o.value) === String(this.params[this.sceneDef.key]));
      if (opt) { setMathText(lab, opt.label); return; }
    }
    lab.textContent = 'Casi notevoli';
  }

  place(anchor = this.btn) {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(this.el.classList.contains('two') && innerWidth > 680 ? 480 : 340, innerWidth - 16);
    this.el.style.width = w + 'px';
    this.el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    this.el.style.top = r.bottom + 8 + 'px';
    this.el.style.maxHeight = Math.max(200, innerHeight - r.bottom - 20) + 'px';
  }

  toggle(openOrAnchor) {
    let wantOpen;
    let anchor = this.btn;
    if (typeof openOrAnchor === 'boolean') wantOpen = openOrAnchor;
    else {
      if (openOrAnchor instanceof Element) anchor = openOrAnchor;
      wantOpen = !this.open;
    }
    if (!wantOpen || !this.hasContent()) { this.close(); return; }
    this.render();
    this.el.classList.remove('hidden');
    this.btn?.classList.add('on');
    this.btn?.setAttribute('aria-expanded', 'true');
    this.place(anchor);
  }

  close() {
    this.el.classList.add('hidden');
    this.btn?.classList.remove('on');
    this.btn?.setAttribute('aria-expanded', 'false');
  }

  // Con più situazioni il menu ha due colonne: a sinistra le situazioni, a destra solo i casi di quella attiva.
  // Toccare una situazione la apre sulla scena e lascia il menu aperto, così si sceglie subito il caso.
  render() {
    const el = this.el, exp = this.exp, def = this.sceneDef;
    el.innerHTML = '';
    if (!exp) return;
    const presets = exp.presets ?? [], two = !!def && presets.length > 0;
    el.classList.toggle('two', two);
    const section = (title, cls) => {
      const sec = document.createElement('div');
      sec.className = 'sc-section ' + cls;
      sec.innerHTML = `<div class="sc-title">${title}</div><div class="${cls}"></div>`;
      el.appendChild(sec);
      return sec.lastElementChild;
    };

    if (def) {
      const box = section('Situazione', two ? 'sc-scenes' : 'sc-pills'), cur = String(this.params?.[def.key] ?? '');
      for (const opt of def.options) {
        const b = document.createElement('button');
        b.type = 'button';
        const on = String(opt.value) === cur;
        b.className = 'sc-pill' + (on ? ' on' : '');
        b.dataset.v = String(opt.value);
        b.setAttribute('aria-pressed', String(on));
        setMathText(b, opt.label);
        b.onclick = () => {
          this.onPickScene?.(def, opt.value);
          if (!two) { this.close(); return; }
          this.render(); this.place();
          el.querySelector('.sc-pill.on')?.focus?.({ preventScroll: true });
        };
        box.appendChild(b);
      }
    }

    if (presets.length) {
      const list = section('Casi notevoli', 'sc-list'), cur = def && String(this.params?.[def.key] ?? def.value);
      // Un caso senza situazione dichiarata vale per quella di partenza; quelli costruiti con apply() valgono sempre.
      const here = pr => !def || pr.apply || String(pr.values?.[def.key] ?? def.value) === cur;
      for (const pr of [...presets.filter(here), ...(exp.params?.length ? [null] : [])]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sc-preset' + (pr ? '' : ' reset');
        b.innerHTML = `<span class="sc-preset-lbl">${mathHTML(pr ? pr.label : 'Valori iniziali')}</span>`;
        b.onclick = () => {
          this.onPickPreset?.(pr);
          this.close();
        };
        list.appendChild(b);
      }
    }
  }
}

export function appendPresetPill() {}
