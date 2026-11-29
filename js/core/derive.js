// Regia delle derivazioni algebriche passo-passo (TexSteps di morph.js) direttamente sul canvas.
// Un esperimento dichiara `derivation(p, s)` → { title, steps: [{ tex, note?, map? } | { indicate, note? } | { circumscribe, note? } | { box, note? }] }.
// In cima appare il titolo, al centro la formula che si trasforma con Write / TransformMatchingTex / Indicate / Box,
// sotto una breve didascalia in italiano. Barra compatta in basso con Indietro · Avanti · Riproduci · Chiudi.
import { TexSteps } from './morph.js';
import { tex, texLayout, reducedMotion } from './manim.js';
import { icons } from './icons.js';

export class DerivationOverlay {
  constructor() {
    this.active = false;
    this.title = '';
    this.steps = null;   // istanza di TexSteps
    this.raw = [];       // passi originali (per le didascalie .note)
    this.alpha = 0;

    // Barra di controllo minimale in stile 3B1B (Computer Modern, target touch >= 44 px).
    const bar = this.bar = document.createElement('div');
    bar.id = 'deriveBar';
    bar.className = 'derive-bar hidden';
    bar.innerHTML = `
      <button type="button" data-act="prev" title="Passo precedente (←)">‹ Indietro</button>
      <span class="derive-count"></span>
      <button type="button" data-act="next" class="primary" title="Passo successivo (→ o spazio)">Avanti ›</button>
      <button type="button" data-act="play" title="Riproduci tutti i passi">${icons.play}</button>
      <button type="button" data-act="close" title="Chiudi derivazione (Esc)">${icons.close}</button>
    `;
    document.body.appendChild(bar);
    this.countEl = bar.querySelector('.derive-count');
    this.prevBtn = bar.querySelector('[data-act=prev]');
    this.nextBtn = bar.querySelector('[data-act=next]');
    this.playBtn = bar.querySelector('[data-act=play]');

    this.prevBtn.onclick = () => this.prev();
    this.nextBtn.onclick = () => this.next();
    this.playBtn.onclick = () => this.togglePlayAll();
    bar.querySelector('[data-act=close]').onclick = () => this.close();

    // Pulsante ✕ dedicato in alto a destra del riquadro della derivazione (target touch 44×44 px).
    const xBtn = this.closeBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.id = 'deriveClose';
    xBtn.className = 'derive-close hidden';
    xBtn.title = 'Chiudi derivazione (Esc)';
    xBtn.setAttribute('aria-label', 'Chiudi derivazione');
    xBtn.innerHTML = icons.close;
    xBtn.onclick = () => this.close();
    document.body.appendChild(xBtn);
  }

  // Larghezza della colonna della derivazione a sinistra della scena (0 quando è chiusa), stile video di 3Blue1Brown:
  // la scena si sposta di lato e le formule si scrivono nello spazio liberato, senza coprire il disegno.
  // freeW è l'area libera tra rail e ispettore: la colonna ne prende circa il 36% (al massimo 440 px).
  columnW(freeW) {
    if (!this.active) return 0;
    return (this.colW = Math.round(Math.max(240, Math.min(440, freeW * 0.36))));
  }

  open(spec) {
    if (!spec?.steps?.length) return;
    this.title = spec.title || 'Derivazione';
    this.raw = spec.steps;
    this.steps = new TexSteps(spec.steps);
    this.active = true;
    this.alpha = reducedMotion() ? 1 : 0;
    this.steps.next(); // parte subito con il primo passo (Write)
    this.bar.classList.remove('hidden');
    this.closeBtn.classList.remove('hidden');
    document.body.classList.add('deriving');
    this.syncBar();
    this.onToggle?.();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    this.steps?.stop();
    this.steps = null;
    this.bar.classList.add('hidden');
    this.closeBtn.classList.add('hidden');
    document.body.classList.remove('deriving');
    this.onToggle?.();
  }

  next() {
    if (!this.steps) return;
    if (this.steps.done) { this.close(); return; }
    this.steps.stop();
    this.steps.next();
    this.syncBar();
  }

  prev() {
    if (!this.steps) return;
    this.steps.stop();
    if (this.steps.i > 0) this.steps.prev();
    this.syncBar();
  }

  togglePlayAll() {
    if (!this.steps) return;
    if (this.steps.queue > 0) { this.steps.stop(); }
    else { this.steps.playAll(0.95); }
    this.syncBar();
  }

