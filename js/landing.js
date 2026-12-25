// Home: indice a scaffali con ricerca immediata, ripresa dell'ultimo argomento, percorso di matematica e tema condiviso con l'app.
// La scena del cubo sta in landing-cubo.js e si carica a parte: se manca il 3D, tutto il resto funziona lo stesso.
// Le miniature sono fotogrammi delle scene vere dell'app. Dati e miniature si rigenerano con tools/genera-home.py quando cambia il registro degli esperimenti.
import './core/pwa.js';
import { AREE, PERCORSO, FORMULE } from './landing-dati.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const url = id => `app.html?exp=${encodeURIComponent(id)}`;
const read = k => { try { return JSON.parse(localStorage.getItem('fs.' + k)); } catch { return null; } };
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Titoli con simboli: in Computer Modern corsivo come nell'app.
const nice = t => t.replace('z = f(x, y)', '<i>z</i> = <i>f</i>(<i>x</i>, <i>y</i>)').replace('eˣ, ln x e sin x', '<i>eˣ</i>, ln <i>x</i> e sin <i>x</i>');

/* ---------- Scaffali ---------- */
// Parole che si cercano e che nei titoli non ci sono.
const ALIAS = { board: 'disegno appunti penna', builder: 'sandbox', incline: 'attrito forze blocco rampa', projectile: 'proiettile gittata caduta lancio', uniform: 'mru mrua velocita accelerazione cinematica', circular: 'centripeta giostra', relative: 'galilei barca treno', spring: 'hooke elastica armonico', pendulum: 'oscillazione periodo', orbits: 'pianeti satelliti gravita', gfield: 'gravita spazio', cannon: 'fuga satellite gravita', threebody: 'gravita caos',
  archimedes: 'galleggia acqua densita', stevin: 'pressione acqua', bernoulli: 'venturi portata tubo', gas: 'temperatura pressione volume isoterma adiabatica', cycles: 'entropia motore frigorifero rendimento', charges: 'coulomb elettrico', potential: 'tensione volt condensatore', bfield: 'magnete calamita solenoide ampere', lorentz: 'magnetico ciclotrone', emwave: 'luce maxwell', circuits: 'ohm resistenza kirchhoff corrente', refraction: 'snell luce prisma', lenses: 'immagine occhiali', mirrors: 'immagine', slit1: 'diffrazione luce onde', slit2: 'young interferenza luce onde', sources: 'doppler suono onde', string: 'stazionarie suono', collision1d: 'quantita di moto', collision2d: 'biliardo quantita di moto', pulleys: 'atwood', lever: 'equilibrio torcente', stars: 'sole supernova buco nero', trig: 'seno coseno trigonometria', explog: 'esponenziale logaritmo', odemeth: 'ode', odes: 'differenziali ode', odes2: 'differenziali ode', functions: 'parabola retta grafico', surfaces: 'gradiente due variabili' };
const items = AREE.flatMap(a => a.items.map(e => ({ ...e, area: a, key: norm(` ${e.title} ${a.title} ${e.sub} ${ALIAS[e.id] ?? ''} ${a.subject}`).replace(/[^a-z0-9 ]+/g, ' ') })));
const pic = id => `icons/argomenti/${id}-${root.dataset.theme}.webp`;
$('shelves').innerHTML = AREE.map((a, k) => `<section class="row"><h3>${a.title}</h3>${a.id === 'analisi1' ? '<a class="go" href="#percorso">In che ordine studiarli</a>' : ''}<ul>${a.items.map(e =>
  `<li><a href="${url(e.id)}"><span class="pic" data-t="${e.title}"><img data-id="${e.id}" src="${pic(e.id)}" width="520" height="390" alt=""${k < 3 ? '' : ' loading="lazy"'} decoding="async"></span><span class="t">${nice(e.title)}</span></a></li>`).join('')}</ul></section>`).join('');
// Miniatura che non si apre: si prova quella dell'altro tema, poi resta il titolo sul foglio quadrettato.
$('shelves').addEventListener('error', e => {
  const im = e.target; if (!im.dataset?.id) return;
  if (im.dataset.tried) im.parentNode.classList.add('miss');
  else { im.dataset.tried = '1'; im.src = `icons/argomenti/${im.dataset.id}-${root.dataset.theme === 'dark' ? 'light' : 'dark'}.webp`; }
}, true);
const rows = [...document.querySelectorAll('.row')], tiles = [...document.querySelectorAll('.row li')];

