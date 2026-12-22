# Fisicamente — Ippocampo (stato dinamico)

Fotografia dello stato del repository. La aggiorna e la pota `/sleep`; chi chiude un lavoro importante aggiunge qui una riga.
Ultimo consolidamento: 2026-12-04 (fino a f7bce36 su `main`).

## Moduli (`js/experiments/registry.js`)
| Area | Esperimenti | Stato |
|---|---|---|
| Laboratorio | `board` (Lavagna), `builder` (costruttore Planck) | fatti; da rifinire nello stile Manim |
| Meccanica del punto | `uniform`, `projectile`, `incline`, `circular`, `relative` | fatti (`uniform` «Moto rettilineo»: MRU, MRUA con frenata/inversione $v=0$, e due corpi A/B con incontro/sorpasso analitico $t^*, x^*$ e doppia curva su `chartBelow`; `projectile` «Moto parabolico»: lancio verso il basso $\theta < 0$, muro/ostacolo trascinabile con urto e margine $\Delta h$, angoli complementari $\theta$ e $90^\circ-\theta$ lanciati insieme; `incline` «Piano inclinato»: blocco libero, forza applicata $F$ parallela o orizzontale con $N = mg\cos\alpha + F\sin\alpha$, e carrucola in cima con massa appesa $m_2$, tensione $T$ e FBD per entrambi i corpi) |
| Sistemi e urti | `masscenter`, `pulleys`, `collision1d`, `collision2d` | fatti (2026-12-22: `masscenter` «Centro di massa»: masse trascinabili, carrello e barca, esplosione in volo, laboratorio e centro con Koenig; `pulleys` «Carrucole e funi»: Atwood anche con carrucola massiva, tavolo con attrito, carrucola mobile, paranco con n tratti; primo caso in lettere, interruttore «Valori» per i numeri; `collision1d`: urti tra carrelli, esplosione/rinculo con molla compressa $P=0, K_1/K_2 = m_2/m_1$, e pendolo balistico in due fasi con $h_{\max}$ e formula inversa $v_1$) |
| Corpo rigido | `lever`, `rolling`, `inertia`, `angmom` | fatti, con viste 3D |
| Oscillazioni e onde | `spring`, `pendulum`, `string`, `sources`, `slit1`, `slit2` | fatti (`spring`: orizzontale, verticale con $\Delta y_{\mathrm{eq}} = mg/k$ e `chartRight`, due molle in serie/parallelo, velocità iniziale $v_0 \neq 0$; `pendulum`: piolo di Galileo con $L' = L - d$, linea di quota $h_0$ e conservazione esatta di $v$ al passaggio per $\theta=0$, velocità iniziale $v_0$ con lancio dal basso e giro completo $v_{\text{asta}}/v_{\text{filo}}$; `phasor` in `osc.js` supporta `axis: 'y'`; `string` e `sources` analitici: stato = solo t; `sources` con S₁ e S₂ libere sul piano: `cx`, `cy`, `ang` nascosti; fenditure in `slits-phys.js` (`makeSlits(n)`): Huygens–Fresnel con fasore di regime in cache per cella, schermo con I(y) e direzioni teoriche) |
| Gravitazione | `orbits`, `cannon`, `gfield` (+ Vista 3D «Fiume di spazio» Gullstrand–Painlevé in GPU `m3.gravLattice`: reticolo cubico 3D a doppio strato $\sin^2+\cos^2\equiv 1$, RK2 per 2–3 masse con sella $L_1$, chip `Flusso`, trascinamento sul piano $z=0$ in 3D), `threebody` | fatti |
| Fluidi | `stevin`, `archimedes`, `bernoulli` | fatti |
| Elettromagnetismo | `potential` «Potenziale ed equipotenziali» (+ `potential-phys.js`, `potential-derive.js`; 2026-12-21): cariche puntiformi, lavoro da A a B su due strade, condensatore piano, sfera conduttrice/isolante; livelli a passo ΔV costante (`extractContours` di `surfaces-math.js`), pulsante 3D con V come altezza; `charges`, `bfield` «Campi magnetici e correnti» (+ `bfield-phys.js`: fili, Ampère, spira, solenoide, magnete a barra; fili e spira si aprono già in 3D, fili infiniti su 7 piani), `lorentz` (+ `lorentz-phys.js`), `emwave` (+ `emwave-phys.js`), `circuits` «Circuiti e condensatore» (+ `circuits-phys.js`: Schema 2D stile iCircuit × Manim + «Genera 3D ✦» → Vista fisica 3D `up: 'z'` con piastre condensatore, campo $\vec E$ 3D + `flow`, resistenze 3D ad elica metallica con bagliore, generatore DC/AC + HUD, oscilloscopio $V_{\text{in}}/V_{\text{out}}$ e $I$, diagramma fasoriale live in AC, sonde, Kirchhoff, bilancio energia, Deriva) | fatti (rampa `M.rampB` ciano/smeraldo per B in `manim.js`, distinta da E; `charges` con deformazione geometrica ritardata 2D/3D `warpLines2`/`warpLines3` e `flow`; `bfield` ha la modalità Magnete con `cel` di Derby–Olbert; `emwave` in stile «Cariche»: anelli di Hertz come linee vive (`hertzLines` + flusso, Create con `stage.R.fieldLines`/`create3`), niente griglia di frecce E, sonda con valori (`tipLabel`, `LBL`), pettine dell'onda piana in LaggedStart (`waveGrow`); carica «a mano» attaccata al dito (segue la velocità del dito mediata su 50 ms + correzione di posizione: niente scalini, niente tremolio; 3D sul piano parallelo allo schermo), c = `C_HAND` = 1,5 m/s, può superare c (l'etichetta dice v > c, i tratti che si ripiegherebbero si scartano); linee «a corda» X = r(t − R/c) + R·û (niente v⊥τ: lontano impazzivano), luce solo sulla curvatura; gusci di B sugli strattoni veri (`radShells`, max 3); anelli di Hertz su 4 piani meridiani in 3D; linee lunghe quanto la vista (`VIEW_R`)) |
| Termodinamica | `gas` «Gas ideale» (+ `gas-phys.js`: 110 particelle piccole in moto termico 2D/3D monoatomico/biatomico, 4 trasformazioni isoterma/isobara con pesetti/isocora/adiabatica con camicia isolante, pistone trascinabile, piano $p\text{-}V$ con freccia $A\to B$ e area lavoro $W$, card 1° Principio $\Delta U = Q - W$, Vista 3D, `✦ Dimostra`, `▶ Lezione guidata`), `cycles` «Cicli termici e Carnot» (+ `cycles-phys.js`: Carnot motore orario, Carnot inverso/Frigorifero & Pompa di calore antiorario con COP, Ciclo rettangolare isobare/isocore con confronto $\eta < \eta_{\text{Carnot}}$, cilindro 2D/3D con 110 molecole e camicia isolante, piano $p\text{-}V$, schema a flussi Sankey $T_H/Q_H/W/Q_C/T_C$, `✦ Dimostra`, `▶ Lezione guidata`) | fatti |
| Ottica | `refraction` «Riflessione e rifrazione» (+ `refraction-phys.js` calcoli, `refraction-derive.js` figure e passi di Huygens e Fermat): due mezzi con Snell, angolo limite e R/T di Fresnel; lastra con $s$; prisma con $\delta_{\min}$ e colori (Cauchy, separazione ampliata 5× e dichiarata); profondità apparente con occhio trascinabile. `noSim`, niente 3D né lezione guidata per scelta dell'utente. `lenses` «Lenti» e `mirrors` «Specchi sferici» (stesse scene: `mirrors.js` parte da `lenses.js`; + `lenses-phys.js`, `lenses-derive.js`; 2026-12-21): lente sottile, costruttore (Snell esatto con spessore, aberrazione), due lenti (microscopio, cannocchiali; solo raggi che passano in entrambe), specchi sferici; si lavora in vergenze 1/f e curvature 1/R, così convergente ↔ divergente passa per zero senza salti | fatti |
| Matematica · Analisi 1 | `numbers` «Numeri e retta reale» (2026-12-21, prima tappa del percorso: **una sola lezione guidata** di 15 passi, dal contare alla completezza di ℝ; `noSim`, niente situazioni né casi nei menu), `explog` «Esponenziali e logaritmi», `trig` «Goniometria» e, dopo `derivatives`, `expderiv` «Derivate di eˣ, ln x e sin x» (tutti con `module()` di `explog.js`; i primi due **senza derivate**); dopo `integrals`, `odemeth` «Metodi per le equazioni differenziali» (2026-12-22: separabili, lineari, sostituzioni, secondo ordine con Δ, variazione delle costanti; a sinistra i passaggi, uno per tocco (`k` nascosto), a destra le curve; ogni situazione si apre sul **caso generale** in lettere, le equazioni specifiche sono gli esempi nel menu dei casi, per scelta dell'utente; formule in `GEN`, `EQ`, `ord2`, niente campo di direzioni né molla, che vengono dopo), `odes` «Equazioni del primo ordine» (campo di direzioni, Eulero a passi sullo stesso campo) e `odes2` «del secondo ordine» (molla animata, piano delle fasi alla stessa altezza della massa); soluzioni esatte, `functions` «Funzioni e grafici» (+ `functions-math.js`: parser offline sicuro, 3 curve libere `f, g, h` + tastierino iPad, trasformazioni, inversa e composizione con `f(x)`/`g(x)` libere ovunque), `limits` «Limiti e continuità» ($\varepsilon\text{–}\delta$ con maniglie $\delta$/$\varepsilon$ + proiezione immagine su $y$, Bolzano/bisezione, Weierstrass, continuità uniforme), `derivatives` «Derivata e teoremi» (`f(x)` libera, doppio piano $f/f'$, Microscopio 1×→40×, Rolle/Lagrange, Concavità/$f''$), `integrals` «Integrale di Riemann e TFC» (`f(x)`/`g(x)` libere, Darboux/Riemann/trapezi, doppio piano TFC $A(x)$ + $dA$, Teorema della media, Area tra 2 curve), `taylor` «Serie e polinomi di Taylor» (`f(x)` libera + derivate analitiche esatte fino a $n=12$ + Chebyshev, resto e raggio $R$, serie geometrica, armonica/criterio integrale, Leibniz), `sequences` «Successioni numeriche» (limite $\varepsilon$/$N(\varepsilon)$, carabinieri, geometrica, ragnatela cobweb) | fatti (tutti con `✦ Dimostra` e `▶ Lezione guidata`, switch `Fisica | Matematica` in `#crumbPop`, assi adimensionali `unit: ''`) |
| Matematica · Analisi 1, ultima tappa | `complex` «Numeri complessi» (dopo `taylor`: piano e somma, prodotto come rotazione, potenze e radici, esponenziale; sottoscene nascoste `gen`, `pl`, `pr`, `ek` scelte dai casi) | fatto |
| Matematica · Analisi 2 | `surfaces` «Superfici $z = f(x, y)$» (+ `surfaces-math.js`: parser offline sicuro 2 variabili `x, y, r`, derivate parziali, Marching Squares; `m3.surface` pooled in `manim3d.js`; apre in 3D di default con curve di livello proiettate + toggle 2D mappa a curve di livello, input `f(x, y) =` a schermo nel dock, taglio `z = c`, punto $P(x_0, y_0)$ trascinabile, sezioni parziali, piano tangente e $\nabla f$, opacità/griglia UV, `✦ Dimostra`, `▶ Lezione guidata`) | fatto; in arrivo: Gradiente e derivate direzionali, Campi vettoriali e integrali |

