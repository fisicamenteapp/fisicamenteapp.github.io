// Motore matematico offline sicuro per «Funzioni e graficatore» (Analisi 1, Cap. 3–4).
// Parser a discesa ricorsiva: zero eval, zero new Function, 100% offline.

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

// Alias comodi (anche notazione italiana)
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

// Ordine decrescente di lunghezza per la scomposizione di prodotti impliciti attaccati (es. xsin -> x * sin)
const SPLIT_VOCAB = [...new Set([...ALL_FUNC_NAMES, 'pi', 'x', 'e'])]
  .sort((a, b) => b.length - a.length);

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
  // Valore assoluto semplice non annidato: |expr| -> abs(expr)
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
  if (low === 'x') return [{ type: 'var', value: 'x' }];
  if (low in CONSTS) return [{ type: 'const', value: low }];
  if (low in FUNCS) return [{ type: 'func', value: low }];
  if (low in FUNC_ALIASES) return [{ type: 'func', value: FUNC_ALIASES[low] }];

  // Tentativo di scomposizione (es. "xsin", "pix", "ex")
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
    if (matched === 'x') parts.push({ type: 'var', value: 'x' });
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
      // Notazione scientifica solo se seguita da segno/cifre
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

    // Operatori e parentesi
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

  // Inserisce la moltiplicazione implicita: 2x, 3sin(x), (x-1)(x+1), x(x+1), 2pi, sin(x)cos(x)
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
 * Compila un'espressione matematica di `x` in una funzione veloce e sicura `fn(x)`.
 * @param {string} raw Espressione scritta dall'utente (es. "2x^2 - 3", "sin(x)/x").
 * @returns {{ ok: boolean, raw: string, norm: string, fn: (x: number) => number, hasX?: boolean, error?: string }}
 */
