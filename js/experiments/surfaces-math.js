// Motore matematico offline sicuro per «Superfici z = f(x, y)» (Analisi 2).
// Parser a discesa ricorsiva per 2 variabili: zero eval, zero new Function, 100% offline.
// Include: derivate parziali numeriche, campionamento su griglia e Marching Squares.

const CONSTS = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  exp: Math.exp,
  ln: Math.log,
  log: x => Math.log10(x),
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
};

// Alias italiani e sinonimi diffusi
const FUNC_ALIASES = {
  sen: 'sin',
  tg: 'tan',
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  arctg: 'atan',
  arcsen: 'asin',
  sgn: 'sign',
};

const ALL_FUNC_NAMES = Object.keys(FUNCS).concat(Object.keys(FUNC_ALIASES))
  .sort((a, b) => b.length - a.length);

// Ordine decrescente di lunghezza per scomporre prodotti impliciti attaccati (es. 2xy, xsin, r^2)
const SPLIT_VOCAB = [...new Set([...ALL_FUNC_NAMES, 'pi', 'x', 'y', 'r', 'e'])]
  .sort((a, b) => b.length - a.length);

export const SURFACE_PRESETS = [
  { id: 'waves', label: 'Onde', expr: '2*sin(r)/(r+0.4)', range: 4.0, cLevel: 0.5, x0: 1.0, y0: 0.8 },
  { id: 'paraboloid', label: 'Paraboloide', expr: '(x^2+y^2)/4', range: 3.5, cLevel: 1.2, x0: 1.2, y0: 1.0 },
  { id: 'saddle', label: 'Sella', expr: '(x^2-y^2)/3', range: 3.5, cLevel: 0.5, x0: 1.2, y0: 0.6 },
  { id: 'gaussian', label: 'Gaussiana', expr: '2.4*exp(-(x^2+y^2)/4)', range: 3.5, cLevel: 1.2, x0: 1.1, y0: 0.9 },
  { id: 'cone', label: 'Cono', expr: 'sqrt(x^2+y^2)', range: 3.5, cLevel: 1.5, x0: 1.2, y0: 0.9 },
  { id: 'ripples', label: 'Increspature', expr: 'sin(x)*cos(y)', range: 4.0, cLevel: 0.4, x0: 0.8, y0: 0.6 },
];

// Rampa di quota condivisa fra 3D e 2D (blu profondo → ciano → smeraldo → oro → corallo)
export const SURFACE_RAMP_DARK = ['#1C3E73', '#29ABCA', '#5CD0B3', '#F0C84B', '#E55A4E'];
export const SURFACE_RAMP_LIGHT = ['#1E427A', '#197D9B', '#1F8A6B', '#C98A12', '#C23B2B'];

