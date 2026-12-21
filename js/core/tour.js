// Tutorial in-app e Guida rapida — Studio Manim.
// Due schede: «Tour guidato» (5 passi con spotlight dinamico sugli elementi reali dell'interfaccia)
// e «Gesti iPad & Scorciatoie». Non mostra banner invasivi all'avvio: si apre da Vista ▾ → Guida e tour o con «?».
import { icons } from './icons.js';
import { store } from './store.js';

const STEPS = [
  {
    key: 'catalog',
    kicker: 'Catalogo e Scenari',
    title: 'Fisica, Analisi e Scenari',
    desc: 'Dal menu in alto a sinistra scegli tra 40 simulazioni di Fisica e Analisi 1–2 (o torna alla Home). Quando un modulo ha più casistiche da esercizio, le cambi da Scenari.',
    target: '#crumbBtn',
    fallback: '#scenarioBtn',
    prefer: ['below', 'right', 'left', 'above'],
  },
  {
    key: 'param',
    kicker: 'Controlli a schermo',
    title: 'Modifica i parametri dal vivo',
    desc: 'Gli slider principali — e i campi f(x) o f(x, y) in Analisi — restano sempre a portata di dito in alto a sinistra. Muovili per vedere scena e formule aggiornarsi all’istante.',
    target: '#keyParams:not(.hidden)',
    fallback: '#inspBtn',
    inner: '.kp-dock',
    liveEvent: 'param',
    tryHint: 'Prova ora: muovi uno slider o modifica un’espressione.',
    prefer: ['right', 'below', 'left', 'above'],
  },
  {
    key: 'time',
    kicker: 'Tempo, Scena e 3D',
    title: 'Play, moviola e Vista 3D',
    desc: 'Premi ▶ Play e trascina la moviola in basso per riavvolgere il moto. Trascina gli oggetti sulla scena per interagire; se il pulsante 3D è attivo in alto, puoi orbitare nello spazio.',
    target: '#playBtn',
    fallback: '#btn3d',
    liveEvent: 'time',
    tryHint: 'Prova ora: premi ▶ Play, usa la moviola o interagisci con la scena.',
    prefer: ['below', 'right', 'left', 'above'],
  },
  {
    key: 'teach',
    kicker: 'Dimostrazioni e Pannello',
    title: 'Dimostra, Lezione e Pannello',
    desc: '✦ Dimostra anima i passaggi matematici passo-passo; ▶ Lezione ti guida nell’esperimento. Apri Pannello quando vuoi tutti i parametri, i grafici completi o la teoria.',
    target: '#teachRow',
    fallback: '#inspBtn',
    prefer: ['left', 'below', 'above', 'right'],
  },
  {
    key: 'scene',
    kicker: 'Apple Pencil e Spiega',
    title: 'Annota con Pencil e modalità Spiega',
    desc: 'Tocca ✎ Annota per Penna, Gomma e Lazo (su iPad la Pencil scrive subito e il dito manipola). Passa a Spiega in alto per pulire lo schermo mentre fai lezione.',
    target: '#inkDock',
    fallback: '#modeSeg',
    liveEvent: 'scene',
    tryHint: 'Prova ora: scrivi un appunto o interagisci con la scena.',
    prefer: ['above', 'right', 'left', 'below'],
  },
];

const IPAD_ITEMS = [
  ['Dito', 'Sposta gli oggetti, pizzica per lo zoom e orbita nello spazio 3D.'],
  ['Apple Pencil', 'Scrive subito sulla scena; con lo strumento Mano sposta l’oggetto.'],
  ['Esclusione palmo', 'Automatica mentre scrivi o disegni con la Pencil.'],
  ['Menu Vista ▾', 'Cambia tema scuro/carta, griglia, assi, unità o torna alla Home.'],
];

const SHORTCUTS = [
  [['Spazio'], 'Play / Pausa'],
  [['R'], 'Ricomincia'],
  [['H', 'P', 'E', 'L'], 'Mano / Penna / Gomma / Lazo'],
  [['?'], 'Guida e tour'],
  [['Esc'], 'Chiudi'],
];

const emptySteps = () => ({ param: false, played: false, scrubbed: false, time: false, scene: false });

function isVisible(el) {
  if (!el || !el.isConnected) return false;
  if (el.hidden || el.classList.contains('hidden')) return false;
  const st = getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
}

