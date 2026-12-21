// Modulo «Specchi sferici»: stesse scene, regole di disegno e formule di lenses.js, con la sola situazione dello specchio.
import base from './lenses.js';
import { CT } from '../core/annot.js';

const MIR = { scene: 'mirror', forScene: 'mirror', mk: 'concave', R: 20, so: 30, h: 5 };
const pr = (label, values) => ({ label, values: { ...MIR, ...values } });
const p = CT('acc', 'p'), q = CT('vel', 'q'), al = '\\alpha', be = '\\beta', ga = '\\gamma';

export default {
  ...base,
  id: 'mirrors',
  title: 'Specchi sferici',
  subtitle: 'Specchio concavo e convesso: fuoco, immagini e ingrandimento',
  params: base.params.map(d => (d.key === 'scene' ? { key: 'scene', hidden: true, value: 'mirror' } : d.key in MIR ? { ...d, value: MIR[d.key] } : d)),

  presets: [
    pr('Oggetto oltre il centro C', { so: 30 }),
    pr('Oggetto nel centro C', { so: 20 }),
    pr('Oggetto tra C e il fuoco', { so: 14 }),
    pr('Oggetto nel fuoco', { so: 10 }),
    pr('Dentro il fuoco: specchio per truccarsi', { so: 5, h: 2 }),
    pr('Specchio convesso', { mk: 'convex', so: 20 }),
  ],

  derivation: () => [
    { id: 'half', title: 'Il fuoco sta a metà raggio', result: 'f=\\dfrac{R}{2}', steps: [
      { tex: `\\text{angolo }CPF=i`, note: 'Un raggio parallelo all’asse colpisce lo specchio in P: la normale è CP e il riflesso forma lo stesso angolo i' },
      { tex: `\\text{angolo }PCF=i`, note: 'CP taglia due parallele, l’asse e il raggio: è un angolo alterno interno' },
      { tex: 'CF=FP', note: 'Il triangolo CFP ha due angoli uguali, quindi è isoscele' },
      { tex: 'FP\\approx FV', note: 'Vicino all’asse P quasi coincide con il vertice V' },
      { tex: 'CF=FV=\\frac{R}{2}', note: 'F è il punto medio tra C e V' },
      { box: 'f=\\frac{R}{2}', note: 'Vale per raggi vicini all’asse' },
    ] },
    { id: 'conjm', title: 'Punti coniugati dello specchio', result: '\\dfrac{1}{p}+\\dfrac{1}{q}=\\dfrac{2}{R}', steps: [
      { tex: `${be}=${al}+i\\qquad ${ga}=${be}+i`, note: 'α, β, γ sono gli angoli con l’asse del raggio che arriva, della normale e del raggio riflesso' },
      { tex: `${al}+${ga}=2${be}`, note: 'Eliminiamo l’angolo di incidenza i' },
      { tex: `\\frac{d}{${p}}+\\frac{d}{${q}}=\\frac{2d}{R}`, note: 'Per angoli piccoli ogni angolo è circa la distanza d dall’asse divisa per la distanza dal vertice' },
      { tex: `\\frac{1}{${p}}+\\frac{1}{${q}}=\\frac{2}{R}`, note: 'Dividiamo per d: l’immagine non dipende dal raggio scelto' },
      { box: `\\frac{1}{${p}}+\\frac{1}{${q}}=\\frac{2}{R}`, note: 'È l’equazione delle lenti con f = R/2' },
    ] },
  ],

  theory: `
<h2>Specchi sferici</h2>
<p>Uno specchio sferico <b>concavo</b> raccoglie i raggi paralleli nel fuoco, a metà tra il centro $C$ e il vertice. Uno <b>convesso</b> li apre, come se venissero da un fuoco dietro lo specchio.</p>
$$f = \\frac{R}{2} \\qquad \\frac{1}{p} + \\frac{1}{q} = \\frac{1}{f} \\qquad G = -\\frac{q}{p}$$
<p>$f$ è positiva per lo specchio concavo, negativa per quello convesso. L'immagine reale ($q &gt; 0$) sta <b>davanti</b> allo specchio, dalla parte dell'oggetto; quella virtuale ($q &lt; 0$) dietro.</p>

<h3>Dove sta l'oggetto (specchio concavo)</h3>
<table>
<tr><th>Oggetto</th><th>Immagine</th></tr>
<tr><td>$p &gt; R$</td><td>reale, capovolta, rimpicciolita</td></tr>
<tr><td>$p = R$</td><td>reale, capovolta, grande uguale</td></tr>
<tr><td>$f &lt; p &lt; R$</td><td>reale, capovolta, ingrandita</td></tr>
<tr><td>$p = f$</td><td>all'infinito</td></tr>
<tr><td>$p &lt; f$</td><td>virtuale, diritta, ingrandita</td></tr>
</table>
<p>Lo specchio convesso dà sempre un'immagine virtuale, diritta e rimpicciolita: per questo si usa negli incroci e sulle auto.</p>

<h3>Esercizi</h3>
<details><summary>1. Uno specchio concavo ha $R = 20$ cm e l'oggetto è a 5 cm. Che immagine si vede?</summary>
<p>$f = 10$ cm, $1/q = 1/10 - 1/5 = -1/10$, $q = -10$ cm. $G = 2$: virtuale, diritta, doppia.</p></details>
<details><summary>2. Uno specchio convesso ha $|R| = 20$ cm e l'oggetto è a 20 cm.</summary>
<p>$f = -10$ cm, $1/q = -1/10 - 1/20 = -3/20$, $q \\approx -6{,}7$ cm. $G \\approx 0{,}33$: virtuale, diritta, un terzo dell'oggetto.</p></details>
<details><summary>3. A che distanza da uno specchio concavo con $f = 15$ cm bisogna mettersi per vedersi ingranditi 3 volte e diritti?</summary>
<p>$G = 3$ dà $q = -3p$. $1/p - 1/(3p) = 2/(3p) = 1/15$, quindi $p = 10$ cm.</p></details>
`,
};
