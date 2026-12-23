// Colonna libera per le formule chiave (in alto a destra) negli esperimenti con un campo che riempie lo schermo.
// L'esperimento chiama keyRoom.on(api) in mount e keyRoom.off() in unmount: finché è attivo cam.padFn riserva a destra
// la stessa larghezza dell'ispettore aperto, così camera, assi, etichette e perno 3D si spostano insieme e la scena
// resta ferma quando il pannello si apre o si chiude. All'inizio di draw: keyRoom.begin(P).
// Per i segni del campo: keyRoom.fade(x, y) vale 0 sotto le formule e sale a 1 in FEATHER px.
import { INSPECTOR_W } from './inspector.js';

const COLUMN = 24 + INSPECTOR_W + 12;   // px dal bordo destro, come cam.padFn col pannello aperto
const FEATHER = 48;
const MARK = 16;    // mezza lunghezza di una freccia del campo: nemmeno la punta entra tra le formule
let cam = null, base = null, uses = 0, lastIn = null, lastCx = 0, zone = null;

const has = c => document.body.classList.contains(c);
// Solo su schermi larghi e orizzontali: in verticale la colonna toglierebbe troppa larghezza alla scena.
const wide = () => innerWidth >= 900 && innerWidth > innerHeight && !has('clean-capture');
// Il layout riserva già la colonna: pannello aperto, oppure dimostrazione in Spiega.
const reserved = () => (has('lesson') ? has('deriving') : has('insp-open'));

export const keyRoom = {
  on(api) {
    if (uses++) return;
    cam = api.cam; base = cam.padFn; lastIn = null; zone = null;
    cam.padFn = () => { const p = base(); return wide() && !reserved() ? { ...p, right: p.right + COLUMN - 24 } : p; };
  },
  off() {
    if (!uses || --uses) return;
    cam.padFn = base; cam = base = zone = null;
  },

  // Px di cui spostare a destra una scena che sta tutta sotto le formule ma arriverebbe sotto i cursori di sinistra
  // (schermi larghi circa 1024): lì può entrare nella colonna, più in basso delle formule.
  slide() { return cam && wide() ? Math.min(110, Math.max(0, (1240 - innerWidth) / 2)) : 0; },

  // A ogni fotogramma: rettangolo delle formule e correzione dello scorrimento che l'app fa aprendo il pannello
  // (mezza larghezza dell'ispettore): qui lo spazio era già riservato, quindi la scena non si deve muovere.
  begin(P) {
    if (!cam || P.cam !== cam) return;
    const now = wide() ? has('insp-open') && !has('lesson') : null;
    if (lastIn !== null && now !== null && now !== lastIn) {
      // Solo se lo scorrimento è proprio quello: un'inquadratura chiesta nello stesso momento è già giusta.
      const d = (now ? 1 : -1) * (INSPECTOR_W + 12) / 2 / cam.scale, to = cam.fly?.to ?? cam;
      if (Math.abs(to.cx - (cam.fly?.from.cx ?? lastCx) - d) * cam.scale < 1) to.cx -= d;
    }
    lastIn = now; lastCx = cam.cx;
    zone = null;
    if (now === null) return;
    const key = document.querySelector('#inspector .insp-key'), teach = document.getElementById('teachRow');
    const r = key?.getBoundingClientRect();
    if (!r || r.width < 40 || r.height < 8) return;
    const t = teach?.getBoundingClientRect();
    zone = { x: Math.round(r.left - 8), y: Math.round(Math.max(r.bottom, t?.height ? t.bottom : 0)) };
  },

  // Quanto si vede un segno del campo nel punto (x, y) dello schermo. Nelle istantanee (altra camera) sempre 1.
  fade(P, x, y) {
    if (!zone || P.cam !== cam) return 1;
    const d = Math.hypot(Math.max(0, zone.x - x), Math.max(0, y - zone.y)), u = Math.min(1, Math.max(0, d - MARK) / FEATHER);
    return u * u * (3 - 2 * u);
  },

  // Vista 3D: il reticolo sta nel canvas WebGL sotto la scena, quindi si copre l'angolo col colore di fondo, a bordi sfumati.
  veil(P, bg, alpha = 1) {
    if (!zone || P.cam !== cam || alpha <= 0.01) return;
    const { ctx } = P, { x, y } = zone, F = FEATHER, W = cam.w;
    ctx.save();
    ctx.fillStyle = bg;
    const hex = ctx.fillStyle, n = parseInt(hex.slice(1, 7), 16), rgba = a => `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
    const stops = g => { for (let i = 0; i <= 6; i++) { const u = i / 6; g.addColorStop(u, rgba(1 - u * u * (3 - 2 * u))); } return g; };
    ctx.globalAlpha = alpha;
    ctx.fillRect(x, 0, W - x, y);
    ctx.fillStyle = stops(ctx.createLinearGradient(x, 0, x - F, 0)); ctx.fillRect(x - F, 0, F, y);
    ctx.fillStyle = stops(ctx.createLinearGradient(0, y, 0, y + F)); ctx.fillRect(x, y, W - x, F);
    ctx.fillStyle = stops(ctx.createRadialGradient(x, y, 0, x, y, F)); ctx.fillRect(x - F, y, F, F);
    ctx.restore();
  },
};