  // Gestisce tastiera quando la derivazione è aperta. Restituisce true se ha consumato il tasto.
  onKey(e) {
    if (!this.active) return false;
    if (e.key === 'Escape') { this.close(); return true; }
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); this.next(); return true; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); return true; }
    return false;
  }

  syncBar() {
    if (!this.steps) return;
    const n = this.raw.length, i = Math.max(0, this.steps.i);
    this.countEl.textContent = `${i + 1} / ${n}`;
    this.prevBtn.disabled = i <= 0;
    this.nextBtn.textContent = i >= n - 1 ? 'Fine ✓' : 'Avanti ›';
    this.playBtn.innerHTML = this.steps.queue > 0 ? icons.stop : icons.play;
    this.playBtn.classList.toggle('on', this.steps.queue > 0);
  }

  update(dt) {
    if (!this.active || !this.steps) return;
    const prevI = this.steps.i, prevQ = this.steps.queue;
    this.steps.update(dt);
    this.alpha = reducedMotion() ? 1 : Math.min(1, this.alpha + dt / 0.28);
    if (this.steps.i !== prevI || this.steps.queue !== prevQ) this.syncBar();
  }

  draw(P, M) {
    if (!this.active || !this.steps) return;
    const { ctx, cam } = P;
    const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 };
    // Colonna a sinistra, appena oltre la barra degli strumenti: nessun riquadro e nessun velo, solo testo sulla scena.
    const colW = this.colW ?? 300, colL = pad.left - colW;
    const maxW = colW - 24, x0 = colL + 8;
    const cy = pad.top + (cam.h - pad.top - pad.bottom) * 0.5;

    // La ✕ cliccabile nell'angolo in alto a destra della colonna.
    this.closeBtn.style.left = Math.round(colL + colW - 52) + 'px';
    this.closeBtn.style.top = Math.round(Math.max(pad.top + 8, cy - 170)) + 'px';

    // Helper per testo in Computer Modern (titolo e didascalia) senza passare dal parser matematico (spazi sempre intatti).
    const drawProse = (str, y, size, op = 0.95, color = M.muted, wrap = false) => {
      ctx.save();
      ctx.globalAlpha = this.alpha * op;
      ctx.fillStyle = color;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let sz = size;
      ctx.font = `${sz}px KaTeX_Main, "Times New Roman", serif`;
      if (wrap) {
        // Didascalie: a capo per parole dentro la colonna, invece di rimpicciolire il testo.
        const lines = [];
        let cur = '';
        for (const w of String(str).split(/\s+/)) {
          const t = cur ? cur + ' ' + w : w;
          if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
        }
        if (cur) lines.push(cur);
        lines.forEach((l, i) => ctx.fillText(l, x0, y + i * sz * 1.35));
        ctx.restore();
        return lines.length * sz * 1.35;
      }
      const w = ctx.measureText(str).width;
      if (w > maxW && w > 0) {
        sz = Math.max(12, sz * (maxW / w));
        ctx.font = `${sz}px KaTeX_Main, "Times New Roman", serif`;
      }
      ctx.fillText(str, x0, y);
      ctx.restore();
      return sz * 1.35;
    };

    // Titolo della derivazione in alto al riquadro
    drawProse(this.title, cy - 124, 24, 1, M.sel, true);

    // Adatta il corpo della formula se la derivazione ha un passo largo su schermo stretto
    let sz = 38;
    const curTex = this.steps.states[this.steps.i]?.tex;
    if (curTex) {
      const w0 = texLayout(P, curTex, sz).w;
      if (w0 > maxW) sz = Math.max(15, sz * (maxW / w0));
    }

    // Disegna la formula animata con TexSteps (Write / TransformMatchingTex / Indicate / Box)
    // Lettere più marcate e luminose: bagliore del colore d'accento attorno a ogni simbolo (i termini colorati
    // con \\textcolor restano nei loro colori), più un secondo passaggio leggero che ispessisce il tratto.
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.shadowColor = M.dark ? M.sel + 'cc' : M.sel + '66';
    ctx.shadowBlur = M.dark ? 18 : 8;
    this.steps.draw(P, x0, cy - 6, { size: sz, color: M.text, dark: M.dark, align: 'left' });
    ctx.shadowBlur = 0;
    ctx.globalAlpha = this.alpha * 0.5;
    this.steps.draw(P, x0 + 0.6, cy - 6, { size: sz, color: M.text, dark: M.dark, align: 'left' });
    ctx.restore();

    // Didascalia del passo corrente + suggerimento frecce
    const note = this.raw[this.steps.i]?.note;
    const hNote = note ? drawProse(note, cy + 62, 20, 0.95, M.text, true) : 0;
    drawProse('← → o Spazio per i passi', cy + 70 + hNote, 13, 0.6);
  }
}
