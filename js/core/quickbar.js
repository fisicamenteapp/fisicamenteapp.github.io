// Barra degli interruttori della scena: chip parlanti (icona + etichetta sempre visibile, niente dipendenza da :hover)
// in basso a sinistra sopra la moviola. Oltre MAX_INLINE chip, i restanti confluiscono nel menu "Altro ▾".
// Supporta `extra = { fbd: { active, toggle }, hide3d }` per il chip esplicito "Corpo libero" e per nascondere show3d
// quando la Vista 3D è promossa nella topbar.

import { mathHTML } from './mathlabel.js';

const SVG = body => `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ARROW = (x1, y1, x2, y2) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 4.5, w = 0.5;
  const p1 = [x2 - h * Math.cos(a - w), y2 - h * Math.sin(a - w)], p2 = [x2 - h * Math.cos(a + w), y2 - h * Math.sin(a + w)];
  return `<path d="M${x1} ${y1}L${x2} ${y2}"/><path d="M${p1[0].toFixed(1)} ${p1[1].toFixed(1)}L${x2} ${y2}L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}" fill="currentColor"/>`;
};

const ICONS = {
  values: SVG('<path d="M3.5 7.5l2-1.5v8M9.5 7.8c.6-2.4 4.4-2 3.6.7-.4 1.3-2.4 3-3.7 5.5h4.2"/><circle cx="16.6" cy="13.6" r=".5"/>'),
  hits: SVG('<path d="M16 3v14M4 4.5l8.5 5L6 13"/><circle cx="4.6" cy="14.4" r="1.9"/>'),
  cube: SVG('<path d="M4 7l6-3 6 3v7l-6 3-6-3z"/><path d="M4 7l6 3 6-3M10 10v7"/>'),
  axesProj: SVG('<path d="M3 17h14M3 17V3"/><circle cx="12" cy="8" r="1.8" fill="currentColor"/><path d="M12 8v9M12 8H3" stroke-dasharray="1.5 2"/>'),
  dots: SVG('<circle cx="4" cy="14" r="1.4" fill="currentColor"/><circle cx="8" cy="9" r="1.4" fill="currentColor"/><circle cx="12" cy="6.5" r="1.4" fill="currentColor"/><circle cx="16" cy="6" r="1.4" fill="currentColor"/>'),
  accel: SVG(ARROW(4, 4, 14, 15) + '<circle cx="4" cy="4" r="1.6" fill="currentColor"/>'),
  vel: SVG(ARROW(3, 15, 16, 6) + '<circle cx="3" cy="15" r="1.6" fill="currentColor"/>'),
  comp: SVG(ARROW(4, 16, 15, 16) + ARROW(4, 16, 4, 5) + '<path d="M4 16L14 7" stroke-dasharray="1.5 2"/>'),
  ideal: SVG('<path d="M2 17Q10 -3 18 17" stroke-dasharray="2 2.5"/>'),
  slowmo: SVG('<circle cx="10" cy="10" r="7"/><path d="M10 5v5l3 2"/>'),
  balance: SVG('<path d="M3 16h14"/><rect x="5" y="8" width="3" height="8" rx="0.5"/><rect x="12" y="5" width="3" height="11" rx="0.5"/>'),
  force: SVG('<rect x="3" y="7" width="6" height="6" rx="1"/>' + ARROW(9, 10, 18, 10)),
  arm: SVG('<path d="M5 15A8 8 0 0 1 15 5"/><path d="M12 4l3 1-1 3" /><circle cx="5" cy="15" r="1.5" fill="currentColor"/>'),
  phasor: SVG('<circle cx="10" cy="10" r="7"/><path d="M10 10l5-5"/><circle cx="15" cy="5" r="1.4" fill="currentColor"/>'),
  trace: SVG('<path d="M2 10c2.5-7 5-7 7.5 0s5 7 8.5 0"/>'),
  energy: SVG('<path d="M3 17h14"/><rect x="4" y="9" width="2.6" height="8"/><rect x="8.7" y="5" width="2.6" height="12"/><rect x="13.4" y="11" width="2.6" height="6"/>'),
  twoSources: SVG('<circle cx="6" cy="10" r="1.8" fill="currentColor"/><circle cx="14" cy="10" r="1.8" fill="currentColor"/><path d="M6 5a5 5 0 0 1 0 10M14 5a5 5 0 0 0 0 10" stroke-dasharray="1.5 2"/>'),
  nodal: SVG('<path d="M4 3q6 7 0 14M16 3q-6 7 0 14M10 3v14" stroke-dasharray="2 2"/>'),
  envelope: SVG('<path d="M2 10q4-8 8 0t8 0M2 10q4 8 8 0t8 0" stroke-dasharray="2 2"/>'),
  harmonic: SVG('<path d="M10 2v7"/><circle cx="10" cy="13" r="3"/><circle cx="15" cy="12" r="3" stroke-dasharray="1.5 1.5"/>'),
  triangle: SVG('<path d="M3 16L17 16L13 5Z"/>'),
  loop: SVG('<path d="M15 7a6 6 0 1 0 1 5"/><path d="M15 3v4h-4"/>'),
  sphere: SVG('<circle cx="10" cy="10" r="7"/><ellipse cx="10" cy="10" rx="7" ry="2.5"/>'),
  cylinder: SVG('<ellipse cx="7" cy="10" rx="3" ry="6"/><path d="M7 4h7M7 16h7"/><ellipse cx="14" cy="10" rx="3" ry="6"/>'),
  ring: SVG('<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="5"/>'),
  block: SVG('<rect x="4" y="5" width="12" height="10" rx="1"/>'),
  probe: SVG('<circle cx="5" cy="10" r="2" fill="currentColor"/><path d="M8 10c1.5-5 3-5 4.5 0s3 5 4.5 0"/>'),
  wedge: SVG('<circle cx="5" cy="10" r="1.8" fill="currentColor"/><path d="M5 10L16 4A9 9 0 0 1 17 13Z" fill="currentColor" fill-opacity=".25"/>'),
  orbit: SVG('<ellipse cx="10" cy="10" rx="8" ry="5" stroke-dasharray="2 2"/><circle cx="6" cy="10" r="1.8" fill="currentColor"/>'),
  field: SVG(ARROW(3, 4, 7, 8) + ARROW(17, 4, 13, 8) + ARROW(3, 16, 7, 12) + ARROW(17, 16, 13, 12) + '<circle cx="10" cy="10" r="1.8" fill="currentColor"/>'),
  contours: SVG('<circle cx="10" cy="10" r="2.5"/><circle cx="10" cy="10" r="5.5" stroke-dasharray="2 1.5"/><circle cx="10" cy="10" r="8.5" stroke-dasharray="2 2"/>'),
  cm: SVG('<circle cx="10" cy="10" r="5"/><path d="M10 5v10M5 10h10"/>'),
  cannon: SVG('<path d="M3 16h14"/><path d="M5 15l6-5" stroke-width="3"/><path d="M11 10q4-4 7 0" stroke-dasharray="1.5 2"/>'),
  flines: SVG('<circle cx="6" cy="10" r="2" fill="currentColor"/><path d="M8 10h9M8 8.5q5-6 9-5M8 11.5q5 6 9 5"/>'),
  grid2d: SVG('<rect x="3" y="3" width="14" height="14" rx="1.5"/><path d="M3 7.7h14M3 12.3h14M7.7 3v14M12.3 3v14" stroke-opacity=".6"/>'),
  lattice3d: SVG('<path d="M3.5 6.5L10 3l6.5 3.5v7L10 17l-6.5-3.5z"/><path d="M3.5 6.5L10 10l6.5-3.5M10 10v7"/><path d="M6.8 4.8L13.2 8.2M13.2 4.8L6.8 8.2" stroke-opacity=".55"/>'),
  fieldsEB: SVG('<g stroke-width="1.2"><circle cx="4" cy="5.5" r="2.6"/><circle cx="10" cy="5.5" r="2.6"/><circle cx="16" cy="5.5" r="2.6"/></g>'
    + '<circle cx="4" cy="5.5" r=".8" fill="currentColor" stroke="none"/><circle cx="10" cy="5.5" r=".8" fill="currentColor" stroke="none"/><circle cx="16" cy="5.5" r=".8" fill="currentColor" stroke="none"/>'
    + ARROW(2.5, 14.5, 17.5, 14.5)),
  lorentzForce: SVG('<circle cx="6" cy="14" r="2.6"/><path d="M4.9 14h2.2M6 12.9v2.2" stroke-width="1.2"/>' + ARROW(6, 11.4, 6, 2.5) + ARROW(8.6, 14, 17.5, 14)),
  radius: SVG('<circle cx="10" cy="10" r="7.5" stroke-dasharray="2.2 1.8"/><circle cx="10" cy="10" r="1.3" fill="currentColor"/><path d="M10 10L15.3 4.7"/><circle cx="15.3" cy="4.7" r="1.5" fill="currentColor"/>'),
  jet: SVG('<path d="M3 3v14h8V3"/><path d="M3 6.5h8" stroke-dasharray="1.6 1.6"/><path d="M11 12.5q5 0 6.5 4.5"/>'),
  drain: SVG('<path d="M3 3v14h10V3"/><path d="M3 6h10" stroke-dasharray="1.6 1.6"/><path d="M3 11h10"/>' + ARROW(17, 4, 17, 13)),
  symHoles: SVG('<path d="M3 3v14h6V3"/><path d="M9 7.5q5.5 0 8 9.5M9 12.5q6 0 8 4.5" stroke-dasharray="1.8 1.6"/><circle cx="17" cy="17" r="1.3" fill="currentColor"/>'),
  pressureProfile: SVG('<path d="M4 3v14M4 3l12 14"/>' + ARROW(4, 9, 9.6, 9) + ARROW(4, 14.5, 13.8, 14.5)),
  buoyancy: SVG('<rect x="6.5" y="7.5" width="7" height="5" rx=".6"/><path d="M1.5 10h5M13.5 10h5"/>' + ARROW(10, 7.5, 10, 1.5) + ARROW(10, 12.5, 10, 18.5)),
  displaced: SVG('<path d="M3 4v13h14V4"/><path d="M3 12h14" stroke-dasharray="1.6 1.6"/><path d="M3 9h4.5M12.5 9H17"/>'
    + '<rect x="7.5" y="5" width="5" height="7.5" rx=".5"/><rect x="7.5" y="9" width="5" height="3.5" fill="currentColor" fill-opacity=".35" stroke="none"/>'),
  piezo: SVG('<path d="M2 13h3M7 13h5M14 13h4M2 17h16"/><path d="M5 13V5M7 13V5M12 13V8M14 13V8"/>'
    + '<rect x="5" y="7" width="2" height="6" fill="currentColor" fill-opacity=".4" stroke="none"/><rect x="12" y="10" width="2" height="3" fill="currentColor" fill-opacity=".4" stroke="none"/>'
    + '<path d="M2 3h16" stroke-dasharray="1.6 1.6"/>'),
  streamlines: SVG('<path d="M2 4q8 6 16 0M2 10h16M2 16q8-6 16 0"/><circle cx="6" cy="5.8" r="1.2" fill="currentColor"/><circle cx="12" cy="10" r="1.2" fill="currentColor"/><circle cx="15" cy="14.9" r="1.2" fill="currentColor"/>'),
  trinomial: SVG('<path d="M2 3h16" stroke-dasharray="1.6 1.6"/><rect x="4" y="3" width="4" height="14"/><rect x="12" y="3" width="4" height="14"/>'
    + '<path d="M4 8h4M4 12h4M12 6h4M12 13h4"/><rect x="12" y="6" width="4" height="7" fill="currentColor" fill-opacity=".35" stroke="none"/><rect x="4" y="8" width="4" height="4" fill="currentColor" fill-opacity=".35" stroke="none"/>'),
  compass: SVG('<circle cx="10" cy="10" r="7.5"/><polygon points="10,4.2 12.1,10 10,9.3 7.9,10" fill="currentColor" stroke="none"/><polygon points="10,15.8 12.1,10 10,10.7 7.9,10"/>'),
  waveE: SVG('<path d="M2 12h16" stroke-opacity=".45"/><path d="M2 12q4-11 8 0t8 0"/>' + ARROW(6, 12, 6, 4.5)),
  waveB: SVG('<ellipse cx="10" cy="10" rx="7.5" ry="4"/><path d="M13 6l3 2.8-3.4.9"/>'),
  poynting: SVG('<path d="M10 3l4 3.5v7L10 17l-4-3.5v-7z" stroke-opacity=".55"/>' + ARROW(3, 10, 17.5, 10)),
  probes: SVG('<circle cx="10" cy="8.5" r="5"/><path d="M8.3 6.6L10 10.6l1.7-4"/><path d="M6.5 12.2L4 17M13.5 12.2L16 17"/>'),
  kirchhoff: SVG('<rect x="4" y="5" width="12" height="10" rx="2.5" stroke-dasharray="2.4 1.8"/><path d="M12.5 5L9.5 3.3v3.4z" fill="currentColor" stroke="none"/><path d="M7.5 15l3 1.7v-3.4z" fill="currentColor" stroke="none"/>'),
  potential: SVG('<rect x="7" y="3" width="6" height="14" rx="3"/><path d="M7 8h6M7 12h6"/><path d="M10 3v14" stroke-opacity=".35"/>'),
  pv: SVG('<path d="M3 17h14M3 17V3"/><path d="M5 5q2 9 12 10"/><path d="M5 5v12h12v-2" fill="currentColor" fill-opacity=".22" stroke="none"/>'),
  isotherms: SVG('<path d="M3 17h14M3 17V3" stroke-opacity=".5"/><path d="M4.5 5q2 7 12 9"/><path d="M6.5 4q3 6 10 6.5" stroke-dasharray="2 2"/>'),
  thermo: SVG('<path d="M10 3a2 2 0 0 1 2 2v6.6a3.5 3.5 0 1 1-4 0V5a2 2 0 0 1 2-2z"/><path d="M10 10v4.5"/><circle cx="10" cy="14.5" r="1.4" fill="currentColor" stroke="none"/>'),
  flows: SVG('<rect x="5" y="2.5" width="10" height="3.2" rx="1"/><rect x="5" y="14.3" width="10" height="3.2" rx="1"/><circle cx="10" cy="10" r="2.8"/><path d="M10 5.7v1.5M10 12.8v1.5M12.8 10H17M15.2 8.2L17 10l-1.8 1.8"/>'),
  epsBand: SVG('<rect x="2" y="6.5" width="16" height="7" rx="1" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M2 6.5h16M2 13.5h16" stroke-dasharray="2 1.6"/><path d="M2 10h16" stroke-opacity=".55"/><circle cx="12" cy="10" r="1.5" fill="currentColor"/>'),
  toggle: SVG('<rect x="2" y="6" width="16" height="8" rx="4"/><circle cx="14" cy="10" r="2.4" fill="currentColor"/>'),
};

// Chiave del parametro → [etichetta breve, icona].
const BY_KEY = {
  show3d: ['Vista 3D', 'cube'], lattice3d: ['Reticolo 3D', 'lattice3d'], grid: ['Griglia', 'grid2d'], showProj: ['Proiezioni', 'axesProj'], strobe: ['Stroboscopio', 'dots'],
  showAcc: ['Accelerazione', 'accel'], showVel: ['Velocità', 'vel'], showComp: ['Componenti', 'comp'],
  showIdeal: ['Traiettoria ideale', 'ideal'], slowmo: ['Rallentatore', 'slowmo'], showBal: ['Bilancio', 'balance'],
  showForce: ['Forze', 'force'], showArm: ['Bracci', 'arm'], showPhasor: ['Fasore', 'phasor'], showTrace: ['Traccia', 'trace'],
  showEnergy: ['Energie', 'energy'], on2: ['Seconda sorgente', 'twoSources'], showLines: ['Linee nodali', 'nodal'],
  showEnv: ['Inviluppo', 'envelope'], showHarm: ['Moto armonico', 'harmonic'], showTri: ['Triangolo', 'triangle'],
  auto: ['Automatico', 'loop'], b_sphere: ['Sfera', 'sphere'], b_cyl: ['Cilindro', 'cylinder'], b_ring: ['Anello', 'ring'],
  b_block: ['Blocco', 'block'],
  showAreas: ['Aree uguali', 'wedge'], showConic: ['Orbita prevista', 'orbit'], keepShots: ['Colpi precedenti', 'cannon'],
  showVec: ['Vettori del campo', 'field'], showEquip: ['Equipotenziali', 'contours'], showCM: ['Centro di massa', 'cm'], showFlow: ['Flusso', 'streamlines'],
  showB: ['Vettori B', 'field'], showCompass: ['Bussola', 'compass'],
  showTrails: ['Scie', 'trace'],
  showFields: ['Campi E e B', 'fieldsEB'],
  openHole: ['Foro di efflusso', 'jet'], drain: ['Svuotamento', 'drain'], showSym: ['Foro simmetrico', 'symHoles'],
  showProfile: ['Profilo di pressione', 'pressureProfile'], showDisplaced: ['Volume immerso', 'displaced'],
  showPiezo: ['Piezometri', 'piezo'], showStream: ['Linee di corrente', 'streamlines'], showBars: ['Trinomio', 'trinomial'],
  showProbes: ['Sonde', 'probes'], showKirchhoff: ['Kirchhoff', 'kirchhoff'], showPot: ['Potenziale', 'potential'],
  showPV: ['Piano p-V', 'pv'], showIsotherms: ['Isoterme', 'isotherms'], showSpeed: ['Colore termico', 'thermo'],
  showFlows: ['Flussi Q / W', 'flows'], showCarnot: ['Isoterme', 'isotherms'],
  showBand: ['Banda ε', 'epsBand'],
  showHits: ['Urti', 'hits'], num: ['Valori', 'values'],
  showF: ['Forze', 'force'], showPts: ['Velocità dei punti del corpo', 'vel'], showPress: ['Pressione sulle facce', 'pressureProfile'],
  showDisc: ['Disco', 'orbit'], showRays: ['Raggi di luce', 'flines'], showCore: ['Nucleo', 'ring'], showHR: ['HR', 'dots'],
};

export function quickLabel(def) { return def.short ?? BY_KEY[def.key]?.[0] ?? def.label.split(/[:(]/)[0].trim(); }

const DEBUG = new URLSearchParams(location.search).has('debug');
const warned = new Set();
export function quickIcon(def) {
  const icon = ICONS[def.icon ?? BY_KEY[def.key]?.[1]];
  if (icon) return icon;
  if (DEBUG && !warned.has(def.key)) {
    warned.add(def.key);
    console.warn(`[quickbar] interruttore senza icona: «${def.key}» (${def.label}). Aggiungilo a BY_KEY o dagli il campo icon.`);
  }
  return ICONS.toggle;
}

const CHEV_DOWN = SVG('<path d="M5 7.5l5 5 5-5"/>');
const MAX_INLINE = 4;   // oltre 4 chip visibili, i restanti vanno nel menu "Altro ▾"

let closeMore = null;
document.addEventListener('pointerdown', e => {
  if (closeMore && !e.target.closest('.quickbar')) closeMore();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && closeMore) closeMore();
});

// Costruisce la barra con chip parlanti (icona + .qb-lbl sempre visibile, altezza ≥ 44 px).
// extra: { fbd?: { active: boolean|(()=>boolean), toggle: ()=>void }, hide3d?: boolean }
export function buildQuickbar(el, defs, get, set, isVisible = null, extra = null) {
  el.innerHTML = '';
  closeMore = null;
  const syncs = [];
  const vis = d => (d.__fbd ? true : (!isVisible || isVisible(d)));
  const isOn = d => (d.__fbd ? (typeof d.active === 'function' ? !!d.active() : !!d.active) : !!get(d));
  const toggleItem = d => { if (d.__fbd) d.toggle?.(); else set(d, !get(d)); };
  const syncAll = () => syncs.forEach(f => f());

  const baseDefs = extra?.hide3d ? defs.filter(d => d.key !== 'show3d') : defs;
  const items = [];
  if (extra?.fbd) {
    items.push({
      __fbd: true,
      key: '__fbd',
      label: 'Diagramma di corpo libero',
      short: 'Corpo libero',
      icon: 'force',
      active: extra.fbd.active,
      toggle: extra.fbd.toggle,
    });
  }
  items.push(...baseDefs);

  const narrow = typeof innerWidth === 'number' && innerWidth <= 560;
  const hasRail = typeof document !== 'undefined' && document.body?.classList?.contains('has-rail');
  // Su iPad e Mac gli interruttori stanno in colonna dietro «Mostra»: tutti in vista, niente «Altro».
  const maxInline = innerWidth > 680 ? Infinity : narrow ? (hasRail ? 2 : 3) : MAX_INLINE;
  const inline = items.length > maxInline ? items.slice(0, maxInline - 1) : items;
  const overflow = items.length > maxInline ? items.slice(maxInline - 1) : [];

  for (const def of inline) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'qb-chip' + (def.__fbd ? ' qb-fbd' : '');
    const lab = quickLabel(def);
    b.title = def.label;
    b.setAttribute('aria-label', def.label);
    b.innerHTML = `${quickIcon(def)}<span class="qb-lbl">${mathHTML(lab)}</span>`;
    const sync = () => {
      b.hidden = !vis(def);
      const on = isOn(def);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    };
    b.onclick = () => { toggleItem(def); syncAll(); };
    sync();
    syncs.push(sync);
    el.appendChild(b);
  }

  if (overflow.length) {
    const wrap = document.createElement('div');
    wrap.className = 'qb-more-wrap';
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'qb-chip qb-more';
    moreBtn.title = 'Altre opzioni della scena';
    moreBtn.setAttribute('aria-label', 'Altre opzioni della scena');
    moreBtn.setAttribute('aria-haspopup', 'true');
    moreBtn.setAttribute('aria-expanded', 'false');
    moreBtn.innerHTML = `<span class="qb-lbl">Altro</span>${CHEV_DOWN}`;

    const pop = document.createElement('div');
    pop.className = 'qb-more-pop hidden';
    const syncMore = () => {
      const anyVis = overflow.some(vis);
      wrap.hidden = !anyVis;
      moreBtn.classList.toggle('on', overflow.some(d => vis(d) && isOn(d)));
    };
    for (const def of overflow) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'qb-pop-item';
      item.innerHTML = `${quickIcon(def)}<span>${mathHTML(quickLabel(def))}</span>`;
      item.title = def.label;
      const sync = () => {
        item.hidden = !vis(def);
        const on = isOn(def);
        item.classList.toggle('on', on);
        item.setAttribute('aria-pressed', String(on));
        syncMore();
      };
      item.onclick = () => { toggleItem(def); syncAll(); };
      sync();
      syncs.push(sync);
      pop.appendChild(item);
    }
    syncMore();
    moreBtn.onclick = () => {
      const open = pop.classList.contains('hidden');
      pop.classList.toggle('hidden', !open);
      moreBtn.setAttribute('aria-expanded', String(open));
    };
    closeMore = () => { pop.classList.add('hidden'); moreBtn.setAttribute('aria-expanded', 'false'); };
    wrap.append(moreBtn, pop);
    el.appendChild(wrap);
  }

  el.classList.toggle('hidden', !items.length);
  return syncs;
}
