// 4 Tavole scientifiche animate live a 60 fps per la Home Page (index.html).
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
    gravRamp: ['#243b5c', '#2d688f', '#58c4dd'].map(hexToRgb),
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
    gravRamp: ['#7f99b0', '#2b6f93', '#154e73'].map(hexToRgb),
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
  const charges = [
    { x: -1.62, y: 0.28, z: 0.22, q: 1.0, sign: '+', r: 0.27 },
    { x: 0.0, y: -0.54, z: -0.06, q: -1.45, sign: '−', r: 0.32 },
    { x: 1.62, y: 0.28, z: -0.22, q: 1.0, sign: '+', r: 0.27 },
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

  function trace(sx, sy, sz) {
    const pts = [];
    const mags = [];
    const us = [];
    let x = sx, y = sy, z = sz, u = 0;
    let closedToNeg = false;

    for (let k = 0; k < MAX_STEPS; k++) {
      const [e1x, e1y, e1z] = fieldAt(x, y, z);
      const m1 = Math.hypot(e1x, e1y, e1z);
      if (m1 < 1e-4) break;
      pts.push([x, y, z]);
      mags.push(m1);
      us.push(u);

      const h = DS;
      const mx = x + 0.5 * h * (e1x / m1);
      const my = y + 0.5 * h * (e1y / m1);
      const mz = z + 0.5 * h * (e1z / m1);
      const [e2x, e2y, e2z] = fieldAt(mx, my, mz);
      const m2 = Math.hypot(e2x, e2y, e2z);
      if (m2 < 1e-4) break;

      x += h * (e2x / m2);
      y += h * (e2y / m2);
      z += h * (e2z / m2);
      // Tempo di volo attenuato per scorrimento armonico delle comete
      u += h / (0.65 + 0.55 * Math.sqrt(m2));

      // Arresta sulla carica negativa
      const neg = charges[1];
      if (Math.hypot(x - neg.x, y - neg.y, z - neg.z) < neg.r * 0.92) {
        pts.push([x, y, z]);
        mags.push(m2);
        us.push(u);
        closedToNeg = true;
        break;
      }
      if (Math.hypot(x, y, z) > R_MAX) {
        pts.push([x, y, z]);
        mags.push(m2);
        us.push(u);
        break;
      }
    }
    if (pts.length >= 6) {
      lines.push({ pts, mags, us, uMax: u, closedToNeg });
    }
  }

  for (const idx of [0, 2]) {
    const c = charges[idx];
    const dirs = fibonacciDirs(16, idx === 0 ? 0.3 : 1.15);
    for (const [dx, dy, dz] of dirs) {
      trace(c.x + dx * (c.r + 0.03), c.y + dy * (c.r + 0.03), c.z + dz * (c.r + 0.03));
    }
  }

  // Costruisce buffer di segmenti riutilizzabile per depth-sorting fluido a 60 fps
  const segs = [];
  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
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
 * TAVOLA IV — Campo gravitazionale 3D, sistema a due masse + Fiume di spazio
 * ============================================================================ */

function createGravityPlate() {
  // Barycenter esatto in (0, 0) per un'orbita circumbinaria circolare stabile
  const masses = [
    { x: -1.12, y: 0.0, m: 12.0, r: 0.25, label: 'm₁', colorKey: 'neg', deepKey: 'negDeep' },
    { x: 1.49, y: 0.0, m: 9.0, r: 0.22, label: 'm₂', colorKey: 'pos', deepKey: 'posDeep' },
  ];
  const G = 0.44;
  const EPS2 = 0.25;
  const FLOW_LIFE = 0.88;
  const R_FADE_IN = 2.65;
  const R_FADE_OUT = 4.65;

  function gAt(x, y) {
    let gx = 0, gy = 0;
    for (let i = 0; i < masses.length; i++) {
      const q = masses[i];
      const dx = q.x - x, dy = q.y - y;
      const r2 = dx * dx + dy * dy + EPS2;
      const inv = (G * q.m) / (r2 * Math.sqrt(r2));
      gx += dx * inv;
      gy += dy * inv;
    }
    return [gx, gy];
  }

  // Pozzo gravitazionale smussato per visualizzare la curvatura dello spazio
  function zWell(x, y) {
    let phi = 0;
    for (let i = 0; i < masses.length; i++) {
      const q = masses[i];
      const r = Math.hypot(x - q.x, y - q.y);
      phi -= q.m / Math.sqrt(r * r + 1.35);
    }
    return 0.82 + phi * 0.145;
  }

  // Campo di velocità di inflow Gullstrand–Painlevé: v ~ -Σ c_i r̂ / sqrt(r + ε)
  function inflowV(x, y) {
    let vx = 0, vy = 0;
    for (let i = 0; i < masses.length; i++) {
      const q = masses[i];
      const dx = q.x - x, dy = q.y - y;
      const r2 = dx * dx + dy * dy + 0.52;
      const r = Math.sqrt(r2);
      const speed = 0.24 * Math.sqrt(q.m) / Math.pow(r, 1.35);
      vx += (dx / r) * speed;
      vy += (dy / r) * speed;
    }
    return [vx, vy];
  }

  // Stato della particella di prova in orbita circumbinaria circolare stabile (RK4)
  const ORBIT_R = 3.12;
  const vCirc = Math.sqrt(G * (masses[0].m + masses[1].m) / ORBIT_R);
  const orb = { x: ORBIT_R, y: 0, vx: 0, vy: vCirc };
  const TRAIL_MAX = 82;
  const trail = [];

  function stepOrbit(dt) {
    const h = dt;
    const f = (x, y, vx, vy) => {
      const [ax, ay] = gAt(x, y);
      return [vx, vy, ax, ay];
    };
    const k1 = f(orb.x, orb.y, orb.vx, orb.vy);
    const k2 = f(orb.x + 0.5 * h * k1[0], orb.y + 0.5 * h * k1[1], orb.vx + 0.5 * h * k1[2], orb.vy + 0.5 * h * k1[3]);
    const k3 = f(orb.x + 0.5 * h * k2[0], orb.y + 0.5 * h * k2[1], orb.vx + 0.5 * h * k2[2], orb.vy + 0.5 * h * k2[3]);
    const k4 = f(orb.x + h * k3[0], orb.y + h * k3[1], orb.vx + h * k3[2], orb.vy + h * k3[3]);
    orb.x += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    orb.y += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    orb.vx += (h / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
    orb.vy += (h / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);

    // Leggerissimo smorzamento radiale contro la deriva numerica su orbite lunghe
    const r = Math.hypot(orb.x, orb.y);
    if (r < 2.2 || r > 4.1) {
      const sc = ORBIT_R / Math.max(0.1, r);
      orb.x *= sc; orb.y *= sc;
      const vt = vCirc;
      orb.vx = -(orb.y / ORBIT_R) * vt;
      orb.vy = (orb.x / ORBIT_R) * vt;
    }

    if (!trail.length || Math.hypot(orb.x - trail[trail.length - 1][0], orb.y - trail[trail.length - 1][1]) > 0.085) {
      trail.push([orb.x, orb.y]);
      if (trail.length > TRAIL_MAX) trail.shift();
    }
  }

  // Pre-popola la scia per un primo fotogramma già ricchissimo
  for (let i = 0; i < 190; i++) stepOrbit(0.032);

  let yaw = 0.42;
  let pitch = 0.56;
  let dragging = false;
  let flowT = 0;

  // Griglia lagrangiana del "Fiume di spazio"
  const GN = 19;
  const GRID_R = 4.65;

  function advect(x0, y0, life) {
    // Integrazione RK2 di inflow per spostare ogni vertice del reticolo
    let x = x0, y = y0;
    const steps = 2;
    const dt = life / steps;
    for (let s = 0; s < steps; s++) {
      const [v1x, v1y] = inflowV(x, y);
      const [v2x, v2y] = inflowV(x + 0.5 * dt * v1x, y + 0.5 * dt * v1y);
      x += dt * v2x;
      y += dt * v2y;
    }
    return [x, y];
  }

  function projZUp(w, h, scale, x, y, z) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = x * cy - y * sy;
    const ry0 = x * sy + y * cy;
    const ry = z * cp - ry0 * sp;
    const rz = z * sp + ry0 * cp;
    const persp = 13.0 / (13.0 - rz * 0.42);
    return [w * 0.5 + rx * scale * persp, h * 0.47 - ry * scale * persp, rz, persp];
  }

  function drawLatticeLayer(ctx, pr, P, phase) {
    const wLayer = Math.sin(Math.PI * phase) ** 2; // sin² + cos² ≡ 1 tra i due strati
    if (wLayer < 0.025) return;
    const life = phase * FLOW_LIFE;

    const pts = new Array(GN * GN);
    for (let j = 0; j < GN; j++) {
      const y0 = -GRID_R + (j / (GN - 1)) * 2 * GRID_R;
      for (let i = 0; i < GN; i++) {
        const x0 = -GRID_R + (i / (GN - 1)) * 2 * GRID_R;
        const [x, y] = advect(x0, y0, life);
        const z = zWell(x, y);
        const rOut = Math.hypot(x0, y0);
        const rFade = 1 - smoothstep(R_FADE_IN, R_FADE_OUT, rOut);
        const minM = Math.min(
          Math.hypot(x - masses[0].x, y - masses[0].y),
          Math.hypot(x - masses[1].x, y - masses[1].y)
        );
        const coreFade = smoothstep(0.18, 0.55, minM);
        const p = pr(x, y, z);
        pts[j * GN + i] = [p[0], p[1], rFade * coreFade, clamp((-z + 0.15) / 1.55, 0, 1)];
      }
    }

    ctx.lineCap = 'round';
    for (let j = 0; j < GN; j++) {
      for (let i = 0; i < GN; i++) {
        const a = pts[j * GN + i];
        if (i < GN - 1) {
          const b = pts[j * GN + i + 1];
          const fade = Math.min(a[2], b[2]) * wLayer;
          if (fade > 0.02) {
            const rgb = sampleRamp(P.gravRamp, 0.5 * (a[3] + b[3]));
            ctx.strokeStyle = rgba(rgb, fade * (P.dark ? 0.58 : 0.44));
            ctx.lineWidth = lerp(0.75, 1.32, 0.5 * (a[3] + b[3]));
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
            ctx.stroke();
          }
        }
        if (j < GN - 1) {
          const b = pts[(j + 1) * GN + i];
          const fade = Math.min(a[2], b[2]) * wLayer;
          if (fade > 0.02) {
            const rgb = sampleRamp(P.gravRamp, 0.5 * (a[3] + b[3]));
            ctx.strokeStyle = rgba(rgb, fade * (P.dark ? 0.58 : 0.44));
            ctx.lineWidth = lerp(0.75, 1.32, 0.5 * (a[3] + b[3]));
            ctx.beginPath();
            ctx.moveTo(a[0], a[1]);
            ctx.lineTo(b[0], b[1]);
            ctx.stroke();
          }
        }
      }
    }
  }

  return {
    drag(dx, dy) {
      dragging = true;
      yaw += dx * 0.008;
      pitch = clamp(pitch + dy * 0.006, 0.24, 1.18);
    },
    endDrag() {
      dragging = false;
    },
    step(dt) {
      flowT += dt * 0.42;
      stepOrbit(dt * 0.92);
      if (!dragging) yaw += dt * 0.055;
    },
    draw(ctx, w, h, _t, P) {
      const scale = Math.min(w / 8.2, h / 4.8);
      const pr = (x, y, z) => projZUp(w, h, scale, x, y, z);

      // Doppio strato lagrangiano del "Fiume di spazio" (sin² + cos² ≡ 1)
      drawLatticeLayer(ctx, pr, P, flowT % 1);
      drawLatticeLayer(ctx, pr, P, (flowT + 0.5) % 1);

      // Scia magenta sfumata dell'orbita circumbinaria
      if (trail.length > 2) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < trail.length - 1; i++) {
          const u = i / (trail.length - 1);
          const a = pr(trail[i][0], trail[i][1], zWell(trail[i][0], trail[i][1]) + 0.12);
          const b = pr(trail[i + 1][0], trail[i + 1][1], zWell(trail[i + 1][0], trail[i + 1][1]) + 0.12);
          ctx.strokeStyle = rgba(P.trail, Math.pow(u, 1.55) * (P.dark ? 0.92 : 0.86));
          ctx.lineWidth = lerp(0.7, 2.55, u);
          ctx.beginPath();
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Ordina masse e particella di prova per profondità
      const bodies = masses.map(q => {
        const z = zWell(q.x, q.y) + 0.18;
        const p = pr(q.x, q.y, z);
        return { kind: 'mass', q, sx: p[0], sy: p[1], z: p[2], p: p[3] };
      });
      const zOrb = zWell(orb.x, orb.y) + 0.12;
      const pOrb = pr(orb.x, orb.y, zOrb);
      bodies.push({ kind: 'orb', sx: pOrb[0], sy: pOrb[1], z: pOrb[2], p: pOrb[3] });
      bodies.sort((a, b) => a.z - b.z);

      // Freccia del vettore campo gravitazionale g⃗ alla particella di prova
      const [gx, gy] = gAt(orb.x, orb.y);
      const gm = Math.hypot(gx, gy);
      const gLen = clamp(gm * 0.92, 0.55, 1.05);
      const pG = pr(orb.x + (gx / gm) * gLen, orb.y + (gy / gm) * gLen, zOrb);

      for (const b of bodies) {
        if (b.kind === 'mass') {
          const q = b.q;
          drawSphere(ctx, b.sx, b.sy, q.r * scale * b.p, P[q.colorKey], P[q.deepKey], P.dark);
          ctx.save();
          ctx.fillStyle = rgba(P[q.colorKey], P.dark ? 0.96 : 0.92);
          ctx.font = `italic 12.5px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(q.label, b.sx, b.sy - q.r * scale * b.p - 12);
          ctx.restore();
        } else {
          drawArrow2D(ctx, b.sx, b.sy, pG[0], pG[1], rgba(P.vecRed, 0.96), 2.3, 9.5, 4.2);
          drawSphere(ctx, b.sx, b.sy, 5.2 * b.p, P.magenta, P.dark ? [142, 32, 118] : [116, 26, 98], P.dark);
          ctx.save();
          ctx.fillStyle = rgba(P.vecRed, P.dark ? 0.96 : 0.92);
          ctx.font = `italic 12.5px "KaTeX_Math", "KaTeX_Main", Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const vx = pG[0] - b.sx, vy = pG[1] - b.sy, vl = Math.hypot(vx, vy) || 1;
          ctx.fillText('g', pG[0] + (vx / vl) * 10, pG[1] + (vy / vl) * 10);
          ctx.font = `10px "KaTeX_Main", Georgia, serif`;
          ctx.fillText('→', pG[0] + (vx / vl) * 10, pG[1] + (vy / vl) * 10 - 8);
          ctx.restore();
        }
      }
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
