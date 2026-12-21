// Home Page di Fisicamente — Atlante Scientifico Editoriale.
// 1) Tema Carta (#f6f3ea) / Scuro (#0B0B0D) sincronizzato con app.html via fs.theme
// 2) Riproduzione MP4 reale delle 5 tavole (tema carta / scuro, registrate dal vero motore)
// 3) Indice dei capitoli generato dinamicamente da js/experiments/registry.js
// 4) Riga editoriale «Riprendi l'ultima tavola» da fs.lastExp
// 5) Supporto offline PWA (js/core/pwa.js)
import { mathHTML } from './core/mathlabel.js';
import './core/pwa.js';

const THEME_KEY = 'fs.theme';
const LAST_EXP_KEY = 'fs.lastExp';

const PLATES = [
  {
    slug: 'tavola-1-charges',
    roman: 'I',
    href: 'app.html?exp=charges&view=3d',
    alt: 'Tavola I — Cariche e campo elettrico in 3D, linee di forza di un sistema a tre cariche',
    body: 'Cariche e campo elettrico in 3D, linee di forza di un sistema a tre cariche.',
  },
  {
    slug: 'tavola-2-slit2',
    roman: 'II',
    href: 'app.html?exp=slit2',
    alt: 'Tavola II — Interferenza a doppia fenditura, onde di Huygens–Fresnel e intensità I(y)',
    body: 'Interferenza a doppia fenditura, onde di Huygens–Fresnel e intensità $I(y)$.',
  },
  {
    slug: 'tavola-3-surfaces',
    roman: 'III',
    href: 'app.html?exp=surfaces&scenario=tangent',
    alt: 'Tavola III — Piano tangente a una superficie z = f(x, y), curve di sezione e curva di livello',
    body: 'Piano tangente a una superficie $z = f(x, y)$, sezioni parziali e curva di livello.',
  },
  {
    slug: 'tavola-4-gfield',
    roman: 'IV',
    href: 'app.html?exp=gfield&scenario=two_masses&view=3d',
    alt: 'Tavola IV — Campo gravitazionale 3D, sistema a due masse con Fiume di spazio e orbita circolare',
    body: 'Campo gravitazionale 3D, sistema a due masse con orbita circolare e vettore $\\vec{g}$.',
  },
  {
    slug: 'tavola-5-taylor',
    roman: 'V',
    href: 'app.html?exp=taylor',
    alt: 'Tavola V — Polinomi di Taylor T_n(x) di sin(x) fino al grado 15',
    body: 'Polinomi di Taylor $T_n(x)$ di $\\sin(x)$, convergenza fino al grado $15$.',
  },
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

/* ---------------- Tema sincronizzato con app.html ---------------- */

function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function syncThemeMeta() {
  const bg = getTheme() === 'dark' ? '#0b0b0d' : '#f6f3ea';
  document.documentElement.style.background = bg;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = bg;
  const btn = document.getElementById('themeToggle');
  if (btn) {
    const label = getTheme() === 'dark' ? 'Passa al tema carta calda' : 'Passa al tema scuro';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }
}

const reducedMotionMQ = matchMedia('(prefers-reduced-motion: reduce)');
let plateInView = true;

function syncPlateVideo() {
  const video = document.getElementById('plateVideo');
  const p = PLATES[currentPlate];
  if (!video || !p) return;
  const nextSrc = `media/tavole/${p.slug}-${getTheme()}.mp4`;
  if (video.getAttribute('src') !== nextSrc) {
    video.setAttribute('src', nextSrc);
    video.load();
  }
  if (reducedMotionMQ.matches || !plateInView) {
    video.pause();
  } else {
    video.play().catch(() => {});
  }
}

function setTheme(next) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch {}
  syncThemeMeta();
  syncPlateVideo();
}

function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
document.getElementById('footerThemeBtn')?.addEventListener('click', toggleTheme);
syncThemeMeta();

/* ---------------- Selettore delle 5 tavole video reali ---------------- */