**Deriva** (`js/core/derive.js`, hook `exp.derivation`): c'è in `projectile`, `incline`, `pendulum`, `stevin`, `archimedes`,
`bernoulli`, `bfield`, `lorentz`, `emwave`, `refraction`, `lenses`, `potential`. Pendolo e fluidi (`stevin`, `archimedes`, `bernoulli`) verificati il 2026-12-01 su 2 temi × 2
dimensioni (1280×800 e 1024×768), senza errori né sovrapposizioni; `bernoulli` ancora sotto il tubo (`side: 'below'`).

## Pattern condivisi
- **Più derivazioni** (2026-12-19): `exp.derivation(p, s)` può restituire un elenco; ogni voce ha anche `id`, `title` e `result`
  (TeX del menu). Con più voci «Deriva» apre il menu (`derivemenu.js`). Modello: `projectile` (5 formule). Da estendere agli altri.
- **Lezione guidata** (2026-12-19, `guide.js`): `exp.lesson = { base, steps }`, si apre dalla scheda Teoria; didascalia in basso, passi
  con `set`, `play`, `stop`, `sym`, `derive`, `goal` (`only` blocca gli altri parametri). I parametri dell'utente non si salvano né si
  perdono (`saveParams` tace durante la lezione). Colori nelle formule: `$[vel v_x]$`. Modello: `projectile`.
