// Formattazione LaTeX universale per etichette, chip, menu e pillole di Fisicamente.
// Converte simboli greci, variabili latine con pedice/apice, relazioni e mini-formule
// in vero LaTeX Computer Modern tramite window.katex (100% offline, cache in memoria).
// Regola d'oro: ZERO falsi positivi su parole italiane normali, unità di misura o sigle.

const CACHE_LIMIT = 600;
const htmlCache = new Map();
let styleInjected = false;

function injectStyle() {
  if (styleInjected || typeof document === 'undefined') return;
  styleInjected = true;
  if (document.getElementById('ml-tex-style')) return;
  const st = document.createElement('style');
  st.id = 'ml-tex-style';
  // Allinea verticalmente e come occhio medio i simboli KaTeX al font di sistema UI.
  st.textContent = '.ml-tex{font-size:1.04em;line-height:1}.ml-tex .katex{font-size:1em;line-height:1}.ml-tex .katex-html{line-height:1}';
  document.head.appendChild(st);
}

function escHTML(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function getKatex() {
  if (typeof window !== 'undefined' && window.katex && typeof window.katex.renderToString === 'function') {
    return window.katex;
  }
  if (typeof globalThis !== 'undefined' && globalThis.katex && typeof globalThis.katex.renderToString === 'function') {
    return globalThis.katex;
  }
  return null;
}

function renderTex(tex, fallback) {
  const k = getKatex();
  if (!k) return escHTML(fallback ?? tex);
  try {
    return `<span class="ml-tex">${k.renderToString(tex, { throwOnError: false, displayMode: false })}</span>`;
  } catch {
    return escHTML(fallback ?? tex);
  }
}

function cacheSet(key, val) {
  if (htmlCache.size >= CACHE_LIMIT) {
    const first = htmlCache.keys().next().value;
    htmlCache.delete(first);
  }
  htmlCache.set(key, val);
}

// ── Tabelle Unicode → LaTeX ────────────────────────────────────────────────

const GREEK = {
  'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta',
  'ε': '\\varepsilon', 'ζ': '\\zeta', 'η': '\\eta', 'θ': '\\theta',
  'ι': '\\iota', 'κ': '\\kappa', 'λ': '\\lambda', 'μ': '\\mu',
  'ν': '\\nu', 'ξ': '\\xi', 'π': '\\pi', 'ρ': '\\rho',
  'σ': '\\sigma', 'τ': '\\tau', 'υ': '\\upsilon', 'φ': '\\varphi',
  'χ': '\\chi', 'ψ': '\\psi', 'ω': '\\omega',
  'Γ': '\\Gamma', 'Δ': '\\Delta', 'Θ': '\\Theta', 'Λ': '\\Lambda',
  'Ξ': '\\Xi', 'Π': '\\Pi', 'Σ': '\\Sigma', 'Υ': '\\Upsilon',
  'Φ': '\\Phi', 'Ψ': '\\Psi', 'Ω': '\\Omega',
};

const SUB_MAP = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')',
  'ᵢ': 'i', 'ₙ': 'n', 'ₖ': 'k', 'ₘ': 'm', 'ₚ': 'p',
  'ₛ': 's', 'ₜ': 't', 'ₓ': 'x', 'ⱼ': 'j', 'ᵣ': 'r',
  '꜀': 'c',
};

const SUP_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')',
  'ⁿ': 'n', 'ⁱ': 'i', 'ᵏ': 'k', 'ˣ': 'x', 'ᵖ': 'p',
};

const GREEK_CHARS = 'αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΥΦΨΩ';
const SUB_CHARS = Object.keys(SUB_MAP).join('');
const SUP_CHARS = Object.keys(SUP_MAP).join('');
const TEXT_SUBS = new Set(['eq', 'iso', 'in', 'out', 'max', 'min', 'gen', 'tot', 'eff', 'crit', 'liq', 'mors', 'int', 'ext', 'Carnot', 'AB', 'cost', 'asta', 'filo']);
const UNIT_ATOM = '(?:kg·m²\\/s|kg·m²|N·m|N\\/kg|m\\/s²|m\\/s|km\\/s|kg\\/m³|rad\\/s|rad|kPa|Pa|kHz|MHz|Hz|mA|mJ|mV|keV|MeV|eV|nT|nC|µF|μF|μC|μm|μs|cm²|cm³|cm|mm|km|kg|ms|m²|m³|s²|s|m|K|J|W|N|V|A|Ω|°)';
const UNIT_ONLY_RE = new RegExp(`^\\s*(?:×10[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+\\s*)?${UNIT_ATOM}\\s*$`);
const SI_WORD_SET = new Set(['s', 'm', 'K', 'J', 'W', 'N', 'V', 'A', 'Ω', 'Hz', 'kHz', 'MHz', 'Pa', 'kPa', 'mA', 'mJ', 'mV', 'cm', 'mm', 'km', 'kg', 'rad', 'nT', 'keV', 'MeV', 'eV', 'μF', 'µF', 'μC', 'μm', 'μs', 'ms']);