export function compileExpr(raw) {
  const str = String(raw ?? '');
  const norm = normalizeInput(str);
  if (!norm) {
    return { ok: false, raw: str, norm: '', error: 'Inserisci un’espressione in x.', fn: () => NaN };
  }
  const lex = tokenize(norm);
  if (lex.error) {
    return { ok: false, raw: str, norm, error: lex.error, fn: () => NaN };
  }
  const tokens = lex.tokens;
  let pos = 0;
  let hasX = false;
  const peek = () => tokens[pos] ?? null;
  const take = () => tokens[pos++] ?? null;

  // addExpr := mulExpr (('+' | '-') mulExpr)*
  function parseAdd() {
    let left = parseMul();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = take().value;
      const right = parseMul();
      const l = left, r = right;
      left = op === '+' ? (x => l(x) + r(x)) : (x => l(x) - r(x));
    }
    return left;
  }

  // mulExpr := unary (('*' | '/') unary)*
  function parseMul() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = take().value;
      const right = parseUnary();
      const l = left, r = right;
      left = op === '*' ? (x => l(x) * r(x)) : (x => {
        const d = r(x);
        return d === 0 ? NaN : l(x) / d;
      });
    }
    return left;
  }

  // unary := ('+' | '-') unary | powExpr
  // Così -x^2 viene letto correttamente come -(x^2), come in matematica.
  function parseUnary() {
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = take().value;
      const inner = parseUnary();
      return op === '-' ? (x => -inner(x)) : inner;
    }
    return parsePow();
  }

  // powExpr := primary ('^' unary)?   (associativo a destra)
  function parsePow() {
    const base = parsePrimary();
    if (peek()?.type === 'op' && peek().value === '^') {
      take();
      const exp = parseUnary();
      return x => Math.pow(base(x), exp(x));
    }
    return base;
  }

  // primary := num | var | const | func '(' addExpr ')' | '(' addExpr ')'
  function parsePrimary() {
    const tok = peek();
    if (!tok) {
      throw new Error('Espressione incompleta: manca un numero, x o una parentesi.');
    }
    if (tok.type === 'num') {
      take();
      const v = tok.value;
      return () => v;
    }
    if (tok.type === 'var') {
      take();
      hasX = true;
      return x => x;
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
      return x => fn(arg(x));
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

  const safeFn = x => {
    const v = compiled(x);
    return Number.isFinite(v) ? v : NaN;
  };
  return { ok: true, raw: str, norm, fn: safeFn, hasX };
}

/**
 * Converte un'espressione semplice in LaTeX leggibile per KaTeX / mini-TeX.
 */
export function exprToTex(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  s = s.replace(/(\d)\.(\d)/g, '$1{,}$2')
    .replace(/(\d),(\d)/g, '$1{,}$2')
    .replace(/−/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/\|([^|]+)\|/g, '\\left|$1\\right|');
  s = s.replace(/\bpi\b|π/gi, '\\pi')
    .replace(/\*/g, '\\cdot ')
    .replace(/\b(arcsin|arccos|arctan|sinh|cosh|tanh|asin|acos|atan|sin|cos|tan|sen|tg|exp|ln|log)\b/gi, m => {
      const k = m.toLowerCase();
      if (k === 'sen') return '\\sin';
      if (k === 'tg') return '\\tan';
      if (k === 'asin') return '\\arcsin';
      if (k === 'acos') return '\\arccos';
      if (k === 'atan' || k === 'arctg') return '\\arctan';
      return '\\' + k;
    });
  // sqrt(...) -> \sqrt{...}, abs(...) -> |...|
  s = s.replace(/\bsqrt\s*\(([^()]+)\)/gi, '\\sqrt{$1}')
    .replace(/\babs\s*\(([^()]+)\)/gi, '|$1|');
  // Esponenti semplici: ^2 -> ^{2}, ^(-1) -> ^{-1}
  s = s.replace(/\^\(([^()]+)\)/g, '^{$1}')
    .replace(/\^(-?[a-zA-Z0-9]+)/g, '^{$1}');
  // Spaziatura attorno a + e - binari
  return s;
}

/* ================= Analisi numerica sul viewport ================= */

function isJumpDiscontinuity(fn, xa, ya, xb, yb, ySpan) {
  const dy = Math.abs(yb - ya);
  if (dy > ySpan * 4.2) return true;
  if (dy > ySpan * 0.9) {
    // Verifica se al punto medio il salto è un polo o un gradino ripido (non una curva regolare)
    const xm = 0.5 * (xa + xb);
    const ym = fn(xm);
    if (!Number.isFinite(ym)) return true;
    const lin = 0.5 * (ya + yb);
    // Se si inverte il segno con pendenza estrema (es. 1/x o tan(x)), campiona più fittamente
    if (Math.sign(ya) !== Math.sign(yb) && dy > ySpan * 1.1) {
      const y1 = fn(xa + (xb - xa) * 0.25);
      const y3 = fn(xa + (xb - xa) * 0.75);
      if (!Number.isFinite(y1) || !Number.isFinite(y3)) return true;
      const d1 = Math.abs(y1 - ya), dm = Math.abs(ym - y1), d3 = Math.abs(y3 - ym), d4 = Math.abs(yb - y3);
      if (Math.max(d1, dm, d3, d4) > ySpan * 0.85) return true;
    }
    if (Math.abs(ym - lin) > dy * 0.42 && dy > ySpan * 1.25) return true;
  }
  return false;
}

/**
 * Campionamento adattivo di y = fn(x) su [x0, x1] con gestione automatica
 * di discontinuità e asintoti verticali (es. 1/x, tan(x), ln(x)).
 * Ritorna una lista di polilinee `Array<Array<[number, number]>>`.
 */
export function sampleCurve(fn, x0, x1, y0, y1, opts = {}) {
  const baseN = opts.samples ?? 280;
  const maxDepth = opts.maxDepth ?? 3;
  const xSpan = Math.max(1e-6, x1 - x0);
  const ySpan = Math.max(1e-6, y1 - y0);
  const yPad = ySpan * (opts.clipPad ?? 4.0);
  const yLo = y0 - yPad;
  const yHi = y1 + yPad;
  const inRange = y => Number.isFinite(y) && y >= yLo && y <= yHi;

  const segments = [];
  let cur = [];
  const flush = () => {
    if (cur.length >= 2) segments.push(cur);
    cur = [];
  };

  function refine(xa, ya, xb, yb, depth) {
    const validA = inRange(ya);
    const validB = inRange(yb);

    if (!validA && !validB) {
      // Controllo veloce al centro se la curva rientra nella vista (es. picco stretto o asintoto doppio)
      if (depth < 1 && Number.isFinite(ya) === false && Number.isFinite(yb) === false) {
        flush();
        return;
      }
      if (depth < maxDepth) {
        const xm = 0.5 * (xa + xb);
        const ym = fn(xm);
        if (inRange(ym)) {
          refine(xa, ya, xm, ym, depth + 1);
          refine(xm, ym, xb, yb, depth + 1);
          return;
        }
      }
      flush();
      return;
    }

    if (validA !== validB) {
      if (depth < maxDepth + 1) {
        const xm = 0.5 * (xa + xb);
        const ym = fn(xm);
        refine(xa, ya, xm, ym, depth + 1);
        refine(xm, ym, xb, yb, depth + 1);
      } else {
        flush();
      }
      return;
    }

    // Entrambi validi: controlla salto / asintoto verticale
    if (isJumpDiscontinuity(fn, xa, ya, xb, yb, ySpan)) {
      if (depth < maxDepth + 1) {
        const xm = 0.5 * (xa + xb);
        const ym = fn(xm);
        if (inRange(ym)) {
          refine(xa, ya, xm, ym, depth + 1);
          refine(xm, ym, xb, yb, depth + 1);
        } else {
          flush();
        }
      } else {
        flush();
      }
      return;
    }

    // Suddivisione adattiva per curve ripide o molto curve
    const dy = Math.abs(yb - ya);
    if (depth < maxDepth && dy > ySpan * 0.14 && (xb - xa) > xSpan / 1800) {
      const xm = 0.5 * (xa + xb);
      const ym = fn(xm);
      const err = Math.abs(ym - 0.5 * (ya + yb));
      if (!inRange(ym) || err > ySpan * 0.015) {
        refine(xa, ya, xm, ym, depth + 1);
        refine(xm, ym, xb, yb, depth + 1);
        return;
      }
    }

    if (cur.length === 0) cur.push([xa, ya]);
    cur.push([xb, yb]);
  }

  let prevX = x0;
  let prevY = fn(x0);
  for (let i = 1; i <= baseN; i++) {
    const x = x0 + (i / baseN) * xSpan;
    const y = fn(x);
    refine(prevX, prevY, x, y, 0);
    prevX = x;
    prevY = y;
  }
  flush();
  return segments;
}

function bisectRoot(fn, a, b, fa, fb) {
  let lo = a, hi = b, flo = fa, fhi = fb;
  for (let i = 0; i < 42; i++) {
    const m = 0.5 * (lo + hi);
    const fm = fn(m);
    if (!Number.isFinite(fm)) return null;
    if (Math.abs(fm) < 1e-11 || Math.abs(hi - lo) < 1e-11) {
      lo = hi = m;
      break;
    }
    if (Math.sign(flo) === Math.sign(fm)) {
      lo = m; flo = fm;
    } else {
      hi = m; fhi = fm;
    }
  }
  const r = 0.5 * (lo + hi);
  const fr = fn(r);
  if (!Number.isFinite(fr)) return null;
  // Scarta i falsi cambi di segno attorno a un polo (es. 1/x o tan(x))
  const scale = Math.max(1, Math.abs(fa), Math.abs(fb));
  if (Math.abs(fr) > Math.min(0.02, scale * 1e-3)) return null;
  // Verifica continuità locale attorno alla radice
  const h = Math.max(1e-6, (b - a) * 0.02);
  const fl = fn(r - h), fh = fn(r + h);
  if (!Number.isFinite(fl) || !Number.isFinite(fh)) return null;
  // Intorno a un polo (es. tan(x) in π/2) i valori esplodono anche se |fr| è piccolo per arrotondamento
  if (Math.max(Math.abs(fl), Math.abs(fh)) > Math.max(50, Math.abs(fa) * 4, Math.abs(fb) * 4)) return null;
  if (Math.abs(fh - fl) > 5 && Math.abs(fr) > 1e-4) return null;
  return r;
}

function refineMinAbs(fn, a, b) {
  const phi = 0.6180339887498949;
  let x1 = b - phi * (b - a);
  let x2 = a + phi * (b - a);
  let f1 = Math.abs(fn(x1));
  let f2 = Math.abs(fn(x2));
  for (let i = 0; i < 36; i++) {
    if (!Number.isFinite(f1) || !Number.isFinite(f2)) return null;
    if (f1 < f2) {
      b = x2; x2 = x1; f2 = f1;
      x1 = b - phi * (b - a); f1 = Math.abs(fn(x1));
    } else {
      a = x1; x1 = x2; f1 = f2;
      x2 = a + phi * (b - a); f2 = Math.abs(fn(x2));
    }
  }
  const x = 0.5 * (a + b);
  const y = fn(x);
  return Number.isFinite(y) && Math.abs(y) < 1e-4 ? x : null;
}

/**
 * Trova numericamente gli zeri di fn(x) = 0 in [x0, x1] (bisezione + minimi tangenti).
 */
export function findRoots(fn, x0, x1, { max = 12, samples = 320 } = {}) {
  if (!(x1 > x0)) return [];
  const dx = (x1 - x0) / samples;
  const xs = new Array(samples + 1);
  const ys = new Array(samples + 1);
  for (let i = 0; i <= samples; i++) {
    const x = x0 + i * dx;
    xs[i] = x;
    ys[i] = fn(x);
  }

  const roots = [];
  const minSep = (x1 - x0) * 0.008;
  const pushRoot = r => {
    if (r == null || !Number.isFinite(r) || r < x0 - 1e-9 || r > x1 + 1e-9) return;
    const clamped = Math.min(x1, Math.max(x0, r));
    const clean = Math.abs(clamped) < 1e-9 ? 0 : clamped;
    if (roots.some(prev => Math.abs(prev - clean) < minSep)) return;
    roots.push(clean);
  };

  for (let i = 0; i < samples; i++) {
    const a = xs[i], b = xs[i + 1];
    const fa = ys[i], fb = ys[i + 1];
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) continue;

    if (Math.abs(fa) < 1e-9) {
      pushRoot(a);
      continue;
    }
    if (fa * fb < 0) {
      const r = bisectRoot(fn, a, b, fa, fb);
      if (r != null) pushRoot(r);
      continue;
    }
    // Zeri tangenti (es. x^2 = 0 o (x-1)^2 = 0): minimo locale di |f|
    if (i > 0 && Number.isFinite(ys[i - 1])) {
      const absPrev = Math.abs(ys[i - 1]);
      const absCur = Math.abs(fa);
      const absNext = Math.abs(fb);
      if (absCur <= absPrev && absCur <= absNext && absCur < 0.08) {
        const r = refineMinAbs(fn, xs[i - 1], b);
        if (r != null) pushRoot(r);
      }
    }
  }
  if (Number.isFinite(ys[samples]) && Math.abs(ys[samples]) < 1e-9) {
    pushRoot(xs[samples]);
  }
  roots.sort((a, b) => a - b);
  return roots.slice(0, max);
}

