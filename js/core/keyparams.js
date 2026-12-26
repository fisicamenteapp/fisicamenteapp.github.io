// Dock flottante traslucido di mini-slider chiave (in alto a sinistra) + popover slider al volo
// riutilizzabile quando si tocca direttamente un oggetto sulla scena (piano, blocco, proiettile, pendolo...).
// Ogni mini-slider mostra l'etichetta in LaTeX Computer Modern, il valore live cliccabile (per digitare
// un numero esatto) e una traccia ultrasottile Manim con area di tocco verticale ≥ 44 px.
import { fmt, decimalsOf } from './math.js';
import { unitView, unitDec } from './units.js';
import { touchSlider, parseNum, paramControl, rangeOf } from './ui.js';
import { mathHTML, setMathText } from './mathlabel.js';
import { store } from './store.js';
import { overPull } from './overpull.js';

// Etichetta breve per una pastiglia (es. "Inclinazione α" → "α", "Lunghezza del piano L" → "L", "Attrito statico μs" → "μs").
export function shortParamName(def) {
  if (def.short) return def.short;
  const m = /(?:^|\s)([A-Za-zα-ωΑ-Ω][₀-₉0-9a-z]?)\s*(?:\([^)]*\))?$/.exec(def.label.trim());
  if (m) return m[1];
  return def.label.split(/[:(]/)[0].trim().slice(0, 12);
}

// Sceglie i 2–3 parametri più importanti di un esperimento: quelli marcati `quick: true`,
// altrimenti i primi 3 parametri numerici visibili.
// must: chiavi che devono esserci comunque (in lezione, quelle della prova): entrano al posto degli ultimi non richiesti,
// che la prova tiene fermi; così il riquadro non si allunga sulla scena. Valgono anche se di solito sono nascoste, purché abbiano
// un intervallo, e se sono scelte a pulsanti; chi non ha né l'uno né le altre (i passaggi di odemeth) si muove solo sulla scena.
export function pickKeyParams(exp, params = null, must = []) {
  const live = (exp?.params ?? []).filter(d => !params || !d.showIf || d.showIf(params));
  const nums = live.filter(d => !d.hidden && !d.type);
  const flagged = nums.filter(d => d.quick);
  const base = (flagged.length ? flagged : nums.slice(0, 3)).slice(0, 4);
  const extra = live.filter(d => must.includes(d.key) && !base.includes(d) && (d.type === 'select' ? d.key !== 'scene' : !d.type && d.max > d.min));
  if (!extra.length) return base;
  const asked = base.filter(d => must.includes(d.key)).length, room = extra.some(d => d.type) ? 0 : Math.max(0, base.length - extra.length - asked);   // una scelta a pulsanti è alta: niente cursori fermi
  let kept = 0;
  return [...base.filter(d => must.includes(d.key) || kept++ < room), ...extra];
}

// Campi espressione (es. f(x), g(x)) da esporre fuori dal pannello destro in cima al Dock flottante.
// Riconosce automaticamente i parametri `type: 'text'` dei moduli di Analisi 1 e i campi di `functions`.
export function pickTextParams(exp, params = null) {
  const list = exp?.params ?? [];
  if (!exp) return [];
  const sc = params?.scene;

  if (exp.id === 'functions') {
    const byKey = Object.fromEntries(list.map(d => [d.key, d]));
    const mk = (key, label, placeholder, cls) => byKey[key]
      ? { ...byKey[key], type: 'text', label, placeholder, exprCls: cls }
      : null;
    if (sc === 'elem') return [mk('elemExpr', 'f(x)', 'es. x^2', 'is-f')].filter(Boolean);
    if (sc === 'inverse') return [mk('invExpr', 'f(x)', 'es. e^x', 'is-f')].filter(Boolean);
    if (sc === 'compose') return [
      mk('exprF', 'f(x)', 'es. x^2', 'is-f'),
      mk('exprG', 'g(x)', 'es. sin(x)', 'is-g'),
    ].filter(Boolean);
    return [
      mk('exprF', 'f(x)', 'es. x^2 - 2', 'is-f'),
      mk('exprG', 'g(x)', 'es. x', 'is-g'),
      mk('exprH', 'h(x)', 'opzionale', 'is-h'),
    ].filter(Boolean);
  }

  return list
    .filter(d => {
      if (d.type !== 'text' || d.dockHidden) return false;
      if (d.showIf && params && !d.showIf(params)) return false;
      if (exp.id === 'taylor' && d.key === 'exprF' && sc && sc !== 'taylor') return false;
      if (exp.id === 'integrals' && d.key === 'exprG' && sc && sc !== 'area2') return false;
      return true;
    })
    .slice(0, 3)
    .map(d => ({
      ...d,
      exprCls: d.key === 'exprG' ? 'is-g' : d.key === 'exprH' ? 'is-h' : 'is-f',
      placeholder: d.placeholder ?? (d.key === 'exprG' ? 'es. x/2 + 1' : d.key === 'exprH' ? 'opzionale' : 'es. sin(x)'),
    }));
}

