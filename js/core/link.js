// «Copia link»: la scena con i valori scelti dentro l'indirizzo, senza server.
// Esperimenti a parametri:  app.html?exp=incline&v=L:3,alpha:30
// Scene fatte di oggetti (cariche, campi magnetici, costruttore: exp.sharedScene = { get, clean, set }):  &s=<JSON in base64url>
// Un indirizzo può arrivare da chiunque, o troncato: qui passano solo valori del tipo e nell'intervallo giusti, mai HTML.

import { hardLimits } from './ui.js';

const BAD = /[<>&"`\\]/;
const LIMIT = 1e6;
const num = v => +v.toPrecision(12);
// Gli stessi limiti dei valori scritti a mano: dal cursore si può uscire (una massa di 200 kg, il buco nero), ma non con valori senza senso.
const within = (d, v) => {
  const [lo, hi] = d.min == null && d.hardMin == null ? [-LIMIT, LIMIT] : hardLimits(d);   // i campi nascosti (coordinate) non hanno intervallo
  return Math.min(hi, LIMIT, Math.max(lo, -LIMIT, v));
};
const scalar = v => ['number', 'boolean', 'string'].includes(typeof v);

/* ---------------- Parametri ---------------- */

// Nel link vanno tutti i cursori e le scelte in vista, anche se uguali al valore iniziale: se un domani quel valore cambia,
// il link di oggi mostra ancora i numeri di oggi. Del resto (interruttori, campi nascosti) solo ciò che è stato cambiato.
export function packParams(defs, params) {
  const out = [];
  for (const d of defs) {
    const v = params[d.key];
    if (!scalar(v) || (typeof v === 'number' && !Number.isFinite(v))) continue;
    const seen = d.type !== 'toggle' && !d.hidden && (!d.showIf || d.showIf(params));
    if (!seen && v === d.value) continue;
    // Doppia codifica: chi legge separa le voci dopo la prima, quindi una virgola in f(x) non può spezzarle.
    out.push(d.key + ':' + (typeof v === 'number' ? num(v) : typeof v === 'boolean' ? +v : encodeURIComponent(encodeURIComponent(v))));
  }
  return out.join(',');
}

export function unpackParams(defs, text) {
  const out = {}, byKey = new Map(defs.map(d => [d.key, d]));
  for (const part of String(text).split(',')) {
    const i = part.indexOf(':'), d = byKey.get(part.slice(0, i));
    if (i < 1 || !d) continue;
    let raw = part.slice(i + 1);
    try { raw = decodeURIComponent(raw); } catch { continue; }
    if (d.type === 'select') {
      const o = d.options?.find(o => String(o.value) === raw);
      if (o) out[d.key] = o.value;
    } else if (typeof d.value === 'boolean') {
      if (raw === '1' || raw === '0') out[d.key] = raw === '1';
    } else if (typeof d.value === 'number') {
      const v = Number(raw);
      if (raw.trim() && Number.isFinite(v)) out[d.key] = within(d, v);
    } else if (typeof d.value === 'string' && raw.length <= 160 && !BAD.test(raw)) out[d.key] = raw;
  }
  return out;
}

/* ---------------- Scene fatte di oggetti ---------------- */

export function packScene(spec) {
  const j = JSON.stringify(spec, (k, v) => (typeof v === 'number' ? +v.toPrecision(6) : v));
  return btoa(String.fromCharCode(...new TextEncoder().encode(j))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unpackScene(text) {
  try {
    const bin = atob(String(text).replace(/-/g, '+').replace(/_/g, '/'));
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    return o && typeof o === 'object' && !Array.isArray(o) && ['sources', 'wires', 'objects'].some(k => Array.isArray(o[k])) ? o : null;
  } catch { return null; }
}

// Copia di `model` con i valori di `raw` dove il tipo coincide; le chiavi sconosciute cadono.
// `extra` elenca le chiavi facoltative con il loro tipo, `props` i cursori dell'oggetto (min e max).
export function conform(raw, model, { extra = {}, props = [] } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {}, out = structuredClone(model);
  for (const [k, m] of [...Object.entries(model), ...Object.entries(extra)]) {
    if (!Object.hasOwn(src, k)) continue;
    const v = src[k];
    if (m && typeof m === 'object') { if (!Array.isArray(m)) out[k] = conform(v, m); }
    else if (typeof v === typeof m && (typeof v !== 'number' || (Number.isFinite(v) && Math.abs(v) <= LIMIT)) && (typeof v !== 'string' || (v.length <= 24 && !BAD.test(v)))) out[k] = v;
  }
  for (const d of props) {
    if (typeof out[d.key] !== 'number') continue;
    if (d.options) { if (!d.options.some(o => o.value === out[d.key])) out[d.key] = d.options[0].value; }
    else out[d.key] = within(d, out[d.key]);
  }
  return out;
}

// Elenco di oggetti con identificatore: al massimo 60, senza doppioni.
export function conformList(list, make) {
  const out = [], ids = new Set();
  for (const raw of Array.isArray(list) ? list.slice(0, 60) : []) {
    const id = raw?.id;
    if (typeof id !== 'string' || !/^[a-z]\d{1,5}$/.test(id) || ids.has(id)) continue;
    const o = make(raw);
    if (!o) continue;
    o.id = id; ids.add(id); out.push(o);
  }
  return out;
}
export const nextId = (...lists) => 1 + Math.max(0, ...lists.flat().map(o => +o.id.slice(1)));

/* ---------------- Copia ---------------- */

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* permesso negato o pagina non sicura */ }
  const a = document.createElement('textarea');
  a.value = t; a.readOnly = true;
  a.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.appendChild(a);
  a.focus({ preventScroll: true }); a.select(); a.setSelectionRange(0, t.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* resta falso */ }
  a.remove();
  return ok;
}