/* ---------- Ricerca ---------- */
let best = null;
function search() {
  const raw = $('q').value.trim(), q = norm(raw);
  const words = q.split(/[^a-z0-9]+/).filter(Boolean).map(w => (w.length > 4 ? w.replace(/[aeio]$/, '') : w));   // «derivate» trova «derivata»
  const hit = items.map(e => words.every(w => e.key.includes(' ' + w))), n = hit.filter(Boolean).length;
  const rank = e => { const t = norm(e.title); return t.startsWith(q) ? 0 : words.every(w => (' ' + t).includes(' ' + w)) ? 1 : 2; };
  tiles.forEach((t, i) => { t.hidden = !hit[i]; t.classList.remove('best'); });
  rows.forEach(r => { r.hidden = !r.querySelector('li:not([hidden])'); });
  best = raw && n ? items.map((e, i) => i).filter(i => hit[i]).sort((a, b) => rank(items[a]) - rank(items[b]) || a - b)[0] : null;
  if (best != null) tiles[best].classList.add('best');   // quello che si apre con Invio
  $('percorso').hidden = !!raw; $('none').hidden = n > 0;
  if (!n) $('none').textContent = `Nessun argomento per «${raw}». Con una parola sola è più facile: «onde», «gravità», «derivata».`;
  $('count').textContent = raw ? `${n} ${n === 1 ? 'argomento' : 'argomenti'}` : '';
}
$('q').addEventListener('input', () => { search(); if ($('indice').getBoundingClientRect().top < 0) $('indice').scrollIntoView({ behavior: 'instant' }); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && best != null) location.href = url(items[best].id); if (e.key === 'Escape') { $('q').value = ''; search(); } });

/* ---------- Ripresa e percorso ---------- */
function resume() {
  const last = read('lastExp'), e = items.find(k => k.id === last); $('resume').hidden = !e;
  if (e) { $('resume').href = url(e.id); $('resumeTitle').innerHTML = nice(e.title); $('resumePic').src = pic(e.id); }
  $('pathList').innerHTML = PERCORSO.map(s => `<li><a href="${url(s.id)}"${s.id === last ? ' aria-current="step"' : ''}><b>${s.name}</b><span>${s.line}</span></a></li>`).join('');
}

/* ---------- Tema: lo stesso dell'app ---------- */
let cubo = null;
function theme(t, save) {
  root.dataset.theme = t; if (save) try { localStorage.setItem('fs.theme', JSON.stringify(t)); } catch { /* navigazione privata */ }
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0b0b0d' : '#f6f3ea';
  $('theme').setAttribute('aria-label', t === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  for (const im of document.querySelectorAll('.row img')) if (!im.src.endsWith(pic(im.dataset.id))) { delete im.dataset.tried; im.parentNode.classList.remove('miss'); im.src = pic(im.dataset.id); }
  if (!$('resume').hidden) resume();
  cubo?.retheme();
}
$('theme').addEventListener('click', () => theme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
const sync = () => { const t = read('theme'); if ((t === 'light' || t === 'dark') && t !== root.dataset.theme) theme(t); resume(); };
addEventListener('storage', sync); addEventListener('pageshow', e => { if (e.persisted) sync(); });

theme(root.dataset.theme); resume();
if ($('q').value) search();   // tornando indietro il browser rimette la parola cercata
const seen = () => { try { localStorage.setItem('fs.homeSeen', 'true'); } catch { /* navigazione privata */ } };
addEventListener('click', e => { if (e.target.closest?.('a[href^="app.html"]')) seen(); });
new IntersectionObserver(([e]) => { const at = e.isIntersecting || e.boundingClientRect.top < 0; $('head').classList.toggle('solid', at); if (at) seen(); }, { rootMargin: '-64px 0px 0px' }).observe($('indice'));

/* ---------- Scena del cubo ---------- */
$('f1').innerHTML = FORMULE.piano; $('f2').innerHTML = FORMULE.molla; $('f3').innerHTML = FORMULE.acqua;
for (const b of document.querySelectorAll('.beat')) b.style.setProperty('--at', b.dataset.at);
const jump = () => { const t = location.hash.length > 1 && document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView({ behavior: 'instant' }); return !!t; };
let asked = false;
function loadCube() {   // Three.js si scarica solo quando la storia si vede
  if (asked) return; asked = true; const y0 = scrollY;
  import('./landing-cubo.js').then(m => {
    cubo = m; if (Math.abs(scrollY - y0) < 2) jump();   // l'altezza della scena è cambiata; se nel frattempo si è già scorso, non si tocca nulla
  }).catch(err => { console.warn('Scena 3D non disponibile:', err); document.body.classList.add('still'); $('stage').style.backgroundImage = `url(icons/cubo/0-${innerWidth < innerHeight ? 'alto' : 'largo'}-${root.dataset.theme}.webp)`; });
}
if (root.dataset.home !== 'breve') loadCube();
// Chi torna apre e chiude la storia dalla testata: «Il cubo» (#cubo) e «Argomenti». Alla prima visita la pagina non cambia mai altezza.
addEventListener('hashchange', () => {
  if (!('back' in root.dataset)) return;
  const open = location.hash === '#cubo'; if (open === (root.dataset.home !== 'breve')) return;
  if (open) { delete root.dataset.home; scrollTo({ top: 0, behavior: 'instant' }); loadCube(); } else { root.dataset.home = 'breve'; if (!jump()) scrollTo({ top: 0, behavior: 'instant' }); }
});
