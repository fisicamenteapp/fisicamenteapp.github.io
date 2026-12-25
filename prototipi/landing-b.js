// Bozza B, «La teca». Le immagini ferme vengono dagli esperimenti veri; quello al centro si carica e gira dal vivo, uno alla volta.
import { AREAS } from './landing-b-dati.js';
import { SOLIDI } from './landing-b-solidi.js';
import { calm, appUrl, themeButton } from './landing-comune.js';

const $ = id => document.getElementById(id), root = document.documentElement, shelf = $('shelf');
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Parole che un insegnante userebbe e che nei titoli non ci sono.
const ALIAS = { incline: 'attrito forze blocco rampa', projectile: 'proiettile gittata caduta lancio', uniform: 'mru mrua velocita accelerazione cinematica', circular: 'centripeta', spring: 'hooke elastica armonico', pendulum: 'oscillazione periodo', orbits: 'pianeti satelliti gravita', gfield: 'gravita spazio', cannon: 'fuga satellite gravita', threebody: 'gravita caos',
  archimedes: 'galleggia acqua densita', stevin: 'pressione acqua', bernoulli: 'venturi portata tubo', gas: 'temperatura pressione volume termodinamica', cycles: 'entropia motore frigorifero', charges: 'coulomb elettrico', potential: 'tensione volt condensatore', bfield: 'magnete calamita solenoide ampere', lorentz: 'magnetico ciclotrone', emwave: 'luce maxwell', circuits: 'ohm resistenza kirchhoff corrente', refraction: 'snell luce prisma ottica', lenses: 'ottica immagine', mirrors: 'ottica immagine', slit1: 'diffrazione luce onde', slit2: 'young interferenza luce onde', sources: 'doppler suono onde', string: 'onde stazionarie suono', collision1d: 'quantita di moto', collision2d: 'biliardo quantita di moto', pulleys: 'atwood', lever: 'equilibrio torcente', stars: 'sole supernova buco nero', trig: 'seno coseno trigonometria', explog: 'esponenziale logaritmo', odes: 'differenziali', odes2: 'differenziali', functions: 'parabola retta grafico', surfaces: 'gradiente due variabili' };
const items = AREAS.flatMap(a => a.items.map(e => ({ ...e, area: a, solid: SOLIDI.includes(e.id), key: norm(` ${e.title} ${a.title} ${e.sub} ${ALIAS[e.id] ?? ''} ${a.subject}`).replace(/[^a-z0-9 ]+/g, ' ') })));
const src = id => `landing-img/${id}-${root.dataset.theme}.webp`;
const cls = e => (e.solid ? 'solid' : 'plate');

/* ---------- Pagina ---------- */
shelf.innerHTML = items.map((e, i) => `<li class="item ${cls(e)}" data-i="${i}" data-id="${e.id}"><a href="${appUrl(e.id)}" aria-label="${e.title}"><span class="pic"><img data-id="${e.id}" alt="" draggable="false" decoding="async"></span><span class="tag">${e.title}</span></a></li>`).join('');
$('cabinet').innerHTML = AREAS.map(a => `<section class="row" data-a="${a.id}"><h3>${a.title}</h3><ul>${a.items.map(e => `<li class="small ${SOLIDI.includes(e.id) ? 'solid' : 'plate'}" data-id="${e.id}"><a href="${appUrl(e.id)}"><span class="thumb"><img data-id="${e.id}" alt="" loading="lazy" decoding="async"></span><span class="t">${e.title}</span></a></li>`).join('')}</ul></section>`).join('');
const SHORT = { meccanica: 'Meccanica', sistemi: 'Urti', oscillazioni: 'Onde', gravitazione: 'Gravità', termo: 'Calore', em: 'Elettricità', ottica: 'Ottica' };   // così i dodici capitoli stanno in una riga
$('chapters').innerHTML = AREAS.map(a => `<button type="button" data-a="${a.id}">${SHORT[a.id] ?? a.title}</button>`).join('');
const li = [...shelf.children], tabs = [...$('chapters').children], small = [...document.querySelectorAll('.small')], rows = [...document.querySelectorAll('.row')];
for (const im of document.querySelectorAll('.small img')) im.src = src(im.dataset.id);
// Sulla mensola si scaricano solo le immagini vicine.
const near = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const im = e.target.querySelector('img'); if (!im.src) im.src = src(im.dataset.id); near.unobserve(e.target); } }, { root: shelf, rootMargin: '0px 60% 0px 60%' });
li.forEach(l => near.observe(l));

