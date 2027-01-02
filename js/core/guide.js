// Motore a passi delle lezioni guidate: una didascalia in basso, alla 3Blue1Brown, mentre la scena fa quello che si racconta.
//
// Un esperimento dichiara `lesson` → { base: { parametri comuni a tutti i passi }, steps: [ passo, … ] }. Un passo:
//   title   titolo breve (compare anche nell'indice della scheda Teoria)
//   say     una o due frasi, con formule fra $…$; [vel v_x] dà a v_x il colore che la velocità ha sulla scena
//   set     parametri del passo: partono sempre da valori predefiniti + base + set, quindi ogni passo è riproducibile
//   play    true: il moto parte da solo
//   stop    (s, p) => bool: il moto si ferma lì (una volta sola)
//   sym     chiave di parametro: il suo simbolo si illumina nelle formule chiave
//   derive  id di una derivazione dell'esperimento: compare il pulsante «Perché? ▸»
//   goal    { ask, test: (p, s) => bool, ok, only: [chiavi] }: passo «prova tu». Aspetta il gesto giusto, ma si può sempre
//           saltare. ok può essere una funzione (p, s) => testo; tap(wx, wy, s, p) => bool risponde toccando la scena. only: i soli parametri che si possono cambiare (trascinando la freccia v₀ conta solo l'angolo).
// I parametri dell'utente non si toccano: alla fine della lezione la scena torna com'era.
// Un esperimento senza parametri (la scena si costruisce a mano, come `charges`) dichiara anche
//   lessonScene: { begin(), enter(passo), end() }: mette da parte la scena di chi guarda, monta quella del passo, la rimette.
import { icons } from './icons.js';
import { store } from './store.js';
import { CT } from './annot.js';

const PLAY_DELAY = 900;   // ms: prima si legge e la scena si sistema, poi parte il moto
// [chiave tex] dentro una formula → tex nel colore della palette del tema corrente.
const paint = t => t.replace(/\$[^$]*\$/g, f => f.replace(/\[(\w+) ([^\]]+)\]/g, (_, k, x) => CT(k, x)));
const GOAL_HOLD = 0.35;   // s in cui la condizione deve restare vera col dito alzato

export class Guide {
  constructor(host) {
    this.host = host;       // ciò che serve da main.js: ready, enter, play, pause, derive, begin, end, tex
    this.active = false;
    const el = this.el = document.createElement('section');
    el.id = 'guide';
    el.className = 'hidden';
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-label', 'Lezione guidata');
    el.innerHTML = `
      <div class="gd-text"><div class="gd-title"></div><p class="gd-say"></p><p class="gd-ask"></p></div>
      <div class="gd-bar">
        <button type="button" class="gd-btn gd-prev" aria-label="Passo precedente">${icons.chevron}</button>
        <div class="gd-dots"></div>
        <button type="button" class="gd-btn gd-why">Perché? ▸</button>
        <button type="button" class="gd-btn gd-next"></button>
        <button type="button" class="gd-btn gd-close" aria-label="Esci dalla lezione" title="Esci dalla lezione">${icons.close}</button>
      </div>`;
    document.body.appendChild(el);
    const q = s => el.querySelector(s);
    this.titleEl = q('.gd-title'); this.sayEl = q('.gd-say'); this.askEl = q('.gd-ask');
    this.dots = q('.gd-dots'); this.whyBtn = q('.gd-why'); this.nextBtn = q('.gd-next'); this.prevBtn = q('.gd-prev');
    this.prevBtn.onclick = () => this.go(this.i - 1);
    this.nextBtn.onclick = () => this.next();
    this.whyBtn.onclick = () => this.host.derive(this.step.derive);
    q('.gd-close').onclick = () => this.close();
    // Il fuoco non resta sui pulsanti: lo Spazio deve avviare e fermare il moto.
    el.addEventListener('click', e => e.target.closest('button')?.blur());
  }

  get step() { return this.steps[this.i]; }
  get waiting() { return !!this.step?.goal && !this.ok; }
  // Altezza (px) da lasciare libera in basso: la legge cam.padFn.
  get reserved() { return this.active ? this.el.offsetHeight + 34 : 0; }

  open(id, lesson, i = 0) {
    if (!lesson?.steps?.length) return;
    if (this.active) this.close();
    this.host.ready();   // prima di `active`: qui i parametri sono ancora quelli dell'utente e si salvano
    this.id = id; this.lesson = lesson; this.steps = lesson.steps;
    this.i = -1;
    this.active = true;
    this.host.begin();
    document.body.classList.add('guided');
    this.el.classList.remove('hidden');
    this.dots.innerHTML = '';
    this.steps.forEach((s, k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.title = s.title; b.setAttribute('aria-label', `Passo ${k + 1}: ${s.title}`);
      b.onclick = () => this.go(k);
      this.dots.appendChild(b);
    });
    this.go(Math.min(i, this.steps.length - 1));
  }