- **Ciclo**: un solo `requestAnimationFrame` in `main.js`, `dt` limitato a 0,05 s; `exp.timeScale` ed `exp.dt` per i tempi.
- **Camera 2D**: `Camera.toScreen/toWorld/fit`, margini da `cam.padFn()`; la Deriva e l'ispettore riservano spazio lì.
- **3D**: `view3d.js` (camera ortografica/giradischi, `exp.orbit`), `space3d.js` (piani coordinati sfumati), `manim3d.js`
  (Three.js). La camera 3D resta ferma se non la si tocca. Al cambio esperimento `main.js` chiama `hide3d()`.
- **Regia**: `Stage` / `Regia` (`annot.js`, `manim.js`) contano le assenze in **fotogrammi**, non in secondi.
- **Home Page «Atlante Scientifico Editoriale» + Deep-linking + Tour Spotlight (2026-12-21):** `index.html` è la Home in stile Atlante Editoriale (`css/landing.css`, `js/landing.js`, `js/landing-plates.js`, tema carta `#f6f3ea` di default + tema scuro `#0B0B0D` sincronizzati su `fs.theme`, **4 Tavole animate live a 60 fps senza assi né griglia** fuse nello sfondo — I Cariche 3D, II Doppia fenditura, III Piano tangente 3D, IV Gravitazione 3D — Indice dei capitoli dinamico 01–12 da `registry.js` senza card/pillole, riga discreta «Riprendi» da `fs.lastExp`); la sandbox vive in `app.html` con deep-linking `?exp=<id>&scenario=<sc>` (priorità su `fs.lastExp`, aggiornato live con `history.replaceState` preservando `?debug`/`?sw`) e link `← Schermata Home` in `#crumbPop` e `Vista ▾`; `manifest.webmanifest` resta su `start_url: "./"` (tutti, inclusa la PWA iPad, partono dalla Home). `js/core/tour.js` ricostruito come tour guidato a 5 passi con spotlight ring sugli elementi reali + scheda «Gesti iPad & Scorciatoie» (`Vista ▾ → Guida e tour` o `?`).
- **Interfaccia «Studio Manim» minimalista + Dock slider & funzioni a schermo + LaTeX ovunque (2026-12-20):** pannello destro chiuso di default (`v: 2`, lasciando formule chiave e `#teachRow` visibili in alto a destra); Dock flottante `.kp-dock` di mini-slider e campi espressione (`f(x)`, `g(x)`, `h(x)` in Analisi 1) traslucidi a schermo in alto a sinistra (collassabile in `f(x) · Sliders ▾`, sparisce quando si apre `Parametri`); topbar ariosa senza bordi pesanti (≥ 44×44 px anche a 1024×768; `Inquadra vista` dentro `Vista ▾`), Catalogo `Fisica | Matematica`, `ScenarioMenu`, `#btn3d`; `.tour-nudge` rimosso; pillola `✎ Annota` (`js/core/inkbar.js`) e quickbar traslucida a chip parlanti; **`js/core/mathlabel.js`** formatta automaticamente variabili ed espressioni matematiche in vero KaTeX Computer Modern in `ui.js`, `keyparams.js`, `navpop.js` e `quickbar.js`; corpo libero e ΣF = m·a → `exp.bodies` (`fbd.js`); unità → `units.js`; slider → `touchSlider` (`ui.js`).
- **Parametri in corsa** (2026-12-15, chiesto da un insegnante): `tune: true` (o funzione `(s, nuovi, vecchi)`) nel parametro = a
  moto avviato agisce senza azzerare; `exp.retune(s, p, old)` adatta lo stato (posizioni e velocità non saltano, le previsioni
  ripartono da `s.b`); `exp.dragTune` lo estende alle maniglie. Le condizioni iniziali non hanno `tune` e ripartono. `live` resta
  per ciò che non tocca il moto. Lo stato va integrato in `step`, non ricalcolato da `t`, e gli array crescono solo in coda.