const MATH_FUNCS = ['arcsin', 'arccos', 'arctan', 'sin', 'cos', 'tan', 'ln', 'log', 'exp', 'max', 'min', 'sup', 'inf', 'lim'];

// Parole italiane comuni di 2 lettere (MAI considerare math dentro isWholeMath/isParenMath)
const IT_TWO = new Set(['di', 'in', 'da', 'su', 'al', 'lo', 'la', 'le', 'li', 'il', 'un', 'se', 'ne', 'si', 'ci', 'vi', 'no', 'ma', 'ed', 'ad', 'fa', 'va', 'ha', 'sa', 'vs']);

// Converte un'espressione matematica già riconosciuta in LaTeX pulito.
function toLatex(raw) {
  let s = String(raw);

  // Già un frammento LaTeX esplicito (es. I_{\text{gen}} o I_{\\text{gen}})
  if (/\\[a-zA-Z]+\{/.test(s)) {
    return s.replace(/\\\\/g, '\\');
  }

  // Protegge unità dopo un numero (es. "1 s" → "1\ \mathrm{s}", "13600 kg/m³" → "13600\ \mathrm{kg/m^3}")
  const hold = [];
  const stash = val => {
    const idx = hold.length;
    hold.push(val);
    return `\u0000H${idx}\u0000`;
  };

  s = s.replace(new RegExp(`(\\d)\\s+(${UNIT_ATOM})(?![a-zA-Zà-ù])`, 'g'), (_, num, u) => {
    if (u === '°') return stash(`${num}^\\circ`);
    if (u === 'Ω') return stash(`${num}\\ \\Omega`);
    const uClean = u.replace(/²/g, '^2').replace(/³/g, '^3').replace(/·/g, '\\cdot ');
    // Mantieni l'eventuale esponente fuori da \mathrm se contiene ^
    if (uClean.includes('^') || uClean.includes('\\cdot')) {
      const parts = uClean.split('/').map(p => p.replace(/([a-zA-Z]+)\^(\d+)/g, '\\mathrm{$1}^{$2}').replace(/(^|\\cdot\s)([a-zA-Z]+)(?=$|\\cdot)/g, '$1\\mathrm{$2}'));
      return stash(`${num}\\ ${parts.join('/')}`);
    }
    return stash(`${num}\\ \\mathrm{${uClean}}`);
  });

  // Percentuale dentro math: 50% → 50\%
  s = s.replace(/(\d)\s*%/g, '$1\\%');

  // Sigle upright dentro relazioni parentesizzate (es. COP ≈ 9,2)
  s = s.replace(/\b(COP|MRU|MRUA|AC|DC|RC)\b/g, (_, w) => stash(`\\mathrm{${w}}`));

  // Costante "cost" in relazioni tipo T = cost, p = cost, V = cost (protetta prima di MATH_FUNCS!)
  s = s.replace(/(^|[^A-Za-z\\])cost(?![A-Za-zà-ù])/g, (_, pre) => pre + stash('\\mathrm{cost}'));

  // Virgola decimale italiana tra cifre: 0,3 → 0{,}3
  s = s.replace(/(\d),(\d)/g, '$1{,}$2');

  // Raggruppa sequenze di pedici Unicode (gestendo anche suffissi come x₀B, v₀A)
  s = s.replace(new RegExp(`([${SUB_CHARS}]+)([AB])?(?![a-zà-ù])`, 'g'), (_, subs, ab) => {
    const inner = [...subs].map(c => SUB_MAP[c] ?? c).join('') + (ab ?? '');
    return inner.length === 1 ? `_${inner}` : `_{${inner}}`;
  });

  // Raggruppa sequenze di apici Unicode
  s = s.replace(new RegExp(`([${SUP_CHARS}]+)`, 'g'), (_, sups) => {
    const inner = [...sups].map(c => SUP_MAP[c] ?? c).join('');
    return inner.length === 1 ? `^${inner}` : `^{${inner}}`;
  });

  // Sostituisce radice quadrata √(...) o √5gL / √x
  s = s.replace(/√\(([^)]+)\)/g, '\\sqrt{$1}');
  s = s.replace(/√([A-Za-z0-9α-ωΑ-Ω\\_{}^]+)/g, '\\sqrt{$1}');

  // Pedici ASCII underscore: R_eq → R_{\mathrm{eq}}, η_Carnot → \eta_{\mathrm{Carnot}}, V_B → V_B
  s = s.replace(/([A-Za-zα-ωΑ-Ω])_([A-Za-z0-9]+)(?![A-Za-z0-9])/g, (_, base, sub) => {
    if (TEXT_SUBS.has(sub)) return `${base}_{\\mathrm{${sub}}}`;
    return sub.length === 1 ? `${base}_${sub}` : `${base}_{${sub}}`;
  });

  // Abbreviazioni fisiche compatte senza underscore: ρc, ρf, μs, μd, vx, vy, vz, aA
  s = s.replace(/(^|[^A-Za-zα-ωΑ-Ω\\])(ρ|μ)([cdfst])(?![A-Za-zà-ù])/g, '$1$2_$3');
  s = s.replace(/(^|[^A-Za-z\\])(v)([xyz])(?![A-Za-zà-ù])/g, '$1$2_$3');
  s = s.replace(/(^|[^A-Za-z\\])(a)(A|B)(?![A-Za-zà-ù])/g, '$1$2_$3');

  // Nomi di funzioni matematiche standard in dritto (escluso dentro \mathrm{} già stashed)
  const fnRe = new RegExp(`(^|[^A-Za-z\\\\])(${MATH_FUNCS.join('|')})(?=[(\\s0-9]|$)`, 'g');
  s = s.replace(fnRe, '$1\\$2');

  // p-V → p\text{-}V
  s = s.replace(/\bp-V\b/g, 'p\\text{-}V');

  // ε–δ / ε–N → \varepsilon\text{–}\delta
  s = s.replace(/–/g, '\\text{–}');

  // Gradi dopo numero o tra simboli
  s = s.replace(/°/g, '^\\circ');

  // Frazione ½
  s = s.replace(/½/g, '\\tfrac{1}{2}');

  // Sostituisce simboli greci con i rispettivi comandi LaTeX (spazio di sicurezza se seguito da lettera latina)
  s = s.replace(new RegExp(`[${GREEK_CHARS}]`, 'g'), (ch, off, str) => {
    const cmd = GREEK[ch];
    if (ch === 'Σ' && /^\s*(?:1\/|q\^|q|\(-|\(−)/.test(str.slice(off + 1))) {
      return '\\sum ';
    }
    const next = str[off + 1] ?? '';
    return /[A-Za-z]/.test(next) ? cmd + ' ' : cmd;
  });

  // Simboli e operatori matematici
  s = s
    .replace(/′′/g, "''")
    .replace(/″/g, "''")
    .replace(/′/g, "'")
    .replace(/−/g, '-')
    .replace(/·/g, ' \\cdot ')
    .replace(/×/g, ' \\times ')
    .replace(/÷/g, ' \\div ')
    .replace(/∥/g, ' \\parallel ')
    .replace(/[⊥⟂]/g, ' \\perp ')
    .replace(/≈/g, ' \\approx ')
    .replace(/≠/g, ' \\neq ')
    .replace(/≤/g, ' \\le ')
    .replace(/≥/g, ' \\ge ')
    .replace(/≪/g, ' \\ll ')
    .replace(/≫/g, ' \\gg ')
    .replace(/∝/g, ' \\propto ')
    .replace(/↔/g, ' \\leftrightarrow ')
    .replace(/⟹/g, ' \\implies ')
    .replace(/⇒/g, ' \\Rightarrow ')
    .replace(/→/g, ' \\to ')
    .replace(/∞/g, '\\infty')
    .replace(/∫/g, '\\int ')
    .replace(/∮/g, '\\oint ')
    .replace(/∂/g, '\\partial ')
    .replace(/∇/g, '\\nabla ')
    .replace(/∘/g, ' \\circ ');

  s = s.replace(/\\(int|sum|oint)\s+/g, '\\$1 ');
  s = s.replace(/\s{2,}/g, ' ').trim();

  // Ripristina i frammenti protetti
  s = s.replace(/\u0000H(\d+)\u0000/g, (_, idx) => hold[+idx]);

  return s;
}

// ── Riconoscimento sicuro di frammenti matematici nel testo italiano ───────

// Verifica se una stringa è interamente un'espressione matematica / variabile (senza prosa italiana né sole unità).
function isWholeMath(str) {
  const s = str.trim();
  if (!s) return false;

  // Singola lettera latina (in etichette/pastiglie standalone è sempre una variabile)
  if (/^[A-Za-z]$/.test(s)) return true;

  // Simboli greci isolati o con pedice/apice
  if (new RegExp(`^[${GREEK_CHARS}][${SUB_CHARS}${SUP_CHARS}′″]*(?:_[A-Za-z0-9]+|[cdfst])?$`).test(s)) return true;

  // Esclusione parole/sigle pure UI
  if (/^(?:zoom|cost|auto|on|off|sin|cos|tan|ln|log|ok|AC|DC|RC|MRU|MRUA|COP|TFC|SI|3D|2D|max|min|sup|inf)$/i.test(s)) return false;

  // Esclusione numeri con unità di misura: "10 mm", "5 m/s", "9,8 m/s²", "10 μF", "45°"
  if (new RegExp(`^[+\\-−]?\\d+(?:[.,]\\d+)?\\s*${UNIT_ATOM}?$`).test(s)) return false;
  if (/^[+\-−×÷]$/.test(s)) return false;
  if (/^\d+[°×]$/.test(s)) return false;
  if (/[a-z]\.[a-z]\./i.test(s)) return false;

  // Già LaTeX (es. I_{\text{gen}})
  if (/^[A-Za-zα-ωΑ-Ω]_\{[^}]+\}$/.test(s)) return true;

  // Non considerare "whole math" se contiene parentesi con unità tipo "(m/s)", "(J)", "(kPa)", "(°)" o note testuali
  if (/\([^)]*\)/.test(s)) {
    const innerMatches = [...s.matchAll(/\(([^()]*)\)/g)];
    if (innerMatches.some(im => UNIT_ONLY_RE.test(im[1]))) return false;
  }

  // Deve avere almeno un indicatore matematico o essere un differenziale compatto
  if (!new RegExp(`[${GREEK_CHARS}${SUB_CHARS}${SUP_CHARS}′″_=<>/≤≥≪≫≈≠⊥⟂∥↔→⇒⟹∝∞∫∮√∘·−+|\\^]`).test(s) && s !== 'p-V') {
    return /^(?:dx|dy|dt|dA|dV|dp|ds)$/.test(s);
  }

  // Tutte le parole latine di 2+ lettere devono essere matematiche (mai parole italiane come "in", "di", "int", "tot", ecc.)
  const cleaned = s.replace(/\\[a-zA-Z]+\{[^}]*\}/g, ' ');
  const words = cleaned.match(/[A-Za-zàèéìòùÀÈÉÌÒÙ]{2,}/g) ?? [];
  const allowedWords = new Set([...MATH_FUNCS, 'cost', 'dx', 'dy', 'dt', 'dA', 'dV', 'dp', 'ds', 'vx', 'vy', 'vz', 'AB', 'eq', 'iso', 'in', 'out', 'max', 'min', 'gen', 'liq', 'mors', 'Carnot']);
  for (const w of words) {
    if (IT_TWO.has(w.toLowerCase()) && w !== 'in') return false;
    // "in" è consentito SOLO dopo "_" (es. V_in), mai come preposizione italiana isolata!
    if (w === 'in' && !new RegExp(`_${w}\\b`).test(cleaned)) return false;
    if (!allowedWords.has(w)) return false;
  }
  return true;
}

