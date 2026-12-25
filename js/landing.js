// Home: la teca con le scene dell'app (quella al centro si muove), la ricerca, gli scaffali con tutti gli argomenti, il percorso di matematica.
// La scena dal vivo sta in landing-teca.js e si carica a parte: se manca il 3D restano le figure ferme e tutto il resto funziona lo stesso.
// Le miniature sono fotogrammi delle scene vere dell'app. Dati e miniature si rigenerano con tools/genera-home.py quando cambia il registro degli esperimenti.
import './core/pwa.js';
import { AREE as TUTTE, PERCORSO } from './landing-dati.js';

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
const AREE = [...TUTTE.filter(a => a.id !== 'lab'), ...TUTTE.filter(a => a.id === 'lab')];   // lavagna e costruttore in fondo: si comincia dalla fisica
const items = AREE.flatMap(a => a.items.map(e => ({ ...e, area: a, key: norm(` ${e.title} ${a.title} ${e.sub} ${ALIAS[e.id] ?? ''} ${a.subject}`).replace(/[^a-z0-9 ]+/g, ' ') })));
const pic = id => `icons/argomenti/${id}-${root.dataset.theme}.webp`;
$('shelves').innerHTML = AREE.map((a, k) => `<section class="row"><h3>${a.title}</h3>${a.id === 'analisi1' ? '<a class="go" href="#percorso">In che ordine studiarli</a>' : ''}<ul>${a.items.map(e =>
  `<li><a href="${url(e.id)}"><span class="pic" data-t="${e.title}"><img data-id="${e.id}" src="${pic(e.id)}" width="520" height="390" alt=""${k < 2 ? '' : ' loading="lazy"'} decoding="async"></span><span class="t">${nice(e.title)}</span></a></li>`).join('')}</ul></section>`).join('');
// Miniatura che non si apre: si prova quella dell'altro tema, poi resta il titolo sul foglio quadrettato.
document.addEventListener('error', e => {
  const im = e.target; if (im.tagName !== 'IMG' || !im.dataset.id) return;
  if (im.dataset.tried) im.parentNode.classList.add('miss');
  else { im.dataset.tried = '1'; im.src = `icons/argomenti/${im.dataset.id}-${root.dataset.theme === 'dark' ? 'light' : 'dark'}.webp`; }
}, true);
// La teca: gli stessi oggetti in fila; le immagini si scaricano solo vicino a quello scelto.
const shelf = $('shelf'), calm = matchMedia('(prefers-reduced-motion: reduce)');
shelf.innerHTML = items.map((e, i) => `<li class="item" data-i="${i}"><a href="${url(e.id)}" aria-label="${e.title}"><span class="fig" data-t="${e.title}"><img data-id="${e.id}" width="520" height="390" alt="" draggable="false" decoding="async"></span><span class="tag">${nice(e.title)}</span></a></li>`).join('');
const SHORT = { meccanica: 'Meccanica', sistemi: 'Urti', oscillazioni: 'Onde', gravitazione: 'Gravità', termo: 'Calore', em: 'Elettricità', ottica: 'Ottica' };   // così i dodici capitoli stanno in una riga
$('chapters').innerHTML = AREE.map(a => `<button type="button" data-a="${a.id}">${SHORT[a.id] ?? a.title}</button>`).join('');
const li = [...shelf.children], tabs = [...$('chapters').children];
const near = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const im = e.target.querySelector('img'); if (!im.src) im.src = pic(im.dataset.id); near.unobserve(e.target); } }, { root: shelf, rootMargin: '0px 40% 0px 40%' });
li.forEach(l => near.observe(l));
const rows = [...document.querySelectorAll('.row')], tiles = [...document.querySelectorAll('.row li')];