// Popover slider singolo riutilizzabile (sia dalle pastiglie in alto a sinistra sia dal clic sugli oggetti).
let activePop = null;

export function closeParamPopover() {
  if (!activePop) return;
  activePop.el.remove();
  activePop.anchor?.classList.remove('open');
  activePop = null;
}

document.addEventListener('pointerdown', e => {
  if (!activePop) return;
  if (e.target.closest('.kp-pop') || (activePop.anchor && activePop.anchor.contains(e.target))) return;
  closeParamPopover();
}, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && activePop) closeParamPopover();
});

export function openParamPopover(anchor, def, get, set, { onAfter } = {}) {
  if (activePop && activePop.anchor === anchor && activePop.key === def.key) {
    closeParamPopover();
    return;
  }
  closeParamPopover();

  const U = unitView(def.unit), d = unitDec(decimalsOf(def.step), U.f);
  const show = v => `${fmt(v * U.f, d)}${U.name ? ' ' + U.name : ''}`, Rg = rangeOf(def);

  const pop = document.createElement('div');
  pop.className = 'kp-pop';
  pop.addEventListener('pointerdown', e => e.stopPropagation());
  pop.addEventListener('pointermove', e => e.stopPropagation());
  pop.innerHTML = `
    <div class="kp-pop-head">
      <span class="kp-pop-title">${mathHTML(def.label)}</span>
      <button type="button" class="param-value" title="Tocca per scrivere il valore"></button>
    </div>
    <div class="slider">
      <input type="range" min="${Rg.min}" max="${Rg.max}" step="${Rg.step}">
      <div class="slider-ends"><span>${fmt(def.min * U.f, d)}</span><span>${fmt(def.max * U.f, d)}</span></div>
    </div>`;
  document.body.appendChild(pop);

  const range = pop.querySelector('input[type=range]');
  const valBtn = pop.querySelector('.param-value');

  const sync = () => {
    const v = get();
    if (+range.value !== Rg.to(v)) range.value = Rg.to(v);
    const f = Math.min(1, Math.max(0, (Rg.to(v) - Rg.min) / ((Rg.max - Rg.min) || 1))).toFixed(4);
    if (range.style.getPropertyValue('--f') !== f) range.style.setProperty('--f', f);
    if (!valBtn.querySelector('input')) {
      const txt = show(v);
      if (valBtn.textContent !== txt) valBtn.textContent = txt;
    }
  };

  range.oninput = () => { set(Rg.from(parseFloat(range.value))); sync(); onAfter?.(); };
  touchSlider(pop.querySelector('.slider'), range, { lock: true, over: def });

  valBtn.onclick = () => {
    if (valBtn.querySelector('input')) return;
    const inp = document.createElement('input');
    inp.type = 'text'; inp.inputMode = 'decimal'; inp.className = 'num-edit';
    inp.value = fmt(get() * U.f, d);
    valBtn.textContent = '';
    valBtn.appendChild(inp);
    inp.focus(); inp.select();
    let done = false;
    const commit = ok => {
      if (done) return;
      done = true;
      const typed = parseNum(inp.value), v = typed == null ? null : typed / U.f;
      inp.remove();
      if (ok && v != null) {
        const lo = def.hardMin ?? (def.min > 0 ? def.min * 1e-3 : def.min < 0 ? -Infinity : 0);
        const hi = def.hardMax ?? Infinity;
        set(Math.min(hi, Math.max(lo, v)));
        onAfter?.();
      }
      sync();
    };
    inp.onkeydown = e => { if (e.key === 'Enter') commit(true); if (e.key === 'Escape') commit(false); e.stopPropagation(); };
    inp.onblur = () => commit(true);
  };

  sync();

  // Posiziona vicino al pulsante che l'ha aperto, sempre dentro il viewport con margine di 12 px.
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth || 256, ph = pop.offsetHeight || 104;
  const left = Math.max(12, Math.min(innerWidth - pw - 12, r.left + r.width / 2 - pw / 2));
  let top = r.bottom + 8;
  if (top + ph > innerHeight - 12) top = Math.max(64, Math.min(innerHeight - ph - 12, r.top - ph - 8));
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';

  anchor.classList.add('open');
  activePop = { el: pop, anchor, key: def.key, sync };
}