function parseHexRGB(hex) {
  const h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
  if (h.length === 3) {
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rampRGB(t, dark = true) {
  const ramp = dark ? SURFACE_RAMP_DARK : SURFACE_RAMP_LIGHT;
  const u = Math.max(0, Math.min(1, t)) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(u));
  const f = u - i;
  const a = parseHexRGB(ramp[i]);
  const b = parseHexRGB(ramp[i + 1]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function rampHex(t, dark = true) {
  const [r, g, b] = rampRGB(t, dark);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

function normalizeInput(raw) {
  let s = String(raw ?? '').trim();
  // Virgola decimale italiana tra cifre (es. 0,5x -> 0.5x)
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  // Simboli tipografici comuni
  s = s.replace(/[−–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/√\s*\(/g, 'sqrt(')
    .replace(/√\s*([a-zA-Z0-9.]+)/g, 'sqrt($1)');
  // Valore assoluto semplice |expr| -> abs(expr)
  let prev;
  let guard = 0;
  do {
    prev = s;
    s = s.replace(/\|([^|]+)\|/g, 'abs($1)');
    guard++;
  } while (s !== prev && guard < 8);
  return s;
}

function splitIdentifier(ident) {
  const low = ident.toLowerCase();
  if (low === 'x' || low === 'y' || low === 'r') return [{ type: 'var', value: low }];
  if (low in CONSTS) return [{ type: 'const', value: low }];
  if (low in FUNCS) return [{ type: 'func', value: low }];
  if (low in FUNC_ALIASES) return [{ type: 'func', value: FUNC_ALIASES[low] }];

  const parts = [];
  let pos = 0;
  while (pos < low.length) {
    let matched = null;
    for (const w of SPLIT_VOCAB) {
      if (low.startsWith(w, pos)) {
        matched = w;
        break;
      }
    }
    if (!matched) return null;
    if (matched === 'x' || matched === 'y' || matched === 'r') parts.push({ type: 'var', value: matched });
    else if (matched in CONSTS) parts.push({ type: 'const', value: matched });
    else if (matched in FUNCS) parts.push({ type: 'func', value: matched });
    else parts.push({ type: 'func', value: FUNC_ALIASES[matched] });
    pos += matched.length;
  }
  return parts;
}

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Numeri (interi, decimali, notazione scientifica es. 1e-3)
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] ?? ''))) {
      let j = i;
      let hasDot = false;
      while (j < src.length) {
        const c = src[j];
        if (/\d/.test(c)) j++;
        else if (c === '.' && !hasDot) { hasDot = true; j++; }
        else break;
      }
      if ((src[j] === 'e' || src[j] === 'E') && (/[+-]/.test(src[j + 1] ?? '') && /\d/.test(src[j + 2] ?? '') || /\d/.test(src[j + 1] ?? ''))) {
        let k = j + 1;
        if (src[k] === '+' || src[k] === '-') k++;
        while (k < src.length && /\d/.test(src[k])) k++;
        j = k;
      }
      const num = parseFloat(src.slice(i, j));
      if (!Number.isFinite(num)) {
        return { error: `Numero non valido: «${src.slice(i, j)}»` };
      }
      tokens.push({ type: 'num', value: num });
      i = j;
      continue;
    }

    // Identificatori
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
      const word = src.slice(i, j);
      const split = splitIdentifier(word);
      if (!split) {
        return { error: `Simbolo o funzione sconosciuta: «${word}»` };
      }
      for (const tok of split) tokens.push(tok);
      i = j;
      continue;
    }

    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') { tokens.push({ type: 'lparen', value: '(' }); i++; continue; }
    if (ch === ')') { tokens.push({ type: 'rparen', value: ')' }); i++; continue; }
    if (ch === '|') return { error: 'Barre verticali |…| non bilanciate: usa abs(…) o chiudi entrambe le barre.' };
    return { error: `Carattere non ammesso: «${ch}»` };
  }

  // Moltiplicazione implicita: 2xy, x sin(y), (x+y)(x-y), 2pi, r^2, sin(x)cos(y)
  const out = [];
  const isLeftFactor = t => t && (t.type === 'num' || t.type === 'var' || t.type === 'const' || t.type === 'rparen');
  const isRightFactor = t => t && (t.type === 'num' || t.type === 'var' || t.type === 'const' || t.type === 'func' || t.type === 'lparen');
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (isLeftFactor(prev) && isRightFactor(cur)) {
      out.push({ type: 'op', value: '*' });
    }
    out.push(cur);
  }
  return { tokens: out };
}

/**
 * Compila un'espressione matematica f(x, y) in una funzione veloce e sicura fn(x, y).
 * Supporta `x`, `y`, `r` (alias automatico di sqrt(x^2 + y^2)).
 */
