// Menu «Vista» nella barra in alto: raccoglie le voci di sola visualizzazione
// (Griglia, Assi e numeri, Tema), le unità di misura globali e la guida rapida (?).
// Ogni voce: { key, label, icon (svg), get(), set(v), shown?() }. Il menu si chiude toccando fuori o con Esc.
import { UNITS, unit, setUnit, onUnitsChange } from './units.js';
import { icons } from './icons.js';

const UNIT_ROWS = [
  ['length', 'Lunghezze'],
  ['mass', 'Masse'],
  ['charge', 'Cariche'],
];

export class ViewMenu {
  constructor(btn, pop, opts = {}) {
    this.btn = btn;
    this.pop = pop;
    this.onHelp = opts.onHelp ?? null;
    this.items = [];
    this.rows = [];
    this.unitRows = [];

    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => this.toggle();

    // Tocco fuori dal menu e dal suo pulsante: si chiude (in cattura, prima che la scena prenda il gesto).
    document.addEventListener('pointerdown', e => {
      if (this.isOpen() && !e.target.closest('#viewPop, #viewBtn')) this.toggle(false);
    }, true);
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.isOpen()) { this.toggle(false); btn.focus?.(); }
    });
    addEventListener('resize', () => { if (this.isOpen()) this.place(); });
    onUnitsChange(() => this.syncUnits());

    this.render();
  }

  isOpen() { return !this.pop.classList.contains('hidden'); }

  setOnHelp(fn) {
    this.onHelp = fn;
    this.render();
  }

  // Ricostruisce le voci (a ogni cambio di esperimento). Restituisce la funzione che le riallinea allo stato.
  setItems(items) {
    this.items = items;
    this.render();
    return () => this.sync();
  }

  render() {
    this.pop.innerHTML = '';

    // 1. Opzioni di visualizzazione (Griglia, Assi e numeri, Tema scuro, eventuale Vista 3D)
    const itemsBox = document.createElement('div');
    itemsBox.className = 'vm-items';
    this.rows = (this.items ?? []).map(it => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vm-item';
      b.setAttribute('role', 'menuitemcheckbox');
      b.innerHTML = `<span class="vm-ic">${it.icon}</span><span class="vm-lab">${it.label}</span><span class="vm-sw" aria-hidden="true"></span>`;
      b.onclick = () => { it.set(!it.get()); this.sync(); };
      itemsBox.appendChild(b);
      return [it, b];
    });
    if (this.rows.length) this.pop.appendChild(itemsBox);

    // 2. Unità di misura globali (i calcoli restano sempre in SI)
    if (this.rows.length) {
      const sep = document.createElement('div');
      sep.className = 'vm-sep';
      this.pop.appendChild(sep);
    }
    const unitsSec = document.createElement('div');
    unitsSec.className = 'vm-units';
    unitsSec.innerHTML = `<div class="vm-sec-title">Unità di misura</div>`;
    this.unitRows = [];
    for (const [kind, label] of UNIT_ROWS) {
      const row = document.createElement('div');
      row.className = 'vm-unit-row';
      row.innerHTML = `<span class="vm-unit-lab">${label}</span><div class="seg wide vm-unit-seg" role="group" aria-label="${label}"></div>`;
      const seg = row.querySelector('.vm-unit-seg');
      const btns = [];
      for (const [name] of UNITS[kind]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'vm-unit-btn';
        b.dataset.unit = name;
        b.textContent = name;
        b.onclick = () => { setUnit(kind, name); this.syncUnits(); };
        seg.appendChild(b);
        btns.push(b);
      }
      unitsSec.appendChild(row);
      this.unitRows.push({ kind, btns });
    }
    this.pop.appendChild(unitsSec);

    // 3. Ritorno alla Home e Guida rapida (?) in fondo al menu
    const sep2 = document.createElement('div');
    sep2.className = 'vm-sep';
    this.pop.appendChild(sep2);

    const foot = document.createElement('div');
    foot.className = 'vm-footer';
    if (this.onHelp) {
      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.className = 'vm-action';
      helpBtn.id = 'viewHelpBtn';
      helpBtn.innerHTML = `<span class="vm-ic">${icons.help}</span><span class="vm-lab">Guida e tour</span><kbd class="vm-kbd">?</kbd>`;
      helpBtn.onclick = () => { this.toggle(false); this.onHelp?.(); };
      foot.appendChild(helpBtn);
    }
    const homeLink = document.createElement('a');
    homeLink.className = 'vm-action vm-home';
    homeLink.id = 'viewHomeLink';
    homeLink.href = './';
    homeLink.innerHTML = `<span class="vm-ic">${icons.home}</span><span class="vm-lab">← Schermata Home</span>`;
    foot.appendChild(homeLink);
    this.pop.appendChild(foot);

    this.sync();
  }

  syncUnits() {
    for (const { kind, btns } of this.unitRows ?? []) {
      const cur = unit(kind);
      for (const b of btns) {
        const on = b.dataset.unit === cur;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
    }
  }

  sync() {
    for (const [it, b] of this.rows ?? []) {
      const on = !!it.get();
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      b.hidden = it.shown ? !it.shown() : false;
    }
    this.syncUnits();
  }

  place() {
    const r = this.btn.getBoundingClientRect(), pw = this.pop.offsetWidth || 276;
    // Allineato al pulsante, ma sempre dentro lo schermo.
    const top = r.bottom + 8;
    this.pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left + r.width / 2 - pw / 2)) + 'px';
    this.pop.style.top = top + 'px';
    this.pop.style.maxHeight = Math.max(200, innerHeight - top - 16) + 'px';
  }

  toggle(open = !this.isOpen()) {
    this.pop.classList.toggle('hidden', !open);
    this.btn.classList.toggle('on', open);
    this.btn.setAttribute('aria-expanded', String(open));
    if (open) { this.sync(); this.place(); }
  }
}
