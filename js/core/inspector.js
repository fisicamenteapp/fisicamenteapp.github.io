import { store } from './store.js';

// Ispettore: riquadro in alto a destra nello stile «Studio Manim».
// In cima le formule chiave dell'esperimento e la barra didattica (#teachRow: ✦ Dimostra · ▶ Lezione guidata)
// restano sempre visibili e leggere anche quando il pannello parametri destro è chiuso (chiuso di default).
// Sotto, quando aperto, una Segmented Tab Bar chiara (Parametri · Formule · Grafici · Teoria).
// In modalità Spiega restano solo le formule chiave (e la barra didattica se disponibile).

const SECS = [['params', 'Parametri'], ['formulas', 'Formule'], ['graphs', 'Grafici'], ['theory', 'Teoria']];
export const INSPECTOR_W = 320;
const MARGIN = 12;
const NARROW = 760;

// Suddivide automaticamente i controlli dei parametri: se sono più di `maxMain` (6),
// tiene in vista `scene` e i parametri `quick: true` (più i primi visibili fino a `maxMain`)
// e raccoglie i restanti in `<details class="insp-adv">` richiudibile.
export function groupParamRows(container, entries, { header = [], maxMain = 6, open = false } = {}) {
  container.innerHTML = '';
  for (const h of header) if (h) container.appendChild(h);

  const isPriority = d => d?.key === 'scene' || d?.quick === true;
  const isVis = it => (it.isVisible ? !!it.isVisible() : !it.el.hidden);

  if (entries.length <= maxMain) {
    for (const it of entries) container.appendChild(it.el);
    return () => {};
  }

  const mainItems = [];
  const rest = [];
  for (const it of entries) {
    if (isPriority(it.def)) mainItems.push(it);
    else rest.push(it);
  }

  // Riempi gli slot principali restanti preferendo i controlli già visibili (senza sprecare slot per showIf nascosti).
  const visPriority = mainItems.filter(isVis).length;
  let slots = Math.max(0, maxMain - visPriority);
  const advItems = [];
  for (const it of rest) {
    if (slots > 0 && isVis(it)) {
      mainItems.push(it);
      slots--;
    } else {
      advItems.push(it);
    }
  }
  // Preserva l'ordine originale dichiarato dall'esperimento.
  const mainSet = new Set(mainItems);
  for (const it of entries) {
    if (mainSet.has(it)) container.appendChild(it.el);
  }

  if (!advItems.length) return () => {};

  const details = document.createElement('details');
  details.className = 'insp-adv';
  details.open = open;
  const summary = document.createElement('summary');
  const advBody = document.createElement('div');
  advBody.className = 'insp-adv-body';
  for (const it of advItems) advBody.appendChild(it.el);
  details.append(summary, advBody);
  container.appendChild(details);

  const syncAdv = () => {
    const n = advItems.filter(isVis).length;
    details.hidden = n === 0;
    summary.textContent = `Parametri avanzati (${n})`;
  };
  syncAdv();
  return syncAdv;
}

export class Inspector {
  constructor() {
    const el = this.el = document.createElement('aside');
    el.id = 'inspector';
    el.innerHTML = `
      <div class="insp-key"><div class="formulas key"></div></div>
      <div class="teach-row hidden" id="teachRow">
        <button type="button" class="derive-btn hidden" id="deriveBtn" title="Mostra la dimostrazione passo-passo">✦ Dimostra</button>
        <button type="button" class="lesson-btn hidden" id="lessonBtn" title="Avvia la lezione guidata" aria-label="Lezione guidata">▶ Lezione</button>
      </div>
      <div class="insp-acc insp-panel">
        <div class="insp-tabs" role="tablist" aria-label="Schede ispettore">${SECS.map(([k, t]) => `
          <button type="button" class="insp-tab" role="tab" data-sec="${k}" aria-selected="false">${t}</button>`).join('')}
        </div>
        <div class="insp-panes">${SECS.map(([k]) => `
          <section class="insp-pane" role="tabpanel" data-sec="${k}">
            <div class="insp-body"></div>
          </section>`).join('')}
        </div>
      </div>`;
    document.body.appendChild(el);

    this.keyBody = el.querySelector('.insp-key .formulas');
    this.teachRow = el.querySelector('#teachRow');
    this.deriveBtn = el.querySelector('#deriveBtn');
    this.lessonBtn = el.querySelector('#lessonBtn');
    const body = k => el.querySelector(`.insp-pane[data-sec="${k}"] .insp-body`);
    this.paramsBody = body('params');
    this.titleEl = el.querySelector('.insp-tab[data-sec="params"]');
    this.pages = { formulas: body('formulas'), graphs: body('graphs'), theory: body('theory') };

    const saved = store.get('inspector', {});
    this.open = saved.v === 2 ? !!saved.open : false;
    this.available = SECS.map(([k]) => k);
    this.tab = saved.sec && this.available.includes(saved.sec) ? saved.sec : 'params';
    this.lesson = false;
    this.onChange = null;   // (larghezza prima, larghezza dopo): la scena si sposta per restare centrata
    this.onSection = null;  // una scheda si è aperta: chi la riempie la aggiorna subito
    this.onLesson = null;   // clic su ▶ Lezione guidata

    el.querySelectorAll('.insp-tab').forEach(btn => {
      btn.onclick = () => this.select(btn.dataset.sec);
    });
    this.lessonBtn.onclick = () => {
      this.lessonBtn.blur();
      this.onLesson?.();
    };
    this.sync();
  }