function overlapArea(a, b, pad = 0) {
  const x1 = Math.max(a.left, b.left - pad);
  const y1 = Math.max(a.top, b.top - pad);
  const x2 = Math.min(a.right, b.right + pad);
  const y2 = Math.min(a.bottom, b.bottom + pad);
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
}

export class Tour {
  constructor({ onOpenDrawer, onToggle } = {}) {
    this.onOpenDrawer = onOpenDrawer;
    this.onToggle = onToggle;
    const saved = store.get('tour.steps', {});
    this.steps = {
      param: !!saved?.param,
      played: !!saved?.played,
      scrubbed: !!saved?.scrubbed,
      time: !!(saved?.time || saved?.scrubbed || saved?.played),
      scene: !!saved?.scene,
    };

    this.stepIndex = 0;
    this.tab = 'tour';
    this._onResize = () => { if (this.isOpen) this._place(); };
    this._raf = 0;

    this._buildSpotlight();
    this._buildCard();
    this._render();
  }

  get isOpen() {
    return !this.card.classList.contains('hidden');
  }

  _buildSpotlight() {
    const spot = document.createElement('div');
    spot.className = 'tour-spotlight hidden';
    spot.setAttribute('aria-hidden', 'true');
    document.body.appendChild(spot);
    this.spot = spot;
  }