- **Flusso lungo le linee**: `drawFieldLinesM(..., { flow: { t, k } })` in 2D e `m3.fieldLines(..., { flow })` in 3D (impulsi a
  cometa, fase = tempo di volo ∫ds/v, interi sulle linee chiuse); interruttore `show.flow` (assente = acceso), `flowArg()` lo
  spegne durante il trascinamento. In 2D ogni segmento si spezza sulle soglie di fase, altrimenti le linee lontane scattano.
- **Mini-TeX** (`manim.js`): `\mathbb` (KaTeX_AMS), ∈, ∉, ⊂, ∪, ∅, ∮, ∝, ≠, accenti, ⟹, lim; integrali e sommatorie coi glifi grandi KaTeX (Size2); i comandi solo
  tipografici non si stampano.
- **Input**: Pointer Events; la Pencil scrive, il dito manipola; palmo escluso sopra ~110 px di contatto (64 mentre si scrive).

- **Kit dei raggi** (2026-12-21): `js/core/optics.js` (puro: Snell, Fresnel, Cauchy, `refract`/`reflect` vettoriali, `traceInside`
  nei poligoni convessi) e `js/core/rays.js` (`ray` con opacità da intensità, `medium`, `rayAngle`, `miniPlot`, `spectral`): da usare per «Lenti».
