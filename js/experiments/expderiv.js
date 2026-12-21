// Modulo «Derivate di eˣ, ln x, sin x» (Matematica, tappa dopo «Derivata e teoremi»): situazioni, casi notevoli e lezione sulle scene di explog.js.
import { module } from './explog.js';

const E = Math.E;

export default module({
  id: 'expderiv',
  title: 'Derivate di eˣ, ln x e sin x',
  subtitle: 'Una lezione: la funzione uguale alla propria derivata, la sua inversa e il moto sul cerchio',
  start: { mode: 'tan', lb: E, slope: true, vel: true },
  scenes: [
    { value: 'grow', label: 'Pendenza di aˣ' }, { value: 'inv', label: 'eˣ e ln x' },
    { value: 'sq', label: 'Limite di sin t / t' }, { value: 'circle', label: 'Derivate di seno e coseno' },
  ],
  presets: [
    { label: 'Base 2: pendenza minore dell’altezza', values: { scene: 'grow', a: 2, x0: 0.5 } },
    { label: 'Base e: pendenza uguale all’altezza', values: { scene: 'grow', a: E, x0: 0.5 } },
    { label: 'Base 0,5: pendenza negativa', values: { scene: 'grow', a: 0.5, x0: -1 } },
    { label: 'Tangenti in (0, 1) e (1, 0)', values: { scene: 'inv', x0: 0 } },
    { label: 'Pendenze reciproche: 2 e 1/2', values: { scene: 'inv', x0: 0.7 } },
    { label: 'Arco grande: sin t e tan t lontani', values: { scene: 'sq', tau: 0.9 } },
    { label: 'Arco piccolo: quasi coincidono', values: { scene: 'sq', tau: 0.15 } },
    { label: 'Velocità: la derivata prima', values: { scene: 'circle', t: Math.PI / 6, acc: false } },
    { label: 'Accelerazione: la derivata seconda', values: { scene: 'circle', t: Math.PI / 6, acc: true } },
  ],
  xMax: 1.65,

  lesson: {
    base: {},
    steps: [
      { title: 'Altezza e pendenza', set: { a: 2, x0: 0 },
        say: 'Ora che sappiamo derivare, torniamo all’esponenziale. Confrontiamo l’$[vel \\text{altezza}]$ con la $[acc \\text{pendenza}]$, cioè quanto sale la tangente spostandosi di 1.',
        goal: { ask: 'Prova tu: porta il punto a $x_0 \\ge 1$ e guarda il rapporto.', only: ['x0'], test: p => p.x0 >= 0.95,
          ok: 'Cambiano tutte e due, ma il rapporto resta 0,69: la derivata di $2^x$ è proporzionale a $2^x$.' } },
      { title: 'La base perfetta', set: { a: 2, x0: 0.5 }, sym: 'a',
        say: 'Con $a = 2$ la pendenza è un po’ più piccola dell’altezza, con $a = 4$ è più grande.',
        goal: { ask: 'Prova tu: trova la base $a$ per cui sono uguali.', only: ['a'], test: p => Math.abs(p.a - E) < 0.08,
          ok: 'È il numero $e \\approx 2{,}718$. Come $\\sqrt{2}$, è un punto della retta che nessuna frazione raggiunge.' } },
      { title: 'La funzione uguale alla propria derivata', set: { a: E, x0: 0.5 }, derive: 'exp',
        say: 'In ogni punto di $[vel e^x]$ la derivata è uguale all’altezza. Per questo la tangente tocca l’asse sempre un passo più indietro. Trascina il punto e controlla.' },
      { title: 'La derivata del logaritmo', set: { scene: 'inv', x0: 0.7, slope: true }, derive: 'dln',
        say: '$[acc \\ln x]$ è $[vel e^x]$ riflessa, e anche le tangenti si riflettono: se una ha pendenza 2, l’altra ha pendenza $\\frac{1}{2}$. Quindi la derivata di $\\ln x$ è $\\frac{1}{x}$. Trascina il punto: il prodotto resta 1.' },
      { title: 'Un arco piccolissimo', set: { scene: 'sq', tau: 0.9 }, derive: 'sinx',
        say: 'Passiamo al seno. Per sapere quanto è ripido all’inizio confrontiamo tre lunghezze: $[normal \\sin t] < [acc t] < [applied \\tan t]$.',
        goal: { ask: 'Prova tu: riduci $[acc t]$ sotto 0,2 e guarda il rapporto.', only: ['tau'], test: p => p.tau <= 0.205,
          ok: 'Il rapporto $\\frac{\\sin t}{t}$ tende a 1: in zero il seno ha pendenza 1. Vale solo in radianti.' } },
      { title: 'La velocità sul cerchio', set: { scene: 'circle', t: 0.5, vel: true }, derive: 'dsin',
        say: 'Se il punto percorre un arco $[acc t]$ nel tempo $[acc t]$, la sua velocità $[acc P\']$ vale 1 ed è perpendicolare al raggio. Le sue componenti sono $-\\sin t$ e $\\cos t$: ecco le derivate di coseno e seno.' },
      { title: 'L’accelerazione punta al centro', set: { scene: 'circle', t: 0.5, vel: true, acc: true },
        say: 'Derivando ancora si gira di un altro quarto: $[weight P\'\']$ è il raggio cambiato di segno. Quindi la derivata seconda di $\\sin t$ è $-\\sin t$. È la legge della molla e del pendolo.' },
      { title: 'Due leggi, due famiglie', set: { a: E, x0: 0.5 },
        say: 'Chi cresce in proporzione a sé stesso è un esponenziale: $y\' = y$. Chi è richiamato verso il centro oscilla: $y\'\' = -y$. Sono già due equazioni differenziali, e le ritroveremo dopo gli integrali, la prossima tappa.' },
    ],
  },

  theory: `
<h2>Derivate di eˣ, ln x e sin x</h2>
<p>Esponenziale, seno e coseno sono definiti da come <b>cambiano</b>: il primo cresce in proporzione a sé stesso, gli altri due descrivono un punto che gira.</p>

<h3>Esponenziale e logaritmo</h3>
$$(e^x)' = e^x \\qquad (a^x)' = a^x \\ln a \\qquad (\\ln x)' = \\frac{1}{x}$$
<p>$\\ln$ è il logaritmo in base $e$, dove $e \\approx 2{,}71828$ è l'unica base per cui la derivata è uguale alla funzione. È anche il limite di $\\left(1 + \\frac{1}{n}\\right)^n$, già visto nelle successioni. Ogni esponenziale si scrive in base $e$: $a^x = e^{x \\ln a}$.</p>

<h3>Seno e coseno</h3>
$$\\lim_{t \\to 0} \\frac{\\sin t}{t} = 1 \\qquad (\\sin t)' = \\cos t \\qquad (\\cos t)' = -\\sin t$$
<div class="box"><b>Attenzione:</b> queste formule valgono solo in radianti. In gradi comparirebbe ovunque il fattore $\\pi/180$.</div>

<h3>Verso le equazioni differenziali</h3>
<ul>
  <li>$y' = k\\,y$ ha per soluzioni $y = C e^{kx}$: popolazioni, decadimenti, scarica del condensatore.</li>
  <li>$y'' = -\\omega^2 y$ ha per soluzioni $y = A \\cos \\omega t + B \\sin \\omega t$: molla, pendolo per piccoli angoli.</li>
</ul>

<h3>Esercizi</h3>
<details><summary>1. Calcola $\\displaystyle\\lim_{t \\to 0} \\frac{\\sin 3t}{t}$.</summary><p>$\\frac{\\sin 3t}{t} = 3 \\cdot \\frac{\\sin 3t}{3t} \\to 3$.</p></details>
<details><summary>2. Deriva $f(x) = x\\,e^x$.</summary><p>$f'(x) = e^x + x\\,e^x = (1 + x)\\,e^x$: il minimo è in $x = -1$.</p></details>
<details><summary>3. Scrivi la tangente a $\\ln x$ in $x = 1$.</summary><p>Passa per $(1, 0)$ con pendenza 1: $y = x - 1$.</p></details>
<details><summary>4. Deriva $\\sin^2 t + \\cos^2 t$.</summary><p>$2 \\sin t \\cos t - 2 \\cos t \\sin t = 0$: infatti la somma è sempre 1.</p></details>
`,
});
