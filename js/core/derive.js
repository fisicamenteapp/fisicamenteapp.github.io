// Regia delle derivazioni algebriche passo-passo, alla 3Blue1Brown, direttamente sulla scena.
//
// Un esperimento dichiara `derivation(p, s)` → {
//   title,                         occhiello piccolo sopra la prima riga
//   anchor: [x, y] | (cam) => [x, y],   facoltativo: punto in coordinate mondo accanto a cui scrivere
//   side: 'right' | 'left' | 'above' | 'below' | 'center' | [...],   lato (o lati in ordine) rispetto all'anchor
//   steps: [{ tex, note?, map? } | { indicate, note? } | { circumscribe, note? } | { box, note? }]
// }
// Ogni passo `tex` scrive una riga nuova sotto la precedente, allineata sul segno «=»: con Write, oppure con
// TransformMatchingTex dalla riga sopra se il passo ha `map`. Le righe vecchie restano attenuate e, quando lo spazio
// finisce, scorrono in alto e svaniscono. indicate / circumscribe / box agiscono sulla riga corrente.
// Si avanza toccando la scena (o → / Spazio), si torna con ←, si chiude con Esc, con «Deriva» o con un tocco dopo l'ultimo passo.
// In basso al centro i puntini di avanzamento sul canvas (toccabili) e ai lati, senza scritte, le frecce e la × (`#deriveNav`).
// Senza anchor, o se accanto all'anchor non c'è spazio, la scena si sposta di lato e le formule vanno in una colonna.
import { TexSteps, writeTeX, drawTeX, morphTeX, emphasize } from './morph.js';
import { texLayout, reducedMotion } from './manim.js';
import { rate } from './anim.js';
import { icons } from './icons.js';

const DIM = 0.45;                  // opacità delle righe precedenti
const GAP = 28;                    // distanza tra l'anchor e il blocco di formule (px)
const SIZES = [30, 27, 24];        // corpi provati per far stare il blocco accanto all'anchor
const NOTE = 17;                   // corpo della didascalia
const DOT_SP = 44, DOT_HIT = 22;   // passo dei puntini (al più) e semi-lato della loro area di tocco
const BTN = 44;                    // lato delle frecce e della ×
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const kindOf = s => (s.indicate ? 'indicate' : s.circumscribe ? 'circumscribe' : s.box ? 'box' : 'tex');

// Valore che si porta a un altro con la curva smooth di Manim (riparte dal valore attuale se cambia meta a metà).
class Tw {
  constructor(v = 0) { this.a = this.b = v; this.t = 1; this.d = 0; }
  get v() { return this.t >= 1 ? this.b : lerp(this.a, this.b, rate.smooth(this.t)); }
  set(v) { this.a = this.b = v; this.t = 1; }
  to(v, d) {
    if (v === this.b) return;
    const now = this.v;
    this.a = now; this.b = v; this.d = reducedMotion() ? 0 : d; this.t = this.d > 0 ? 0 : 1;
  }
  tick(dt) { if (this.t < 1) this.t = Math.min(1, this.t + dt / this.d); }
}

export class DerivationOverlay {
  constructor() {
    this.active = false;    // aperta e interattiva
    this.fading = false;    // in chiusura: si disegna ancora mentre svanisce
    this.steps = null;
    // 'anchor': accanto all'anchor, la scena non si muove; 'room': accanto all'anchor, ma la camera morbida sposta
    // la scena per fare spazio da quel lato; 'column': ripiego senza anchor, colonna a sinistra. null: da misurare.
    this.mode = null;
    this.res = { left: 0, right: 0, top: 0, bottom: 0 };
    const nav = this.nav = document.createElement('div');
    nav.id = 'deriveNav';
    nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', 'Passaggi della dimostrazione');
    const btn = (cls, label, icon, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'gd-btn ' + cls; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = icon;
      b.onclick = () => { b.blur(); fn(); };   // lo Spazio deve far avanzare, non ripremere il pulsante
      nav.appendChild(b);
      return b;
    };
    this.prevBtn = btn('dn-prev', 'Passaggio precedente', icons.chevron, () => this.prev());
    this.nextBtn = btn('dn-next', 'Passaggio successivo', icons.chevron, () => this.goTo(this.steps.i + 1));
    this.closeBtn = btn('dn-close', 'Chiudi la dimostrazione', icons.close, () => this.close());
    document.body.appendChild(nav);
  }