/**
 * Trova numericamente le intersezioni f(x) = g(x) nel viewport [x0, x1].
 */
export function findIntersections(fn, gfn, x0, x1, opts = {}) {
  const diff = x => {
    const a = fn(x), b = gfn(x);
    return Number.isFinite(a) && Number.isFinite(b) ? a - b : NaN;
  };
  const xs = findRoots(diff, x0, x1, opts);
  const out = [];
  for (const x of xs) {
    const y1 = fn(x), y2 = gfn(x);
    if (Number.isFinite(y1) && Number.isFinite(y2) && Math.abs(y1 - y2) < 1e-2) {
      out.push({ x, y: 0.5 * (y1 + y2) });
    }
  }
  return out;
}

/**
 * Test della retta orizzontale: trova tutte le controimmagini x_k tali che f(x_k) = y0 in [x0, x1].
 */
export function findPreimages(fn, y0, x0, x1, opts = {}) {
  return findRoots(x => fn(x) - y0, x0, x1, opts);
}

/* ================= Catalogo di funzioni elementari ================= */

export const ELEMENTARY = {
  linear: {
    id: 'linear',
    label: 'Lineare: x',
    shortTex: 'x',
    expr: 'x',
    fn: x => x,
    invFn: y => y,
    invTex: 'x',
    invNote: 'Biiettiva su \\mathbb{R}',
    injective: true,
    defaultView: { xmin: -5, xmax: 5, ymin: -3.6, ymax: 3.6 },
  },
  quad: {
    id: 'quad',
    label: 'Parabola: x²',
    shortTex: 'x^{2}',
    expr: 'x^2',
    fn: x => x * x,
    invFn: y => (y >= 0 ? Math.sqrt(y) : NaN),
    invTex: '\\sqrt{x}',
    invNote: 'Su x \\ge 0',
    injective: false,
    defaultView: { xmin: -4.5, xmax: 4.5, ymin: -2.0, ymax: 5.5 },
  },
  cubic: {
    id: 'cubic',
    label: 'Cubica: x³',
    shortTex: 'x^{3}',
    expr: 'x^3',
    fn: x => x * x * x,
    invFn: y => Math.cbrt(y),
    invTex: 'x^{1/3}',
    invNote: 'Biiettiva su \\mathbb{R}',
    injective: true,
    defaultView: { xmin: -4.2, xmax: 4.2, ymin: -3.8, ymax: 3.8 },
  },
  abs: {
    id: 'abs',
    label: 'Valore assoluto: |x|',
    shortTex: '|x|',
    expr: 'abs(x)',
    fn: x => Math.abs(x),
    invFn: y => (y >= 0 ? y : NaN),
    invTex: 'x',
    invNote: 'Solo su x \\ge 0',
    injective: false,
    defaultView: { xmin: -4.8, xmax: 4.8, ymin: -1.8, ymax: 4.8 },
  },
  recip: {
    id: 'recip',
    label: 'Reciproca: 1/x',
    shortTex: '\\frac{1}{x}',
    expr: '1/x',
    fn: x => (Math.abs(x) < 1e-12 ? NaN : 1 / x),
    invFn: y => (Math.abs(y) < 1e-12 ? NaN : 1 / y),
    invTex: '\\frac{1}{x}',
    invNote: 'Coincide con f (involuzione)',
    injective: true,
    defaultView: { xmin: -5, xmax: 5, ymin: -4, ymax: 4 },
  },
  sqrt: {
    id: 'sqrt',
    label: 'Radice: √x',
    shortTex: '\\sqrt{x}',
    expr: 'sqrt(x)',
    fn: x => (x >= 0 ? Math.sqrt(x) : NaN),
    invFn: y => (y >= 0 ? y * y : NaN),
    invTex: 'x^{2}',
    invNote: 'Su x \\ge 0',
    injective: true,
    defaultView: { xmin: -2.2, xmax: 6.2, ymin: -1.8, ymax: 4.5 },
  },
  exp: {
    id: 'exp',
    label: 'Esponenziale: eˣ',
    shortTex: 'e^{x}',
    expr: 'exp(x)',
    fn: x => Math.exp(x),
    invFn: y => (y > 0 ? Math.log(y) : NaN),
    invTex: '\\ln x',
    invNote: 'Inversa definita su x > 0',
    injective: true,
    defaultView: { xmin: -4.2, xmax: 4.6, ymin: -2.6, ymax: 5.2 },
  },
  ln: {
    id: 'ln',
    label: 'Logaritmo: ln(x)',
    shortTex: '\\ln x',
    expr: 'ln(x)',
    fn: x => (x > 0 ? Math.log(x) : NaN),
    invFn: y => Math.exp(y),
    invTex: 'e^{x}',
    invNote: 'Inversa definita su \\mathbb{R}',
    injective: true,
    defaultView: { xmin: -2.6, xmax: 6.0, ymin: -3.4, ymax: 3.4 },
  },
  sin: {
    id: 'sin',
    label: 'Seno: sin(x)',
    shortTex: '\\sin x',
    expr: 'sin(x)',
    fn: x => Math.sin(x),
    invFn: y => (y >= -1 && y <= 1 ? Math.asin(y) : NaN),
    invTex: '\\arcsin x',
    invNote: 'Su [-\\pi/2, \\pi/2]',
    injective: false,
    defaultView: { xmin: -6.6, xmax: 6.6, ymin: -2.8, ymax: 2.8 },
  },
  cos: {
    id: 'cos',
    label: 'Coseno: cos(x)',
    shortTex: '\\cos x',
    expr: 'cos(x)',
    fn: x => Math.cos(x),
    invFn: y => (y >= -1 && y <= 1 ? Math.acos(y) : NaN),
    invTex: '\\arccos x',
    invNote: 'Su [0, \\pi]',
    injective: false,
    defaultView: { xmin: -6.6, xmax: 6.6, ymin: -2.8, ymax: 2.8 },
  },
  tan: {
    id: 'tan',
    label: 'Tangente: tan(x)',
    shortTex: '\\tan x',
    expr: 'tan(x)',
    fn: x => Math.tan(x),
    invFn: y => Math.atan(y),
    invTex: '\\arctan x',
    invNote: 'Su (-\\pi/2, \\pi/2)',
    injective: false,
    defaultView: { xmin: -5.2, xmax: 5.2, ymin: -4.2, ymax: 4.2 },
  },
};

export const ELEMENTARY_LIST = Object.values(ELEMENTARY);
