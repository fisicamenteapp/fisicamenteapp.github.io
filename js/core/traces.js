// Prove precedenti in trasparenza. Un esperimento dichiara `traces: ['v0', 'theta', …]`, i parametri che definiscono una prova:
// qualunque gesto li cambi (formula, freccia, cursore), i valori di prima restano da disegnare in ui.past (al massimo tre).
const MAX = 3;

export class Traces {
  // host: { exp(), params(), off(): bool (lezione o dimostrazione), changed() }
  constructor(host) {
    this.host = host; this.list = []; this.before = null;
    const fingers = new Set();   // per identificativo: un tocco girato al simbolo vicino non conta due volte
    addEventListener('pointerdown', e => { if (!fingers.size) this.begin(); fingers.add(e.pointerId); }, true);
    // Dopo il gesto: prima agiscono i clic (la scelta di un caso cancella tutto), poi si guarda che cosa è cambiato.
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (fingers.delete(e.pointerId) && !fingers.size) setTimeout(() => this.finish()); }, true);
  }
  get keys() { return this.host.off() ? null : this.host.exp()?.traces; }
  same(a, b) { return this.keys.every(k => a[k] === b[k]); }
  begin() { const p = this.host.params(); this.before = this.keys ? Object.fromEntries(this.keys.map(k => [k, p[k]])) : null; }
  finish() {
    const b = this.before; this.before = null;
    if (!b || !this.keys || this.same(b, this.host.params())) return;
    this.list = this.list.filter(q => !this.same(q, b));
    this.list.push(b);
    if (this.list.length > MAX) this.list.shift();
    this.host.changed();
  }
  clear() { this.list = []; this.before = null; }
  // Da disegnare adesso: le prove finite e, durante un gesto, quella di partenza. key: la grandezza che poi è cambiata.
  past() {
    if (!this.keys) return [];
    const p = this.host.params(), all = [...this.list];
    if (this.before && !this.same(this.before, p)) all.push(this.before);
    return all.map((q, i) => ({ p: q, key: this.keys.find(k => q[k] !== (all[i + 1] ?? p)[k]) }));
  }
}