const plateVideoEl = document.getElementById('plateVideo');
const plateOpenEl = document.getElementById('plateOpen');
const plateCapEl = document.getElementById('plateCaption');
const plateBtns = [...document.querySelectorAll('.plate-btn')];
const openLinks = [
  plateOpenEl,
  document.querySelector('.hero-action'),
  document.querySelector('.site-nav .open-link'),
  document.querySelector('.colophon-links a[href^="app.html"]'),
].filter(Boolean);
let currentPlate = 0;

function syncOpenLinks(href) {
  for (const link of openLinks) link.href = href;
}

if (plateVideoEl) {
  plateVideoEl.addEventListener('click', () => {
    const target = PLATES[currentPlate]?.href;
    if (target) location.assign(target);
  });

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        plateInView = entry.isIntersecting;
        if (!plateInView || reducedMotionMQ.matches) plateVideoEl.pause();
        else plateVideoEl.play().catch(() => {});
      }
    }, { threshold: 0.08 });
    io.observe(plateVideoEl);
  }

  reducedMotionMQ.addEventListener?.('change', () => {
    if (reducedMotionMQ.matches) plateVideoEl.pause();
    else if (plateInView) plateVideoEl.play().catch(() => {});
  });
}

function renderPlateCaption() {
  const p = PLATES[currentPlate];
  if (!plateCapEl || !p) return;
  plateCapEl.innerHTML = `Tavola ${esc(p.roman)} — ${mathHTML(p.body)}`;
}

function selectPlate(index) {
  const next = PLATES[index];
  if (!next || index === currentPlate) return;
  currentPlate = index;

  plateBtns.forEach((b, i) => {
    const on = i === index;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });

  syncOpenLinks(next.href);
  if (plateVideoEl) plateVideoEl.setAttribute('aria-label', next.alt);
  renderPlateCaption();
  syncPlateVideo();
}

plateBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const idx = Number(btn.dataset.plate);
    if (Number.isInteger(idx)) selectPlate(idx);
  });
});

syncOpenLinks(PLATES[currentPlate].href);
renderPlateCaption();
syncPlateVideo();

/* ---------------- Riprendi l'ultima tavola (fs.lastExp) ---------------- */

let areasData = null;

function readLastExpId() {
  try {
    const raw = localStorage.getItem(LAST_EXP_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'string' && parsed ? parsed : null;
    } catch {
      return raw.trim() || null;
    }
  } catch {
    return null;
  }
}

function updateResumeLine(areas) {
  const line = document.getElementById('resumeLine');
  const titleEl = document.getElementById('resumeTitle');
  if (!line || !titleEl) return;
  const lastId = readLastExpId();
  if (!lastId) {
    line.classList.add('hidden');
    return;
  }
  let found = null;
  for (const a of areas) {
    const hit = a.experiments.find(e => e.id === lastId);
    if (hit) { found = hit; break; }
  }
  if (!found) {
    line.classList.add('hidden');
    return;
  }
  line.href = `app.html?exp=${encodeURIComponent(found.id)}`;
  titleEl.innerHTML = mathHTML(found.title);
  line.classList.remove('hidden');
}

/* ---------------- Percorso di matematica (tappe da registry.js) ---------------- */

function renderPath(steps) {
  const nav = document.getElementById('percorso');
  const list = document.getElementById('pathList');
  if (!nav || !list) return;
  const last = readLastExpId();
  list.style.setProperty('--steps', steps.length > 10 ? Math.ceil(steps.length / 2) : steps.length);
  list.innerHTML = steps.map((s, i) => {
    const here = s.id === last;
    return `<li${here ? ' class="here"' : ''}><a href="app.html?exp=${encodeURIComponent(s.id)}"${here ? ' aria-current="step"' : ''}>`
      + `<span class="n">${i + 1}</span><b>${esc(s.name)}</b><small>${esc(s.line)}</small></a></li>`;
  }).join('');
  nav.classList.remove('hidden');
}

/* ---------------- Indice dei capitoli dinamico da registry.js ---------------- */

const tocGridEl = document.getElementById('tocGrid');
const searchEl = document.getElementById('tocSearch');
const searchClearEl = document.getElementById('tocSearchClear');
const filterBtns = [...document.querySelectorAll('.toc-filter')];

const state = {
  subject: 'all',
  query: '',
};