  // Frecce ai lati dei puntini, × staccata a destra. Si scrive nel DOM solo se qualcosa è cambiato.
  placeNav(D) {
    const half = (D.n - 1) * D.sp / 2 + Math.max(D.sp, 20) / 2, cx = D.x0 + (D.n - 1) * D.sp / 2, i = this.steps.i;
    const key = `${Math.round(cx)},${Math.round(half)},${Math.round(D.y)},${i},${D.n}`;
    if (key === this.navKey) return;
    this.navKey = key;
    const at = (b, x) => { b.style.left = Math.round(x - BTN / 2) + 'px'; b.style.top = Math.round(D.y - BTN / 2) + 'px'; };
    at(this.prevBtn, cx - half - BTN / 2); at(this.nextBtn, cx + half + BTN / 2); at(this.closeBtn, cx + half + BTN * 1.5 + 4);
    this.prevBtn.disabled = i <= 0; this.nextBtn.disabled = i >= D.n - 1;
  }

  // Spazio (px) da riservare ai lati della scena: la camera ci sposta la scena con fitView (cam.padFn in main.js).
  // freeW è l'area libera tra rail e ispettore: la colonna di ripiego ne prende circa il 36% (al massimo 440 px).
  reserve(freeW) {
    const z = { left: 0, right: 0, top: 0, bottom: 0 };
    if (this.active && this.mode === 'column') z.left = this.colW = Math.round(Math.max(250, Math.min(440, freeW * 0.38)));
    if (this.active && this.mode === 'room') z[this.roomSide] = this.roomPx;
    return (this.res = z);
  }

  open(spec) {
    if (!spec?.steps?.length) return;
    this.id = spec.id ?? null;          // l'esperimento può accompagnare la derivazione con una figura (ui.deriving)
    this.title = spec.title || '';
    this.anchor = spec.anchor ?? null;
    this.side = spec.side ?? 'right';   // un lato o un elenco di lati in ordine di preferenza
    this.maxRows = spec.rows ?? 5;      // righe visibili al più (le più vecchie scorrono via)
    // Passi riga per riga: una riga nuova per ogni `tex`; Write se è nuova, TransformMatchingTex se ha `map`.
    this.raw = spec.steps;
    this.rows = []; this.rowOf = [];
    for (const s of spec.steps) {
      if (kindOf(s) === 'tex') this.rows.push({ tex: s.tex, map: s.map ?? null });
      this.rowOf.push(this.rows.length - 1);
    }
    this.steps = new TexSteps(spec.steps.map(s => (kindOf(s) === 'tex' ? { ...s, run: s.run ?? (s.map ? 1.4 : 1.1) } : s)));
    this.rowOp = this.rows.map(() => new Tw(0));
    this.scroll = new Tw(0);
    this.fade = new Tw(0); this.fade.to(1, 0.35);
    this.dotCur = new Tw(0);
    this.noteOp = new Tw(0); this.oldNote = null;
    this.boxOp = new Tw(0); this.boxAt = null;
    this.active = true; this.fading = false;
    this.mode = this.anchor ? null : 'column';
    this.steps.next();   // parte subito con il primo passo (Write)
    this.noteFor(-1);
    document.body.classList.add('deriving');
    document.getElementById('deriveBtn')?.classList.add('on');
    if (this.mode === 'column') this.onToggle?.();
  }

  // instant: senza dissolvenza (cambio di esperimento).
  close(instant = false) {
    if (!this.active) { if (instant) this.finish(); return; }
    const hadColumn = this.mode === 'column' || this.mode === 'room';
    this.active = false;
    this.steps?.stop();
    document.body.classList.remove('deriving');
    document.getElementById('deriveBtn')?.classList.remove('on');
    if (instant || reducedMotion()) this.finish();
    else { this.fading = true; this.fade.to(0, 0.3); }
    if (hadColumn) this.onToggle?.();
  }
  finish() { this.fading = false; this.steps = null; this.mode = null; }