export function compileSurface(raw) {
  const str = String(raw ?? '');
  const norm = normalizeInput(str);
  if (!norm) {
    return { ok: false, raw: str, norm: '', error: 'Inserisci un’espressione in x e y.', fn: () => NaN };
  }
  const lex = tokenize(norm);
  if (lex.error) {
    return { ok: false, raw: str, norm, error: lex.error, fn: () => NaN };
  }
  const tokens = lex.tokens;
  let pos = 0;
  let hasX = false;
  let hasY = false;
  let hasR = false;
  const peek = () => tokens[pos] ?? null;
  const take = () => tokens[pos++] ?? null;

  function parseAdd() {
    let left = parseMul();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = take().value;
      const right = parseMul();
      const l = left, r = right;
      left = op === '+' ? ((x, y) => l(x, y) + r(x, y)) : ((x, y) => l(x, y) - r(x, y));
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = take().value;
      const right = parseUnary();
      const l = left, r = right;
      left = op === '*' ? ((x, y) => l(x, y) * r(x, y)) : ((x, y) => {
        const d = r(x, y);
        return d === 0 ? NaN : l(x, y) / d;
      });
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = take().value;
      const inner = parseUnary();
      return op === '-' ? ((x, y) => -inner(x, y)) : inner;
    }
    return parsePow();
  }

  function parsePow() {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      take();
      const exp = parseUnary();
      return (x, y) => Math.pow(base(x, y), exp(x, y));
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Espressione incompleta: manca un numero, x, y o una parentesi.');
    }
    if (tok.type === 'num') {
      take();
      const v = tok.value;
      return () => v;
    }
    if (tok.type === 'var') {
      take();
      if (tok.value === 'x') { hasX = true; return x => x; }
      if (tok.value === 'y') { hasY = true; return (_x, y) => y; }
      hasR = true;
      return (x, y) => Math.hypot(x, y);
    }
    if (tok.type === 'const') {
      take();
      const v = CONSTS[tok.value];
      return () => v;
    }
    if (tok.type === 'func') {
      take();
      const fn = FUNCS[tok.value];
      if (peek()?.type !== 'lparen') {
        throw new Error(`Dopo «${tok.value}» servono le parentesi, es. ${tok.value}(x).`);
      }
      take();
      const arg = parseAdd();
      if (peek()?.type !== 'rparen') {
        throw new Error(`Parentesi «)» mancante dopo ${tok.value}(…).`);
      }
      take();
      return (x, y) => fn(arg(x, y));
    }
    if (tok.type === 'lparen') {
      take();
      const expr = parseAdd();
      if (peek()?.type !== 'rparen') {
        throw new Error('Parentesi «)» mancante.');
      }
      take();
      return expr;
    }
    if (tok.type === 'rparen') {
      throw new Error('Parentesi «)» di troppo.');
    }
    throw new Error(`Operatore inatteso: «${tok.value}».`);
  }

  let compiled;
  try {
    compiled = parseAdd();
    if (pos < tokens.length) {
      const rem = tokens[pos];
      throw new Error(`Sintassi non valida vicino a «${rem.value}».`);
    }
  } catch (err) {
    return { ok: false, raw: str, norm, error: err.message, fn: () => NaN };
  }

  const safeFn = (x, y) => {
    const v = compiled(x, y);
    return Number.isFinite(v) ? v : NaN;
  };
  return { ok: true, raw: str, norm, fn: safeFn, hasX, hasY, hasR };
}

/**
 * Converte un'espressione 2D in LaTeX pulito compatibile con KaTeX e mini-TeX.
 */
export function surfaceExprToTex(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/(\d)\.(\d)/g, '$1{,}$2')
    .replace(/(\d),(\d)/g, '$1{,}$2')
    .replace(/−/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\|([^|]+)\|/g, '|$1|');
  s = s.replace(/\bpi\b|π/gi, '\\pi')
    .replace(/\*/g, '\\cdot ')
    .replace(/\b(arcsin|arccos|arctan|arcsen|arctg|sinh|cosh|tanh|asin|acos|atan|sin|cos|tan|sen|tg|exp|ln|log)\b/gi, m => {
      const k = m.toLowerCase();
      if (k === 'sen') return '\\sin';
      if (k === 'tg') return '\\tan';
      if (k === 'asin' || k === 'arcsen') return '\\arcsin';
      if (k === 'acos') return '\\arccos';
      if (k === 'atan' || k === 'arctg') return '\\arctan';
      return '\\' + k;
    });
  s = s.replace(/\bsqrt\s*\(([^()]+)\)/gi, '\\sqrt{$1}')
    .replace(/\babs\s*\(([^()]+)\)/gi, '|$1|');
  s = s.replace(/\^\(([^()]+)\)/g, '^{$1}')
    .replace(/\^(-?[a-zA-Z0-9]+)/g, '^{$1}');
  return s;
}

/**
 * Derivate parziali numeriche accurate con differenze centrali in (x0, y0).
 */
export function partials(fn, x0, y0, h = 1e-4) {
  const z0 = fn(x0, y0);
  if (!Number.isFinite(z0)) {
    return { ok: false, z0: NaN, fx: NaN, fy: NaN, gradNorm: NaN };
  }
  const fxP = fn(x0 + h, y0), fxM = fn(x0 - h, y0);
  const fyP = fn(x0, y0 + h), fyM = fn(x0, y0 - h);

  let fx = NaN;
  if (Number.isFinite(fxP) && Number.isFinite(fxM)) fx = (fxP - fxM) / (2 * h);
  else if (Number.isFinite(fxP)) fx = (fxP - z0) / h;
  else if (Number.isFinite(fxM)) fx = (z0 - fxM) / h;

  let fy = NaN;
  if (Number.isFinite(fyP) && Number.isFinite(fyM)) fy = (fyP - fyM) / (2 * h);
  else if (Number.isFinite(fyP)) fy = (fyP - z0) / h;
  else if (Number.isFinite(fyM)) fy = (z0 - fyM) / h;

  const ok = Number.isFinite(fx) && Number.isFinite(fy);
  return {
    ok,
    z0,
    fx: Number.isFinite(fx) ? fx : NaN,
    fy: Number.isFinite(fy) ? fy : NaN,
    gradNorm: ok ? Math.hypot(fx, fy) : NaN,
  };
}

