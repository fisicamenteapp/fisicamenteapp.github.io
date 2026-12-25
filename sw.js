// Service worker: rende l'app utilizzabile offline su iPad e Mac.
// FILE GENERATO da tools/genera-sw.py a partire da tools/sw-template.js: modifica il modello, non questo file.
//
// Al primo avvio salva sul dispositivo tutti i file dell'app; da lì in poi li serve dalla memoria locale
// (avvio istantaneo, anche senza connessione). Quando si pubblica una nuova versione, il nuovo service worker
// scarica i file aggiornati in sottofondo e si attiva automaticamente appena pronti (skipWaiting + claim).

const VERSION = '6fcfe130bb';
const FILES = [
  "./",
  "app.html",
  "css/landing.css",
  "css/style.css",
  "icons/apple-touch-icon.png",
  "icons/icon-512.png",
  "icons/icon-full.svg",
  "icons/icon.svg",
  "index.html",
  "js/core/anim.js",
  "js/core/annot-charges.js",
  "js/core/annot.js",
  "js/core/blackhole.js",
  "js/core/blobs.js",
  "js/core/camera.js",
  "js/core/cases.js",
  "js/core/collide.js",
  "js/core/derive.js",
  "js/core/derivemenu.js",
  "js/core/electric.js",
  "js/core/fbd.js",
  "js/core/fluid3d.js",
  "js/core/forces.js",
  "js/core/gas3d.js",
  "js/core/grav.js",
  "js/core/gravgrid.js",
  "js/core/guide.js",
  "js/core/history.js",
  "js/core/icons.js",
  "js/core/ink.js",
  "js/core/inkbar.js",
  "js/core/inspector.js",
  "js/core/keyformulas.js",
  "js/core/keyparams.js",
  "js/core/keyroom.js",
  "js/core/lasso.js",
  "js/core/launch3d.js",
  "js/core/law.js",
  "js/core/look.js",
  "js/core/manim.js",
  "js/core/manim3d.js",
  "js/core/math.js",
  "js/core/mathlabel.js",
  "js/core/morph.js",
  "js/core/navpop.js",
  "js/core/optics.js",
  "js/core/osc.js",
  "js/core/overpull.js",
  "js/core/panels.js",
  "js/core/pipe3d.js",
  "js/core/plot.js",
  "js/core/pwa.js",
  "js/core/quickbar.js",
  "js/core/rays.js",
  "js/core/regime.js",
  "js/core/render.js",
  "js/core/rigid.js",
  "js/core/shapes.js",
  "js/core/sky.js",
  "js/core/solid3d.js",
  "js/core/space3d.js",
  "js/core/starball.js",
  "js/core/store.js",
  "js/core/strip.js",
  "js/core/tour.js",
  "js/core/traces.js",
  "js/core/ui.js",
  "js/core/units.js",
  "js/core/view3d.js",
  "js/core/viewmenu.js",
  "js/core/wave3d.js",
  "js/experiments/angmom.js",
  "js/experiments/archimedes.js",
  "js/experiments/bernoulli.js",
  "js/experiments/bfield-phys.js",
  "js/experiments/bfield.js",
  "js/experiments/board.js",
  "js/experiments/builder.js",
  "js/experiments/cannon.js",
  "js/experiments/charges.js",
  "js/experiments/circuits-draw.js",
  "js/experiments/circuits-phys.js",
  "js/experiments/circuits.js",
  "js/experiments/circular.js",
  "js/experiments/collision1d.js",
  "js/experiments/collision2d.js",
  "js/experiments/complex.js",
  "js/experiments/cycles-phys.js",
  "js/experiments/cycles.js",
  "js/experiments/derivatives.js",
  "js/experiments/emwave-birth-phys.js",
  "js/experiments/emwave-birth.js",
  "js/experiments/emwave-phys.js",
  "js/experiments/emwave.js",
  "js/experiments/expderiv.js",
  "js/experiments/explog.js",
  "js/experiments/functions-math.js",
  "js/experiments/functions.js",
  "js/experiments/gas-phys.js",
  "js/experiments/gas.js",
  "js/experiments/gfield-hole.js",
  "js/experiments/gfield.js",
  "js/experiments/incline.js",
  "js/experiments/inertia.js",
  "js/experiments/integrals.js",
  "js/experiments/laws.js",
  "js/experiments/lenses-derive.js",
  "js/experiments/lenses-phys.js",
  "js/experiments/lenses.js",
  "js/experiments/lever.js",
  "js/experiments/limits.js",
  "js/experiments/lorentz-phys.js",
  "js/experiments/lorentz.js",
  "js/experiments/masscenter.js",
  "js/experiments/mirrors.js",
  "js/experiments/numbers.js",
  "js/experiments/odemeth.js",
  "js/experiments/odes.js",
  "js/experiments/odes2.js",
  "js/experiments/orbits.js",
  "js/experiments/pendulum.js",
  "js/experiments/potential-derive.js",
  "js/experiments/potential-phys.js",
  "js/experiments/potential.js",
  "js/experiments/projectile.js",
  "js/experiments/pulleys.js",
  "js/experiments/refraction-derive.js",
  "js/experiments/refraction-phys.js",
  "js/experiments/refraction.js",
  "js/experiments/registry.js",
  "js/experiments/relative.js",
  "js/experiments/rolling.js",
  "js/experiments/sequences.js",
  "js/experiments/slit1.js",
  "js/experiments/slit2.js",
  "js/experiments/slits-phys.js",
  "js/experiments/sources.js",
  "js/experiments/spring.js",
  "js/experiments/stars-phys.js",
  "js/experiments/stars.js",
  "js/experiments/stevin.js",
  "js/experiments/string.js",
  "js/experiments/surfaces-math.js",
  "js/experiments/surfaces.js",
  "js/experiments/taylor.js",
  "js/experiments/threebody.js",
  "js/experiments/trig.js",
  "js/experiments/uniform.js",
  "js/landing.js",
  "js/main.js",
  "manifest.webmanifest",
  "vendor/katex/contrib/auto-render.min.js",
  "vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "vendor/katex/katex.min.css",
  "vendor/katex/katex.min.js",
  "vendor/planck/planck.mjs",
  "vendor/three/three.module.min.js"
];
const CACHE = 'fisica-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'aggiorna') self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('fisica-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      if (req.mode === 'navigate') {
        const isApp = new URL(req.url).pathname.endsWith('/app.html');
        const fallback = await cache.match(isApp ? 'app.html' : './');
        if (fallback) return fallback;
      }
      return Response.error();
    }
  })());
});
