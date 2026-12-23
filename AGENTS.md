# Istruzioni per gli agenti (Claude, Gemini, Codex…)

**Fisicamente** (repository `fisicamenteapp/fisicamenteapp.github.io`, sito https://fisicamenteapp.github.io) è una sandbox interattiva di fisica classica per ripetizioni: livello liceo e primi anni di università. Si usa soprattutto su **iPad con Apple Pencil**, ma anche su Mac. Obiettivo a lungo termine: renderla vendibile, con un piano Pro.

## Come si lavora

- **Vibe coding guidato.** L'utente decide struttura e stile; l'agente scrive, esegue e verifica il codice. Prima di ogni modulo nuovo o scelta di design proponi le opzioni come **domande a scelta multipla**. Non scegliere tu e non chiedere ciò che è già deciso qui.
- **Proposte artistiche (regola dell'utente, 2026-12-23).** Prenditi la libertà di proporre direzioni di design che alzino la qualità, anche su moduli di cui non si sta parlando, purché coerenti con lo stile dell'app. Porta proposte concrete, se puoi con uno screenshot o un prototipo; si realizzano dopo l'ok dell'utente.
- **Autocritica prima di consegnare (regola dell'utente, 2026-12-23).** Se hai cambiato la resa di una scena, guardala a inizio, metà e fine del moto, anche con lo zoom allontanato, e confrontala con le scene già approvate (per esempio il magnete a barra in 3D). Scrivi le tre cose più deboli, correggi quelle che puoi e riguarda: al massimo tre giri. Un limite che vedi e sai sistemare è lavoro da fare, non un «difetto rimasto»: nel rapporto lascia solo ciò che richiede una scelta dell'utente o che hai provato a risolvere senza riuscirci, con il motivo.
- **Lingua.** Rispondi in italiano, in modo conciso. Anche testi dell'interfaccia e commenti nel codice sono in italiano.
- **Commit e push (autorizzati dall'utente il 2026-11-28).** Alla fine di un lavoro verificato fai commit (messaggio breve in italiano) e `git push` su `main`: le credenziali sono già nel Portachiavi del Mac. Prima del commit lancia `python3 tools/genera-sw.py`. Non pubblicare lavoro rotto o non verificato e non fare force push.
- **Dopo ogni modifica** lancia `python3 tools/genera-sw.py`: rigenera `sw.js`, il service worker versionato. Senza, l'app installata non si aggiorna.
- **Verifica sempre nel browser** prima di consegnare: tema chiaro e tema scuro, 1280×800 e 1024×768 (iPad), console senza errori. Dev server: `python3 .claude/devserver.py 5173` (senza cache); con `?debug` nell'URL c'è `window.fisica = { app, cam, api, ink }`. In localStorage `fs.lastExp` e `fs.theme` scelgono esperimento e tema.
- **Altre sessioni lavorano sulla stessa cartella.** Rileggi un file prima di modificarlo e tocca solo ciò che serve.

- **Compendio prima della teoria (deciso il 2026-12-22).** Più sale il livello dell'argomento, più è obbligatorio consultare il Compendio dell'utente prima di impostare la teoria: consigliato per il liceo, **obbligatorio per gli argomenti universitari**. Se ne riprendono definizioni, nomi, notazione e ordine; ciò che il Compendio non tratta si può aggiungere, dicendolo all'utente.
  - Via consigliata: l'MCP di Obsidian collegato al Compendio interlinkato (il Vault della «Rete del sapere»), seguendo anche i collegamenti «presuppone» e «usato da». Se nella sessione l'MCP non c'è, si leggono direttamente le note del Vault; per i corsi scritti in prosa, quasi assenti dal Vault, i sorgenti LaTeX.
  - Si prende il corso del livello giusto: **Metodi Matematici è molto avanzato** e non va usato come fonte per le tappe di Analisi 1 e 2.
  - **Sempre in sola lettura**, e senza copiare nel repository testi o percorsi personali.

## Stack (vincoli)

- **Codice:** JavaScript vanilla con moduli ES, **senza build, senza Node, senza npm**. È una PWA offline pubblicata su GitHub Pages.
- **Librerie:** Planck.js (costruttore libero) e KaTeX, già copiate in `vendor/`. Non aggiungere CDN: tutto deve funzionare offline.
- **Disegno:** Canvas 2D con coordinate in metri. `Painter` è in `js/core/render.js`, `Camera` (`toScreen`/`toWorld`/`fit`) in `js/core/camera.js`.
- **Esperimenti:** in `js/experiments/*.js`, registrati in `js/experiments/registry.js`. Ogni esperimento espone `params`, `init`, `step`, `draw`, `formulas`, la teoria e gli hook opzionali (`pinInfo`, `drawBackground`, `history`…). Prendi come modello un esperimento esistente.
- **Layout:** barra unica in alto; ispettore a destra (`js/core/inspector.js`) con i parametri e le schede Formule · Grafici · Teoria; rail degli strumenti a sinistra; interruttore Esplora/Spiega.

## Libertà negli esperimenti (deciso il 2026-12-11)

- «Libertà» significa **solo** aggiungere le **casistiche da esercizio** che ancora mancano (le situazioni tipiche dei problemi di liceo e primo anno), come scenari o preset dell'esperimento. Non vuol dire riscrivere l'interazione o allargare i limiti.

## Stile grafico: 3Blue1Brown / Manim (deciso)

- **Kit grafico:** `js/core/manim.js` (palette, NumberPlane, frecce, mini-LaTeX su canvas con `\frac` e `\sqrt`, `Regia`), `js/core/anim.js` (curve e timeline di Manim), `js/core/annot.js` (graffe, archi d'angolo, formule dal vivo), `js/core/morph.js` (formule che si trasformano).
- **Colori:** tema scuro con fondo quasi nero `#0B0B0D`; tema chiaro su carta `#f6f3ea` con palette Manim adattata. Ogni grandezza ha lo stesso colore sulla scena e nelle formule.
- **Scritte:** quelle sulla scena e i titoli di teoria sono in Computer Modern (font KaTeX); i controlli dell'interfaccia restano nel font di sistema.
- **Animazioni:** solo di "regia" (frecce che crescono, Create, dissolvenze, camera morbida), e devono essere **perfette**: curve di Manim, 60 fps, nessuno sfarfallio. La simulazione fisica non cambia per lo stile. Rispetta `prefers-reduced-motion`; nelle istantanee (`ui.snapshot`) tutto va allo stato finale.

## iPad: regole imparate

- **Input:** Pointer Events; la Pencil scrive, il dito manipola. Con lo strumento Mano la Pencil sposta l'oggetto su cui parte. C'è l'esclusione del palmo.
- **Niente `dblclick`:** Safari si trattiene il secondo tocco.
- **`setPointerCapture`** sempre dentro `try/catch`.
- **Canvas** dimensionato su `innerWidth`/`innerHeight`, non su `100vh`.
- **Bersagli di tocco** di almeno 44 px.

## Fase di Sonno (/sleep)

- **Memoria a due livelli:** `CLAUDE.md` contiene le invarianti (la «Corteccia»), `.claude/MEMORY.md` lo stato dei moduli, i pattern e le trappole (l'«Ippocampo»). **Prima di scrivere codice leggi `.claude/MEMORY.md`.**
- Il comando `/sleep` (`.claude/commands/sleep.md`) consolida la memoria, fa un audit silenzioso e applica solo micro-fix sicuri. Lavora in un worktree su `sleep/AAAA-MM-GG` e scrive `SLEEP_REPORT.md` (ignorato da git). Lo lancia l'attività pianificata delle 3 («Sonno di Fisicamente») oppure l'utente a mano.
- Il sonno **non fa mai push** né merge e non tocca `main`. L'utente legge il report e decide se unire.
- **Quando in chat l'utente approva un prossimo passo** («sì, fallo», «procedi», «rifalla»…) e non lo si completa nella stessa sessione, aggiungilo a `.claude/sonno/piano.md`. Indica la data, la frase dell'utente, cosa resta da fare e quando è «fatto». Il sonno lo propone nei prossimi passi del report. I file `.claude/sonno/` restano solo sul Mac.

## Da non fare

- Non scrivere nel Compendio LaTeX dell'utente: lo scrive solo lui.
- Non iniziare il modulo esercizi con soluzioni animate (il futuro piano Pro) né la "rete del sapere" dal Compendio finché l'utente non lo chiede esplicitamente.