/**
 * Campiona z = fn(x, y) su una griglia regolare [xmin, xmax] × [ymin, ymax].
 * Calcola anche i limiti puliti zLo/zHi per la rampa colore.
 */
export function sampleGrid(fn, xmin, xmax, ymin, ymax, nx = 56, ny = 56, zClip = 6.0) {
  const xs = new Float32Array(nx);
  const ys = new Float32Array(ny);
  const z = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) xs[i] = xmin + (i / (nx - 1)) * (xmax - xmin);
  for (let j = 0; j < ny; j++) ys[j] = ymin + (j / (ny - 1)) * (ymax - ymin);

  let zMin = Infinity;
  let zMax = -Infinity;
  const finiteVals = [];
  for (let j = 0; j < ny; j++) {
    const y = ys[j];
    const row = j * nx;
    for (let i = 0; i < nx; i++) {
      const v = fn(xs[i], y);
      if (Number.isFinite(v) && Math.abs(v) <= zClip) {
        z[row + i] = v;
        if (v < zMin) zMin = v;
        if (v > zMax) zMax = v;
        finiteVals.push(v);
      } else {
        z[row + i] = NaN;
      }
    }
  }

  if (!finiteVals.length) {
    return { xs, ys, z, nx, ny, xmin, xmax, ymin, ymax, zClip, zMin: -1, zMax: 1, zLo: -1, zHi: 1, valid: false };
  }

  // Percentili robusti (1%–99%) per evitare che un picco isolato schiacci il contrasto cromatico
  finiteVals.sort((a, b) => a - b);
  let zLo = finiteVals[Math.floor(finiteVals.length * 0.01)];
  let zHi = finiteVals[Math.ceil(finiteVals.length * 0.99) - 1];
  if (!(zHi - zLo > 1e-4)) {
    const m = 0.5 * (zLo + zHi);
    zLo = m - 1;
    zHi = m + 1;
  }
  return { xs, ys, z, nx, ny, xmin, xmax, ymin, ymax, zClip, zMin, zMax, zLo, zHi, valid: true };
}

/**
 * Calcola una scala pulita di livelli di contorno compresi tra zLo e zHi.
 */
export function niceLevels(zLo, zHi, target = 10) {
  if (!Number.isFinite(zLo) || !Number.isFinite(zHi) || zHi - zLo < 1e-4) return [];
  const rawStep = (zHi - zLo) / Math.max(2, target);
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const rel = rawStep / mag;
  const nice = rel <= 1.2 ? 1 : rel <= 2.4 ? 2 : rel <= 3.5 ? 2.5 : rel <= 6.5 ? 5 : 10;
  const step = nice * mag;
  const start = Math.ceil((zLo + step * 0.15) / step) * step;
  const levels = [];
  for (let v = start; v <= zHi - step * 0.1; v += step) {
    levels.push(Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6));
    if (levels.length >= 24) break;
  }
  return levels;
}

/**
 * Concatena segmenti [[x0,y0],[x1,y1]] in polilinee continue per un rendering fluido.
 */
function chainSegments(segments) {
  if (!segments.length) return [];
  const eps = 1e-4;
  const key = p => `${Math.round(p[0] / eps)},${Math.round(p[1] / eps)}`;
  const adj = new Map();
  const add = (k, idx) => {
    let list = adj.get(k);
    if (!list) { list = []; adj.set(k, list); }
    list.push(idx);
  };
  for (let i = 0; i < segments.length; i++) {
    add(key(segments[i][0]), i);
    add(key(segments[i][1]), i);
  }
  const used = new Uint8Array(segments.length);
  const polylines = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segments[i][0], segments[i][1]];

    // Estendi in avanti
    while (true) {
      const endK = key(line[line.length - 1]);
      const cand = adj.get(endK);
      let nextIdx = -1;
      if (cand) {
        for (const ci of cand) {
          if (!used[ci]) { nextIdx = ci; break; }
        }
      }
      if (nextIdx < 0) break;
      used[nextIdx] = 1;
      const s = segments[nextIdx];
      line.push(key(s[0]) === endK ? s[1] : s[0]);
    }

    // Estendi all'indietro
    const back = [];
    while (true) {
      const startK = key(back.length ? back[back.length - 1] : line[0]);
      const cand = adj.get(startK);
      let prevIdx = -1;
      if (cand) {
        for (const ci of cand) {
          if (!used[ci]) { prevIdx = ci; break; }
        }
      }
      if (prevIdx < 0) break;
      used[prevIdx] = 1;
      const s = segments[prevIdx];
      back.push(key(s[0]) === startK ? s[1] : s[0]);
    }

    if (back.length) {
      back.reverse();
      polylines.push(back.concat(line));
    } else {
      polylines.push(line);
    }
  }
  return polylines;
}