/* ---------- Oggetto scelto ---------- */
let cur = -1, shown = items.map((_, i) => i), hoverT = 0, FORMULE = null;
import('./landing-formule.js').then(m => { FORMULE = m.FORMULE; if (cur >= 0) $('formula').innerHTML = FORMULE[items[cur].id]; });
function choose(i) {
  if (i === cur || i < 0) return;
  li[cur]?.classList.remove('on'); cur = i; li[i].classList.add('on');
  const e = items[i]; $('name').innerHTML = nice(e.title); $('sub').textContent = e.sub; $('formula').innerHTML = FORMULE?.[e.id] ?? ''; $('open').href = url(e.id); $('open').setAttribute('aria-label', `Apri ${e.title}`);
  for (const t of tabs) { const on = t.dataset.a === e.area.id; if (on !== (t.getAttribute('aria-current') === 'true')) { t.setAttribute('aria-current', on); if (on) { const c = $('chapters'); c.scrollTo({ left: t.offsetLeft - c.clientWidth / 2 + t.offsetWidth / 2, behavior: calm.matches ? 'auto' : 'smooth' }); } } }
  live(i);
}
const center = i => { const l = li[i]; return l.offsetLeft + l.offsetWidth / 2 - shelf.clientWidth / 2; };
function go(i, soft = true) { shelf.scrollTo({ left: center(i), behavior: soft && !calm.matches ? 'smooth' : 'auto' }); }
let tick = 0;
function middle() { tick = 0; if (!shown.length) return; const x = shelf.scrollLeft; let b = shown[0], d = 1e9; for (const i of shown) { const k = Math.abs(center(i) - x); if (k < d) { d = k; b = i; } } choose(b); }
shelf.addEventListener('scroll', () => { tick ||= requestAnimationFrame(middle); }, { passive: true });
const step = d => { const k = shown.indexOf(cur) + d; if (shown[k] != null) go(shown[k]); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
shelf.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const k = shown[shown.indexOf(cur) + d]; if (k != null) li[k].firstElementChild.focus({ preventScroll: true }); });
shelf.addEventListener('focusin', e => { const l = e.target.closest('.item'); if (l && e.target.matches(':focus-visible')) go(+l.dataset.i); });
// Col mouse basta passare sopra a un oggetto vicino per vederlo muovere, senza che la mensola scorra.
shelf.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const l = e.target.closest('.item'); clearTimeout(hoverT); if (l) hoverT = setTimeout(() => choose(+l.dataset.i), 140); });
shelf.addEventListener('pointerleave', () => clearTimeout(hoverT));
$('chapters').addEventListener('click', e => { const a = e.target.closest('button')?.dataset.a; const i = shown.find(k => items[k].area.id === a); if (i != null) go(i); });

/* ---------- Ricerca ---------- */
let best = null;
function search() {
  const raw = $('q').value.trim(), q = norm(raw);
  const words = q.split(/[^a-z0-9]+/).filter(Boolean).map(w => (w.length > 4 ? w.replace(/[aeio]$/, '') : w));   // «derivate» trova «derivata»
  const hit = items.map(e => words.every(w => e.key.includes(' ' + w))), n = hit.filter(Boolean).length;
  const rank = e => { const t = norm(e.title); return t.startsWith(q) ? 0 : words.every(w => (' ' + t).includes(' ' + w)) ? 1 : 2; };
  tiles.forEach((t, i) => { t.hidden = !hit[i]; t.classList.remove('best'); });
  rows.forEach(r => { r.hidden = !r.querySelector('li:not([hidden])'); });
  shown = items.map((e, i) => i).filter(i => hit[i]); li.forEach((l, i) => { l.hidden = !hit[i]; });
  tabs.forEach(t => { t.disabled = !shown.some(i => items[i].area.id === t.dataset.a); }); document.body.classList.toggle('empty', !n);
  best = raw && n ? items.map((e, i) => i).filter(i => hit[i]).sort((a, b) => rank(items[a]) - rank(items[b]) || a - b)[0] : null;
  if (best != null) tiles[best].classList.add('best');   // quello che si apre con Invio
  $('percorso').hidden = !!raw; $('none').hidden = n > 0;
  if (!n) $('none').textContent = `Nessun argomento per «${raw}». Con una parola sola è più facile: «onde», «gravità», «derivata».`;
  if (n) { const i = best ?? (shown.includes(cur) ? cur : shown[0]); go(i, false); choose(i); } else live(-1);
  $('count').textContent = raw ? `${n} ${n === 1 ? 'argomento' : 'argomenti'}` : '';
}
$('q').addEventListener('input', () => { search(); if (scrollY > 0) scrollTo({ top: 0, behavior: 'instant' }); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && best != null) location.href = url(items[best].id); if (e.key === 'Escape') { $('q').value = ''; search(); } });