- **Figura della Deriva**: `draw` riceve `ui.deriving = { id, step }` (null se chiusa), così la scena può seguire i passi. Modello: `refraction`.
- **Fascia in alto al centro** (2026-12-21, `js/core/strip.js`): `freeStrip(cam)` misura lo spazio tra cursori e formule chiave (`clear` = quota
  da cui la scena è libera a tutta larghezza), `stripLines` ci scrive condizione e `hint` («q: ogni barra è q volte la precedente»). In `taylor`,
  `sequences` e `derivatives` (`sceneStrip`, `stripOf`); i pannelli doppi devono partire da `clear`. Ogni dato si scrive una volta sola: niente riquadri che ripetono
  le formule chiave o f(x), che è già nel campo in alto a sinistra. Da estendere al TFC di `integrals`, dove le formule coprono ancora il grafico in alto.
- **Percorso di matematica** (2026-12-21): l'ordine delle tappe è quello di `AREAS` (numeri, funzioni, esponenziali, goniometria, successioni, limiti, derivate, derivate di eˣ e seno, integrali, metodi, primo ordine, secondo ordine,
  Taylor, complessi, superfici); nome breve e filo del discorso in `STEPS` di `registry.js`, `mathPath()` li dà alla Home (`#percorso`, `renderPath` in
  `landing.js`). Scelta dell'utente: la sequenza si vede **solo nella Home**, dentro l'app niente «prima / dopo». Un modulo nuovo va aggiunto anche a
  `STEPS`. Tappe nuove: `numbers`, `explog`, `trig`, `expderiv`, `odemeth`, `odes`, `odes2`.
- **Lezione e casi** (2026-12-21): il formato di tutti è quello di `functions` e `limits`: apertura libera, situazioni e casi notevoli nel menu in alto,
  «▶ Lezione» a destra, indice dei passi nella Teoria. Solo `numbers` è un'unica lezione che si apre da sola (`autoLesson: true`, `scene` nascosta, niente
  `presets`), per scelta dell'utente: lì i casi sparsi erano inutili. In lezione (`body.guided`) la vista lascia più posto in basso, spariscono gli `hint` e
  il pulsante «Lezione». Non svelare la risposta prima della prova (`reveal` in `numbers`).
- **Ordine degli argomenti** (chiesto dall'utente): un modulo del percorso non usa niente che venga spiegato in una tappa successiva (niente derivate prima di
  «Derivata»).
- **Prove raggiungibili a mano** (2026-12-21): su un cursore da 198 px un pixel vale spesso più del passo. `snap` (elenco o funzione dei parametri) e `snapR` nel
  parametro agganciano ai valori notevoli (`snapped` in `main.js`, cursori e maniglie). Ogni `goal` deve valere per almeno 7–8 px: lo misura
  `audit(['id', …])` in `prova-tmp.html`. Un passo con `goal` deve avere il suo `set`, perché ogni passo riparte dai valori di `base`.
