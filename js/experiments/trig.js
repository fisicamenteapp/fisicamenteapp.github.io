// Modulo «Goniometria» (Matematica, dopo Esponenziali e logaritmi): scene del cerchio di explog.js, nessuna derivata.
import { module } from './explog.js';

const PI = Math.PI;

export default { ...module({
  id: 'trig',
  title: 'Goniometria',
  subtitle: 'La retta avvolta sul cerchio: radianti, seno, coseno e periodicità',
  start: { scene: 'arc' },
  xMax: 2.5,
  scenes: [{ value: 'arc', label: 'Archi e radianti' }, { value: 'circle', label: 'Seno e coseno' }],
  presets: [
    { label: 'Un radiante: arco lungo come il raggio', values: { scene: 'arc', t: 1 } },
    { label: 'Angolo retto: un quarto di giro', values: { scene: 'arc', t: PI / 2 } },
    { label: 'Mezzo giro', values: { scene: 'arc', t: PI } },
    { label: 'Un giro completo', values: { scene: 'arc', t: 2 * PI } },
    { label: '30°: il seno vale un mezzo', values: { scene: 'circle', t: PI / 6 } },
    { label: '45°: seno e coseno uguali', values: { scene: 'circle', t: PI / 4 } },
    { label: '60°: il coseno vale un mezzo', values: { scene: 'circle', t: PI / 3 } },
    { label: '90°: coseno zero', values: { scene: 'circle', t: PI / 2 } },
    { label: '150°: stesso seno di 30°', values: { scene: 'circle', t: 5 * PI / 6 } },
    { label: '210°: tutti e due negativi', values: { scene: 'circle', t: 7 * PI / 6 } },
    { label: 'Oltre un giro: si ripete', values: { scene: 'circle', t: 2.5 * PI } },
  ],

  lesson: {
    base: { scene: 'circle' },
    steps: [
      { title: 'Avvolgere la retta', set: { scene: 'arc', t: 1, coord: false },
        say: 'Prendiamo la retta dei numeri e arrotoliamola su un cerchio di raggio 1. Il numero $[acc t]$ è la lunghezza dell’arco percorso, ed è anche l’angolo in radianti.',
        goal: { ask: 'Prova tu: porta il punto a mezzo giro.', only: ['t'], test: p => Math.abs(p.t - PI) < 0.3,
          ok: 'Mezzo giro è lungo $\\pi$. Il radiante non è una convenzione: è una lunghezza.' } },
      { title: 'Seno e coseno', set: { scene: 'circle', t: PI / 6 },
        say: 'Dove si trova il punto dopo un arco $[acc t]$? La sua ascissa è $[vel \\cos t]$, la sua ordinata $[normal \\sin t]$. A destra le stesse due lunghezze, disegnate in funzione di $[acc t]$.',
        goal: { ask: 'Prova tu: porta $[normal \\sin t]$ al suo valore più grande.', only: ['t'], test: p => Math.sin(p.t) > 0.95,
          ok: 'Un quarto di giro, 90°: $\\sin \\frac{\\pi}{2} = 1$, mentre il coseno è zero. Per Pitagora $\\cos^2 t + \\sin^2 t = 1$ sempre.' } },
      { title: 'Due punti, stessa altezza', set: { scene: 'circle', t: PI / 6 },
        say: 'Dopo un arco $\\frac{\\pi}{6}$, cioè 30°, il seno vale 0,5.',
        goal: { ask: 'Prova tu: trova l’altro punto del cerchio con lo stesso seno.', only: ['t'], test: p => Math.abs(p.t % (2 * PI) - 5 * PI / 6) < 0.3,
          ok: 'È $\\frac{5\\pi}{6}$, il simmetrico rispetto all’asse verticale. Per questo $\\sin t = 0{,}5$ ha due soluzioni a ogni giro.' } },
      { title: 'Ricominciare', set: { scene: 'circle', t: 5 },
        say: 'La retta è infinita, il cerchio no.',
        goal: { ask: 'Prova tu: supera il giro completo.', only: ['t'], test: p => p.t > 2 * PI + 0.1,
          ok: 'Dopo $2\\pi$ si ripassa dagli stessi punti: seno e coseno sono periodici.' } },
      { title: 'Girare invece di crescere', set: { t: 2.5 * PI },
        say: 'L’esponenziale trasforma passi uguali in moltiplicazioni uguali, il cerchio in rotazioni uguali. Con queste funzioni si descrive tutto ciò che cresce e tutto ciò che si ripete. Prossima tappa: le successioni.' },
    ],
  },

  theory: `
<h2>Goniometria</h2>
<h3>Seno e coseno</h3>
<p>Il punto che percorre un arco lungo $t$ sul cerchio di raggio 1, partendo da $(1, 0)$ in senso antiorario, ha coordinate $(\\cos t, \\sin t)$. L'arco $t$ è l'angolo in <b>radianti</b>: un giro è $2\\pi$, cioè 360°.</p>
$$\\cos^2 t + \\sin^2 t = 1 \\qquad \\tan t = \\frac{\\sin t}{\\cos t}$$
<table>
<tr><th>$t$</th><th>gradi</th><th>$\\cos t$</th><th>$\\sin t$</th></tr>
<tr><td>$0$</td><td>0°</td><td>$1$</td><td>$0$</td></tr>
<tr><td>$\\pi/6$</td><td>30°</td><td>$\\sqrt{3}/2$</td><td>$1/2$</td></tr>
<tr><td>$\\pi/4$</td><td>45°</td><td>$\\sqrt{2}/2$</td><td>$\\sqrt{2}/2$</td></tr>
<tr><td>$\\pi/3$</td><td>60°</td><td>$1/2$</td><td>$\\sqrt{3}/2$</td></tr>
<tr><td>$\\pi/2$</td><td>90°</td><td>$0$</td><td>$1$</td></tr>
</table>

<h3>Esercizi</h3>
<details><summary>1. Quanti radianti sono 135°?</summary><p>$135 \\cdot \\pi / 180 = 3\\pi/4$.</p></details>
<details><summary>2. Risolvi $\\sin t = 1/2$ per $0 \\le t &lt; 2\\pi$.</summary><p>$t = \\pi/6$ e $t = 5\\pi/6$: due punti del cerchio con la stessa altezza.</p></details>
<details><summary>3. Se $\\cos t = 3/5$ nel quarto quadrante, quanto vale $\\sin t$?</summary><p>$\\sin^2 t = 1 - 9/25 = 16/25$, e nel quarto quadrante il seno è negativo: $-4/5$.</p></details>
<details><summary>4. Quanto è lungo un arco di 60° su un cerchio di raggio 3 m?</summary><p>$r\\,t = 3 \\cdot \\pi/3 = \\pi \\approx 3{,}14$ m.</p></details>
`,
}), derivation: undefined };