/* ---------- Ripresa e percorso ---------- */
function resume() {
  const last = read('lastExp'), e = items.find(k => k.id === last); $('again').hidden = !e; $('intro').hidden = !!e;
  if (e) { $('resume').href = url(e.id); $('resumeTitle').innerHTML = nice(e.title); }
  $('pathList').innerHTML = PERCORSO.map(s => `<li><a href="${url(s.id)}"${s.id === last ? ' aria-current="step"' : ''}><b>${s.name}</b><span>${s.line}</span></a></li>`).join('');
}

/* ---------- Tema: lo stesso dell'app ---------- */
function theme(t, save) {
  root.dataset.theme = t; if (save) try { localStorage.setItem('fs.theme', JSON.stringify(t)); } catch { /* navigazione privata */ }
  document.querySelector('meta[name=theme-color]').content = t === 'dark' ? '#0b0b0d' : '#f6f3ea';
  $('theme').setAttribute('aria-label', t === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  for (const im of document.querySelectorAll('img[data-id]')) if (im.src && !im.src.endsWith(pic(im.dataset.id))) { delete im.dataset.tried; im.parentNode.classList.remove('miss'); im.src = pic(im.dataset.id); }
  live(cur);
}
$('theme').addEventListener('click', () => theme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
const sync = () => { const t = read('theme'); if ((t === 'light' || t === 'dark') && t !== root.dataset.theme) theme(t); resume(); };
addEventListener('storage', sync); addEventListener('pageshow', e => { if (e.persisted) sync(); });

/* ---------- Dal vivo: un solo WebGL, solo l'oggetto scelto, solo se si vede ---------- */
const box = $('live'); let lost = false, vivo = null, job = 0, raf = 0, last = 0, warm = 0, seen = true, timer = 0;
const webgl = (() => { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })();
const size = () => vivo.size(li[cur].clientWidth, Math.min(devicePixelRatio || 1, 2));
function live(i) {
  job++; clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; box.classList.remove('go'); box.hidden = true;
  if (i < 0 || items[i].id === 'board' || calm.matches || !webgl || lost) return;
  timer = setTimeout(() => start(i, job), 220);   // scorrendo in fretta non si carica niente
}
async function start(i, my) {
  try {
    if (!vivo) { const { Teca } = await import('./landing-teca.js'); vivo ??= new Teca(box, $('stage3d'), $('ink')); await Promise.all(['20px KaTeX_Main', 'italic 20px KaTeX_Math'].map(f => document.fonts.load(f))); }
    const exp = await vivo.load(items[i].id); if (my !== job) return;
    vivo.close(); li[i].querySelector('.fig').append(box); box.hidden = false; vivo.open(exp); size(); warm = 0; last = 0; raf = requestAnimationFrame(loop);
  } catch (err) { console.warn('Resta la figura ferma:', err); box.hidden = true; }
}
function loop(ts) {
  raf = 0; if (!seen || document.hidden || box.hidden) { last = 0; return; }
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts; warm += dt;
  try { vivo.frame(warm > 1.6 ? dt : 0); } catch (err) { console.warn('Resta la figura ferma:', err); box.hidden = true; return; }
  if (warm > 1.5 && !box.classList.contains('go')) box.classList.add('go');   // le frecce sono già cresciute: il passaggio dalla figura ferma non si nota
  raf = requestAnimationFrame(loop);
}
// Se la scheda grafica si riavvia, da lì in poi restano le figure ferme.
$('stage3d').addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; live(-1); });
const wake = () => { if (!raf && vivo?.exp && !box.hidden) { last = 0; raf = requestAnimationFrame(loop); } };
new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe($('shelf'));
document.addEventListener('visibilitychange', wake);
let w0 = innerWidth, h0 = innerHeight;
addEventListener('resize', () => { if (innerWidth === w0 && Math.abs(innerHeight - h0) < 120) return; w0 = innerWidth; h0 = innerHeight; go(cur, false); if (vivo?.exp && !box.hidden) size(); });
calm.addEventListener('change', () => live(cur));

/* ---------- Avvio: la teca si apre sull'ultimo argomento visto, altrimenti sulla leva ---------- */
theme(root.dataset.theme); resume();
{ const last = read('lastExp'), k = items.findIndex(e => e.id === last), i = k < 0 ? items.findIndex(e => e.id === 'lever') : k; go(i, false); choose(i); }
if ($('q').value) search();   // tornando indietro il browser rimette la parola cercata
window.teca = { items, choose, go, get vivo() { return vivo; }, get lost() { return lost; } };   // per le prove