// Sincronizza l'altezza effettiva del dock in --kp-h così #pins si posiziona sempre subito sotto senza sovrapposizioni.
let kpObserver = null;
function syncKpHeight(el) {
  if (typeof document === 'undefined') return;
  const h = !el || el.classList.contains('hidden') ? 0 : Math.ceil(el.getBoundingClientRect().height);
  document.documentElement.style.setProperty('--kp-h', h + 'px');
}

function watchKpHeight(el) {
  if (kpObserver) { kpObserver.disconnect(); kpObserver = null; }
  if (!el || typeof ResizeObserver === 'undefined') { syncKpHeight(el); return; }
  kpObserver = new ResizeObserver(() => syncKpHeight(el));
  kpObserver.observe(el);
  syncKpHeight(el);
}

// Ricorda solo per la sessione corrente se l'utente ha aperto il dock su smartphone (≤ 680px).
let mobileUserOpened = false;
let activeCollapseFn = null;

// Richiude il dock rapido (usato su smartphone quando l'utente tocca sul canvas fuori dal dock).
export function collapseKeyParams() {
  if (activeCollapseFn) activeCollapseFn();
}

// Costruisce il dock flottante verticale/compatto di campi espressione + mini-slider traslucidi in alto a sinistra.
// guided: in lezione aprirlo e ridurlo non cambia la preferenza salvata; forceOpen: la prova chiede un cursore che sta qui dentro,
// quindi si apre anche se l'utente lo tiene ridotto (sul telefono no: coprirebbe la scena, resta la pastiglia «Parametri»).
export function buildKeyParams(el, defs, get, set, { onAfter, textDefs = [], getText, setText, guided = false, forceOpen = false } = {}) {
  if (activePop && el.contains(activePop.anchor)) closeParamPopover();
  el.innerHTML = '';
  activeCollapseFn = null;
  const syncs = [];

  if (!defs.length && !textDefs.length) {
    el.classList.add('hidden');
    el.classList.remove('collapsed');
    document.body.classList.remove('kp-open');
    syncKpHeight(el);
    return syncs;
  }

  let collapsed = window.innerWidth <= 680 ? !mobileUserOpened : !forceOpen && !!store.get('kp.collapsed', false);

  const dock = document.createElement('div');
  dock.className = 'kp-dock' + (textDefs.length ? ' has-exprs' : '');
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', textDefs.length ? 'Funzioni e parametri rapidi' : 'Parametri rapidi');
  dock.addEventListener('pointerdown', e => e.stopPropagation());
  dock.addEventListener('pointermove', e => e.stopPropagation());

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'kp-head';
  head.innerHTML = `<span class="kp-head-lbl"></span><span class="kp-head-chev" aria-hidden="true"></span>`;
  const headLbl = head.querySelector('.kp-head-lbl');
  const headChev = head.querySelector('.kp-head-chev');

  const list = document.createElement('div');
  list.className = 'kp-list';

  const applyCollapsed = () => {
    const mobile = window.innerWidth <= 680;
    el.classList.toggle('collapsed', collapsed);
    dock.classList.toggle('collapsed', collapsed);
    document.body.classList.toggle('kp-open', !collapsed);
    head.setAttribute('aria-expanded', String(!collapsed));
    head.title = collapsed ? 'Mostra i controlli rapidi' : 'Riduci i controlli per liberare lo schermo';
    const is2d = textDefs.some(t => /,\s*y\b/.test(t.label ?? ''));
    headLbl.textContent = collapsed ? (textDefs.length ? (is2d ? 'f(x, y) · Parametri' : 'f(x) · Parametri') : 'Parametri') : (textDefs.length ? 'Funzioni & parametri' : 'Parametri');
    headChev.textContent = collapsed ? '▾' : (mobile ? 'Chiudi ▴' : '▴');
    syncKpHeight(el);
  };

  activeCollapseFn = () => {
    if (collapsed) return;
    collapsed = true;
    if (window.innerWidth <= 680) mobileUserOpened = false;
    else if (!guided) store.set('kp.collapsed', true);
    applyCollapsed();
  };

  head.onclick = () => {
    collapsed = !collapsed;
    if (window.innerWidth <= 680) mobileUserOpened = !collapsed;
    else if (!guided) store.set('kp.collapsed', collapsed);
    applyCollapsed();
  };

  // Campi espressione liberi (f(x) = ..., g(x) = ..., h(x) = ...) direttamente sulla scena
  if (textDefs.length) {
    const exprs = document.createElement('div');
    exprs.className = 'kp-exprs';
    for (const td of textDefs) {
      const row = document.createElement('div');
      row.className = 'kp-expr-row ' + (td.exprCls ?? 'is-f');
      row.dataset.key = td.key;
      row.innerHTML = `
        <span class="kp-expr-lbl"></span>
        <div class="kp-expr-wrap">
          <input type="text" class="kp-expr-inp" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">
          <button type="button" class="kp-expr-clr" aria-label="Svuota espressione" title="Svuota espressione">×</button>
        </div>`;
      const lblEl = row.querySelector('.kp-expr-lbl');
      const inp = row.querySelector('.kp-expr-inp');
      const clr = row.querySelector('.kp-expr-clr');
      const rawLbl = String(td.label ?? '').trim();
      setMathText(lblEl, /=$/.test(rawLbl) ? rawLbl : `${rawLbl} =`);
      inp.placeholder = td.placeholder ?? 'es. sin(x)';
      inp.setAttribute('aria-label', `Espressione ${td.label}`);

      let timer = null;
      const emit = val => {
        if (timer) { clearTimeout(timer); timer = null; }
        clr.hidden = !val;
        setText?.(td, val);
        onAfter?.();
      };
      const syncText = () => {
        const cur = String(getText ? (getText(td) ?? '') : '');
        if (document.activeElement !== inp && inp.value !== cur) inp.value = cur;
        clr.hidden = !inp.value;
      };

      row.addEventListener('pointerdown', e => e.stopPropagation());
      inp.addEventListener('input', () => {
        clr.hidden = !inp.value;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => emit(inp.value), 60);
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          emit(inp.value);
          inp.blur();
        } else if (e.key === 'Escape') {
          inp.blur();
        }
        e.stopPropagation();
      });
      inp.addEventListener('blur', () => {
        if (timer) emit(inp.value);
      });
      clr.onclick = e => {
        e.stopPropagation();
        inp.value = '';
        emit('');
        inp.focus();
      };

      syncText();
      syncs.push(syncText);
      exprs.appendChild(row);
    }
    list.appendChild(exprs);
  }

  for (const def of defs) {
    if (def.type === 'select') {
      const names = def.options.map(o => ({ ...o, label: o.label.replace(/\s*\(.*\)$/, '') }));   // il dettaglio fra parentesi sta nel pannello
      const c = paramControl({ ...def, options: names }, { get: () => get(def), set: v => { set(def, v); onAfter?.(); } });
      c.el.classList.add('kp-row', 'kp-choice');
      c.el.dataset.key = def.key;
      syncs.push(c.sync);
      list.appendChild(c.el);
      continue;
    }
    const Rg = rangeOf(def), row = document.createElement('div');
    row.className = 'kp-row';
    row.dataset.key = def.key;
    row.innerHTML = `
      <div class="kp-row-head">
        <span class="kp-name"></span>
        <button type="button" class="kp-val" title="Tocca per scrivere il valore esatto"></button>
      </div>
      <div class="kp-slider">
        <div class="kp-track" aria-hidden="true">
          <div class="kp-fill"></div>
          <div class="kp-thumb"></div>
        </div>
        <input type="range" class="kp-range" min="${Rg.min}" max="${Rg.max}" step="${Rg.step}" aria-label="${def.label.replace(/"/g, '&quot;')}">
      </div>`;

    const nameEl = row.querySelector('.kp-name');
    setMathText(nameEl, shortParamName(def));
    nameEl.title = def.label;

    const valBtn = row.querySelector('.kp-val');
    const zone = row.querySelector('.kp-slider');
    const track = row.querySelector('.kp-track');
    const range = row.querySelector('.kp-range');

    const formatVal = v => {
      const U = unitView(def.unit), d = unitDec(decimalsOf(def.step), U.f);
      return `${fmt(v * U.f, d)}${U.name ? ' ' + U.name : ''}`;
    };

    const sync = () => {
      const v = get(def);
      const span = (Rg.max - Rg.min) || 1;
      const f = Math.min(1, Math.max(0, (Rg.to(v) - Rg.min) / span));
      range.value = Rg.to(v);
      track.style.setProperty('--f', f.toFixed(4));
      if (!valBtn.querySelector('input')) valBtn.textContent = formatVal(v);
      if (activePop?.key === def.key) activePop.sync();
    };

    // Aggiornamento continuo a 60 fps (Pointer Events con setPointerCapture protetto per Safari/iPad).
    const pull = overPull(def, zone);   // corsa oltre il massimo (def.over)
    const setFromClientX = clientX => {
      const r = track.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
      const raw = def.min + f * (def.max - def.min);
      const st = def.step || 0;
      let v = st > 0 ? def.min + Math.round((raw - def.min) / st) * st : raw;
      if (st > 0) {
        const dec = (String(st).split('.')[1] || '').length;
        v = +v.toFixed(Math.min(10, dec + 1));
      }
      v = def.log ? Rg.from(1000 * f) : Math.min(def.max, Math.max(def.min, v));
      if (pull?.move(clientX, r.right, get(def) >= def.max)) return;
      if (v !== get(def)) {
        set(def, v);
        sync();
        onAfter?.();
      }
    };

    range.addEventListener('input', () => {
      const v = Rg.from(parseFloat(range.value));
      if (Number.isFinite(v)) { set(def, v); sync(); onAfter?.(); }
    });

    let activeId = null;
    zone.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      activeId = e.pointerId;
      zone.classList.add('dragging');
      range.classList.add('dragging');
      try { zone.setPointerCapture(activeId); } catch {}
      setFromClientX(e.clientX);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== activeId) return;
      e.stopPropagation();
      setFromClientX(e.clientX);
      e.preventDefault();
    });
    const endDrag = e => {
      if (e.pointerId !== activeId) return;
      const pid = activeId;
      activeId = null;
      pull?.end();
      zone.classList.remove('dragging');
      range.classList.remove('dragging');
      try { if (zone.hasPointerCapture?.(pid)) zone.releasePointerCapture(pid); } catch {}
      range.dispatchEvent(new Event('change', { bubbles: true }));
    };
    zone.addEventListener('pointerup', endDrag);
    zone.addEventListener('pointercancel', endDrag);
    zone.addEventListener('lostpointercapture', endDrag);

    // Tocco sul valore numerico per digitare un numero esatto (virgola o punto).
    valBtn.addEventListener('pointerdown', e => e.stopPropagation());
    valBtn.onclick = e => {
      e.stopPropagation();
      if (valBtn.querySelector('input')) return;
      const U = unitView(def.unit), d = unitDec(decimalsOf(def.step), U.f);
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.inputMode = 'decimal';
      inp.className = 'num-edit';
      inp.value = fmt(get(def) * U.f, d);
      valBtn.textContent = '';
      valBtn.appendChild(inp);
      inp.focus();
      inp.select();
      let done = false;
      const commit = ok => {
        if (done) return;
        done = true;
        const typed = parseNum(inp.value), v = typed == null ? null : typed / U.f;
        inp.remove();
        if (ok && v != null) {
          const lo = def.hardMin ?? (def.min > 0 ? def.min * 1e-3 : def.min < 0 ? -Infinity : 0);
          const hi = def.hardMax ?? Infinity;
          set(def, Math.min(hi, Math.max(lo, v)));
          onAfter?.();
        }
        sync();
      };
      inp.onkeydown = ev => {
        if (ev.key === 'Enter') commit(true);
        if (ev.key === 'Escape') commit(false);
        ev.stopPropagation();
      };
      inp.onblur = () => commit(true);
    };

    sync();
    syncs.push(sync);
    list.appendChild(row);
  }

  dock.append(head, list);
  el.appendChild(dock);
  el.classList.remove('hidden');
  applyCollapsed();
  watchKpHeight(el);
  return syncs;
}