/**
 * Estrattore Marching Squares con disambiguazione delle selle.
 * Accetta (grid, levels) oppure (grid, xs, ys, levels).
 * Restituisce Array<{ level, segments, polylines }>.
 */
export function extractContours(grid, xsOrLevels, maybeYs, maybeLevels) {
  let xs, ys, levels, z, nx, ny;
  if (Array.isArray(xsOrLevels) && maybeYs === undefined) {
    xs = grid.xs;
    ys = grid.ys;
    z = grid.z;
    nx = grid.nx;
    ny = grid.ny;
    levels = xsOrLevels;
  } else {
    xs = xsOrLevels;
    ys = maybeYs;
    levels = maybeLevels ?? [];
    if (grid?.z) {
      z = grid.z;
      nx = grid.nx ?? xs.length;
      ny = grid.ny ?? ys.length;
    } else {
      z = grid;
      nx = xs.length;
      ny = ys.length;
    }
  }
  if (!z || !levels?.length) return [];

  const interp = (a, b, va, vb, c) => {
    const dv = vb - va;
    if (Math.abs(dv) < 1e-12) return 0.5 * (a + b);
    const t = Math.max(0, Math.min(1, (c - va) / dv));
    return a + (b - a) * t;
  };

  const results = [];
  for (const level of levels) {
    if (!Number.isFinite(level)) continue;
    const segments = [];
    for (let j = 0; j < ny - 1; j++) {
      const y0 = ys[j], y1 = ys[j + 1];
      const r0 = j * nx, r1 = (j + 1) * nx;
      for (let i = 0; i < nx - 1; i++) {
        const v0 = z[r0 + i];       // bottom-left (x0, y0)
        const v1 = z[r0 + i + 1];   // bottom-right (x1, y0)
        const v2 = z[r1 + i + 1];   // top-right (x1, y1)
        const v3 = z[r1 + i];       // top-left (x0, y1)
        if (!Number.isFinite(v0) || !Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) {
          continue;
        }
        const mask =
          (v0 >= level ? 1 : 0) |
          (v1 >= level ? 2 : 0) |
          (v2 >= level ? 4 : 0) |
          (v3 >= level ? 8 : 0);
        if (mask === 0 || mask === 15) continue;

        const x0 = xs[i], x1 = xs[i + 1];
        // Punti sui 4 bordi della cella: 0=bottom, 1=right, 2=top, 3=left
        const e0 = () => [interp(x0, x1, v0, v1, level), y0];
        const e1 = () => [x1, interp(y0, y1, v1, v2, level)];
        const e2 = () => [interp(x0, x1, v3, v2, level), y1];
        const e3 = () => [x0, interp(y0, y1, v0, v3, level)];

        switch (mask) {
          case 1:
          case 14: segments.push([e3(), e0()]); break;
          case 2:
          case 13: segments.push([e0(), e1()]); break;
          case 3:
          case 12: segments.push([e3(), e1()]); break;
          case 4:
          case 11: segments.push([e1(), e2()]); break;
          case 5: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= level) { segments.push([e3(), e2()]); segments.push([e0(), e1()]); }
            else { segments.push([e3(), e0()]); segments.push([e1(), e2()]); }
            break;
          }
          case 6:
          case 9: segments.push([e0(), e2()]); break;
          case 7:
          case 8: segments.push([e3(), e2()]); break;
          case 10: {
            const center = 0.25 * (v0 + v1 + v2 + v3);
            if (center >= level) { segments.push([e3(), e0()]); segments.push([e1(), e2()]); }
            else { segments.push([e3(), e2()]); segments.push([e0(), e1()]); }
            break;
          }
        }
      }
    }
    results.push({
      level,
      segments,
      polylines: chainSegments(segments),
    });
  }
  return results;
}
