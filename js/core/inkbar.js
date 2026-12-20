// Pillola flottante «✎ Annota» (stile Apple Freeform) nel contenitore #inkDock.
// Di default è collassata nel solo bottone compatto #inkToggleBtn (≥ 44 px).
// Quando viene aperta (o al primo tocco con Apple Pencil tramite expand()),
// espande i controlli inchiostro già esistenti (#toolSeg, #inkDotBtn, #undoBtn, #redoBtn, #clearBtn).
import { icons } from './icons.js';

export class InkBar {
  constructor(dock = document.getElementById('inkDock'), { onToggle = null, startOpen = false } = {}) {
    this.dock = dock;
    this.onToggle = onToggle;
    this._open = !!startOpen;

    this.toggleBtn = dock?.querySelector('#inkToggleBtn') ?? null;
    this.tray = dock?.querySelector('#inkTray') ?? null;
    this.closeBtn = dock?.querySelector('#inkCloseBtn') ?? null;
    this.dotEl = dock?.querySelector('#inkToggleDot') ?? null;

    if (!dock) return;

    // Assicura icone SVG coerenti sui pulsanti del dock se non ancora applicate.
    if (this.toggleBtn && !this.toggleBtn.querySelector('svg')) {
      const ic = this.toggleBtn.querySelector('.ink-toggle-ic');
      if (ic && !ic.innerHTML.trim()) ic.innerHTML = icons.pen;
    }
    if (this.closeBtn && !this.closeBtn.innerHTML.trim()) {
      this.closeBtn.innerHTML = icons.close;
    }

    if (this.toggleBtn) {
      this.toggleBtn.setAttribute('aria-controls', this.tray?.id || 'inkTray');
      this.toggleBtn.addEventListener('click', () => this.toggle());
    }
    if (this.closeBtn) {
      this.closeBtn.addEventListener('click', () => this.close());
    }

    this._sync();
  }

  get isOpen() { return this._open; }
  get expanded() { return this._open; }

  toggle(force) {
    const next = typeof force === 'boolean' ? force : !this._open;
    if (next === this._open) return this._open;
    this._open = next;
    this._sync();
    this.onToggle?.(this._open);
    return this._open;
  }

  open() { return this.toggle(true); }
  close() { return this.toggle(false); }
  setOpen(v) { return this.toggle(!!v); }

  // Pensato per essere chiamato da main.js al primo tocco con Apple Pencil (penSeen):
  // espande la pillola una volta aperta la scrittura senza chiuderla se è già espansa.
  expand() {
    if (!this._open) this.toggle(true);
    return this._open;
  }

  // Facoltativo: aggiorna il colore mostrato sul bottone collassato e l'indicatore dello strumento attivo.
  setColor(colorKey) {
    if (this.toggleBtn && colorKey) this.toggleBtn.dataset.color = colorKey;
    if (this.dotEl && colorKey) this.dotEl.dataset.color = colorKey;
  }

  setActiveTool(tool) {
    if (!this.dock) return;
    const isInkTool = tool === 'pen' || tool === 'eraser' || tool === 'lasso';
    this.dock.classList.toggle('tool-active', isInkTool);
    if (this.toggleBtn) this.toggleBtn.classList.toggle('has-tool', isInkTool);
  }

  _sync() {
    if (!this.dock) return;
    this.dock.classList.toggle('open', this._open);
    document.body.classList.toggle('ink-open', this._open);
    if (this.toggleBtn) {
      this.toggleBtn.setAttribute('aria-expanded', String(this._open));
      this.toggleBtn.classList.toggle('on', this._open);
    }
    if (this.tray) {
      this.tray.setAttribute('aria-hidden', String(!this._open));
      this.tray.hidden = false; // gestito con transizione CSS fluida (.ink-dock.open)
      if ('inert' in this.tray) this.tray.inert = !this._open;
    }
  }
}