function syncFilterUI() {
  filterBtns.forEach(btn => {
    const on = btn.dataset.subj === state.subject;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-selected', String(on));
  });
}

function renderToc() {
  if (!tocGridEl || !areasData) return;
  const q = state.query.trim().toLowerCase();
  let html = '';

  areasData.forEach((area, areaIdx) => {
    const subj = area.subject ?? 'fisica';
    if (state.subject !== 'all' && subj !== state.subject) return;

    const chNum = areaIdx + 1;
    const chCode = String(chNum).padStart(2, '0');
    const areaMatches = !q || area.title.toLowerCase().includes(q);

    const exps = area.experiments
      .map((exp, modIdx) => ({ exp, code: `${chNum}.${modIdx + 1}` }))
      .filter(({ exp }) => {
        if (areaMatches) return true;
        const hay = `${exp.title} ${exp.subtitle ?? ''} ${exp.id ?? ''}`.toLowerCase();
        return hay.includes(q);
      });

    const soon = (area.soon ?? []).filter(item => areaMatches || item.toLowerCase().includes(q));

    if (!exps.length && !soon.length) return;

    html += `<div class="chapter">`;
    html += `<div class="chapter-title"><span class="num">${chCode}</span><span>${esc(area.title)}</span></div>`;
    html += `<ul>`;
    for (const { exp, code } of exps) {
      html += `<li><a href="app.html?exp=${encodeURIComponent(exp.id)}"><span class="mod-title">${mathHTML(exp.title)}</span><span class="pg">${code}</span></a></li>`;
    }
    for (const item of soon) {
      html += `<li class="soon">${mathHTML(item)}</li>`;
    }
    html += `</ul></div>`;
  });

  if (!html) {
    const msg = state.query.trim()
      ? `Nessun capitolo o argomento trovato per «${esc(state.query.trim())}».`
      : 'Nessun capitolo corrisponde al filtro selezionato.';
    html = `<div class="toc-empty">${msg} <button type="button" id="tocResetBtn">Mostra tutti</button></div>`;
  }

  tocGridEl.innerHTML = html;
  document.getElementById('tocResetBtn')?.addEventListener('click', () => {
    state.subject = 'all';
    state.query = '';
    if (searchEl) searchEl.value = '';
    searchClearEl?.classList.add('hidden');
    syncFilterUI();
    renderToc();
  });
}

filterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    state.subject = btn.dataset.subj;
    syncFilterUI();
    renderToc();
  });
});

// Link «Fisica» e «Matematica» in header filtrano l'indice e scorrono lì
document.querySelectorAll('[data-jump-subj]').forEach(link => {
  link.addEventListener('click', () => {
    state.subject = link.dataset.jumpSubj;
    syncFilterUI();
    renderToc();
  });
});

if (searchEl) {
  searchEl.addEventListener('input', () => {
    state.query = searchEl.value;
    searchClearEl?.classList.toggle('hidden', !state.query.length);
    renderToc();
  });
  searchEl.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.query) {
      state.query = '';
      searchEl.value = '';
      searchClearEl?.classList.add('hidden');
      renderToc();
    }
  });
}

searchClearEl?.addEventListener('click', () => {
  state.query = '';
  if (searchEl) {
    searchEl.value = '';
    searchEl.focus?.();
  }
  searchClearEl.classList.add('hidden');
  renderToc();
});

// Ri-render KaTeX appena il defer di katex.min.js è terminato
function rerenderMath() {
  renderPlateCaption();
  if (areasData) {
    updateResumeLine(areasData);
    renderToc();
  }
}

if (!window.katex) {
  window.addEventListener('load', rerenderMath, { once: true });
}

(async () => {
  try {
    const { AREAS, mathPath } = await import('./experiments/registry.js');
    areasData = AREAS;
    updateResumeLine(AREAS);
    renderPath(mathPath());
    renderToc();
  } catch (err) {
    if (tocGridEl) {
      tocGridEl.innerHTML = `<div class="toc-empty">Impossibile caricare l'indice dei capitoli. <a href="app.html" style="color:var(--accent)">Apri il laboratorio →</a></div>`;
    }
    console.error('Errore caricamento indice:', err);
  }
})();