  get narrow() { return innerWidth < NARROW; }
  // Spazio che l'ispettore toglie all'inquadratura della scena, in px (0 se chiuso o su schermi stretti).
  get reserved() { return this.open && !this.narrow && !this.lesson ? INSPECTOR_W + MARGIN : 0; }
  get shown() { return this.open; }

  setTitle(t) { this.titleEl.textContent = t; }

  setHasDerive(has) {
    this.deriveBtn.classList.toggle('hidden', !has);
    this.syncTeachRow();
  }

  setHasLesson(has) {
    this.lessonBtn.classList.toggle('hidden', !has);
    this.syncTeachRow();
  }

  syncTeachRow() {
    const dVis = !this.deriveBtn.classList.contains('hidden');
    const lVis = !this.lessonBtn.classList.contains('hidden');
    const any = dVis || lVis;
    this.teachRow.classList.toggle('hidden', !any);
    this.teachRow.classList.toggle('single', (dVis ? 1 : 0) + (lVis ? 1 : 0) === 1);
    this.el.classList.toggle('has-teach', any);
  }

  // Costruisce il corpo di Parametri suddividendo automaticamente i controlli in eccesso in "Parametri avanzati (N)".
  setParams(entries, opts = {}) {
    const syncAdv = groupParamRows(this.paramsBody, entries, opts);
    if (opts.footer) {
      for (const f of opts.footer) if (f) this.paramsBody.appendChild(f);
    }
    return syncAdv;
  }

  // Schede disponibili per l'esperimento corrente (la Lavagna non ha né formule né grafici).
  setTabs(list) {
    this.available = ['params', ...SECS.map(([k]) => k).filter(k => list.includes(k))];
    if (!this.tab || !this.available.includes(this.tab)) this.tab = 'params';
    this.sync();
  }

  // Nella Segmented Tab Bar una scheda resta sempre selezionata.
  select(sec) {
    if (!this.available.includes(sec) || this.tab === sec) return;
    this.tab = sec;
    this.sync();
    this.onSection?.(this.tab);
  }

  // Scheda effettivamente visibile in questo momento (per non calcolare grafici e formule nascosti).
  showing(sec) { return this.open && !this.lesson && this.tab === sec && this.available.includes(sec); }

  setOpen(v) { this.change(() => { this.open = v; }); }
  toggle() { this.setOpen(!this.open); }
  setLesson(v) { this.change(() => { this.lesson = v; }); }

  change(fn) {
    const before = this.reserved;
    fn();
    this.sync();
    if (before !== this.reserved) this.onChange?.(before, this.reserved);
  }

  sync() {
    const b = document.body, el = this.el;
    b.classList.toggle('insp-open', this.open);
    b.classList.toggle('insp-overlay', this.open && this.narrow);
    b.classList.toggle('insp-params-open', this.open && !this.lesson && this.tab === 'params');
    b.style.setProperty('--insp-w', this.reserved + 'px');
    el.classList.toggle('lesson', this.lesson);
    el.classList.toggle('sec-open', !!this.tab && !this.lesson);
    el.classList.toggle('no-key', !this.keyBody.childElementCount && this.keyBody.dataset.hasKey !== '1');
    this.syncTeachRow();
    el.querySelectorAll('.insp-tab').forEach(btn => {
      const k = btn.dataset.sec;
      const avail = this.available.includes(k);
      const active = avail && k === this.tab;
      btn.classList.toggle('hidden', !avail);
      btn.classList.toggle('on', active);
      btn.setAttribute('aria-selected', String(active));
    });
    el.querySelectorAll('.insp-pane').forEach(pane => {
      const k = pane.dataset.sec;
      const avail = this.available.includes(k);
      const active = avail && k === this.tab;
      pane.classList.toggle('hidden', !avail);
      pane.classList.toggle('open', active);
      pane.hidden = !active;
    });
    document.getElementById('inspBtn')?.classList.toggle('on', this.open);
    store.set('inspector', { v: 2, open: this.open, sec: this.tab });
  }
}
