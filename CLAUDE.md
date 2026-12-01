# Fisicamente — Corteccia (regole stabili)

> **Prima di scrivere o modificare codice, leggi sempre `.claude/MEMORY.md` per conoscere lo stato attuale dei moduli e i pattern consolidati.**

Qui ci sono solo le invarianti, quelle che cambiano di rado. Le regole di lavoro valide per tutti gli agenti (lingua, commit,
verifica, iPad, stile Manim) sono in AGENTS.md, importato qui sotto. Lo stato che cambia (moduli, debiti, trappole) va in
`.claude/MEMORY.md`, mai qui. Il comando `/sleep` pota entrambi i file.

## Stack
- PWA in **JavaScript vanilla con moduli ES**: niente build, niente Node, niente npm. Pubblicata su GitHub Pages.
- **Canvas 2D** per tutte le scene, in coordinate mondo (metri): `Painter` (`js/core/render.js`), `Camera` (`js/core/camera.js`).
- **Three.js** solo per le viste 3D, attraverso il motore unico `js/core/manim3d.js` (un `WebGLRenderer` condiviso, cache di
  geometrie e materiali con potatura). Gli esperimenti non importano mai Three.js direttamente.
- **Planck.js** per il costruttore libero; **KaTeX** per le formule. Tutte le librerie stanno in `vendor/`.

## Offline al 100% (requisito rigoroso)
- Nessun CDN, font remoto, `fetch` o link verso altri domini. Ogni file servito sta nel repository.
- `sw.js` è **generato**: si modifica `tools/sw-template.js` e si lancia `python3 tools/genera-sw.py` dopo ogni modifica.
  Mette in cache `index.html`, `manifest.webmanifest`, `css/`, `js/`, `vendor/`, `icons/` (esclusi i `.md`).
- Un file nuovo fuori da quelle cartelle non funziona offline.

## Estetica (Manim / 3Blue1Brown)
- Palette, NumberPlane, frecce e TeX su canvas in `js/core/manim.js`; curve e timeline in `js/core/anim.js`.
- Fondo scuro `#0B0B0D`, chiaro `#f6f3ea`. Ogni grandezza ha lo stesso colore sulla scena e nelle formule.
- Animazioni solo di regia, a 60 fps, con `prefers-reduced-motion` rispettato. La fisica non cambia per lo stile.

## Struttura e nomi
- `js/main.js`: ciclo di animazione unico (`requestAnimationFrame`, `dt` limitato a 0,05 s), input, pannelli.
- `js/core/*.js`: kit condivisi, un tema per file, nomi brevi in minuscolo (`osc.js`, `grav.js`, `collide.js`).
- `js/experiments/<id>.js`: un esperimento per file, `export default { id, title, subtitle, params, init, step, draw,
  formulas, theory, … }`; l'`id` coincide con il nome del file e va registrato in `js/experiments/registry.js` (`AREAS`).
- Identificatori in inglese breve, commenti e testi dell'interfaccia in italiano.
- `tools/` script Python di servizio; `prototipi/` prove usa e getta; `.claude/` strumenti degli agenti.
- Video, montaggi e `videos-react/` non entrano mai nel repository.

@AGENTS.md
