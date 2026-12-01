---
description: Fase di Sonno: consolida la memoria, fa un audit silenzioso e micro-fix sicuri su un branch sleep/… isolato, scrive SLEEP_REPORT.md
argument-hint: "[rapido] — salta la prova nel browser"
---

# /sleep — Fase di Sonno (consolidamento offline)

Lavori da solo: l'utente leggerà il report al mattino. Scrivi tutto in italiano. Argomenti: `$ARGUMENTS`.

**Budget:** al massimo ~40 chiamate a strumenti, nessun agente in parallelo, screenshot piccoli (scala ≤ 0,5).
Se il budget finisce, fermati e scrivi comunque il report dicendo dove sei arrivato.

**Mai:** commit su `main`, merge, `git push`, force push, modifiche alla logica fisica o all'architettura, scritture nel
Compendio LaTeX, file `.mp4` o `videos-react/` nel repository.

## Fase 0 — Isolamento Git (regola assoluta)
1. `R` = la cartella principale (`git worktree list | head -1`). In `R` lancia `git status --short` e annota l'esito.
   **Non fare stash né checkout in `R`**: altre sessioni ci lavorano. Le modifiche non salvate restano dove sono e il
   report le segnala in «Anomalie».
2. `B` = `sleep/AAAA-MM-GG` (se esiste già, aggiungi `-2`, `-3`…). Crea un worktree isolato da `main`:
   `git worktree add -b B .claude/worktrees/sleep-AAAA-MM-GG main`. Da qui in poi lavora **solo** lì (`W`).
3. Se il worktree non si può creare, non toccare nulla: salta alle fasi 2 e 4 in sola lettura.

## Fase 1 — Consolidamento della memoria
1. Leggi in `W`: `CLAUDE.md` (Corteccia), `AGENTS.md`, `.claude/MEMORY.md` (Ippocampo); in `R`: `.claude/sonno/piano.md`,
   `.claude/sonno/diario.md` e l'ultimo `SLEEP_REPORT.md`, se ci sono.
2. Guarda cosa è cambiato dall'ultimo consolidamento (data in cima a `MEMORY.md`, o 1 giorno):
   `git log --since=… --stat --oneline main` e `git diff` dei file più toccati.
3. **Distilla** in `MEMORY.md` le nuove decisioni, i moduli nuovi o cambiati e le trappole scoperte. Una riga per fatto,
   con il file a cui si riferisce.
4. **Prova di richiamo:** per ogni file, funzione o hook citato in `MEMORY.md` e `CLAUDE.md` verifica con `grep`/`ls` che
   esista ancora. Ciò che non esiste più, o che i commit dicono risolto, si **pota**. Niente doppioni tra i due file:
   le invarianti stanno in `CLAUDE.md`, lo stato in `MEMORY.md`.
5. Aggiorna la data in cima a `MEMORY.md` e fai commit: `chore(sleep): consolida la memoria`.
6. La memoria personale dell'utente (`~/.claude/projects/…/memory/`) non si modifica: contraddizioni o fatti superati
   lì vanno nel report come proposta.

## Fase 2 — Audit silenzioso
Sui file cambiati dall'ultimo consolidamento (più i kit `js/core/` che importano), cerca:
1. **Risorse 3D e cicli:** in `manim3d.js` e negli esperimenti 3D, geometrie, materiali o texture Three.js creati fuori
   dalle cache senza `.dispose()`; un secondo `requestAnimationFrame` oltre a quello di `main.js`; ascoltatori,
   `setInterval` o oggetti globali che `exp.unmount` non rimuove al cambio esperimento.
2. **Stabilità numerica:** integratori o `exp.step` che usano `dt` senza limite (il ciclo lo limita a 0,05 s, ma i
   sotto-passi e `timeScale` possono moltiplicarlo); divisioni per grandezze che possono essere 0 (massa, lunghezza,
   distanza, `r²`); `Math.sqrt`, `acos`, `asin` su argomenti fuori dominio; NaN che arrivano nella camera.
3. **Offline:** `grep -rnE "https?://|//cdn|@import|fonts.googleapis" index.html css js manifest.webmanifest`
   (le URL di `www.w3.org` negli SVG vanno bene). Poi lancia `python3 tools/genera-sw.py` in `W`: se `sw.js` cambia,
   qualcuno ha dimenticato di rigenerarlo; controlla anche che ogni `import` punti a un file esistente.
4. **Coerenza UI e stile:** colori scritti a mano invece della palette di `manim.js`, interruttori fuori da `quickbar.js`,
   `dblclick`, `setPointerCapture` senza `try/catch`, `100vh`, bersagli di tocco sotto i 44 px, testi dell'interfaccia
   non in italiano.
5. **Prova di fumo** (salta con `rapido`): dev server tuo `python3 .claude/devserver.py 5199` avviato in `W`, poi nel
   pannello Browser apri con `?debug` gli esperimenti toccati (imposta `fs.lastExp` e ricarica), fai girare
   `window.fisica.frame()` per ~2 s e leggi la console. Chiudi server e scheda alla fine.

Classifica ogni rilievo: **fix sicuro** (fase 3) oppure **da valutare** (solo report, con file:riga).

## Fase 3 — Micro-refactoring a rischio zero
Solo nel worktree `W`, solo fix locali ed evidenti, **un commit per fix** con messaggio `chore(sleep): …`:
- `console.log` dimenticati, codice morto non referenziato (verifica con `grep` che nessuno lo usi);
- `.dispose()` mancante su una risorsa Three.js creata e abbandonata in modo evidente;
- limite su `dt` mancante in un integratore;
- path rotti negli `import` o nei file dell'app;
- `sw.js` non rigenerato.

Prima di ogni commit: `python3 tools/genera-sw.py`. Se un fix tocca il disegno, rifai la prova di fumo sull'esperimento.
Ogni messaggio termina con la riga di attribuzione indicata dalla sessione. Mai toccare formule fisiche, integratori
complessi, impaginazione o architettura: si segnalano soltanto. Se non c'è nulla di sicuro, nessun commit: va bene così.

## Fase 4 — Morning Briefing
Scrivi `R/SLEEP_REPORT.md` (sovrascrivilo; è in `.gitignore`) e una copia in `R/.claude/sonno/brief/AAAA-MM-GG.md`.
Massimo ~25 righe:

```
# Sonno del AAAA-MM-GG · branch sleep/AAAA-MM-GG · N commit
Per vedere: git log main..sleep/AAAA-MM-GG · per unire: git merge sleep/AAAA-MM-GG (lo decide l'utente)

## 1. Memoria consolidata
+ aggiunto … / − potato … / proposte per la memoria personale …
## 2. Fix applicati nel branch
- <hash> chore(sleep): … (file)
## 3. Anomalie da valutare insieme (non toccate)
- [alta|media|bassa] file:riga — cosa, perché è rischioso
Domande (al massimo 2, a scelta multipla A/B/C)
## 4. Prossimi passi consigliati
1–3 passi ad alto impatto: prima le voci «approvato» di .claude/sonno/piano.md, poi le anomalie più gravi.
```

Poi, nel diario (`R/.claude/sonno/diario.md`), aggiorna «Note tra una notte e l'altra» e aggiungi al massimo un'idea
nuova sotto «Idee proposte», evitando le «Idee scartate». Il worktree `W` resta per la revisione (non cancellarlo).
Come ultimo passo, se lo strumento `PushNotification` esiste (caricalo con ToolSearch), manda 1-2 righe:
quanti fix, quante anomalie, se c'è una domanda. La risposta finale della sessione è il testo del report.
