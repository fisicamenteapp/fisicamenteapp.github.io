// Corsa oltre il massimo di un cursore, spenta di norma. La accende il parametro con
//   over: { on: () => bool, pull: (q, done) => …, hold: () => bool (facoltativo: il valore è già oltre il massimo) }
// Arrivati al massimo e continuando a tirare, il pallino segue sempre meno (elastico) e pull riceve lo sforzo q da 0 a 1; al rilascio
// riceve 0 e il pallino torna indietro. Allo scatto l'esperimento chiama done(): per il resto del gesto il valore non cambia più, così il dito che si rilassa non lo annulla. Senza `over` nulla cambia. Lo usano ui.js (pannello, popover) e keyparams.js (riquadro rapido).
const SLACK = 10, STRETCH = 26;   // px liberi oltre il bordo; allungamento massimo visibile

export function overPull(def, zone) {
  const o = def?.over;
  if (!o) return null;
  let fired = false, pulling = false;
  return {
    // x: puntatore; end: px dove finisce la corsa. true = non toccare il valore.
    move(x, end, atMax) {
      const d = (fired || atMax) && o.on() ? x - end - SLACK : 0;
      if (d <= 0) {
        if (pulling) { pulling = false; o.pull(0); zone.style.setProperty('--pull', '0px'); }
        return fired || (!!o.hold?.() && x > end - 12);   // valore oltre il massimo: toccare il pallino in fondo non lo riporta giù
      }
      if (!pulling) { pulling = true; zone.classList.remove('over-back'); }
      // Vicino al bordo dello schermo lo spazio è poco: la corsa richiesta si adatta.
      const need = Math.min(130, Math.max(20, (innerWidth - end - SLACK) * 0.7));
      zone.style.setProperty('--pull', (STRETCH * (1 - Math.exp(-1.6 * d / need))).toFixed(1) + 'px');
      o.pull(Math.min(1, d / need), () => { fired = true; });
      return true;
    },
    end(over = true) {
      if (pulling) { pulling = false; o.pull(0); zone.classList.add('over-back'); zone.style.setProperty('--pull', '0px'); }
      if (over) fired = false;
    },
  };
}
