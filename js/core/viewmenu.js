// Menu «Vista» nella barra in alto (scelta dell'utente, 2026-11-29): raccoglie le voci di sola visualizzazione
// (Vista 3D, Griglia, Assi e numeri, Tema), così la barra degli interruttori della scena resta per la fisica.
// Ogni voce: { key, label, icon (svg), get(), set(v), shown?() }. Il menu si chiude toccando fuori o con Esc.

export class ViewMenu {
  constructor(btn, pop) {
    this.btn = btn;
    this.pop = pop;
    this.items = [];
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
  }

  isOpen() { return !this.pop.classList.contains('hidden'); }

  // Ricostruisce le voci (a ogni cambio di esperimento). Restituisce la funzione che le riallinea allo stato.
  setItems(items) {
    this.items = items;
    this.pop.innerHTML = '';
    this.rows = items.map(it => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vm-item';
      b.setAttribute('role', 'menuitemcheckbox');
      b.innerHTML = `<span class="vm-ic">${it.icon}</span><span class="vm-lab">${it.label}</span><span class="vm-sw" aria-hidden="true"></span>`;
      b.onclick = () => { it.set(!it.get()); this.sync(); };
      this.pop.appendChild(b);
      return [it, b];
    });
    this.sync();
    return () => this.sync();
  }

  sync() {
    for (const [it, b] of this.rows ?? []) {
      const on = !!it.get();
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on);
      b.hidden = it.shown ? !it.shown() : false;
    }
  }

  place() {
    const r = this.btn.getBoundingClientRect(), pw = this.pop.offsetWidth || 240;
    // Allineato al pulsante, ma sempre dentro lo schermo.
    this.pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left + r.width / 2 - pw / 2)) + 'px';
    this.pop.style.top = r.bottom + 8 + 'px';
  }

  toggle(open = !this.isOpen()) {
    this.pop.classList.toggle('hidden', !open);
    this.btn.classList.toggle('on', open);
    this.btn.setAttribute('aria-expanded', open);
    if (open) { this.sync(); this.place(); }
  }
}