/* ---------- Oggetto scelto ---------- */
let cur = -1, shown = items.map((_, i) => i), hoverT = 0;
function choose(i) {
  if (i === cur || i < 0) return;
  li[cur]?.classList.remove('on'); cur = i; li[i].classList.add('on');
  const e = items[i]; $('name').textContent = e.title; $('sub').textContent = e.sub; $('formula').innerHTML = e.f; $('open').href = appUrl(e.id); $('open').setAttribute('aria-label', `Apri ${e.title}`);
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
function search() {
  const q = norm($('q').value.trim()), words = q.split(/\s+/).filter(Boolean).map(w => (w.length > 4 ? w.replace(/[aeio]$/, '') : w));   // «derivate» trova «derivata»
  const score = e => { const t = norm(e.title); return t.startsWith(q) ? 0 : t.includes(q) ? 1 : 2; };
  const hit = items.map(e => words.every(w => e.key.includes(' ' + w)));
  shown = items.map((_, i) => i).filter(i => hit[i]);
  li.forEach((l, i) => { l.hidden = !hit[i]; }); small.forEach((s, i) => { s.hidden = !hit[i]; });
  rows.forEach(r => { r.hidden = ![...r.querySelectorAll('.small')].some(s => !s.hidden); });
  tabs.forEach(t => { t.disabled = !shown.some(i => items[i].area.id === t.dataset.a); });
  document.body.classList.toggle('empty', !shown.length); $('none').hidden = !!shown.length;
  if (!shown.length) { $('none').textContent = `Nessun argomento per «${$('q').value.trim()}». Con una parola sola è più facile: «onde», «gravità», «derivata».`; live(-1); return; }
  const best = q ? [...shown].sort((a, b) => score(items[a]) - score(items[b]) || a - b)[0] : (shown.includes(cur) ? cur : shown[0]);
  if (scrollY > 0) scrollTo({ top: 0 });
  go(best, false); choose(best);
}
$('q').addEventListener('input', search);
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && shown.length) location.href = appUrl(items[cur].id); if (e.key === 'Escape') { $('q').value = ''; search(); } });

/* ---------- Dal vivo: un solo WebGL, solo l'oggetto scelto, solo se si vede ---------- */
const box = $('live'); let lost = false, vivo = null, job = 0, raf = 0, last = 0, warm = 0, seen = true, timer = 0;
const webgl = (() => { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })();
// La scena si disegna sempre a 560 × 420, come le figure ferme, e si ingrandisce con la risoluzione: scritte e tratti restano nelle stesse proporzioni.
const size = () => vivo.size(560, 420, Math.min(2, li[cur].clientWidth / 560 * Math.min(devicePixelRatio || 1, 2)));
function live(i) {
  job++; clearTimeout(timer); cancelAnimationFrame(raf); raf = 0; box.classList.remove('go'); box.hidden = true;
  if (i < 0 || calm.matches || !webgl || lost) return;
  timer = setTimeout(() => start(i, job), 220);   // scorrendo in fretta non si carica niente
}
async function start(i, my) {
  try {
    if (!vivo) { const { Vivo } = await import('./landing-b-vivo.js'); vivo ??= new Vivo($('stage3d'), $('ink')); await Promise.all(['20px KaTeX_Main', 'italic 20px KaTeX_Math'].map(f => document.fonts.load(f))); }
    const exp = await vivo.load(items[i].id); if (my !== job) return;
    vivo.close(); li[i].querySelector('.pic').append(box); box.hidden = false; size(); vivo.open(exp); warm = 0; last = 0; raf = requestAnimationFrame(loop);
  } catch (err) { console.warn('Resta la figura ferma:', err); box.hidden = true; }
}
function loop(ts) {
  raf = 0; if (!seen || document.hidden || box.hidden) { last = 0; return; }
  const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts; warm += dt;
  try { vivo.frame(warm > 1.1 ? dt : 0); } catch (err) { console.warn('Resta la figura ferma:', err); box.hidden = true; return; }
  if (warm > 0.95 && !box.classList.contains('go')) box.classList.add('go');   // le frecce sono già cresciute: il passaggio dalla figura ferma non si nota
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
themeButton($('theme'), () => { for (const im of document.querySelectorAll('img[data-id]')) if (im.src) im.src = src(im.dataset.id); live(cur); });

/* ---------- Avvio: dall'ultimo esperimento aperto, altrimenti dalla leva ---------- */
let first = items.findIndex(e => e.id === 'lever');
try { const k = items.findIndex(e => e.id === JSON.parse(localStorage.getItem('fs.lastExp'))); if (k >= 0) first = k; } catch { /* niente memoria */ }
go(first, false); choose(first);
if ($('q').value) search();   // tornando indietro il browser rimette la parola cercata

// Per le prove.
window.teca = { items, choose, go, get vivo() { return vivo; }, get shown() { return shown.map(i => items[i].id); } };
