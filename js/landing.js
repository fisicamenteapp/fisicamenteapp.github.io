// Home Page di Fisicamente — Atlante Scientifico Editoriale.
// 1) Tema Carta (#f6f3ea) / Scuro (#0B0B0D) sincronizzato con app.html via fs.theme
// 2) Selettore delle 4 tavole reali in img/tavole/ (I · II · III · IV)
// 3) Indice dei capitoli generato dinamicamente da js/experiments/registry.js
// 4) Riga editoriale «Riprendi l'ultima tavola» da fs.lastExp
// 5) Supporto offline PWA (js/core/pwa.js)
import { mathHTML } from './core/mathlabel.js';
import './core/pwa.js';

const THEME_KEY = 'fs.theme';
const LAST_EXP_KEY = 'fs.lastExp';

const PLATES = [
  {
    roman: 'I',
    exp: 'surfaces',
    src: 'img/tavole/tavola-1-superfici.jpg',
    alt: 'Tavola I — Superfici z = f(x, y), curve di livello e vettore gradiente',
    body: 'Superfici $z = f(x, y)$, curve di livello e vettore gradiente.',
  },
  {
    roman: 'II',
    exp: 'gfield',
    src: 'img/tavole/tavola-2-gravitazione.jpg',
    alt: 'Tavola II — Campo gravitazionale in 3D, reticolo deformato e potenziale φ',
    body: 'Campo gravitazionale in 3D, reticolo deformato e potenziale $\\varphi$.',
  },
  {
    roman: 'III',
    exp: 'circuits',
    src: 'img/tavole/tavola-3-circuiti.jpg',
    alt: 'Tavola III — Circuiti e condensatore, carica RC e bilancio energetico',
    body: 'Circuiti e condensatore, carica RC e bilancio energetico.',
  },
  {
    roman: 'IV',
    exp: 'taylor',
    src: 'img/tavole/tavola-4-taylor.jpg',
    alt: 'Tavola IV — Serie e polinomi di Taylor, approssimazione di sin(x) e resto',
    body: 'Serie e polinomi di Taylor, approssimazione di $\\sin(x)$ e resto $R_n$.',
  },
];

const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

/* ---------------- Tema sincronizzato con app.html ---------------- */

function getTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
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

function setTheme(next) {
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch {}
  syncThemeMeta();
}

function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
document.getElementById('footerThemeBtn')?.addEventListener('click', toggleTheme);
syncThemeMeta();

/* ---------------- Selettore delle 4 tavole reali ---------------- */

const plateImgEl = document.getElementById('plateImg');
const plateLinkEl = document.getElementById('plateLink');
const plateOpenEl = document.getElementById('plateOpen');
const plateCapEl = document.getElementById('plateCaption');
const plateBtns = [...document.querySelectorAll('.plate-btn')];
let currentPlate = 0;

function renderPlateCaption() {
  const p = PLATES[currentPlate];
  if (!plateCapEl || !p) return;
  plateCapEl.innerHTML = `Tavola ${esc(p.roman)} — ${mathHTML(p.body)}`;
}

function selectPlate(index) {
  const next = PLATES[index];
  if (!next || index === currentPlate) return;
  currentPlate = index;
  const href = `app.html?exp=${encodeURIComponent(next.exp)}`;

  plateBtns.forEach((b, i) => {
    const on = i === index;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });

  if (plateLinkEl) plateLinkEl.href = href;
  if (plateOpenEl) plateOpenEl.href = href;
  renderPlateCaption();

  if (!plateImgEl) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const applySrc = () => {
    plateImgEl.src = next.src;
    plateImgEl.alt = next.alt;
    plateImgEl.classList.remove('is-fading');
  };
  if (reduced) {
    applySrc();
    return;
  }
  plateImgEl.classList.add('is-fading');
  const pre = new Image();
  pre.onload = pre.onerror = () => {
    if (currentPlate === index) applySrc();
  };
  pre.src = next.src;
}

plateBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const idx = Number(btn.dataset.plate);
    if (Number.isInteger(idx)) selectPlate(idx);
  });
});

// Precarica le altre tavole in secondo piano per rendere istantaneo il cambio offline
function preloadPlates() {
  for (let i = 1; i < PLATES.length; i++) {
    const img = new Image();
    img.src = PLATES[i].src;
  }
}

renderPlateCaption();
if ('requestIdleCallback' in window) requestIdleCallback(preloadPlates);
else setTimeout(preloadPlates, 400);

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
    const { AREAS } = await import('./experiments/registry.js');
    areasData = AREAS;
    updateResumeLine(AREAS);
    renderToc();
  } catch (err) {
    if (tocGridEl) {
      tocGridEl.innerHTML = `<div class="toc-empty">Impossibile caricare l'indice dei capitoli. <a href="app.html" style="color:var(--accent)">Apri il laboratorio →</a></div>`;
    }
    console.error('Errore caricamento indice:', err);
  }
})();
