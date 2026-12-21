// 5 Tavole scientifiche animate live a 60 fps per la Home Page (index.html).
// Zero dipendenze esterne, zero assi e zero griglia di sfondo:
// si fondono direttamente sul fondo carta (#f6f3ea) o scuro (#0b0b0d).

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function hexToRgb(hex) {
  const h = hex.charAt(0) === '#' ? hex.slice(1) : hex;
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function sampleRamp(rampRgb, t) {
  const u = clamp(t, 0, 1) * (rampRgb.length - 1);
  const i = Math.min(rampRgb.length - 2, Math.floor(u));
  return mixRgb(rampRgb[i], rampRgb[i + 1], u - i);
}

const rgba = (rgb, a = 1) =>
  `rgba(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])},${a.toFixed(3)})`;

// Palette Manim sincronizzate con js/core/manim.js e surfaces-math.js
const PALETTES = {
  dark: {
    dark: true,
    bg: '#0b0b0d',
    ink: [236, 233, 224],
    muted: [155, 151, 142],
    pos: [252, 98, 85],       // Manim RED
    posDeep: [168, 42, 34],
    neg: [88, 196, 221],      // Manim BLUE
    negDeep: [31, 108, 138],
    gold: [244, 211, 69],     // Manim GOLD/YELLOW
    magenta: [232, 98, 206],  // Manim PINK/MAGENTA
    emerald: [92, 208, 179],  // Manim TEAL/GREEN
    cyan: [88, 196, 221],     // Manim BLUE
    eRamp: ['#236B8E', '#29ABCA', '#58C4DD', '#5CD0B3', '#83C167'].map(hexToRgb),
    surfRamp: ['#1C3E73', '#29ABCA', '#5CD0B3', '#F0C84B', '#E55A4E'].map(hexToRgb),
    gravRamp: ['#1E4D6B', '#2886A8', '#58C4DD', '#E8B645', '#F4D345'].map(hexToRgb),
    wavePos: [88, 196, 221],
    waveNeg: [244, 211, 69],
    slitWall: [220, 216, 205],
    flowHead: [255, 250, 235],
    trail: [232, 98, 206],
    vecRed: [252, 98, 85],
  },
  light: {
    dark: false,
    bg: '#f6f3ea',
    ink: [23, 22, 20],
    muted: [110, 104, 92],
    pos: [217, 68, 58],       // Rosso corallo su carta
    posDeep: [148, 36, 29],
    neg: [31, 134, 173],      // Blu Manim scurito per carta
    negDeep: [19, 83, 112],
    gold: [196, 132, 14],     // Oro/ocra calda
    magenta: [176, 53, 158],  // Magenta su carta
    emerald: [25, 138, 107],  // Verde smeraldo
    cyan: [23, 109, 142],     // Blu inchiostro
    eRamp: ['#7ca4b8', '#4489a8', '#1f6e8e', '#12876c', '#3d7e24'].map(hexToRgb),
    surfRamp: ['#1E427A', '#197D9B', '#1F8A6B', '#C98A12', '#C23B2B'].map(hexToRgb),
    gravRamp: ['#6B8FA3', '#2A7696', '#176d8e', '#d18e12', '#b87a08'].map(hexToRgb),
    wavePos: [23, 109, 142],  // Blu inchiostro #176d8e
    waveNeg: [194, 94, 18],   // Ocra calda #c25e12
    slitWall: [42, 39, 34],
    flowHead: [25, 42, 56],
    trail: [176, 53, 158],
    vecRed: [217, 68, 58],
  },
};

function makeProj(w, h, yaw, pitch, scale, targetY = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cx = w * 0.5, cyS = h * 0.5 + targetY;
  const dist = 11.5;
  return (x, y, z) => {
    // Rotazione attorno ad asse verticale y (o z a seconda del modello)
    const rx = x * cy - z * sy;
    const rz0 = x * sy + z * cy;
    const ry = y * cp - rz0 * sp;
    const rz = y * sp + rz0 * cp;
    const persp = dist / (dist - rz * 0.55);
    return [cx + rx * scale * persp, cyS - ry * scale * persp, rz, persp];
  };
}

// Disegna una freccia 2D sottile con punta piena elegante (stile Manim)
function drawArrow2D(ctx, x0, y0, x1, y1, color, width = 2.1, headLen = 9.5, headW = 4.2) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ux = dx / len, uy = dy / len;
  const hl = Math.min(headLen, len * 0.45);
  const bx = x1 - ux * hl, by = y1 - uy * hl;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(bx, by);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(bx - uy * headW, by + ux * headW);
  ctx.lineTo(bx + uy * headW, by - ux * headW);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Disegna una sfera 3D morbida con gradiente radiale e bordo raffinato
function drawSphere(ctx, sx, sy, r, coreRgb, deepRgb, dark, symbol = null, symColor = null) {
  if (dark) {
    const glow = ctx.createRadialGradient(sx, sy, r * 0.4, sx, sy, r * 2.55);
    glow.addColorStop(0, rgba(coreRgb, 0.34));
    glow.addColorStop(0.5, rgba(coreRgb, 0.09));
    glow.addColorStop(1, rgba(coreRgb, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 2.55, 0, TAU);
    ctx.fill();
  } else {
    const halo = ctx.createRadialGradient(sx, sy, r * 0.65, sx, sy, r * 1.65);
    halo.addColorStop(0, rgba(coreRgb, 0.16));
    halo.addColorStop(1, rgba(coreRgb, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.65, 0, TAU);
    ctx.fill();
  }

  const grad = ctx.createRadialGradient(
    sx - r * 0.32, sy - r * 0.34, r * 0.08,
    sx, sy, r
  );
  if (dark) {
    grad.addColorStop(0, rgba(mixRgb(coreRgb, [255, 255, 255], 0.58), 1));
    grad.addColorStop(0.45, rgba(coreRgb, 1));
    grad.addColorStop(1, rgba(deepRgb, 1));
  } else {
    grad.addColorStop(0, rgba(mixRgb(coreRgb, [255, 252, 244], 0.52), 1));
    grad.addColorStop(0.52, rgba(coreRgb, 1));
    grad.addColorStop(1, rgba(deepRgb, 1));
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, TAU);
  ctx.fill();

  if (!dark) {
    ctx.strokeStyle = rgba(deepRgb, 0.32);
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  if (symbol) {
    ctx.save();
    ctx.fillStyle = symColor || (dark ? '#0b0b0d' : '#fbf8f0');
    ctx.font = `700 ${Math.round(r * 1.18)}px "KaTeX_Main", "Times New Roman", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, sx, sy + r * 0.04);
    ctx.restore();
  }
}

/* ============================================================================
 * TAVOLA I — Cariche e campo elettrico in 3D (integrazione RK2 + flusso cometa)
 * ============================================================================ */

function createChargesPlate() {
  // Configurazione fedele a charges.js 3D: cariche nel piano z = 0, linee tracciate sia da + sia in ingresso su −, con punte direzionali
  const charges = [
    { x: -1.62, y: 0.36, z: 0.0, q: 1.0, sign: '+', r: 0.27 },
    { x: 0.0, y: -0.52, z: 0.0, q: -1.5, sign: '−', r: 0.32 },
    { x: 1.62, y: 0.36, z: 0.0, q: 1.0, sign: '+', r: 0.27 },
  ];
  const EPS2 = 0.08 * 0.08;

  function fieldAt(x, y, z) {
    let ex = 0, ey = 0, ez = 0;
    for (let i = 0; i < charges.length; i++) {
      const c = charges[i];
      const dx = x - c.x, dy = y - c.y, dz = z - c.z;
      const r2 = dx * dx + dy * dy + dz * dz + EPS2;
      const inv = c.q / (r2 * Math.sqrt(r2));
      ex += dx * inv;
      ey += dy * inv;
      ez += dz * inv;
    }
    return [ex, ey, ez];
  }

  function fibonacciDirs(n, twist = 0) {
    const dirs = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const rr = Math.sqrt(Math.max(0, 1 - y * y));
      const th = golden * i + twist;
      dirs.push([Math.cos(th) * rr, y, Math.sin(th) * rr]);
    }
    return dirs;
  }

  // Precalcola tutte le linee di campo 3D con RK2 reale
  const lines = [];
  const R_MAX = 4.35;
  const DS = 0.075;
  const MAX_STEPS = 125;

  function trace(sx, sy, sz, dir = 1) {
    const pts = [];
    const mags = [];
    const us = [];
    let x = sx, y = sy, z = sz, u = 0;
    let closedToNeg = false;
    let hitPos = false;

    for (let k = 0; k < MAX_STEPS; k++) {
      const [e1x, e1y, e1z] = fieldAt(x, y, z);
      const m1 = Math.hypot(e1x, e1y, e1z);
      if (m1 < 1e-4) break;
      pts.push([x, y, z]);
      mags.push(m1);
      us.push(u);

      const h = DS * dir;
      const mx = x + 0.5 * h * (e1x / m1);
      const my = y + 0.5 * h * (e1y / m1);
      const mz = z + 0.5 * h * (e1z / m1);
      const [e2x, e2y, e2z] = fieldAt(mx, my, mz);
      const m2 = Math.hypot(e2x, e2y, e2z);
      if (m2 < 1e-4) break;

      x += h * (e2x / m2);
      y += h * (e2y / m2);
      z += h * (e2z / m2);
      u += DS / (0.65 + 0.55 * Math.sqrt(m2));

      if (dir > 0) {
        const neg = charges[1];
        if (Math.hypot(x - neg.x, y - neg.y, z - neg.z) < neg.r * 0.92) {
          pts.push([x, y, z]);
          mags.push(m2);
          us.push(u);
          closedToNeg = true;
          break;
        }
      } else {
        for (const pi of [0, 2]) {
          const pc = charges[pi];
          if (Math.hypot(x - pc.x, y - pc.y, z - pc.z) < pc.r * 1.15) {
            hitPos = true;
            break;
          }
        }
        if (hitPos) break;
      }
      if (Math.hypot(x, y, z) > R_MAX) {
        pts.push([x, y, z]);
        mags.push(m2);
        us.push(u);
        break;
      }
    }
    if (dir < 0 && hitPos) return; // già tracciata dalle cariche positive
    if (pts.length >= 6) {
      if (dir < 0) {
        pts.reverse();
        mags.reverse();
        const uTot = us[us.length - 1];
        const revU = us.map(v => uTot - v).reverse();
        lines.push({ pts, mags, us: revU, uMax: uTot, closedToNeg: false });
      } else {
        lines.push({ pts, mags, us, uMax: u, closedToNeg });
      }
    }
  }

  for (const idx of [0, 2]) {
    const c = charges[idx];
    const dirs = fibonacciDirs(18, idx === 0 ? 0.3 : 1.15);
    for (const [dx, dy, dz] of dirs) {
      trace(c.x + dx * (c.r + 0.03), c.y + dy * (c.r + 0.03), c.z + dz * (c.r + 0.03), 1);
    }
  }
  // Linee che arrivano da lontano sulla carica negativa (come in charges.js 3D)
  {
    const neg = charges[1];
    const dirs = fibonacciDirs(18, 0.72);
    for (const [dx, dy, dz] of dirs) {
      trace(neg.x + dx * (neg.r + 0.03), neg.y + dy * (neg.r + 0.03), neg.z + dz * (neg.r + 0.03), -1);
    }
  }

  // Costruisce buffer di segmenti + frecce direzionali a metà linea (come in charges.js)
  const segs = [];
  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    const midIdx = Math.max(1, Math.floor(L.pts.length * 0.48));
    for (let i = 0; i < L.pts.length - 1; i++) {
      const a = L.pts[i], b = L.pts[i + 1];
      const mag = 0.5 * (L.mags[i] + L.mags[i + 1]);
      const rEdge = 0.5 * (Math.hypot(a[0], a[1], a[2]) + Math.hypot(b[0], b[1], b[2]));
      const edgeFade = L.closedToNeg ? 1 : 1 - smoothstep(2.6, R_MAX - 0.15, rEdge);
      const tEnd = i / (L.pts.length - 1);
      const uMid = 0.5 * (L.us[i] + L.us[i + 1]);
      const normMag = clamp((Math.log(mag + 0.15) - Math.log(0.18)) / (Math.log(6.2) - Math.log(0.18)), 0, 1);
      segs.push({
        li,
        a,
        b,
        mag: normMag,
        edgeFade,
        tEnd,
        uMid,
        arrow: i === midIdx,
        // Campi mutati ogni fotogramma senza allocazione
        ax: 0, ay: 0, bx: 0, by: 0, z: 0, p: 1,
      });
    }
  }

  let yaw = 0.34;
  let pitch = 0.28;
  let dragging = false;

  return {
    drag(dx, dy) {
      dragging = true;
      yaw += dx * 0.008;
      pitch = clamp(pitch + dy * 0.006, -0.95, 0.95);
    },
    endDrag() {
      dragging = false;
    },
    step(dt) {
      if (!dragging) yaw += dt * 0.14;
    },
    draw(ctx, w, h, t, P) {
      const scale = Math.min(w / 7.05, h / 4.88);
      const proj = makeProj(w, h, yaw, pitch, scale, h * 0.03);

      // Proietta tutti i segmenti
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const pa = proj(s.a[0], s.a[1], s.a[2]);
        const pb = proj(s.b[0], s.b[1], s.b[2]);
        s.ax = pa[0]; s.ay = pa[1];
        s.bx = pb[0]; s.by = pb[1];
        s.z = 0.5 * (pa[2] + pb[2]);
        s.p = 0.5 * (pa[3] + pb[3]);
      }

      // Costruisce lista di sfere da interlacciare per profondità
      const spheres = charges.map(c => {
        const pr = proj(c.x, c.y, c.z);
        return { c, sx: pr[0], sy: pr[1], z: pr[2], p: pr[3] };
      }).sort((a, b) => a.z - b.z);

      segs.sort((a, b) => a.z - b.z);

      ctx.lineCap = 'round';
      const PERIOD = 1.65;
      const flowSpeed = 0.92;
      let si = 0;

      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        // Inserisci sfere che stanno dietro questo segmento
        while (si < spheres.length && spheres[si].z <= s.z) {
          const sp = spheres[si++];
          const col = sp.c.q > 0 ? P.pos : P.neg;
          const deep = sp.c.q > 0 ? P.posDeep : P.negDeep;
          drawSphere(ctx, sp.sx, sp.sy, sp.c.r * scale * sp.p, col, deep, P.dark, sp.c.sign);
        }

        if (s.edgeFade < 0.02) continue;
        const my = 0.5 * (s.ay + s.by);
        const topBotFade = smoothstep(0.02 * h, 0.14 * h, my) * smoothstep(0.98 * h, 0.86 * h, my);
        const effFade = s.edgeFade * topBotFade;
        if (effFade < 0.02) continue;
        const depthT = smoothstep(-2.4, 2.4, s.z);
        const rgb = sampleRamp(P.eRamp, s.mag);
        const baseA = (P.dark ? lerp(0.20, 0.78, depthT) : lerp(0.20, 0.78, depthT)) * effFade;
        const lw = lerp(0.85, 1.95, depthT) * (0.78 + 0.35 * s.mag);

        ctx.strokeStyle = rgba(rgb, baseA);
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(s.ax, s.ay);
        ctx.lineTo(s.bx, s.by);
        ctx.stroke();

        // Punta direzionale del campo E (come in charges.js)
        if (s.arrow && effFade > 0.22) {
          const dx = s.bx - s.ax, dy = s.by - s.ay;
          const dl = Math.hypot(dx, dy);
          if (dl > 0.6) {
            const ux = dx / dl, uy = dy / dl;
            const mx = 0.5 * (s.ax + s.bx), myA = 0.5 * (s.ay + s.by);
            const ah = lerp(3.4, 5.2, depthT), aw = ah * 0.85;
            ctx.fillStyle = rgba(rgb, Math.min(0.95, baseA * 1.25));
            ctx.beginPath();
            ctx.moveTo(mx + ux * ah, myA + uy * ah);
            ctx.lineTo(mx - ux * ah - uy * aw, myA - uy * ah + ux * aw);
            ctx.lineTo(mx - ux * ah + uy * aw, myA - uy * ah - ux * aw);
            ctx.closePath();
            ctx.fill();
          }
        }

        // Impulsi luminosi a cometa ("flow") che scorrono dalle cariche + alle −
        const phase = ((s.uMid - t * flowSpeed + (s.li % 5) * 0.31) % PERIOD + PERIOD) % PERIOD;
        const tail = 0.36;
        if (phase < tail) {
          const pulse = Math.pow(1 - phase / tail, 2.05);
          const headCol = P.dark ? mixRgb(rgb, P.flowHead, 0.74) : mixRgb(rgb, P.flowHead, 0.54);
          ctx.strokeStyle = rgba(headCol, pulse * (P.dark ? 0.94 : 0.88) * effFade * lerp(0.38, 1, depthT));
          ctx.lineWidth = lw + pulse * 1.75;
          ctx.beginPath();
          ctx.moveTo(s.ax, s.ay);
          ctx.lineTo(s.bx, s.by);
          ctx.stroke();
        }
      }

      while (si < spheres.length) {
        const sp = spheres[si++];
        const col = sp.c.q > 0 ? P.pos : P.neg;
        const deep = sp.c.q > 0 ? P.posDeep : P.negDeep;
        drawSphere(ctx, sp.sx, sp.sy, sp.c.r * scale * sp.p, col, deep, P.dark, sp.c.sign);
      }
    },
  };
}

/* ============================================================================
 * TAVOLA II — Interferenza a doppia fenditura (Huygens–Fresnel con fasori)
 * ============================================================================ */

function createSlitPlate() {
  const NX = 216, NY = 134;
  const XMIN = -5.4, XMAX = 8.4;
  const YMIN = -4.2, YMAX = 4.2;
  const X_WALL = -1.75;
  const X_SCR = 6.9;
  const SLIT_A = 0.28;
  const LAMBDA = 0.86;
  const K = TAU / LAMBDA;
  const OMEGA = 3.2;

  const off = document.createElement('canvas');
  off.width = NX;
  off.height = NY;
  const octx = off.getContext('2d');
  const imgData = octx.createImageData(NX, NY);

  const Cfield = new Float32Array(NX * NY);
  const Sfield = new Float32Array(NX * NY);
  const Mask = new Float32Array(NX * NY);
  const scrI = new Float32Array(NY);

  let dTarget = 1.92;
  let dCurr = 1.92;
  let cachedD = -1;

  function rebuildField(d) {
    cachedD = d;
    const subN = 3;
    const slits = [-d * 0.5, d * 0.5];
    const srcs = [];
    for (const cy of slits) {
      for (let j = 0; j < subN; j++) {
        srcs.push(cy + (j / (subN - 1) - 0.5) * SLIT_A);
      }
    }
    const wNorm = 1 / subN;

    for (let j = 0; j < NY; j++) {
      const y = YMAX - (j / (NY - 1)) * (YMAX - YMIN);
      const yFade = 1 - smoothstep(2.55, 4.12, Math.abs(y));

      for (let i = 0; i < NX; i++) {
        const x = XMIN + (i / (NX - 1)) * (XMAX - XMIN);
        const idx = j * NX + i;

        if (x < X_WALL) {
          const leftFade = smoothstep(XMIN + 0.12, XMIN + 1.85, x);
          Mask[idx] = leftFade * yFade * 0.82;
          const ph = K * (x - X_WALL);
          Cfield[idx] = Math.cos(ph);
          Sfield[idx] = Math.sin(ph);
        } else if (x <= X_SCR) {
          const rightFade = 1 - smoothstep(X_SCR - 0.72, X_SCR + 0.04, x);
          const nearFade = smoothstep(X_WALL - 0.02, X_WALL + 0.14, x);
          Mask[idx] = rightFade * yFade * nearFade;
          const dx = x - X_WALL;
          let cs = 0, ss = 0;
          for (let s = 0; s < srcs.length; s++) {
            const dy = y - srcs[s];
            const r = Math.hypot(dx, dy);
            const obliq = 0.5 * (1 + dx / (r + 0.18));
            const amp = (wNorm * 1.18 * obliq) / Math.sqrt(r + 0.42);
            const ph = K * r;
            cs += amp * Math.cos(ph);
            ss += amp * Math.sin(ph);
          }
          Cfield[idx] = cs;
          Sfield[idx] = ss;
        } else {
          Mask[idx] = 0;
          Cfield[idx] = 0;
          Sfield[idx] = 0;
        }
      }
    }

    // Calcola intensità esatta di regime I(y) sullo schermo x = X_SCR
    let maxI = 1e-6;
    const dxS = X_SCR - X_WALL;
    for (let j = 0; j < NY; j++) {
      const y = YMAX - (j / (NY - 1)) * (YMAX - YMIN);
      let cs = 0, ss = 0;
      for (let s = 0; s < srcs.length; s++) {
        const dy = y - srcs[s];
        const r = Math.hypot(dxS, dy);
        const obliq = 0.5 * (1 + dxS / (r + 0.18));
        const amp = (wNorm * obliq) / Math.sqrt(r + 0.42);
        const ph = K * r;
        cs += amp * Math.cos(ph);
        ss += amp * Math.sin(ph);
      }
      const val = cs * cs + ss * ss;
      scrI[j] = val;
      if (val > maxI) maxI = val;
    }
    for (let j = 0; j < NY; j++) scrI[j] /= maxI;
  }

  rebuildField(dCurr);

  return {
    hover(_nx, ny) {
      // Spostare il puntatore verticalmente modula delicatamente d
      dTarget = lerp(1.18, 2.86, clamp(1 - ny, 0, 1));
    },
    drag(_dx, dy) {
      dTarget = clamp(dTarget - dy * 0.009, 1.12, 2.95);
    },
    endDrag() {},
    step(dt) {
      dCurr = lerp(dCurr, dTarget, 1 - Math.exp(-dt * 5.2));
      if (Math.abs(dCurr - cachedD) > 0.012) rebuildField(dCurr);
    },
    draw(ctx, w, h, t, P) {
      const wt = t * OMEGA;
      const cw = Math.cos(wt), sw = Math.sin(wt);
      const data = imgData.data;
      const cPos = P.wavePos, cNeg = P.waveNeg;
      const maxA = P.dark ? 235 : 210;

      for (let k = 0; k < NX * NY; k++) {
        const m = Mask[k];
        const o = k * 4;
        if (m < 0.008) {
          data[o + 3] = 0;
          continue;
        }
        const psi = Sfield[k] * cw - Cfield[k] * sw;
        const mag = Math.min(1, Math.abs(psi) * 1.16);
        const soft = Math.pow(mag, 0.78);
        const rgb = psi >= 0 ? cPos : cNeg;
        data[o] = rgb[0];
        data[o + 1] = rgb[1];
        data[o + 2] = rgb[2];
        data[o + 3] = Math.round(soft * m * maxA);
      }

      octx.putImageData(imgData, 0, 0);

      // Disegna il campo morbido fuso direttamente nello sfondo trasparente
      const padX = w * 0.03;
      const padY = h * 0.06;
      const dw = w - padX * 2;
      const dh = h - padY * 2;
      const sxOf = x => padX + ((x - XMIN) / (XMAX - XMIN)) * dw;
      const syOf = y => padY + ((YMAX - y) / (YMAX - YMIN)) * dh;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, padX, padY, dw, dh);
      ctx.restore();

      // Parete sottile con due aperture nette S1, S2
      const wx = sxOf(X_WALL);
      const topGapTop = syOf(dCurr * 0.5 + SLIT_A * 0.56);
      const topGapBot = syOf(dCurr * 0.5 - SLIT_A * 0.56);
      const botGapTop = syOf(-dCurr * 0.5 + SLIT_A * 0.56);
      const botGapBot = syOf(-dCurr * 0.5 - SLIT_A * 0.56);
      const wallTop = syOf(3.75);
      const wallBot = syOf(-3.75);

      const wallGradTop = ctx.createLinearGradient(0, wallTop, 0, syOf(2.55));
      wallGradTop.addColorStop(0, rgba(P.slitWall, 0));
      wallGradTop.addColorStop(1, rgba(P.slitWall, P.dark ? 0.78 : 0.72));
      const wallGradBot = ctx.createLinearGradient(0, syOf(-2.55), 0, wallBot);
      wallGradBot.addColorStop(0, rgba(P.slitWall, P.dark ? 0.78 : 0.72));
      wallGradBot.addColorStop(1, rgba(P.slitWall, 0));

      ctx.save();
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.strokeStyle = wallGradTop;
      ctx.beginPath();
      ctx.moveTo(wx, wallTop);
      ctx.lineTo(wx, topGapTop);
      ctx.stroke();

      ctx.strokeStyle = rgba(P.slitWall, P.dark ? 0.78 : 0.72);
      ctx.beginPath();
      ctx.moveTo(wx, topGapBot);
      ctx.lineTo(wx, botGapTop);
      ctx.stroke();

      ctx.strokeStyle = wallGradBot;
      ctx.beginPath();
      ctx.moveTo(wx, botGapBot);
      ctx.lineTo(wx, wallBot);
      ctx.stroke();

      // Punti luminosi coerenti in S1 e S2
      for (const [cy, label] of [[dCurr * 0.5, 'S₁'], [-dCurr * 0.5, 'S₂']]) {
        const sy = syOf(cy);
        const pulse = 0.72 + 0.28 * Math.sin(wt);
        const glow = ctx.createRadialGradient(wx, sy, 1, wx, sy, 11);
        glow.addColorStop(0, rgba(P.wavePos, 0.85 * pulse));
        glow.addColorStop(1, rgba(P.wavePos, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(wx, sy, 11, 0, TAU);
        ctx.fill();

        ctx.fillStyle = rgba(P.wavePos, 0.95);
        ctx.beginPath();
        ctx.arc(wx, sy, 2.3, 0, TAU);
        ctx.fill();

        ctx.font = `italic 12.5px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4;
        ctx.strokeStyle = P.dark ? 'rgba(11,11,13,0.84)' : 'rgba(246,243,234,0.88)';
        ctx.strokeText(label, wx - 10, sy);
        ctx.fillStyle = rgba(P.ink, P.dark ? 0.9 : 0.88);
        ctx.fillText(label, wx - 10, sy);
      }

      // Schermo di osservazione con frange di intensità
      const scrX = sxOf(X_SCR);
      const barW = 8.5;
      const scrGradColor = P.dark ? P.gold : P.wavePos;

      for (let j = 0; j < NY - 1; j++) {
        const y0 = padY + (j / (NY - 1)) * dh;
        const y1 = padY + ((j + 1) / (NY - 1)) * dh + 0.7;
        const yWorld = YMAX - (j / (NY - 1)) * (YMAX - YMIN);
        const env = 1 - smoothstep(2.9, 4.05, Math.abs(yWorld));
        const val = Math.pow(scrI[j], 0.78) * env;
        if (val < 0.01) continue;
        ctx.fillStyle = rgba(scrGradColor, val * (P.dark ? 0.95 : 0.88));
        ctx.fillRect(scrX - barW * 0.5, y0, barW, y1 - y0);
      }

      // Linea sottile di supporto dello schermo
      ctx.strokeStyle = rgba(P.ink, P.dark ? 0.20 : 0.16);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(scrX, syOf(3.65));
      ctx.lineTo(scrX, syOf(-3.65));
      ctx.stroke();

      // Curva continua I(y) con area traslucida
      const plotX0 = scrX + 7;
      const plotAmp = Math.max(36, w * 0.095);

      ctx.beginPath();
      ctx.moveTo(plotX0, padY);
      for (let j = 0; j < NY; j++) {
        const y = padY + (j / (NY - 1)) * dh;
        const yWorld = YMAX - (j / (NY - 1)) * (YMAX - YMIN);
        const env = 1 - smoothstep(2.8, 4.05, Math.abs(yWorld));
        const x = plotX0 + scrI[j] * env * plotAmp;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(plotX0, padY + dh);
      ctx.closePath();
      ctx.fillStyle = rgba(P.waveNeg, P.dark ? 0.14 : 0.11);
      ctx.fill();

      ctx.beginPath();
      for (let j = 0; j < NY; j++) {
        const y = padY + (j / (NY - 1)) * dh;
        const yWorld = YMAX - (j / (NY - 1)) * (YMAX - YMIN);
        const env = 1 - smoothstep(2.8, 4.05, Math.abs(yWorld));
        const x = plotX0 + scrI[j] * env * plotAmp;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(P.waveNeg, P.dark ? 0.92 : 0.88);
      ctx.lineWidth = 1.9;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Didascalia pulita I(y)
      ctx.fillStyle = rgba(P.waveNeg, P.dark ? 0.92 : 0.9);
      ctx.font = `italic 13px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('I(y)', plotX0 + plotAmp * 0.56, syOf(2.45));
      ctx.restore();
    },
  };
}

/* ============================================================================
 * TAVOLA III — Piano tangente a una superficie z = f(x, y) in 3D (zoomata)
 * ============================================================================ */

function createSurfacePlate() {
  const N = 34;
  const R = 3.05;
  const Z_OFF = -0.84;
  const f = (x, y) => 2.4 * Math.exp(-(x * x + y * y) / 3.8);
  const dfx = (x, y) => f(x, y) * (-2 * x / 3.8);
  const dfy = (x, y) => f(x, y) * (-2 * y / 3.8);

  // Griglia di vertici preallocata
  const verts = new Float32Array((N + 1) * (N + 1) * 3);
  const pV = new Float32Array((N + 1) * (N + 1) * 3);
  const quads = [];

  for (let j = 0; j <= N; j++) {
    const y = -R + (j / N) * 2 * R;
    for (let i = 0; i <= N; i++) {
      const x = -R + (i / N) * 2 * R;
      const z = f(x, y);
      const idx = (j * (N + 1) + i) * 3;
      verts[idx] = x;
      verts[idx + 1] = y;
      verts[idx + 2] = z + Z_OFF;
    }
  }

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const i00 = j * (N + 1) + i;
      const i10 = i00 + 1;
      const i01 = i00 + (N + 1);
      const i11 = i01 + 1;
      const cx = 0.25 * (verts[i00 * 3] + verts[i10 * 3] + verts[i01 * 3] + verts[i11 * 3]);
      const cy = 0.25 * (verts[i00 * 3 + 1] + verts[i10 * 3 + 1] + verts[i01 * 3 + 1] + verts[i11 * 3 + 1]);
      const cz = f(cx, cy);
      const fx = dfx(cx, cy), fy = dfy(cx, cy);
      const nl = Math.hypot(-fx, -fy, 1);
      const nx = -fx / nl, ny = -fy / nl, nz = 1 / nl;
      // Direzione luce soffusa dall'alto-sinistra
      const shade = clamp(0.42 + 0.58 * clamp(nx * -0.45 + ny * 0.35 + nz * 0.82, 0, 1), 0.28, 1.05);
      const rr = Math.hypot(cx, cy);
      const skirtFade = 1 - smoothstep(1.92, 2.74, rr);
      quads.push({ i00, i10, i11, i01, t: clamp(cz / 2.4, 0, 1), shade, skirtFade, z: 0 });
    }
  }

  let yaw = -0.66;
  let pitch = 0.52;
  let dragging = false;
  let phase = 0.62;

  // Proiezione 3D con z verso l'alto
  function projZUp(w, h, scale, x, y, z) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = x * cy - y * sy;
    const ry0 = x * sy + y * cy;
    const ry = z * cp - ry0 * sp;
    const rz = z * sp + ry0 * cp;
    const persp = 12.5 / (12.5 - rz * 0.45);
    return [w * 0.5 + rx * scale * persp, h * 0.56 - ry * scale * persp, rz, persp];
  }

  return {
    drag(dx, dy) {
      dragging = true;
      yaw += dx * 0.008;
      pitch = clamp(pitch + dy * 0.006, 0.22, 1.18);
    },
    endDrag() {
      dragging = false;
    },
    step(dt) {
      phase += dt * 0.44;
      if (!dragging) yaw += dt * 0.06;
    },
    draw(ctx, w, h, _t, P) {
      // Inquadratura equilibrata: campana e piano tangente restano sempre interamente dentro la tavola
      const scale = Math.min(w / 7.35, h / 4.78);
      const pr = (x, y, z) => projZUp(w, h, scale, x, y, z);

      // Proietta tutti i vertici della superficie una sola volta
      for (let k = 0; k < (N + 1) * (N + 1); k++) {
        const p = pr(verts[k * 3], verts[k * 3 + 1], verts[k * 3 + 2]);
        pV[k * 3] = p[0];
        pV[k * 3 + 1] = p[1];
        pV[k * 3 + 2] = p[2];
      }

      // Stato corrente di P(x0, y0, z0)
      const x0 = 1.24 * Math.cos(phase);
      const y0 = 1.04 * Math.sin(phase);
      const z0 = f(x0, y0);
      const fx = dfx(x0, y0);
      const fy = dfy(x0, y0);
      const rLevel = Math.hypot(x0, y0);

      // Lista unificata per painter's algorithm perfetto (quad + curve + patch tangente)
      const drawList = [];

      for (let i = 0; i < quads.length; i++) {
        const q = quads[i];
        if (q.skirtFade < 0.03) continue;
        q.z = 0.25 * (pV[q.i00 * 3 + 2] + pV[q.i10 * 3 + 2] + pV[q.i11 * 3 + 2] + pV[q.i01 * 3 + 2]);
        drawList.push({ kind: 0, z: q.z, q });
      }

      // Curva di livello f(x, y) = z0 (cerchio esatto in oro)
      const LV_N = 64;
      for (let i = 0; i < LV_N; i++) {
        const a0 = (i / LV_N) * TAU, a1 = ((i + 1) / LV_N) * TAU;
        const p0 = pr(rLevel * Math.cos(a0), rLevel * Math.sin(a0), z0 + 0.02 + Z_OFF);
        const p1 = pr(rLevel * Math.cos(a1), rLevel * Math.sin(a1), z0 + 0.02 + Z_OFF);
        drawList.push({ kind: 1, z: 0.5 * (p0[2] + p1[2]) + 0.05, p0, p1, col: P.gold, lw: 2.35 });
      }

      // Sezione parziale y = y0 (varia x → ∂x, verde smeraldo)
      const SEC_N = 44;
      for (let i = 0; i < SEC_N; i++) {
        const xa = -2.75 + (i / SEC_N) * 5.5;
        const xb = -2.75 + ((i + 1) / SEC_N) * 5.5;
        const za = f(xa, y0), zb = f(xb, y0);
        const fade = 1 - smoothstep(1.75, 2.48, Math.hypot(0.5 * (xa + xb), y0));
        if (fade < 0.04) continue;
        const p0 = pr(xa, y0, za + 0.03 + Z_OFF);
        const p1 = pr(xb, y0, zb + 0.03 + Z_OFF);
        drawList.push({ kind: 1, z: 0.5 * (p0[2] + p1[2]) + 0.06, p0, p1, col: P.emerald, lw: 2.25, a: fade });
      }

      // Sezione parziale x = x0 (varia y → ∂y, ciano/blu)
      for (let i = 0; i < SEC_N; i++) {
        const ya = -2.75 + (i / SEC_N) * 5.5;
        const yb = -2.75 + ((i + 1) / SEC_N) * 5.5;
        const za = f(x0, ya), zb = f(x0, yb);
        const fade = 1 - smoothstep(1.75, 2.48, Math.hypot(x0, 0.5 * (ya + yb)));
        if (fade < 0.04) continue;
        const p0 = pr(x0, ya, za + 0.03 + Z_OFF);
        const p1 = pr(x0, yb, zb + 0.03 + Z_OFF);
        drawList.push({ kind: 1, z: 0.5 * (p0[2] + p1[2]) + 0.06, p0, p1, col: P.cyan, lw: 2.25, a: fade });
      }

      // Ordina tutto per profondità reale
      drawList.sort((a, b) => a.z - b.z);

      for (let i = 0; i < drawList.length; i++) {
        const it = drawList[i];
        if (it.kind === 0) {
          const q = it.q;
          const rgb = sampleRamp(P.surfRamp, q.t).map(v => clamp(v * q.shade, 0, 255));
          const a = (P.dark ? 0.84 : 0.78) * q.skirtFade;
          const x1 = pV[q.i00 * 3], y1 = pV[q.i00 * 3 + 1];
          const x2 = pV[q.i10 * 3], y2 = pV[q.i10 * 3 + 1];
          const x3 = pV[q.i11 * 3], y3 = pV[q.i11 * 3 + 1];
          const x4 = pV[q.i01 * 3], y4 = pV[q.i01 * 3 + 1];

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.lineTo(x3, y3);
          ctx.lineTo(x4, y4);
          ctx.closePath();
          ctx.fillStyle = rgba(rgb, a);
          ctx.fill();

          // Delicatissima trama UV solo sulla superficie
          ctx.strokeStyle = rgba(P.dark ? [240, 236, 224] : [35, 32, 26], (P.dark ? 0.11 : 0.085) * q.skirtFade);
          ctx.lineWidth = 0.45;
          ctx.stroke();
        } else {
          ctx.save();
          ctx.strokeStyle = rgba(it.col, (it.a ?? 1) * (P.dark ? 0.94 : 0.9));
          ctx.lineWidth = it.lw;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(it.p0[0], it.p0[1]);
          ctx.lineTo(it.p1[0], it.p1[1]);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Patch traslucida del piano tangente centrata in P (magenta Manim)
      const D = 0.78;
      const tp = (dx, dy) => pr(x0 + dx, y0 + dy, z0 + fx * dx + fy * dy + 0.04 + Z_OFF);
      const c0 = tp(-D, -D), c1 = tp(D, -D), c2 = tp(D, D), c3 = tp(-D, D);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c0[0], c0[1]);
      ctx.lineTo(c1[0], c1[1]);
      ctx.lineTo(c2[0], c2[1]);
      ctx.lineTo(c3[0], c3[1]);
      ctx.closePath();
      ctx.fillStyle = rgba(P.magenta, P.dark ? 0.24 : 0.18);
      ctx.fill();
      ctx.strokeStyle = rgba(P.magenta, P.dark ? 0.88 : 0.82);
      ctx.lineWidth = 1.65;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Vettori tangenti ∂x (smeraldo) e ∂y (ciano) centrati in P
      const pP = pr(x0, y0, z0 + 0.05 + Z_OFF);
      const vLen = 0.82;
      const pTx = pr(x0 + vLen, y0, z0 + fx * vLen + 0.06 + Z_OFF);
      const pTy = pr(x0, y0 + vLen, z0 + fy * vLen + 0.06 + Z_OFF);

      drawArrow2D(ctx, pP[0], pP[1], pTx[0], pTx[1], rgba(P.emerald, 0.98), 2.35, 9, 4.1);
      drawArrow2D(ctx, pP[0], pP[1], pTy[0], pTy[1], rgba(P.cyan, 0.98), 2.35, 9, 4.1);

      // Punto luminoso P(x0, y0, z0)
      drawSphere(
        ctx, pP[0], pP[1], 5.6 * pP[3],
        P.gold,
        P.dark ? [176, 128, 12] : [132, 86, 8],
        P.dark
      );

      // Etichette editoriali discrete in Computer Modern con halo ad alto contrasto
      const halo = P.dark ? 'rgba(11,11,13,0.88)' : 'rgba(246,243,234,0.92)';
      const drawSurfLab = (text, lx, ly, col) => {
        ctx.lineJoin = 'round';
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = halo;
        ctx.strokeText(text, lx, ly);
        ctx.fillStyle = rgba(col, 0.98);
        ctx.fillText(text, lx, ly);
      };
      ctx.save();
      ctx.font = `italic 13.5px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawSurfLab('P', pP[0] - 12, pP[1] - 13, P.dark ? P.gold : [148, 86, 0]);
      drawSurfLab('∂x', pTx[0] + (pTx[0] >= pP[0] ? 15 : -15), pTx[1] + (pTx[1] >= pP[1] ? 10 : -10), P.dark ? P.emerald : [14, 106, 80]);
      drawSurfLab('∂y', pTy[0] + (pTy[0] >= pP[0] ? 15 : -15), pTy[1] + (pTy[1] >= pP[1] ? 10 : -10), P.dark ? P.cyan : [14, 88, 122]);
      ctx.restore();
    },
  };
}

/* ============================================================================
 * TAVOLA IV — Campo gravitazionale 3D, reticolo cubico «Fiume di spazio»
 * ============================================================================ */

function createGravityPlate() {
  // Baricentro esatto in (0, 0, 0) per orbita circumbinaria circolare stabile (z = 0)
  const masses = [
    { x: -1.32, y: 0.0, z: 0.0, m: 12.0, r: 0.34, label: 'm₁', colorKey: 'neg', deepKey: 'negDeep' },
    { x: 1.76, y: 0.0, z: 0.0, m: 9.0, r: 0.29, label: 'm₂', colorKey: 'pos', deepKey: 'posDeep' },
  ];
  const M_TOT = masses[0].m + masses[1].m;
  const EPS_SOFT = 0.08;
  const SEP = Math.hypot(masses[0].x - masses[1].x, masses[0].y - masses[1].y);
  const G_SOFT = Math.max(0.06, 0.55 * M_TOT / (SEP * SEP));

  // Reticolo volumetrico cubico 3D vero (linee lungo x, y, z)
  const RINGS_XY = 3;
  const RINGS_Z = 2;
  const STEP = 1.18;
  const SUBDIV = 4;
  const SEG_STEP = STEP / SUBDIV;
  const R_MAX = RINGS_XY * STEP * 1.08; // ~3.82
  const CYCLE = 3.2;
  const V_CHAR = Math.sqrt((2 * M_TOT) / 3.0);
  const TAU_MAX = Math.min(2.4, (0.95 * STEP) / Math.max(0.25, V_CHAR));
  const PHI_LO = M_TOT / (R_MAX * 1.18);
  const PHI_HI = M_TOT / 0.90;
  const LOG_SPAN = Math.log(PHI_HI / PHI_LO);

  // Parametri orbitali della particella di prova in orbita circolare stabile (z = 0)
  const G_ORB = 0.44;
  const EPS2_ORB = 0.25;
  const ORBIT_R = 2.82;
  const OMEGA_ORB = Math.sqrt((G_ORB * M_TOT) / (ORBIT_R * ORBIT_R * ORBIT_R));
  let orbTheta = 0.42;
  const orb = { x: ORBIT_R * Math.cos(orbTheta), y: ORBIT_R * Math.sin(orbTheta) };
  const TRAIL_ARC = Math.PI * 0.95; // scia elegante di ~170°
  const TRAIL_STEPS = 72;

  function gAt2(x, y) {
    let gx = 0, gy = 0;
    for (let i = 0; i < masses.length; i++) {
      const q = masses[i];
      const dx = q.x - x, dy = q.y - y;
      const r2 = dx * dx + dy * dy + EPS2_ORB;
      const inv = (G_ORB * q.m) / (r2 * Math.sqrt(r2));
      gx += dx * inv;
      gy += dy * inv;
    }
    return [gx, gy];
  }

  function stepOrbit(dt) {
    orbTheta = (orbTheta + OMEGA_ORB * dt) % TAU;
    orb.x = ORBIT_R * Math.cos(orbTheta);
    orb.y = ORBIT_R * Math.sin(orbTheta);
  }

  // Campi di inflow 3D Gullstrand–Painlevé identici a GL_ADVECT_GLSL in manim3d.js
  function glMinDist(x, y, z) {
    let dMin = 1e6;
    for (let i = 0; i < masses.length; i++) {
      const m = masses[i];
      const s = Math.max(EPS_SOFT, 0.72 * m.r);
      const dx = x - m.x, dy = y - m.y, dz = z - m.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz + s * s);
      if (d < dMin) dMin = d;
    }
    return dMin;
  }

  function glPhi(x, y, z) {
    let phi = 0;
    for (let i = 0; i < masses.length; i++) {
      const m = masses[i];
      const s = Math.max(EPS_SOFT, 0.72 * m.r);
      const dx = m.x - x, dy = m.y - y, dz = m.z - z;
      phi -= m.m / Math.sqrt(dx * dx + dy * dy + dz * dz + s * s);
    }
    return phi;
  }

  function glVel(x, y, z, out) {
    let phi = 0, gx = 0, gy = 0, gz = 0;
    for (let i = 0; i < masses.length; i++) {
      const m = masses[i];
      const s = Math.max(EPS_SOFT, 0.72 * m.r);
      const dx = m.x - x, dy = m.y - y, dz = m.z - z;
      const r2 = dx * dx + dy * dy + dz * dz + s * s;
      const r = Math.sqrt(r2);
      phi -= m.m / r;
      const inv = m.m / (r2 * r);
      gx += inv * dx;
      gy += inv * dy;
      gz += inv * dz;
    }
    const vMag = Math.sqrt(Math.max(0, -2 * phi));
    const gMag = Math.sqrt(gx * gx + gy * gy + gz * gz + G_SOFT * G_SOFT);
    const k = vMag / gMag;
    out[0] = gx * k;
    out[1] = gy * k;
    out[2] = gz * k;
  }

  function glInnerFade(x, y, z) {
    let f = 1;
    for (let i = 0; i < masses.length; i++) {
      const m = masses[i];
      const dist = Math.hypot(x - m.x, y - m.y, z - m.z);
      f *= smoothstep(1.02 * m.r, 2.05 * m.r, dist);
    }
    return f;
  }

  const _vTmp = [0, 0, 0];
  function advect3(x0, y0, z0, tau, out) {
    if (tau <= 0) {
      out[0] = x0; out[1] = y0; out[2] = z0;
      return;
    }
    let x = x0, y = y0, z = z0;
    const h = tau * 0.25;
    for (let s = 0; s < 4; s++) {
      const dMin = glMinDist(x, y, z);
      glVel(x, y, z, _vTmp);
      const cap1 = Math.max(1e-4, 0.42 * dMin);
      const dx1 = 0.5 * h * _vTmp[0], dy1 = 0.5 * h * _vTmp[1], dz1 = 0.5 * h * _vTmp[2];
      const sc1 = cap1 / Math.sqrt(dx1 * dx1 + dy1 * dy1 + dz1 * dz1 + cap1 * cap1);
      const xm = x + dx1 * sc1, ym = y + dy1 * sc1, zm = z + dz1 * sc1;

      const dMinM = Math.min(dMin, glMinDist(xm, ym, zm));
      glVel(xm, ym, zm, _vTmp);
      const cap2 = Math.max(1e-4, 0.42 * dMinM);
      const dx2 = h * _vTmp[0], dy2 = h * _vTmp[1], dz2 = h * _vTmp[2];
      const sc2 = cap2 / Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2 + cap2 * cap2);
      x += dx2 * sc2;
      y += dy2 * sc2;
      z += dz2 * sc2;
    }
    out[0] = x; out[1] = y; out[2] = z;
  }

  function colorTFromPhi(phi) {
    const pAbs = Math.max(0, -phi);
    if (pAbs <= 1e-5) return 0;
    return clamp(Math.log(pAbs / PHI_LO) / LOG_SPAN, 0, 1);
  }

  // Precostruzione linee del reticolo cubico 3D (x, y, z) filtrando i soli angoli completamente esterni
  const gridLines = [];
  const lineLimitR = R_MAX + 0.85;
  for (let axis = 0; axis < 3; axis++) {
    const bLim = axis === 2 ? RINGS_XY : RINGS_Z;
    const tLim = axis === 2 ? RINGS_Z : RINGS_XY;
    const segs = 2 * tLim * SUBDIV;
    const ds = STEP / SUBDIV;
    for (let a = -RINGS_XY; a <= RINGS_XY; a++) {
      for (let b = -bLim; b <= bLim; b++) {
        // Esclude linee con distanza minima dall'origine oltre il bordo di dissolvenza sferica
        if (Math.hypot(a * STEP, b * STEP) > lineLimitR) continue;
        const pts = [];
        for (let i = 0; i <= segs; i++) {
          const t = -tLim * STEP + i * ds;
          const x = axis === 0 ? t : a * STEP;
          const y = axis === 1 ? t : (axis === 0 ? a * STEP : b * STEP);
          const z = axis === 2 ? t : b * STEP;
          pts.push([x, y, z]);
        }
        gridLines.push({ isEq: axis !== 2 && b === 0, pts });
      }
    }
  }

  // Nodi cubici alle intersezioni intere (escluse quelle fuori sfera)
  const gridNodes = [];
  for (let i = -RINGS_XY; i <= RINGS_XY; i++) {
    for (let j = -RINGS_XY; j <= RINGS_XY; j++) {
      for (let k = -RINGS_Z; k <= RINGS_Z; k++) {
        const x = i * STEP, y = j * STEP, z = k * STEP;
        if (Math.hypot(x, y, z) > lineLimitR) continue;
        gridNodes.push({ x, y, z, isEq: k === 0 });
      }
    }
  }

  // Buffer riutilizzabili zero-GC per ogni linea
  const maxPts = 2 * RINGS_XY * SUBDIV + 1;
  const bufSx = new Float32Array(maxPts);
  const bufSy = new Float32Array(maxPts);
  const bufSz = new Float32Array(maxPts);
  const bufFade = new Float32Array(maxPts);
  const bufColT = new Float32Array(maxPts);
  const bufWx = new Float32Array(maxPts);
  const bufWy = new Float32Array(maxPts);
  const bufWz = new Float32Array(maxPts);
  const _pTmp = [0, 0, 0];

  // Segmenti da interlacciare per profondità dietro/davanti alle masse 3D
  const backSegs = [];
  const frontSegs = [];

  let yaw = 0.56;
  let pitch = 0.44;
  let dragging = false;
  let flowClock = 0.85; // avvio a metà ciclo con curvatura ben visibile

  function projZUp(w, h, scale, x, y, z) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = x * cy - y * sy;
    const ry0 = x * sy + y * cy;
    const ry = z * cp - ry0 * sp;
    const rz = z * sp + ry0 * cp;
    const persp = 13.5 / (13.5 - rz * 0.46);
    return [w * 0.5 + rx * scale * persp, h * 0.5 - ry * scale * persp, rz, persp];
  }

  // Meridiani e paralleli 3D leggeri sulla sfera della massa (stile m3.sphere mesh:true)
  function drawSphereWire3D(ctx, pr, cx, cy, cz, r, colorRgb, alpha) {
    ctx.save();
    ctx.strokeStyle = rgba(colorRgb, alpha);
    ctx.lineWidth = 0.78;
    const segs = 28;
    // 4 meridiani
    for (let m = 0; m < 4; m++) {
      const ang = (m / 4) * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * TAU;
        const dx = r * Math.sin(th) * ca;
        const dy = r * Math.sin(th) * sa;
        const dz = r * Math.cos(th);
        const p = pr(cx + dx, cy + dy, cz + dz);
        const pc = pr(cx, cy, cz);
        if (p[2] >= pc[2] - r * 0.08) {
          if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; }
          else ctx.lineTo(p[0], p[1]);
        } else {
          pen = false;
        }
      }
      ctx.stroke();
    }
    // 3 paralleli (-35°, 0°, +35°)
    for (const lat of [-0.62, 0, 0.62]) {
      const rr = r * Math.cos(lat);
      const zz = r * Math.sin(lat);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const p = pr(cx + rr * Math.cos(a), cy + rr * Math.sin(a), cz + zz);
        const pc = pr(cx, cy, cz);
        if (p[2] >= pc[2] - r * 0.08) {
          if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; }
          else ctx.lineTo(p[0], p[1]);
        } else {
          pen = false;
        }
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function renderMass(ctx, pr, scale, b, P) {
    const q = b.q;
    const sr = q.r * scale * b.p;
    drawSphere(ctx, b.sx, b.sy, sr, P[q.colorKey], P[q.deepKey], P.dark);
    drawSphereWire3D(ctx, pr, q.x, q.y, q.z, q.r * 1.01, P.dark ? [232, 238, 245] : [28, 25, 22], P.dark ? 0.24 : 0.16);
    ctx.save();
    ctx.font = `italic 13.5px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = P.dark ? 'rgba(11,11,13,0.88)' : 'rgba(246,243,234,0.92)';
    const ly = b.sy + sr + 14;
    ctx.strokeText(q.label, b.sx, ly);
    ctx.fillStyle = rgba(P.dark ? P.ink : P[q.colorKey], 0.96);
    ctx.fillText(q.label, b.sx, ly);
    ctx.restore();
  }

  function collectLayer(pr, P, layerIdx, zSplit, h) {
    const u = ((flowClock / CYCLE + 0.5 * layerIdx) % 1 + 1) % 1;
    const sP = Math.sin(Math.PI * u);
    const layerAlpha = sP * sP;
    if (layerAlpha < 0.025) return;
    const tau = u * TAU_MAX;
    const themeA = P.dark ? 0.70 : 0.65;

    for (let li = 0; li < gridLines.length; li++) {
      const line = gridLines[li];
      const pts = line.pts;
      const n = pts.length;
      const eqBoost = line.isEq ? 1.44 : 0.70;
      const lwBase = line.isEq ? 1.42 : 0.94;

      for (let i = 0; i < n; i++) {
        const pt = pts[i];
        advect3(pt[0], pt[1], pt[2], tau, _pTmp);
        const wx = _pTmp[0], wy = _pTmp[1], wz = _pTmp[2];
        bufWx[i] = wx; bufWy[i] = wy; bufWz[i] = wz;
        const p = pr(wx, wy, wz);
        bufSx[i] = p[0]; bufSy[i] = p[1]; bufSz[i] = p[2];
        const rOut = Math.hypot(wx, wy, wz);
        const outerFade = 1 - smoothstep(R_MAX * 0.56, R_MAX * 0.96, rOut);
        const innerFade = glInnerFade(wx, wy, wz);
        const edgeFade = smoothstep(0.015 * h, 0.14 * h, p[1]) * smoothstep(0.985 * h, 0.86 * h, p[1]);
        bufFade[i] = outerFade * innerFade * edgeFade;
        bufColT[i] = colorTFromPhi(glPhi(wx, wy, wz));
      }

      for (let i = 0; i < n - 1; i++) {
        const fAvg = 0.5 * (bufFade[i] + bufFade[i + 1]);
        if (fAvg < 0.025) continue;
        const segLen = Math.hypot(
          bufWx[i + 1] - bufWx[i],
          bufWy[i + 1] - bufWy[i],
          bufWz[i + 1] - bufWz[i]
        );
        const stretchFade = 1 - smoothstep(4.2 * SEG_STEP, 7.6 * SEG_STEP, segLen);
        if (stretchFade < 0.04) continue;
        const zMid = 0.5 * (bufSz[i] + bufSz[i + 1]);
        const depthFade = lerp(0.28, 1.0, smoothstep(-3.2, 3.0, zMid));
        const a = clamp(layerAlpha * themeA * eqBoost * fAvg * stretchFade * depthFade, 0, 1);
        if (a < 0.02) continue;
        const colT = 0.5 * (bufColT[i] + bufColT[i + 1]);
        const target = zMid < zSplit ? backSegs : frontSegs;
        target.push({
          kind: 0,
          ax: bufSx[i], ay: bufSy[i],
          bx: bufSx[i + 1], by: bufSy[i + 1],
          t: colT,
          a,
          lw: lwBase * (0.85 + 0.44 * colT),
        });
      }
    }

    // Nodi cubici luminosi alle intersezioni del reticolo
    const nodeBaseA = P.dark ? 0.88 : 0.76;
    for (let i = 0; i < gridNodes.length; i++) {
      const nd = gridNodes[i];
      advect3(nd.x, nd.y, nd.z, tau, _pTmp);
      const wx = _pTmp[0], wy = _pTmp[1], wz = _pTmp[2];
      const rOut = Math.hypot(wx, wy, wz);
      const outerFade = 1 - smoothstep(R_MAX * 0.56, R_MAX * 0.96, rOut);
      if (outerFade < 0.03) continue;
      const innerFade = glInnerFade(wx, wy, wz);
      const p = pr(wx, wy, wz);
      const edgeFade = smoothstep(0.015 * h, 0.14 * h, p[1]) * smoothstep(0.985 * h, 0.86 * h, p[1]);
      const f = outerFade * innerFade * edgeFade;
      if (f < 0.03) continue;
      const depthFade = lerp(0.26, 1.0, smoothstep(-3.2, 3.0, p[2]));
      const eqBoost = nd.isEq ? 1.38 : 0.72;
      const a = clamp(layerAlpha * nodeBaseA * eqBoost * f * depthFade, 0, 1);
      if (a < 0.03) continue;
      const colT = colorTFromPhi(glPhi(wx, wy, wz));
      const target = p[2] < zSplit ? backSegs : frontSegs;
      target.push({
        kind: 1,
        x: p[0], y: p[1],
        r: (nd.isEq ? 1.98 : 1.32) * p[3] * (0.85 + 0.38 * colT),
        t: colT,
        a,
      });
    }
  }

  function flushList(ctx, list, P) {
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const rgb = sampleRamp(P.gravRamp, it.t);
      if (it.kind === 0) {
        ctx.strokeStyle = rgba(rgb, it.a);
        ctx.lineWidth = it.lw;
        ctx.beginPath();
        ctx.moveTo(it.ax, it.ay);
        ctx.lineTo(it.bx, it.by);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(rgb, it.a);
        ctx.beginPath();
        ctx.arc(it.x, it.y, it.r, 0, TAU);
        ctx.fill();
      }
    }
  }

  return {
    drag(dx, dy) {
      dragging = true;
      yaw += dx * 0.008;
      pitch = clamp(pitch + dy * 0.006, 0.16, 1.24);
    },
    endDrag() {
      dragging = false;
    },
    step(dt) {
      flowClock += dt * 0.85;
      stepOrbit(dt * 0.90);
      if (!dragging) yaw += dt * 0.048;
    },
    draw(ctx, w, h, _t, P) {
      const scale = Math.min(w / 8.7, h / 5.35);
      const pr = (x, y, z) => projZUp(w, h, scale, x, y, z);

      backSegs.length = 0;
      frontSegs.length = 0;
      const pOrigin = pr(0, 0, 0);
      const zSplit = pOrigin[2];

      // Doppio strato lagrangiano 3D: sin²(πu) + cos²(πu) ≡ 1
      collectLayer(pr, P, 0, zSplit, h);
      collectLayer(pr, P, 1, zSplit, h);

      ctx.save();
      ctx.lineCap = 'round';
      // 1) Semispazio posteriore del reticolo cubico 3D
      flushList(ctx, backSegs, P);

      // 2) Masse 3D m₁ (blu) e m₂ (corallo) ordinate per profondità
      const massBodies = masses.map(q => {
        const p = pr(q.x, q.y, q.z);
        return { q, sx: p[0], sy: p[1], z: p[2], p: p[3] };
      }).sort((a, b) => a.z - b.z);
      for (const b of massBodies) renderMass(ctx, pr, scale, b, P);

      // 3) Semispazio anteriore del reticolo cubico 3D
      flushList(ctx, frontSegs, P);
      ctx.restore();

      // 4) Scia magenta Manim perfettamente liscia dell'orbita circolare stabile (piano z = 0)
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < TRAIL_STEPS; i++) {
        const u0 = i / TRAIL_STEPS;
        const u1 = (i + 1) / TRAIL_STEPS;
        const th0 = orbTheta - (1 - u0) * TRAIL_ARC;
        const th1 = orbTheta - (1 - u1) * TRAIL_ARC;
        const a = pr(ORBIT_R * Math.cos(th0), ORBIT_R * Math.sin(th0), 0);
        const b = pr(ORBIT_R * Math.cos(th1), ORBIT_R * Math.sin(th1), 0);
        ctx.strokeStyle = rgba(P.trail, Math.pow(u1, 1.45) * (P.dark ? 0.94 : 0.88));
        ctx.lineWidth = lerp(0.75, 2.75, u1);
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      ctx.restore();

      // 5) Particella di prova e vettore campo gravitazionale g⃗ rosso con halo
      const pOrb = pr(orb.x, orb.y, 0);
      const [gx, gy] = gAt2(orb.x, orb.y);
      const gm = Math.hypot(gx, gy) || 1;
      const gLen = clamp(gm * 0.95, 0.72, 1.18);
      const pG = pr(orb.x + (gx / gm) * gLen, orb.y + (gy / gm) * gLen, 0);

      drawArrow2D(ctx, pOrb[0], pOrb[1], pG[0], pG[1], rgba(P.vecRed, 0.98), 2.45, 10, 4.4);
      drawSphere(ctx, pOrb[0], pOrb[1], 5.6 * pOrb[3], P.magenta, P.dark ? [142, 32, 118] : [116, 26, 98], P.dark);

      // Etichetta g⃗ leggibile con halo ad alto contrasto
      const vx = pG[0] - pOrb[0], vy = pG[1] - pOrb[1];
      const vl = Math.hypot(vx, vy) || 1;
      const lx = pG[0] + (vx / vl) * 14;
      const ly = pG[1] + (vy / vl) * 14;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = P.dark ? 'rgba(11,11,13,0.90)' : 'rgba(246,243,234,0.94)';
      ctx.font = `italic 14px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
      ctx.strokeText('g', lx, ly);
      ctx.fillStyle = rgba(P.vecRed, 0.98);
      ctx.fillText('g', lx, ly);
      ctx.font = `10.5px "KaTeX_Main", Georgia, serif`;
      ctx.lineWidth = 3.2;
      ctx.strokeText('→', lx + 0.6, ly - 8.2);
      ctx.fillText('→', lx + 0.6, ly - 8.2);
      ctx.restore();
    },
  };
}