// Verifica se il contenuto di una parentesi `(...)` è interamente un'espressione matematica.
function isParenMath(inner) {
  const s = inner.trim();
  if (!s) return false;
  // Unità di misura pure: (m), (m/s), (kg·m²/s), (kPa), (°), (rad/s), (N/kg), (×10⁶ m/s)...
  if (UNIT_ONLY_RE.test(s)) return false;
  // Numeri o note testuali semplici
  if (/^[+\-−]?\d+(?:[.,]\d+)?°?$/.test(s)) return false;
  if (/^[+\-−]?\s*(?:su|giù)$/.test(s)) return false;
  if (/[a-z]\.[a-z]\./i.test(s)) return false;

  // Parole di 2+ lettere ammesse: solo math/unità/sigle (escludi "in" isolato se non è V_in)
  const words = s.match(/[A-Za-zàèéìòùÀÈÉÌÒÙ]{2,}/g) ?? [];
  const allowed = new Set([
    ...MATH_FUNCS, 'cost', 'eq', 'iso', 'out', 'max', 'min', 'gen', 'tot', 'eff', 'liq', 'mors', 'Carnot',
    'dx', 'dy', 'dt', 'dA', 'dV', 'dp', 'ds', 'vx', 'vy', 'vz', 'AB', 'COP', 'gL',
    ...SI_WORD_SET,
  ]);
  // Deve contenere almeno un segnale matematico chiaro (no "(30° e 60°)", no "(senza attrito)", no "(MRU / MRUA)")
  const hasMathCue = new RegExp(`[${GREEK_CHARS}${SUB_CHARS}${SUP_CHARS}′″_=≈≠≤≥≪≫∝⊥⟂∥↔→⇒⟹√∘]|\\^|^[A-Za-z]\\s*,\\s*[A-Za-z]$|^[A-Za-z]\\([A-Za-z0-9]+\\)$`).test(s);
  if (!hasMathCue) return false;

  for (const w of words) {
    if (w === 'in' && /\b[A-Za-z]_in\b/.test(s)) continue;
    if (allowed.has(w)) continue;
    return false;
  }
  return true;
}