  // instant: si sta cambiando esperimento, non c'è nulla da rimettere a posto.
  close(instant = false) {
    if (!this.active) return;
    clearTimeout(this.timer);
    this.active = false;
    document.body.classList.remove('guided');
    this.el.classList.add('hidden');
    this.host.end(instant);
  }

  next() {
    if (this.i < this.steps.length - 1) this.go(this.i + 1);
    else { store.set('guide.' + this.id, this.steps.length); this.close(); }
  }

  go(i) {
    if (!this.active || i < 0 || i >= this.steps.length || i === this.i) return;
    clearTimeout(this.timer);
    this.i = i; this.ok = false; this.held = 0; this.stopped = false;
    store.set('guide.' + this.id, i);
    const s = this.step;
    this.titleEl.textContent = s.title;
    this.sync();
    const txt = this.el.querySelector('.gd-text');
    txt.classList.remove('in'); void txt.offsetWidth; txt.classList.add('in');
    this.host.enter({ ...this.lesson.base, ...s.set }, s);
    this.locked = s.goal?.only ? this.host.params() : null;
    if (s.play) this.timer = setTimeout(() => this.host.play(), PLAY_DELAY);
  }

  // Dopo ogni modifica a mano: rimette i parametri che la prova tiene fermi.
  hold(p) {
    if (!this.active || !this.locked) return;
    for (const k in this.locked) if (!this.step.goal.only.includes(k)) p[k] = this.locked[k];
  }

  sync() {
    const s = this.step;
    this.sayEl.innerHTML = paint(s.say); this.host.tex(this.sayEl);
    const last = this.i === this.steps.length - 1;
    this.askEl.classList.toggle('hidden', !s.goal);
    this.askEl.classList.toggle('ok', this.ok);
    if (s.goal) { this.askEl.innerHTML = paint(this.ok ? (typeof s.goal.ok === 'function' ? s.goal.ok(this.host.params(), this.host.sim()) : s.goal.ok) : s.goal.ask); this.host.tex(this.askEl); }
    this.whyBtn.classList.toggle('hidden', !s.derive || this.waiting);   // prima della prova svelerebbe la risposta
    this.prevBtn.disabled = this.i === 0;
    this.nextBtn.textContent = this.waiting ? 'Salta' : last ? 'Fine' : 'Avanti';
    this.nextBtn.classList.toggle('main', !this.waiting);
    [...this.dots.children].forEach((b, k) => { b.classList.toggle('on', k === this.i); b.classList.toggle('past', k < this.i); });
  }

  // Tocco sulla scena vuota: avanti, ma non se c'è una prova ancora da fare.
  // goal.tap: la prova si risponde toccando un punto della scena; se accetta il tocco, il moto parte.
  tap(wx, wy) {
    if (!this.waiting) this.next();
    else if (this.step.goal.tap?.(wx, wy, this.host.sim(), this.host.params())) this.host.play();
  }

  onKey(e) {
    if (!this.active) return false;
    if (e.key === 'Escape') this.close();
    else if (e.key === 'ArrowRight') this.next();
    else if (e.key === 'ArrowLeft') this.go(this.i - 1);
    else return false;
    e.preventDefault();
    return true;
  }

  // A ogni fotogramma. busy: c'è un dito sulla scena o su un cursore, la prova si giudica quando si lascia.
  update(dt, s, p, running, busy) {
    if (!this.active) return;
    const st = this.step;
    if (running && st.stop && !this.stopped && st.stop(s, p)) { this.stopped = true; this.host.pause(); }
    if (!this.waiting) return;
    this.held = !busy && st.goal.test(p, s) ? this.held + dt : 0;
    if (this.held > GOAL_HOLD) { this.ok = true; this.sync(); this.host.resized(); }
  }
}

// Testa della scheda Teoria: pulsante della lezione e indice dei passi; il testo completo resta sotto, richiudibile.
export function lessonIndex(id, lesson, onStart) {
  const n = lesson.steps.length, at = store.get('guide.' + id, 0);
  const resume = at > 0 && at < n;
  const box = document.createElement('div');
  box.className = 'lesson-index';
  const go = document.createElement('button');
  go.type = 'button'; go.className = 'lesson-go';
  go.innerHTML = `${icons.play}<span>${resume ? `Riprendi dal passo ${at + 1}` : at >= n ? 'Rivedi la lezione' : 'Inizia la lezione'}</span>`;
  go.onclick = () => onStart(resume ? at : 0);
  const ol = document.createElement('ol');
  lesson.steps.forEach((s, k) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.textContent = s.title;
    b.className = k < at ? 'past' : '';
    if (s.goal) b.insertAdjacentHTML('beforeend', '<em>prova tu</em>');
    b.onclick = () => onStart(k);
    li.appendChild(b); ol.appendChild(li);
  });
  box.append(go, ol);
  return box;
}