/* ============================================================================
 * TAVOLA V — Polinomi di Taylor T_n(x) di sin(x) fino al grado 15
 * ============================================================================ */

const TAYLOR_DEGREES = [1, 3, 5, 7, 9, 11, 13, 15];
const TAYLOR_FACT = new Float64Array(16);
TAYLOR_FACT[0] = 1;
for (let k = 1; k <= 15; k++) TAYLOR_FACT[k] = TAYLOR_FACT[k - 1] * k;

const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';
const toSub = n => String(n).replace(/\d/g, d => SUB_DIGITS[d]);

// Curva Manim "smooth" (quintic Hermite: velocità e accelerazione nulle agli estremi)
const easeManim = u => {
  const t = clamp(u, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

function evalSinTaylor(deg, x) {
  let sum = 0;
  let xPow = x;
  let sign = 1;
  const x2 = x * x;
  for (let k = 1; k <= deg; k += 2) {
    sum += (sign * xPow) / TAYLOR_FACT[k];
    xPow *= x2;
    sign = -sign;
  }
  return sum;
}

function drawTaylor(ctx, w, h, _t, P, state) {
  const XMIN = -6.8;
  const XMAX = 6.8;
  const YMIN = -2.25;
  const YMAX = 2.25;
  const padX = w * 0.03;
  const padY = h * 0.09;
  const dw = w - padX * 2;
  const dh = h - padY * 2;
  const sxOf = x => padX + ((x - XMIN) / (XMAX - XMIN)) * dw;
  const syOf = y => padY + ((YMAX - y) / (YMAX - YMIN)) * dh;
  state.lastW = dw;

  // Timeline calma e leggibile (~21.5 s): 1 → 3 → 5 → 7 → 9 → 11 → 13 → 15, pausa di 3.2 s su n=15, poi ritorno morbido a 1
  const nSteps = TAYLOR_DEGREES.length - 1; // 7 transizioni
  const MORPH_D = 1.15;
  const HOLD_D = 1.15;
  const SEG_D = MORPH_D + HOLD_D; // 2.30 s per grado
  const FINAL_HOLD = 3.2;
  const RETURN_MORPH = 1.3;
  const INIT_HOLD = 1.0;
  const TOTAL = INIT_HOLD + nSteps * SEG_D + FINAL_HOLD + RETURN_MORPH;

  let prevDeg = 15;
  let nextDeg = 15;
  let blend = 1;
  let labelDeg = 15;

  if (!state.reduced) {
    const cyc = ((state.animT % TOTAL) + TOTAL) % TOTAL;
    if (cyc < INIT_HOLD) {
      prevDeg = nextDeg = labelDeg = TAYLOR_DEGREES[0];
      blend = 1;
    } else if (cyc < INIT_HOLD + nSteps * SEG_D) {
      const u = cyc - INIT_HOLD;
      const idx = Math.min(nSteps - 1, Math.floor(u / SEG_D));
      const local = u - idx * SEG_D;
      prevDeg = TAYLOR_DEGREES[idx];
      nextDeg = TAYLOR_DEGREES[idx + 1];
      if (local < MORPH_D) {
        blend = easeManim(local / MORPH_D);
        labelDeg = blend >= 0.45 ? nextDeg : prevDeg;
      } else {
        blend = 1;
        labelDeg = nextDeg;
      }
    } else if (cyc < INIT_HOLD + nSteps * SEG_D + FINAL_HOLD) {
      prevDeg = nextDeg = labelDeg = 15;
      blend = 1;
    } else {
      const local = cyc - (INIT_HOLD + nSteps * SEG_D + FINAL_HOLD);
      prevDeg = 15;
      nextDeg = TAYLOR_DEGREES[0];
      blend = easeManim(local / RETURN_MORPH);
      labelDeg = blend >= 0.55 ? nextDeg : prevDeg;
    }
  }

  const evalPoly = x => {
    const a = evalSinTaylor(prevDeg, x);
    if (blend >= 0.999 || prevDeg === nextDeg) return a;
    const b = evalSinTaylor(nextDeg, x);
    return a + (b - a) * blend;
  };

  // Colori Manim richiesti: sin(x) blu/ciano, T_n(x) oro/ambra, resto rosso corallo traslucido
  const sinCol = P.cyan;                                    // #58C4DD scuro / #176d8e carta
  const tayCol = P.dark ? P.gold : P.waveNeg;               // #F4D345 scuro / #c25e12 carta
  const errCol = P.pos;                                     // rosso corallo Manim
  const halo = P.dark ? 'rgba(11,11,13,0.90)' : 'rgba(246,243,234,0.92)';

  const SAMPLES = 240;
  const xs = state.xs;
  const yFs = state.yFs;
  const yTs = state.yTs;
  for (let i = 0; i <= SAMPLES; i++) {
    const x = XMIN + (i / SAMPLES) * (XMAX - XMIN);
    xs[i] = x;
    yFs[i] = Math.sin(x);
    yTs[i] = evalPoly(x);
  }

  // 1) Sottilissima linea d'orizzonte y = 0 sfumata ai bordi
  const y0S = syOf(0);
  const horizonGrad = ctx.createLinearGradient(sxOf(XMIN), 0, sxOf(XMAX), 0);
  horizonGrad.addColorStop(0, rgba(P.ink, 0));
  horizonGrad.addColorStop(0.14, rgba(P.ink, P.dark ? 0.14 : 0.12));
  horizonGrad.addColorStop(0.86, rgba(P.ink, P.dark ? 0.14 : 0.12));
  horizonGrad.addColorStop(1, rgba(P.ink, 0));
  ctx.save();
  ctx.strokeStyle = horizonGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(sxOf(XMIN), y0S);
  ctx.lineTo(sxOf(XMAX), y0S);
  ctx.stroke();

  // 2) Ombreggiatura morbidissima dell'errore |f(x) - T_n(x)| sfumata agli estremi
  const errGrad = ctx.createLinearGradient(sxOf(XMIN), 0, sxOf(XMAX), 0);
  const errA = P.dark ? 0.15 : 0.11;
  errGrad.addColorStop(0, rgba(errCol, 0));
  errGrad.addColorStop(0.12, rgba(errCol, errA));
  errGrad.addColorStop(0.88, rgba(errCol, errA));
  errGrad.addColorStop(1, rgba(errCol, 0));

  ctx.save();
  // Clip morbido verticale così eventuali code divergenti non escono fuori tavola
  ctx.beginPath();
  ctx.rect(padX, syOf(YMAX + 0.36), dw, syOf(YMIN - 0.36) - syOf(YMAX + 0.36));
  ctx.clip();
  ctx.fillStyle = errGrad;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i++) {
    const px = sxOf(xs[i]);
    const py = syOf(yFs[i]);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = SAMPLES; i >= 0; i--) {
    const px = sxOf(xs[i]);
    const yClamped = clamp(yTs[i], YMIN - 0.36, YMAX + 0.36);
    ctx.lineTo(px, syOf(yClamped));
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3) Curva sin(x) in blu/ciano Manim sfumata ai bordi
  const sinGrad = ctx.createLinearGradient(sxOf(XMIN), 0, sxOf(XMAX), 0);
  sinGrad.addColorStop(0, rgba(sinCol, 0));
  sinGrad.addColorStop(0.10, rgba(sinCol, P.dark ? 0.88 : 0.90));
  sinGrad.addColorStop(0.90, rgba(sinCol, P.dark ? 0.88 : 0.90));
  sinGrad.addColorStop(1, rgba(sinCol, 0));

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (P.dark) {
    const sinGlow = ctx.createLinearGradient(sxOf(XMIN), 0, sxOf(XMAX), 0);
    sinGlow.addColorStop(0, rgba(sinCol, 0));
    sinGlow.addColorStop(0.12, rgba(sinCol, 0.20));
    sinGlow.addColorStop(0.88, rgba(sinCol, 0.20));
    sinGlow.addColorStop(1, rgba(sinCol, 0));
    ctx.strokeStyle = sinGlow;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i++) {
      const px = sxOf(xs[i]), py = syOf(yFs[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = sinGrad;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i++) {
    const px = sxOf(xs[i]), py = syOf(yFs[i]);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // 4) Polinomio T_n(x) in oro/ambra Manim con dissolvenza sia ai bordi X che sulle code divergenti Y
  const strokeTaylorPass = (baseWidth, alphaScale) => {
    ctx.lineWidth = baseWidth;
    for (let i = 0; i < SAMPLES; i++) {
      const ym = 0.5 * (yTs[i] + yTs[i + 1]);
      if (ym < YMIN - 0.36 || ym > YMAX + 0.36) continue;
      const xm = 0.5 * (xs[i] + xs[i + 1]);
      const xFade = smoothstep(XMIN, XMIN + 0.95, xm) * smoothstep(XMAX, XMAX - 0.95, xm);
      const yFade = smoothstep(YMIN - 0.36, YMIN + 0.42, ym) * smoothstep(YMAX + 0.36, YMAX - 0.42, ym);
      const a = xFade * yFade * alphaScale;
      if (a < 0.015) continue;
      ctx.strokeStyle = rgba(tayCol, a);
      ctx.beginPath();
      ctx.moveTo(sxOf(xs[i]), syOf(yTs[i]));
      ctx.lineTo(sxOf(xs[i + 1]), syOf(yTs[i + 1]));
      ctx.stroke();
    }
  };
  if (P.dark) strokeTaylorPass(7.2, 0.20);
  strokeTaylorPass(2.55, P.dark ? 0.98 : 0.95);

  // 5) Punto mobile x₁ (trascinabile) con segmento verticale del resto R_n(x₁)
  const x1 = clamp(state.x1, -5.2, 5.2);
  const fx1 = Math.sin(x1);
  const tx1 = evalPoly(x1);
  const rem = Math.abs(fx1 - tx1);
  const px1 = sxOf(x1);
  const pyF = syOf(fx1);
  const pyT = syOf(clamp(tx1, YMIN - 0.25, YMAX + 0.25));

  // Guida verticale finissima fino a y = 0
  ctx.setLineDash([3.5, 4]);
  ctx.strokeStyle = rgba(errCol, P.dark ? 0.34 : 0.28);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(px1, y0S);
  ctx.lineTo(px1, pyF);
  ctx.stroke();
  ctx.setLineDash([]);

  // Segmento verticale del resto R_n(x₁)
  if (Math.abs(pyF - pyT) >= 1.2) {
    ctx.strokeStyle = rgba(errCol, P.dark ? 0.92 : 0.88);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(px1, pyF);
    ctx.lineTo(px1, pyT);
    ctx.stroke();
  }

  // Punto su T_n(x₁) e punto su sin(x₁)
  drawSphere(ctx, px1, pyT, 4.1, tayCol, P.dark ? [176, 128, 12] : [132, 60, 8], P.dark);
  drawSphere(ctx, px1, pyF, 4.8, errCol, P.dark ? [168, 42, 34] : [148, 36, 29], P.dark);

  // 6) Etichette discrete in Computer Modern (KaTeX_Main / KaTeX_Math) con halo
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const drawLab = (text, lx, ly, col, font, align = 'center') => {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.lineWidth = 4.4;
    ctx.strokeStyle = halo;
    ctx.strokeText(text, lx, ly);
    ctx.fillStyle = col;
    ctx.fillText(text, lx, ly);
  };

  // Centro di sviluppo x = 0 discreto
  ctx.fillStyle = rgba(P.emerald, 0.95);
  ctx.beginPath();
  ctx.arc(sxOf(0), y0S, 3.2, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = P.dark ? '#0b0b0d' : '#f6f3ea';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Etichetta sin(x)
  drawLab('sin(x)', sxOf(-Math.PI * 0.5), syOf(-1.38), rgba(sinCol, 0.96), '13.5px "KaTeX_Main", "Times New Roman", Georgia, serif');

  // Etichetta T_n(x) che segue il grado corrente in alto a destra
  const tayLab = `T${toSub(labelDeg)}(x)`;
  drawLab(tayLab, sxOf(Math.PI * 0.5), syOf(1.42), rgba(tayCol, 0.98), '14.5px "KaTeX_Main", "Times New Roman", Georgia, serif');

  // Etichetta compatta x₁ e resto R_n(x₁)
  const x1LabelY = fx1 >= 0 ? y0S + 16 : y0S - 16;
  drawLab('x₁', px1, x1LabelY, rgba(errCol, 0.96), '12.5px "KaTeX_Main", "Times New Roman", Georgia, serif');

  const remFmt = rem < 1e-4 ? rem.toExponential(1) : rem.toFixed(rem < 0.01 ? 4 : 3).replace('.', ',');
  const remText = `|R${toSub(labelDeg)}(x₁)| = ${remFmt}`;
  if (Math.abs(pyF - pyT) > 18) {
    const remAlign = x1 > 4.65 ? 'right' : 'left';
    const remDx = remAlign === 'right' ? -11 : 11;
    const remLy = clamp(0.5 * (pyF + pyT), padY + 12, h - padY - 12);
    drawLab(remText, px1 + remDx, remLy, rgba(errCol, 0.92), '12px "KaTeX_Main", "Times New Roman", Georgia, serif', remAlign);
  } else {
    const remLy = clamp(fx1 >= 0 ? pyF - 20 : pyF + 21, padY + 12, h - padY - 12);
    drawLab(remText, px1, remLy, rgba(errCol, 0.92), '12px "KaTeX_Main", "Times New Roman", Georgia, serif', 'center');
  }

  ctx.restore();
}

function createTaylorPlate() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const state = {
    animT: 0,
    x1: 4.25,
    dragged: false,
    lastW: 680,
    reduced,
    xs: new Float32Array(241),
    yFs: new Float32Array(241),
    yTs: new Float32Array(241),
  };

  return {
    drag(dx) {
      state.dragged = true;
      state.x1 = clamp(state.x1 + (dx / Math.max(120, state.lastW)) * 13.6, -5.2, 5.2);
    },
    endDrag() {},
    step(dt) {
      state.animT += dt;
      if (!state.dragged && !state.reduced) {
        state.x1 = 4.25 + 0.42 * Math.sin(state.animT * 0.36);
      }
    },
    draw(ctx, w, h, t, P) {
      drawTaylor(ctx, w, h, t, P, state);
    },
  };
}

/* ============================================================================
 * STAGE CONTROLLER — Ciclo RAF 60 fps, DPR Retina, tema, visibilità, pointer
 * ============================================================================ */

export function createPlateStage(canvas, opts = {}) {
  const ctx = canvas.getContext('2d');
  const plates = [
    createChargesPlate(),
    createSlitPlate(),
    createSurfacePlate(),
    createGravityPlate(),
    createTaylorPlate(),
  ];

  let activeIdx = clamp(Number(opts.initialPlate) || 0, 0, plates.length - 1);
  let theme = opts.theme === 'dark' ? 'dark' : 'light';
  let w = 1, h = 1, dpr = 1;
  let clock = 0;
  let lastTs = 0;
  let rafId = 0;
  let inView = true;
  let destroyed = false;
  let fadeAlpha = 1;
  let pendingIdx = null;
  let dragActive = false;
  let lastPx = 0, lastPy = 0;
  let pointerId = null;

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    const ndpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nw === w && nh === h && ndpr === dpr) return;
    w = nw; h = nh; dpr = ndpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    render();
  }

  function render() {
    if (destroyed || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (fadeAlpha < 0.999) ctx.globalAlpha = fadeAlpha;
    plates[activeIdx].draw(ctx, w, h, clock, PALETTES[theme]);
    ctx.restore();
  }

  function tick(ts) {
    rafId = 0;
    if (destroyed || !inView || reduced) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    clock += dt;

    // Cross-dissolvenza morbida nel cambio tavola
    if (pendingIdx !== null) {
      fadeAlpha = Math.max(0, fadeAlpha - dt * 5.8);
      if (fadeAlpha <= 0.01) {
        activeIdx = pendingIdx;
        pendingIdx = null;
      }
    } else if (fadeAlpha < 1) {
      fadeAlpha = Math.min(1, fadeAlpha + dt * 5.2);
    }

    plates[activeIdx].step(dt);
    render();
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (destroyed || reduced || !inView || rafId) return;
    lastTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // Pointer events (zero dblclick, setPointerCapture in try/catch)
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    dragActive = true;
    pointerId = e.pointerId;
    lastPx = e.clientX;
    lastPy = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    const nx = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
    const ny = rect.height ? (e.clientY - rect.top) / rect.height : 0.5;

    if (dragActive && (pointerId === null || e.pointerId === pointerId)) {
      const dx = e.clientX - lastPx;
      const dy = e.clientY - lastPy;
      lastPx = e.clientX;
      lastPy = e.clientY;
      plates[activeIdx].drag(dx, dy);
      if (reduced || !rafId) render();
      return;
    }

    if (plates[activeIdx].hover && e.pointerType === 'mouse') {
      plates[activeIdx].hover(nx, ny);
    }
  }

  function onPointerUp(e) {
    if (pointerId !== null && e.pointerId !== pointerId) return;
    dragActive = false;
    pointerId = null;
    plates[activeIdx].endDrag();
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(canvas);
  window.addEventListener('resize', resize);

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        inView = entries.some(en => en.isIntersecting);
        if (inView) {
          resize();
          if (reduced) render();
          else start();
        } else {
          stop();
        }
      }, { threshold: 0.05 })
    : null;
  if (io) io.observe(canvas);

  resize();
  if (reduced) render();
  else start();

  return {
    setPlate(idx) {
      const next = clamp(Number(idx) || 0, 0, plates.length - 1);
      if (next === activeIdx && pendingIdx === null) return;
      if (reduced || !inView) {
        activeIdx = next;
        pendingIdx = null;
        fadeAlpha = 1;
        render();
        return;
      }
      pendingIdx = next;
      start();
    },
    setTheme(next) {
      theme = next === 'dark' ? 'dark' : 'light';
      render();
    },
    destroy() {
      destroyed = true;
      stop();
      ro?.disconnect();
      io?.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