function isPrecededByNumber(str, idx) {
  return /\d\s+$/.test(str.slice(Math.max(0, idx - 10), idx));
}

// Scanner principale su un segmento senza `$...$`.
function convertPlainSegment(seg) {
  if (!seg) return '';
  if (isWholeMath(seg)) {
    const lead = seg.match(/^\s*/)[0];
    const trail = seg.match(/\s*$/)[0];
    return escHTML(lead) + renderTex(toLatex(seg.trim()), seg.trim()) + escHTML(trail);
  }

  const G = GREEK_CHARS;
  const SUB = SUB_CHARS;
  const SUP = SUP_CHARS;
  const FNS = MATH_FUNCS.join('|');

  const TOKEN_RE = new RegExp([
    // 1. LaTeX grezzo già presente (es. I_{\text{gen}} o I_{\\text{gen}})
    String.raw`([A-Za-zα-ωΑ-Ω]_\{[^}]+\})`,
    // 2. Parentesi con eventuale esponente attaccato: (1+1/n)ⁿ, (−1)ⁿ, oppure relazioni parentesizzate
    String.raw`(\((?:[^()]|\([^()]*\))+\)[${SUP}]*)`,
    // 3. Intervalli chiusi [a, b] / [a,b]
    String.raw`(\[[A-Za-z0-9∞+\-−.,\s]+\])`,
    // 4. Valore assoluto |...|
    String.raw`(\|[^|]{1,18}\|)`,
    // 5. Espressione con integrale / sommatoria (es. ∫ x⁻ᵖ dx, Σ 1/nᵖ, Σ qᵏ)
    String.raw`((?:∫|∮|Σ)\s*(?:[A-Za-z0-9${G}${SUB}${SUP}_^\/()+\-−·|]+(?:\s+d[xyztV])?))`,
    // 6. Chiamate di funzione o composizioni matematiche: SOLO funzioni note (sin, cos, ln...) o SINGOLA lettera + "(" (inclusi f'(x), f''(x))
    String.raw`(\b(?:${FNS}|[A-Za-z][${SUB}${SUP}′″']*)\((?:[^()]|\([^()]*\))+\)(?:\s*[+\-−·×/]\s*(?:[0-9]+(?:,[0-9]+)?|[A-Za-z0-9${G}${SUB}${SUP}′″'^_]+|\([^()]+\)))*)`,
    // 7. Relazioni inline esplicite con operatore binario: ΔU = Q − W, T = cost, f = f_c, z = f(x, y), R₁ + R₂ ∥ R₃, E ⊥ B, x ≥ 0, q > 1, dA = f(x)dx, T² ∝ a³, L = Iω
    String.raw`((?<![A-Za-zà-ùÀ-Ù])[${G}A-Za-z0-9][${G}A-Za-z0-9${SUB}${SUP}′″_^\(\)\/]*\s*(?:=|≈|≠|≤|≥|≪|≫|∝|⊥|⟂|∥|↔|→)\s*(?:cost(?![a-zà-ù])|√(?:\([^)]+\)|[A-Za-z0-9${G}${SUB}${SUP}]+)|[+\-−]?(?:(?:${FNS}|[A-Za-z][${SUB}${SUP}′″']*)\([A-Za-z0-9${G}${SUB}${SUP}′″_+\-−·×\/.,\s]{1,24}\)|[${G}A-Za-z0-9][${G}A-Za-z0-9${SUB}${SUP}′″_^\(\)\/]*)(?:\s+(?:sin|cos|tan)\s+[${G}A-Za-z]|\s*[+\-−·×∥]\s*[${G}A-Za-z0-9][${G}A-Za-z0-9${SUB}${SUP}′″_^\(\)\/]*)*))`,
    // 8. Pattern fisici/analitici compatti: p-V, ε–δ, ε–N(ε), K+U+Q−W, H − h, Q / W, V_in / V_out, q₀ / Q∞, g∘f
    String.raw`(\bp-V\b|\b[A-Za-z]∘[A-Za-z]\b|[${G}]–(?:[${G}]|[A-Za-z]\([${G}A-Za-z]\))|\bK\+U\+Q(?:−W)?\b|\bH\s*−\s*h\b|\bQ\s*\/\s*W\b|\bV_in\s*\/\s*V_out\b|\bq₀\s*\/\s*Q∞\b)`,
    // 9. Espressioni algebriche e polinomi: x³ − x − 1, x³ − 3x, x³/4 − x + 1, x²/2, ½ρv², ρgh, √5gL, √x, eˣ, 1/n², 1/nᵖ, 1/n, π/4, x/2, 0,3x³, r·x(1−x), a·f(b(x−c))+d
    String.raw`((?:½[${G}A-Za-z][${SUB}${SUP}0-9]*|√(?:\([^)]+\)|[A-Za-z0-9${G}${SUB}${SUP}]+)|\b\d+[.,]\d+[A-Za-z][${SUP}]+|\b[A-Za-z][${SUB}${SUP}′″]+\/[0-9A-Za-z]+|\b[A-Za-z][${SUP}]+(?=\s*[+\-−]\s*[A-Za-z0-9])|\b1\/[A-Za-z](?:[${SUP}]|\^[A-Za-z0-9]+)?|\b[${G}A-Za-z]\/[0-9]+\b|\b[A-Za-z]·[A-Za-z0-9(][^ ,;:]*|\b[A-Za-z]\/[A-Za-z]\b)(?:\s*[+\-−]\s*(?:\d+(?:[.,]\d+)?)?[A-Za-z0-9${G}${SUB}${SUP}.,]*)*)`,
    // 10. Simboli greci isolati o con pedice/apice/suffisso (μs, μd, ρc, ρf, θ₀, ω₀, ΔU, ΔV, Δx, Δt, Δp, ΔL, η_Carnot, ωt)
    String.raw`((?<![A-Za-zà-ùÀ-Ù])[Δ](?:[A-Za-z][${SUB}${SUP}′″]*|[${G}])[₀-₉]?(?![a-zà-ù])|(?<![A-Za-zà-ùÀ-Ù])[${G}][${SUB}${SUP}′″]*(?:_[A-Za-z0-9]+|[cdfst](?![a-zà-ùA-Z]))?(?![a-zà-ù]))`,
    // 11. Variabili latine con underscore (es. V_B, T_B, R_eq, r_iso, V_in, V_out, N_max, a_n, f_c, E_y, B_z, v_z, x_M, h_M, S_A, U_C, L_A, m_AB, y_liq, I_gen, W_gen, V_mors)
    String.raw`(\b[A-Za-z]_[A-Za-z0-9]+\b)`,
    // 12. Variabili latine con pedice/apice/primo Unicode (es. v₀, v₀A, x₀B, x₀, y₀, V₀, T₀, R₁, R₂, R₃, m₁, m₂, rᵢ, f⁻¹, f′, A′, S′, v′ₓ, a꜀, aₜ, eˣ, x², x³, qⁿ, qᵏ, S₁S₂, p⁺, He²⁺)
    String.raw`(\b(?:He|S₁S₂|[A-Za-z])[${SUB}${SUP}′″]+[A-Za-z0-9${SUB}${SUP}′″]*(?![a-zà-ù]))`,
    // 13. Differenziali e componenti compatti (dx, dy, dt, dA, dV, dp, ds, vx, vy, vz, ρgh, aA)
    String.raw`(\b(?:dx|dy|dt|dA|dV|dp|ds|vx|vy|vz|ρgh|aA)\b)`,
    // 14. Singole lettere latine in posizioni chiaramente matematiche
    String.raw`((?:^|(?<=[\s,;:(\/]))([A-Za-z])(?:[′'])?(?=$|[\s,;:)\/]))`,
  ].join('|'), 'g');

  let out = '';
  let last = 0;
  let m;

  while ((m = TOKEN_RE.exec(seg)) !== null) {
    const start = m.index;
    const tok = m[0];
    const end = start + tok.length;

    if (start > last) out += escHTML(seg.slice(last, start));

    // Gruppo 2: parentesi (...) con eventuale esponente esterno (1+1/n)ⁿ
    if (m[2] !== undefined) {
      const closeIdx = tok.lastIndexOf(')');
      const inner = tok.slice(1, closeIdx);
      const extSup = tok.slice(closeIdx + 1);
      if (extSup) {
        // Esponente esterno → l'intera espressione (1+1/n)ⁿ è matematica
        out += renderTex(toLatex(tok), tok);
      } else if (isParenMath(inner)) {
        out += '(' + renderTex(toLatex(inner), inner) + ')';
      } else if (UNIT_ONLY_RE.test(inner)) {
        out += escHTML(tok);
      } else {
        out += '(' + convertPlainSegment(inner) + ')';
      }
      last = end;
      continue;
    }

    // Gruppo 3: intervallo [a, b]
    if (m[3] !== undefined) {
      const inner = tok.slice(1, -1).trim();
      if (/^[A-Za-z0-9∞+\-−.,]+(?:\s*,\s*[A-Za-z0-9∞+\-−.,]+)$/.test(inner)) {
        out += renderTex(toLatex(tok), tok);
      } else {
        out += escHTML(tok);
      }
      last = end;
      continue;
    }

    // Gruppo 6: evita falsi positivi se la lettera prima di "(" è un articolo o fine parola (già filtrato da \b, ma doppia sicurezza)
    if (m[6] !== undefined) {
      const prevChar = start > 0 ? seg[start - 1] : '';
      if (/[a-zà-ùA-ZÀ-Ù]/.test(prevChar)) {
        out += escHTML(tok);
      } else {
        out += renderTex(toLatex(tok), tok);
      }
      last = end;
      continue;
    }

    // Gruppo 7 (relazione inline): evita falsi positivi se contiene parole italiane extra non matematiche
    if (m[7] !== undefined) {
      const cleaned = tok.replace(/\bcost\b/g, '').replace(/\b(?:sin|cos|tan|ln|log)\b/g, '');
      const longWords = cleaned.match(/[A-Za-zàèéìòùÀÈÉÌÒÙ]{3,}/g) ?? [];
      if (longWords.some(w => !TEXT_SUBS.has(w) && !SI_WORD_SET.has(w))) {
        out += escHTML(tok);
      } else {
        out += renderTex(toLatex(tok), tok);
      }
      last = end;
      continue;
    }

    // Gruppo 9: escludi unità di misura dopo cifra (es. "5 m/s", "9,8 m/s²", "10 km/s")
    if (m[9] !== undefined) {
      if (isPrecededByNumber(seg, start) && /^(?:m\/s(?:²)?|km\/s|kg\/m³|N\/kg|rad\/s)\b/.test(seg.slice(start))) {
        out += escHTML(tok);
      } else {
        out += renderTex(toLatex(tok), tok);
      }
      last = end;
      continue;
    }

    // Gruppo 10: greco — salta unità tipo "10 μF", "5 μs", "2 μC", "3 μm" dopo cifra
    if (m[10] !== undefined) {
      if (isPrecededByNumber(seg, start) && /^[μµ][FCms]\b/.test(seg.slice(start))) {
        out += escHTML(tok);
      } else {
        out += renderTex(toLatex(tok), tok);
      }
      last = end;
      continue;
    }

    // Gruppo 12: escludi unità con esponente come "m²", "s²", "m³" dopo cifra o "/"
    if (m[12] !== undefined) {
      if (/^[ms][²³]$/.test(tok) && (isPrecededByNumber(seg, start) || /\/$/.test(seg.slice(0, start)))) {
        out += escHTML(tok);
      } else {
        out += renderTex(toLatex(tok), tok);
      }
      last = end;
      continue;
    }

    // Gruppo 14: singola lettera latina — filtro ANTI-FALSO-POSITIVO rigoroso
    if (m[14] !== undefined) {
      const ch = tok.replace(/[′']$/, '');
      const prime = tok.slice(ch.length);
      const before = seg.slice(0, start);
      const after = seg.slice(end);
      const atEnd = /^\s*(?:\(|$)/.test(after);
      const beforeIsDigit = /\d\s+$/.test(before);
      const afterIsUnitParen = /^\s*\((?:m|s|cm|mm|km|kg|m\/s|m\/s²|km\/s|kg\/m³|N|N\/kg|N·m|J|W|K|V|A|Ω|Hz|kPa|Pa|mA|mJ|nT|keV|rad|rad\/s|°|×10)/.test(after);
      const afterIsEndPunct = /^\s*(?:$|[,;:)\/])/.test(after);
      const afterIsOp = /^\s*[=≈≠≤≥≪≫∝⊥⟂∥↔→⇒⟹+−×·\/]/.test(after);
      const beforeIsOp = /[=≈≠≤≥≪≫∝⊥⟂∥↔→⇒⟹+−×·\/]\s*$/.test(before);
      const isLower = ch >= 'a' && ch <= 'z';
      const isArticleLower = ch === 'a' || ch === 'e' || ch === 'i' || ch === 'o';
      const isUpper = ch >= 'A' && ch <= 'Z';

      let ok = false;
      if (beforeIsDigit && SI_WORD_SET.has(ch) && !prime) {
        ok = false;
      } else if (prime) {
        ok = true;
      } else if (afterIsOp || beforeIsOp) {
        ok = true;
      } else if (isLower) {
        if (isArticleLower) {
          const precededByWord = /[a-zà-ù]{3,}\s+$/.test(before);
          const beforeEnd = /^\s*$/.test(after);
          ok = afterIsUnitParen || (precededByWord && beforeEnd && (ch === 'a' || ch === 'e'));
        } else {
          const followedByAndVar = /^\s+e\s+[A-Z](?=$|[\s,;:)])/.test(after);
          const followedByTag = /^\s+(?:\(\+|sorgente|tot\b|cinetica|potenziale|totale|esatto|meccanica)/.test(after);
          const precededByPrep = /\b(?:di|in|da|tra|con|per)\s+$/.test(before) && afterIsEndPunct;
          const precededByNoun = /[a-zà-ù0-9]\s+$/.test(before) && (afterIsEndPunct || afterIsUnitParen || /^\s+\(/.test(after));
          ok = atEnd || afterIsUnitParen || precededByPrep || precededByNoun || followedByAndVar || followedByTag || before.trim() === '';
        }
      } else if (isUpper) {
        // Eccezioni italiane reali: "A mano", "E con l’aria?"
        const isItalianA = ch === 'A' && before.trim() === '' && /^\s+[a-zà-ù]{2,}/.test(after);
        const isItalianE = ch === 'E' && before.trim() === '' && /^\s+(?:con|il|la|lo|se|non|l['’]|un|una)\b/i.test(after);
        const nextIsApos = /^['’]/.test(after);
        ok = !isItalianA && !isItalianE && !nextIsApos;
      }

      out += ok ? renderTex(toLatex(tok), tok) : escHTML(tok);
      last = end;
      continue;
    }

    // Tutti gli altri gruppi (1, 4, 5, 8, 9, 11, 13): alta precisione
    out += renderTex(toLatex(tok), tok);
    last = end;
  }

  if (last < seg.length) out += escHTML(seg.slice(last));
  return out;
}

/**
 * Converte un testo misto italiano + matematica in HTML sicuro con espressioni KaTeX in cache.
 * Supporta anche frammenti già racchiusi tra `$...$`.
 */
export function mathHTML(text) {
  const s = String(text ?? '');
  if (!s) return '';
  injectStyle();

  const k = getKatex();
  const key = (k ? '1:' : '0:') + s;
  const hit = htmlCache.get(key);
  if (hit !== undefined) return hit;

  let res = '';
  if (s.includes('$')) {
    const parts = s.split(/(\$[^$]+\$)/g);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p) continue;
      if (i % 2 === 1 && p.length >= 2) {
        res += renderTex(p.slice(1, -1), p.slice(1, -1));
      } else {
        res += convertPlainSegment(p);
      }
    }
  } else {
    res = convertPlainSegment(s);
  }

  cacheSet(key, res);
  return res;
}

/**
 * Imposta il contenuto HTML di un elemento formattando in LaTeX variabili ed espressioni matematiche.
 */
export function setMathText(el, text) {
  if (!el) return;
  el.innerHTML = mathHTML(text);
}