  _buildCard() {
    const card = document.createElement('section');
    card.className = 'tour-card hidden';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Guida e tour');
    card.setAttribute('aria-modal', 'false');

    // Header: schede + pulsante chiudi
    const head = document.createElement('div');
    head.className = 'tour-head';

    const tabs = document.createElement('div');
    tabs.className = 'tour-tabs';
    tabs.setAttribute('role', 'tablist');

    this.tabBtns = {};
    for (const [id, label] of [['tour', 'Tour guidato'], ['gestures', 'Gesti iPad & Scorciatoie']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tour-tab';
      b.dataset.tab = id;
      b.setAttribute('role', 'tab');
      b.textContent = label;
      b.onclick = () => this._setTab(id);
      tabs.appendChild(b);
      this.tabBtns[id] = b;
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tour-close';
    closeBtn.setAttribute('aria-label', 'Chiudi guida');
    closeBtn.title = 'Chiudi (Esc)';
    closeBtn.innerHTML = icons.close;
    closeBtn.onclick = () => this.close();

    head.append(tabs, closeBtn);
    card.appendChild(head);

    // Pannello 1: Tour guidato (5 passi)
    const tourPane = document.createElement('div');
    tourPane.className = 'tour-pane';
    tourPane.dataset.pane = 'tour';
    tourPane.setAttribute('role', 'tabpanel');

    const meta = document.createElement('div');
    meta.className = 'tour-meta';
    this.kickerEl = document.createElement('span');
    this.kickerEl.className = 'tour-kicker';
    this.liveBadge = document.createElement('span');
    this.liveBadge.className = 'tour-live-badge hidden';
    this.liveBadge.innerHTML = `${icons.check}<span>Provato</span>`;
    meta.append(this.kickerEl, this.liveBadge);

    this.titleEl = document.createElement('h3');
    this.titleEl.className = 'tour-step-title';

    this.descEl = document.createElement('p');
    this.descEl.className = 'tour-step-desc';

    this.tryEl = document.createElement('div');
    this.tryEl.className = 'tour-step-try hidden';

    const foot = document.createElement('div');
    foot.className = 'tour-foot';

    const progress = document.createElement('div');
    progress.className = 'tour-progress';

    this.counterEl = document.createElement('span');
    this.counterEl.className = 'tour-counter';

    const dots = document.createElement('div');
    dots.className = 'tour-dots';
    dots.setAttribute('role', 'group');
    dots.setAttribute('aria-label', 'Passi del tour');
    this.dotBtns = STEPS.map((st, idx) => {
      const d = document.createElement('button');
      d.type = 'button';
      d.className = 'tour-dot';
      d.setAttribute('aria-label', `Passo ${idx + 1}: ${st.kicker}`);
      d.innerHTML = '<span class="tour-dot-pip" aria-hidden="true"></span>';
      d.onclick = () => this._goStep(idx);
      dots.appendChild(d);
      return d;
    });

    progress.append(this.counterEl, dots);

    const nav = document.createElement('div');
    nav.className = 'tour-nav';

    this.prevBtn = document.createElement('button');
    this.prevBtn.type = 'button';
    this.prevBtn.className = 'tour-btn ghost';
    this.prevBtn.textContent = 'Indietro';
    this.prevBtn.onclick = () => this._goStep(this.stepIndex - 1);

    this.nextBtn = document.createElement('button');
    this.nextBtn.type = 'button';
    this.nextBtn.className = 'tour-btn primary';
    this.nextBtn.onclick = () => {
      if (this.stepIndex >= STEPS.length - 1) this.close();
      else this._goStep(this.stepIndex + 1);
    };

    nav.append(this.prevBtn, this.nextBtn);
    foot.append(progress, nav);

    tourPane.append(meta, this.titleEl, this.descEl, this.tryEl, foot);
    card.appendChild(tourPane);
    this.tourPane = tourPane;

    // Pannello 2: Gesti iPad & Scorciatoie
    const gPane = document.createElement('div');
    gPane.className = 'tour-pane hidden';
    gPane.dataset.pane = 'gestures';
    gPane.setAttribute('role', 'tabpanel');

    const secIpad = document.createElement('div');
    secIpad.className = 'tour-sec';
    const hIpad = document.createElement('h4');
    hIpad.className = 'tour-sec-title';
    hIpad.textContent = 'iPad & Apple Pencil';
    secIpad.appendChild(hIpad);

    const listIpad = document.createElement('div');
    listIpad.className = 'tour-g-list';
    for (const [lead, text] of IPAD_ITEMS) {
      const row = document.createElement('div');
      row.className = 'tour-g-row';
      const k = document.createElement('strong');
      k.textContent = lead;
      const v = document.createElement('span');
      v.textContent = text;
      row.append(k, v);
      listIpad.appendChild(row);
    }
    secIpad.appendChild(listIpad);

    const secKeys = document.createElement('div');
    secKeys.className = 'tour-sec';
    const hKeys = document.createElement('h4');
    hKeys.className = 'tour-sec-title';
    hKeys.textContent = 'Tastiera (Mac / Desktop)';
    secKeys.appendChild(hKeys);

    const listKeys = document.createElement('div');
    listKeys.className = 'tour-k-list';
    for (const [keys, label] of SHORTCUTS) {
      const row = document.createElement('div');
      row.className = 'tour-k-row';
      const kWrap = document.createElement('span');
      kWrap.className = 'tour-k-keys';
      keys.forEach((key, i) => {
        if (i > 0) kWrap.appendChild(document.createTextNode(' '));
        const kbd = document.createElement('kbd');
        kbd.textContent = key;
        kWrap.appendChild(kbd);
      });
      const desc = document.createElement('span');
      desc.className = 'tour-k-desc';
      desc.textContent = label;
      row.append(kWrap, desc);
      listKeys.appendChild(row);
    }
    secKeys.appendChild(listKeys);

    gPane.append(secIpad, secKeys);
    card.appendChild(gPane);
    this.gesturesPane = gPane;

    document.body.appendChild(card);
    this.card = card;
  }

  open(tab) {
    if (tab === 'tour' || tab === 'gestures') this.tab = tab;
    const wasOpen = this.isOpen;
    if (!wasOpen) {
      this.card.classList.add('no-trans');
      this.spot.classList.add('no-trans');
    }
    this.card.classList.remove('hidden');
    document.body.classList.add('tour-open');
    document.body.classList.remove('chrome-idle');
    this._render();
    this._place();
    if (!wasOpen) {
      void this.card.offsetWidth;
      this.card.classList.remove('no-trans');
      this.spot.classList.remove('no-trans');
      addEventListener('resize', this._onResize);
      visualViewport?.addEventListener('resize', this._onResize);
      this.onToggle?.(true);
    }
    this._placeSoon();
  }

  close() {
    if (!this.isOpen) return;
    store.set('tour.seen', true);
    this.card.classList.add('hidden');
    this.spot.classList.add('hidden');
    document.body.classList.remove('tour-open');
    cancelAnimationFrame(this._raf);
    removeEventListener('resize', this._onResize);
    visualViewport?.removeEventListener('resize', this._onResize);
    this.onToggle?.(false);
  }

  maybeAutoOpen(delay = 650) {
    if (this._autoScheduled || this.isOpen) return;
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.has('debug') || qs.has('notour')) return;
      const already = store.get('tour.seen', false)
        || store.get('tour.completed', false)
        || store.get('tour.dismissed', false)
        || localStorage.getItem('fs.tourDone');
      if (already) return;
    } catch { return; }
    this._autoScheduled = true;
    setTimeout(() => {
      if (this.isOpen) return;
      if (document.body.classList.contains('lesson') || document.body.classList.contains('deriving')) return;
      this.open(0);
    }, delay);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  reset() {
    this.steps = emptySteps();
    this.stepIndex = 0;
    store.set('tour.steps', this.steps);
    store.set('tour.completed', false);
    this._render();
    if (this.isOpen) this._placeSoon();
  }

  notify(event) {
    try {
      let changed = false;
      if (event === 'param') {
        if (!this.steps.param) { this.steps.param = true; changed = true; }
      } else if (event === 'play') {
        if (!this.steps.played || !this.steps.time) {
          this.steps.played = true;
          this.steps.time = true;
          changed = true;
        }
      } else if (event === 'scrub') {
        if (!this.steps.scrubbed || !this.steps.time) {
          this.steps.scrubbed = true;
          this.steps.time = true;
          changed = true;
        }
      } else if (event === 'scene') {
        if (!this.steps.scene || !this.steps.time) {
          this.steps.scene = true;
          this.steps.time = true;
          changed = true;
        }
      }
      if (!changed) return;
      store.set('tour.steps', this.steps);
      if (this.steps.param && this.steps.time && this.steps.scene) {
        store.set('tour.completed', true);
      }
      this._render();
      if (this.isOpen) this._placeSoon();
    } catch { /* non bloccare mai la simulazione o il rendering */ }
  }

  _setTab(tab) {
    this.tab = tab;
    this._render();
    this._placeSoon();
  }

  _goStep(idx) {
    this.stepIndex = Math.max(0, Math.min(STEPS.length - 1, idx));
    this.tab = 'tour';
    this._render();
    this._placeSoon();
  }

  _stepDone(step) {
    if (!step.liveEvent) return false;
    return !!this.steps[step.liveEvent];
  }

  _findTarget(step) {
    const pick = sel => {
      if (!sel) return null;
      const el = document.querySelector(sel);
      if (!isVisible(el)) return null;
      if (step.inner && sel === step.target) {
        const inner = el.querySelector(step.inner);
        if (isVisible(inner)) return inner;
      }
      return el;
    };
    return pick(step.target) || pick(step.fallback) || null;
  }

  _placeSoon() {
    cancelAnimationFrame(this._raf);
    this._place();
    this._raf = requestAnimationFrame(() => { if (this.isOpen) this._place(); });
  }

  _place() {
    if (!this.isOpen) {
      this.spot.classList.add('hidden');
      return;
    }

    const vw = innerWidth;
    const vh = innerHeight;
    const margin = vw <= 680 ? 12 : 14;
    const gap = 16;

    // Scheda Gesti: nessun singolo elemento da evidenziare, card centrata pulitamente.
    if (this.tab !== 'tour') {
      this.spot.classList.add('hidden');
      this._centerCard(vw, vh, margin);
      return;
    }

    const step = STEPS[this.stepIndex];
    const target = this._findTarget(step);
    if (!target) {
      this.spot.classList.add('hidden');
      this._centerCard(vw, vh, margin);
      return;
    }

    const tr = target.getBoundingClientRect();
    const pad = 6;
    const sLeft = Math.max(2, tr.left - pad);
    const sTop = Math.max(2, tr.top - pad);
    const sRight = Math.min(vw - 2, tr.right + pad);
    const sBottom = Math.min(vh - 2, tr.bottom + pad);
    const sW = Math.max(12, sRight - sLeft);
    const sH = Math.max(12, sBottom - sTop);
    const sRect = { left: sLeft, top: sTop, right: sRight, bottom: sBottom };

    const cs = getComputedStyle(target);
    const rawRad = parseFloat(cs.borderTopLeftRadius) || 10;
    const spotRad = rawRad >= 99 ? 999 : Math.min(28, Math.max(10, rawRad + 5));

    this.spot.classList.remove('hidden');
    this.spot.style.left = `${Math.round(sLeft)}px`;
    this.spot.style.top = `${Math.round(sTop)}px`;
    this.spot.style.width = `${Math.round(sW)}px`;
    this.spot.style.height = `${Math.round(sH)}px`;
    this.spot.style.borderRadius = `${spotRad}px`;

    // Calcolo posizione intelligente della card accanto allo spotlight
    this.card.style.transform = 'none';
    const cardW = Math.min(this.card.offsetWidth || 368, vw - margin * 2);
    const cardH = Math.min(this.card.offsetHeight || 240, vh - margin * 2);

    const clampX = x => Math.max(margin, Math.min(vw - cardW - margin, x));
    const clampY = y => Math.max(margin, Math.min(vh - cardH - margin, y));

    const candidates = {
      below: {
        left: clampX(sLeft + sW / 2 - cardW / 2),
        top: sBottom + gap,
      },
      above: {
        left: clampX(sLeft + sW / 2 - cardW / 2),
        top: sTop - cardH - gap,
      },
      right: {
        left: sRight + gap,
        top: clampY(sTop),
      },
      left: {
        left: sLeft - cardW - gap,
        top: clampY(sTop),
      },
    };

    const order = step.prefer || ['below', 'right', 'left', 'above'];
    let best = null;
    for (const dir of order) {
      const c = candidates[dir];
      if (!c) continue;
      const inBounds = c.left >= margin - 1 && c.top >= margin - 1
        && c.left + cardW <= vw - margin + 1 && c.top + cardH <= vh - margin + 1;
      const cRect = { left: c.left, top: c.top, right: c.left + cardW, bottom: c.top + cardH };
      const ov = overlapArea(cRect, sRect, 8);
      if (inBounds && ov === 0) {
        best = c;
        break;
      }
      const clamped = { left: clampX(c.left), top: clampY(c.top) };
      const clRect = { left: clamped.left, top: clamped.top, right: clamped.left + cardW, bottom: clamped.top + cardH };
      const clOv = overlapArea(clRect, sRect, 8);
      if (!best || clOv < best.ov) best = { ...clamped, ov: clOv };
    }

    this.card.style.left = `${Math.round(best.left)}px`;
    this.card.style.top = `${Math.round(best.top)}px`;
    this.card.style.right = 'auto';
    this.card.style.bottom = 'auto';
  }

  _centerCard(vw, vh, margin) {
    this.card.style.transform = 'none';
    const cardW = Math.min(this.card.offsetWidth || 384, vw - margin * 2);
    const cardH = Math.min(this.card.offsetHeight || 300, vh - margin * 2);
    this.card.style.left = `${Math.round(Math.max(margin, (vw - cardW) / 2))}px`;
    this.card.style.top = `${Math.round(Math.max(margin, (vh - cardH) / 2))}px`;
    this.card.style.right = 'auto';
    this.card.style.bottom = 'auto';
  }

  _render() {
    // Aggiorna tab attive
    for (const [id, b] of Object.entries(this.tabBtns)) {
      const active = this.tab === id;
      b.classList.toggle('on', active);
      b.setAttribute('aria-selected', String(active));
    }
    this.tourPane.classList.toggle('hidden', this.tab !== 'tour');
    this.gesturesPane.classList.toggle('hidden', this.tab !== 'gestures');
    this.card.classList.toggle('is-gestures', this.tab === 'gestures');

    // Aggiorna contenuto passo corrente
    const step = STEPS[this.stepIndex];
    const done = this._stepDone(step);

    this.kickerEl.textContent = step.kicker;
    this.liveBadge.classList.toggle('hidden', !done);
    this.titleEl.textContent = step.title;
    this.descEl.textContent = step.desc;

    if (step.tryHint && !done) {
      this.tryEl.textContent = step.tryHint;
      this.tryEl.classList.remove('hidden');
    } else {
      this.tryEl.classList.add('hidden');
    }

    this.counterEl.textContent = `${this.stepIndex + 1} / ${STEPS.length}`;
    this.dotBtns.forEach((b, i) => {
      const isCur = i === this.stepIndex;
      const isDone = this._stepDone(STEPS[i]);
      b.classList.toggle('on', isCur);
      b.classList.toggle('done', isDone);
      b.setAttribute('aria-current', isCur ? 'step' : 'false');
    });

    this.prevBtn.disabled = this.stepIndex === 0;
    const isLast = this.stepIndex === STEPS.length - 1;
    this.nextBtn.textContent = isLast ? 'Fine ✓' : 'Avanti';
    this.nextBtn.classList.toggle('is-finish', isLast);
  }
}