  // Dopo l'ultimo passo un altro tocco chiude la derivazione (su iPad, senza tastiera, è l'uscita più naturale).
  next() {
    if (!this.steps || !this.active) return;
    if (this.steps.i < this.raw.length - 1) this.goTo(this.steps.i + 1);
    else if (this.steps.t >= 1) this.close();
  }
  prev() { if (this.steps && this.steps.i > 0) this.goTo(this.steps.i - 1); }

  // Salta al passo j: in avanti si anima l'ultimo passo (gli altri compaiono in dissolvenza), indietro si dissolve.
  goTo(j) {
    const S = this.steps;
    if (!S || !this.active) return;
    j = clamp(j, 0, this.raw.length - 1);
    if (j === S.i) return;
    const from = S.i;
    S.stop();
    if (j > S.i) { S.i = j - 1; S.t = 1; S.next(); }
    else { S.i = j; S.t = 1; }
    this.noteFor(from);
  }

  // La didascalia vecchia svanisce dov'era, quella nuova compare.
  noteFor(fromI) {
    const old = fromI >= 0 ? this.raw[fromI]?.note : null;
    this.oldNote = old ? { text: old, row: this.rowOf[fromI], op: new Tw(this.noteOp.v) } : null;
    this.oldNote?.op.to(0, 0.25);
    this.noteOp.set(0); this.noteOp.to(1, 0.5);
  }