- **Situazioni e casi in alto** (2026-12-22, scelta dell'utente): il menu `#scenarioBtn` ha due colonne, a sinistra le situazioni (`scene`), a destra solo i
  `presets` di quella attiva (`values.scene`; senza, valgono per la situazione iniziale). Toccare una situazione la apre e lascia il menu aperto. Vale anche per
  i `noSim`; `buildParams` salta `scene`. Al massimo 6–7 casi per situazione: se un modulo cresce troppo si divide in due voci del catalogo.
- **Concetti nuovi introdotti da ciò che si vede** (2026-12-22): un metodo o un grafico astratto nasce da una scena già nota (Eulero sul campo, fasi dalla
  molla) e fuori dalla lezione lo spiega una riga `hint`.
- **Condizione sulla scena**: `regime(s, p)` restituisce `{ key, title, why, color }` o null; `js/core/regime.js` lo disegna in basso a sinistra e fa la dissolvenza quando cambia `key` (i numeri vanno in `why`). Titoli brevi: quelli lunghi coprono la scena. Presente in 17 esperimenti (`up` in px la alza se in basso passa un asse; negli esperimenti `noSim` senza interruttori serve `up: 82`, altrimenti finisce sotto «Annota»); `refraction` ha i suoi avvisi accanto al raggio.

- **Passaggi e curva** (2026-12-22, scelta dell'utente per `odemeth`): i passaggi di un metodo sono righe TeX sulla scena, **mai un cursore**: si tocca la colonna (tre puntini al posto
  della riga che manca), una riga scritta riporta indietro, la Pencil sulle formule scrive (`pointerDown`, `pick`); `regime` dice che
  cosa fa il passaggio; la curva cercata è tratteggiata e diventa piena quando è trovata. `column` sceglie da sola se stare sotto o accanto ai cursori.
- **Compendio** (2026-12-22, regola in `AGENTS.md`): equazioni differenziali sono in Sistemi Dinamici (propagatore, variazione della costante), Elettromagnetismo (struttura
  delle soluzioni, equazione caratteristica) e Meccanica Razionale (Cauchy, soluzione massimale); non ci sono sostituzioni, Bernoulli né variazione di due costanti.

- **Prima il generale, poi gli esempi** (2026-12-22, corretto dall'utente): nei moduli di metodo il metodo generale ha più spazio e apre la scena; i casi numerici vengono dopo.

- **Revisione del 2026-12-22**: rivisti 24 esperimenti di fisica e i 7 vecchi moduli di matematica (sovrapposizioni, testi enfatici, dati ripetuti, errori). Nei moduli di
  matematica il selettore «Scenario» è uscito dal pannello: le situazioni stanno solo nel menu in alto. Restano da decidere le inquadrature di `lorentz` (casi 2, 4, 5, 6) e
  `gfield`, dove il campo passa sotto le formule.
- **Rilevatore di sovrapposizioni**: una pagina di prova intercetta `fillText` e confronta i rettangoli delle scritte con i pannelli; vale la pena rifarla girare dopo ogni ritocco.

- **Lezioni guidate** (2026-12-22): aggiunte a `incline`, `spring`, `pendulum`, `circular`, `collision1d`, `orbits`, `stevin`, `archimedes`, `string`, `lever`. Senza lezione: `angmom`, `bernoulli`,
  `bfield`, `cannon`, `charges`, `collision2d`, `emwave`, `gfield`, `inertia`, `lorentz`, `potential`, `relative`, `rolling`, `sources`, `threebody`, `uniform`; ottica per scelta dell'utente.
  In lezione il riquadro dei cursori mostra quelli di `goal.only` (`pickKeyParams(exp, params, must)`), al posto di altri fermi: serve uno `short` leggibile.

- **Striscia dei casi** (`js/core/cases.js`, 2026-12-22, scelta dell'utente): sotto la barra, sempre visibile, ogni situazione seguita dai suoi casi. Sparisce in lezione, dimostrazione, Spiega e sul Dal Mac: rotella, trascinamento, frecce ai lati (`.cs-arrow`, solo con `hover: hover` e `pointer: fine`), tasti C e Maiusc+C (`step`), Tab e ← →. **Tour** (`js/core/tour.js`): 6 passi, testi diversi per dito e mouse, numeri di esperimenti e lezioni presi dal registro; quando racconta novità si cambia la versione in `SEEN` e si riapre una volta a tutti.
- **Prototipi «il disegno è il comando»** (2026-12-22). Primo, `prototipi/proiettile.html`: idee piaciute ma «perde completamente l'identità», quindi non è il modello. Secondo, `prototipi/parabolico.html` (via di mezzo, scelta dell'utente): carica `app.html` vera e aggiunge `parabolico.css`/`.js` tramite `window.fisica`; restano barra, striscia, graffe e scritte. Leggi orarie trascinabili con valore e righello, domande e inviti a fare qualcosa **solo in Lezione** (primo passo «Dove cade?», un tocco sul terreno; niente disegno a mano: tolto su richiesta), nella scena libera solo la scritta che descrive il lancio, prove precedenti in trasparenza con etichetta, interruttori dietro «Mostra». Un colore per grandezza uguale in formula, valore, disegno ed etichette (`COL`; `exp.tint` in `projectile.js`); risultati nel carattere della formula, mai in grigio. Sul telefono la formula non si vede ancora. Prima di portarlo nell'app serve il suo sì.
  telefono col pannello aperto; lì torna `#scenarioBtn`. I pannelli partono da `--head-h` (non `--bar-h`) e la scena da `cam.padFn().top`, che comprende `casesHeight()`: niente quote fisse in alto.

## Trappole note (gotchas)
- Pannello Browser nascosto: `requestAnimationFrame` non gira. Con `?debug` usare `window.fisica.frame(performance.now())`
  in un ciclo con attese di 16 ms, e fare lo screenshot subito dopo.
- Per provare uno stato: `localStorage` `fs.lastExp` e `fs.theme` (valori JSON) e poi ricaricare.
- `manim3d.js`: renderer unico mai distrutto (voluto); geometrie e materiali in cache potate a 120 e 180 voci. Una
  geometria creata fuori dalle cache non viene mai liberata.
- `sw.js` è generato: dimenticare `genera-sw.py` = app installata che non si aggiorna.
- Più sessioni lavorano nella stessa cartella e molti branch `claude/*` sono aperti in `.claude/worktrees/`: non fare
  checkout o stash nella cartella principale, usare un worktree.
- Nella radice ci sono file `.mp4` pesanti, esclusi via `.git/info/exclude`: non aggiungerli mai.
- Dal 2026-12-11 il repo è `fisicamenteapp/fisicamenteapp.github.io` e il sito è https://fisicamenteapp.github.io; il vecchio URL dà 404 (sull'iPad va reinstallata l'app).
- I branch `sleep/…` partono da `main` del loro giorno: non unirli dopo giorni senza guardare `git diff main sleep/…`
  (un branch vecchio, unito, cancellerebbe il lavoro nato dopo, es. `emwave`).

- Fisica ricontrollata il 2026-12-21 su 13 esperimenti (circuiti, gas, cicli, gravitazione, oscillazioni, cinematica, `collision1d`): i riquadri
  devono dire ciò che fa la simulazione. Con aria, blocco già in moto, interruttori aperti o carrelli che non si toccano la formula ideale non basta.
- Forza ammorbidita con `EPS` ⇒ energia con lo stesso `Math.hypot(r, EPS)`, altrimenti E ha picchi falsi negli incontri stretti (`threebody`).
- Pendolo col piolo: dopo un giro completo il filo ritocca il piolo a θ = 2π (non normalizzare θ: v salterebbe in cima).
- Formule chiave: `extractKeyLines` accorcia le righe lunghe tagliando sui «=» di primo livello (`splitEq`), mai dentro le graffe di `\sum_{k=1}`.
- `derivation(p, s)`: il passo `box` incornicia la riga precedente, quindi la formula finale va prima scritta con un passo `tex`.

## Debiti tecnici
- Lavagna e Costruttore non ancora al livello Manim del resto.
- `main.js` (~1800 righe) concentra input, pannelli e ciclo: è il primo candidato a una divisione, da decidere con l'utente.
- Nessun test automatico: la verifica è manuale nel browser.