  onKey(e) {
    if (!this.active) return false;
    if (e.key === 'Escape') { this.close(); return true; }
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); this.next(); return true; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); return true; }
    return false;
  }

  // Indice del puntino sotto (x, y) in px schermo, oppure -1.
  hitDot(x, y) {
    const D = this.dots;
    if (!this.active || !D || Math.abs(y - D.y) > DOT_HIT) return -1;
    const i = Math.round((x - D.x0) / D.sp);
    return i >= 0 && i < D.n && Math.abs(x - (D.x0 + i * D.sp)) <= DOT_HIT ? i : -1;
  }

  update(dt) {
    if (!this.steps) return;
    this.steps.update(dt);
    for (const tw of [this.fade, this.scroll, this.dotCur, this.noteOp, this.boxOp, ...this.rowOp]) tw.tick(dt);
    this.oldNote?.op.tick(dt);
    if (this.fading && this.fade.v <= 0.001) this.finish();
  }

  /* ---------------- Impaginazione ---------------- */

  // Righe impilate al corpo `size`: centro di ogni riga rispetto alla cima del blocco e ingombro orizzontale sul «=».
  stack(P, size) {
    const c = [], top = [], bot = [], gap = size * 0.62;
    this.rows.forEach((r, k) => {
      const L = texLayout(P, r.tex, size);
      top.push(L.top); bot.push(L.bot);
      c.push(k ? c[k - 1] + bot[k - 1] + gap - L.top : -L.top);
    });
    const ext = this.steps.extent(P, size, 'eq'), last = this.rows.length - 1;
    const tallest = Math.max(...this.rows.map((_, k) => bot[k] - top[k]));
    return { size, c, top, bot, ext, W: ext.right - ext.left, H: c[last] + bot[last], tallest, noteH: NOTE * 1.35 * 2 + 14 };
  }

  // Area libera della scena (al netto di barra, rail, ispettore e della fascia dei puntini).
  free(cam, pad) {
    return { l: pad.left + 12, r: cam.w - pad.right - 12, t: pad.top + 34, b: cam.h - 64 };
  }

  // Regione accanto all'anchor per il lato dato.
  region(F, a, side) {
    if (side === 'right') return { l: Math.max(F.l, a[0] + GAP), r: F.r, t: F.t, b: F.b };
    if (side === 'left') return { l: F.l, r: Math.min(F.r, a[0] - GAP), t: F.t, b: F.b };
    if (side === 'above') return { l: F.l, r: F.r, t: F.t, b: Math.min(F.b, a[1] - GAP) };
    if (side === 'below') return { l: F.l, r: F.r, t: Math.max(F.t, a[1] + GAP), b: F.b };
    return { ...F };
  }

  anchorPx(cam) {
    const w = typeof this.anchor === 'function' ? this.anchor(cam) : this.anchor;
    return w ? cam.toScreen(w[0], w[1]) : null;
  }

  // Prima misura: lato e corpo che stanno accanto all'anchor. Se non c'è spazio, la camera ne fa (modo 'room');
  // senza anchor, colonna a sinistra. La scelta resta fissa finché la derivazione è aperta (niente oscillazioni).
  decide(P, pad) {
    const F = this.free(P.cam, pad), a = this.anchorPx(P.cam);
    // Solo i lati dichiarati (anche più d'uno, in ordine di preferenza): quello opposto coprirebbe gli oggetti.
    const sides = [].concat(this.side);
    if (a) {
      for (const size of SIZES) {
        const St = this.stack(P, size), need = this.minH(St);
        for (const side of sides) {
          const R = this.region(F, a, side);
          if (St.W <= R.r - R.l && need <= R.b - R.t) { this.mode = 'anchor'; this.side = side; this.size = size; return; }
        }
      }
      const side = sides.find(sd => sd !== 'center');
      if (side) {
        const horiz = side === 'left' || side === 'right', R = this.region(F, a, side), W30 = this.stack(P, 30).W;
        const have = horiz ? R.r - R.l : R.b - R.t;
        // La scena si ricentra nello spazio rimasto: per guadagnare d px accanto all'anchor se ne riservano circa 2d.
        if (horiz) {
          const want = Math.min(W30, 0.62 * (F.r - F.l));
          this.roomPx = Math.round(clamp(2 * (want - have) + 16, 60, 0.5 * (F.r - F.l)));
          this.size = Math.round(clamp(30 * Math.min(want, have + this.roomPx / 2) / W30, 15, 30) * 2) / 2;
        } else {
          this.size = Math.round(clamp(30 * (F.r - F.l) / W30, 15, 30) * 2) / 2;
          this.roomPx = Math.round(clamp(2 * (this.minH(this.stack(P, this.size)) - have) + 16, 60, 0.45 * (F.b - F.t)));
        }
        this.mode = 'room'; this.side = side;
        this.roomSide = { right: 'right', left: 'left', above: 'top', below: 'bottom' }[side];
        this.onToggle?.();
        return;
      }
    }
    this.mode = 'column';
    this.onToggle?.();
  }

  // Altezza minima perché il blocco abbia senso: almeno due righe (o tutte, se meno) più la didascalia.
  minH(St) { return Math.min(St.H, St.tallest * 2 + St.size * 0.62) + St.noteH; }

  layout(P, pad) {
    const cam = P.cam, rv = this.res;
    // Area libera senza lo spazio riservato: è lì che c'è posto accanto all'anchor.
    const base = this.mode === 'room' ? { top: pad.top - rv.top, right: pad.right - rv.right, bottom: pad.bottom - rv.bottom, left: pad.left - rv.left } : pad;
    const F = this.free(cam, base);
    let R, a = null, size;
    if (this.mode === 'column') {
      const baseLeft = pad.left - rv.left;
      const colW = this.colW ?? 300, l = baseLeft + 8, r = baseLeft + colW - 24;
      R = { l, r, t: F.t, b: F.b };
      size = SIZES[0];
      const W0 = this.stack(P, size).W;
      if (W0 > r - l) size = Math.max(12, Math.round(size * (r - l) / W0 * 2) / 2);
    } else {
      a = this.anchorPx(cam);
      R = this.region(F, a, this.side);
      size = this.size;
    }
    const St = this.stack(P, size);
    const rowsH = St.c[Math.min(this.maxRows, this.rows.length) - 1] + St.bot[Math.min(this.maxRows, this.rows.length) - 1];
    const Hwin = Math.max(St.tallest, Math.min(rowsH, R.b - R.t - St.noteH));
    const Hb = Math.min(Hwin, St.H) + St.noteH;
    // Posizione del blocco nella regione: accanto all'anchor, dentro l'area libera.
    let x0, y0;
    const side = this.mode === 'column' ? 'column' : this.side;
    if (side === 'right' || side === 'column') x0 = R.l;
    else if (side === 'left') x0 = R.r - St.W;
    else x0 = a[0] - St.W / 2;
    x0 = clamp(x0, R.l, Math.max(R.l, R.r - St.W));
    if (side === 'above') y0 = R.b - Hb;
    else if (side === 'below') y0 = R.t;
    else y0 = (a ? a[1] : (R.t + R.b) / 2) - Hb / 2;
    y0 = clamp(y0, R.t, Math.max(R.t, R.b - Hb));
    return { ...St, Hwin, x0, y0, eqX: x0 - St.ext.left, F, R };
  }

  /* ---------------- Disegno ---------------- */

  draw(P, M) {
    if (!this.steps || (!this.active && !this.fading)) return;
    const { ctx, cam } = P;
    const pad = cam.padFn?.() ?? { top: 76, right: 24, bottom: 72, left: 24 };
    if (!this.mode) this.decide(P, pad);
    const S = this.steps, i = Math.max(0, S.i), st = S.steps[i], k = kindOf(st), t = S.t;
    const r = this.rowOf[i], Lo = this.layout(P, pad), fade = this.fade.v;
    const { size, c, top, bot, eqX } = Lo;
    const halo = M.bg;

    // Prima riga visibile: le più vecchie scorrono in alto e svaniscono quando lo spazio finisce.
    let first = r;
    while (first > 0 && (c[r] + bot[r]) - (c[first - 1] + top[first - 1]) <= Lo.Hwin) first--;
    this.scroll.to(first, 0.8);
    const edge = q => c[q] + top[q];
    const sv = this.scroll.v, f0 = Math.floor(sv), f1 = Math.min(this.rows.length - 1, f0 + 1);
    const scrollPx = lerp(edge(f0), edge(f1), sv - f0);
    const yOf = q => Lo.y0 + c[q] - scrollPx;

    const writing = k === 'tex' && t < 1;
    this.rows.forEach((_, q) => {
      const target = q === r ? 1 : q < r && q >= first ? DIM : 0;
      if (q === r && writing) this.rowOp[q].set(1); else this.rowOp[q].to(target, 0.6);
    });

    ctx.save();
    // Fondino discreto in modalità colonna per garantire leggibilità anche sopra curve e griglie continue
    if (this.mode === 'column') {
      const cardPadX = 18, cardPadY = 18;
      const cardTop = Lo.y0 - (this.title ? 40 : cardPadY);
      const cardRight = Math.max(Lo.x0 + Lo.W + cardPadX, Lo.x0 + 240);
      const cardLeft = Math.max(8, Lo.x0 - cardPadX);
      const cardBot = Math.min(cam.h - 56, Lo.y0 + Lo.Hwin + 54);
      ctx.save();
      ctx.globalAlpha = fade * (M.dark ? 0.88 : 0.92);
      ctx.fillStyle = M.bg;
      ctx.strokeStyle = M.dark ? 'rgba(255,255,255,0.14)' : 'rgba(20,24,32,0.14)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(cardLeft, cardTop, cardRight - cardLeft, Math.max(80, cardBot - cardTop), 16);
      else ctx.rect(cardLeft, cardTop, cardRight - cardLeft, Math.max(80, cardBot - cardTop));
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // Righe ferme (precedenti attenuate, quelle che se ne vanno in dissolvenza).
    this.rows.forEach((row, q) => {
      if (q === r) return;
      const op = this.rowOp[q].v * fade;
      if (op > 0.003) drawTeX(P, row.tex, { x: eqX, y: yOf(q), size, color: M.text, align: 'eq', alpha: op, halo });
    });

    // Riga corrente, con un bagliore leggero solo nel tema scuro.
    const row = this.rows[r], y = yOf(r), op = this.rowOp[r].v * fade;
    const o = { x: eqX, y, size, color: M.text, align: 'eq', dark: M.dark, halo };
    const drawCur = (glow) => {
      const a = glow ? op * 0.38 : op, oo = { ...o, alpha: a, halo: glow ? null : halo };
      if (writing) {
        if (row.map && r > 0) morphTeX(P, this.rows[r - 1].tex, row.tex, t, { ...oo, yFrom: yOf(r - 1), map: row.map });
        else writeTeX(P, row.tex, t, oo);
      } else if ((k === 'indicate' || k === 'circumscribe') && t < 1) {
        emphasize(P, row.tex, t, { ...oo, term: st.indicate ?? st.circumscribe, kind: k, boxAlpha: a });
      } else drawTeX(P, row.tex, oo);
    };
    drawCur(false);
    if (M.dark && op > 0.01) {
      ctx.save();
      ctx.shadowColor = 'rgba(236, 233, 224, 0.55)'; ctx.shadowBlur = 12;
      drawCur(true);
      ctx.restore();
    }

    // Riquadro (box): si traccia nel suo passo, resta finché si rimane su quella riga, poi sfuma.
    const boxTerm = S.states[i]?.box;
    if (boxTerm) {
      if (k === 'box' && t < 1) { this.boxOp.set(1); emphasize(P, row.tex, t, { ...o, term: boxTerm, kind: 'box', alpha: 0, boxAlpha: fade }); }
      else { this.boxOp.to(1, 0.3); emphasize(P, row.tex, 1, { ...o, term: boxTerm, kind: 'box', alpha: 0, boxAlpha: this.boxOp.v * fade }); }
      this.boxAt = { row: r, term: boxTerm };
    } else if (this.boxAt) {
      this.boxOp.to(0, 0.4);
      const q = this.boxAt.row, ba = this.boxOp.v * fade;
      if (ba > 0.003) emphasize(P, this.rows[q].tex, 1, { ...o, y: yOf(q), term: this.boxAt.term, kind: 'box', alpha: 0, boxAlpha: ba });
      else this.boxAt = null;
    }

    // Occhiello: il titolo, piccolo, sopra la prima riga.
    if (this.title) {
      const ty = Lo.y0 - 20, w = Math.max(Lo.W, 200);
      this.prose(ctx, this.title, Lo.x0, ty, 14, M.muted, M, 0.85 * fade, w, false);
    }

    // Didascalia: piccola, in corsivo, sotto la riga corrente.
    const maxNoteW = this.mode === 'column' ? Math.max(180, Lo.R.r - Lo.x0) : Math.max(200, Lo.F.r - Lo.x0);
    const noteW = clamp(Math.max(Lo.W, 220), 180, maxNoteW);
    const noteY = q => yOf(q) + bot[q] + 12 + NOTE * 0.6;
    const note = this.raw[i]?.note;
    if (this.oldNote) {
      const a = this.oldNote.op.v * fade;
      if (a > 0.003) this.prose(ctx, this.oldNote.text, Lo.x0, noteY(this.oldNote.row), NOTE, M.text, M, a * 0.8, noteW, true);
      else this.oldNote = null;
    }
    if (note) this.prose(ctx, note, Lo.x0, noteY(r), NOTE, M.text, M, this.noteOp.v * fade * 0.8, noteW, true);

    // Puntini di avanzamento in basso al centro.
    const n = this.raw.length;
    const sp = clamp((Lo.F.r - Lo.F.l - 3 * BTN - 4) / n, 12, DOT_SP);   // sul telefono i puntini si stringono per lasciare posto alle frecce
    const wing = Math.max(sp * n, 20) / 2 + 2 * BTN + 4, cx = Math.min((Lo.F.l + Lo.F.r) / 2, Lo.F.r + 8 - wing);   // la × non esce mai a destra
    const D = this.dots = { n, sp, x0: cx - (n - 1) * sp / 2, y: cam.h - 34 };
    if (this.active) this.placeNav(D);
    this.dotCur.to(i, 0.45);
    const cur = this.dotCur.v;
    ctx.fillStyle = M.text;
    for (let q = 0; q < n; q++) {
      ctx.globalAlpha = fade * (q <= i ? 0.5 : 0.22);
      ctx.beginPath(); ctx.arc(D.x0 + q * sp, D.y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = fade * 0.95;
    ctx.beginPath(); ctx.arc(D.x0 + cur * sp, D.y, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Testo in Computer Modern (occhiello e didascalia) con il contorno sottile del colore di fondo, a capo per parole.
  prose(ctx, str, x, y, size, color, M, alpha, maxW, italic) {
    if (alpha <= 0.003) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `${italic ? 'italic ' : ''}${size}px KaTeX_Main, "Times New Roman", serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const lines = [];
    let cur = '';
    for (const w of String(str).split(/\s+/)) {
      const s = cur ? cur + ' ' + w : w;
      if (ctx.measureText(s).width > maxW && cur) { lines.push(cur); cur = w; } else cur = s;
    }
    if (cur) lines.push(cur);
    ctx.strokeStyle = M.bg; ctx.lineWidth = 5; ctx.fillStyle = color;
    lines.forEach((l, k) => { const ly = y + k * size * 1.35; ctx.strokeText(l, x, ly); ctx.fillText(l, x, ly); });
    ctx.restore();
  }
}
