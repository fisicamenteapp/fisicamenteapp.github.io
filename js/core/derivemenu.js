// Menu delle derivazioni: un esperimento può dimostrare più formule. `exp.derivation(p, s)` restituisce una derivazione
// oppure un elenco; ogni voce dell'elenco ha anche `id` (per richiamarla dalla lezione) e `result` (TeX mostrato nel menu).
export const derivations = (exp, p, s) => [exp?.derivation?.(p, s) ?? []].flat().filter(Boolean);

let pop = null;
export function closeDeriveMenu() { pop?.remove(); pop = null; }

export function toggleDeriveMenu(anchor, list, onPick) {
  if (pop) { closeDeriveMenu(); return; }
  pop = document.createElement('div');
  pop.className = 'nav-pop derive-pop';
  pop.setAttribute('role', 'menu');
  for (const d of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.setAttribute('role', 'menuitem');
    b.innerHTML = `<small>${d.title}</small><span>${window.katex ? window.katex.renderToString(d.result, { throwOnError: false }) : d.result}</span>`;
    b.onclick = () => { closeDeriveMenu(); onPick(d); };
    pop.appendChild(b);
  }
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect(), w = pop.offsetWidth;
  pop.style.left = Math.max(10, Math.min(innerWidth - w - 12, r.left)) + 'px';
  pop.style.top = r.bottom + 8 + 'px';
  pop.style.maxHeight = innerHeight - r.bottom - 24 + 'px';
}
document.addEventListener('pointerdown', e => { if (pop && !e.target.closest('.derive-pop, #deriveBtn')) closeDeriveMenu(); }, true);
document.addEventListener('keydown', e => { if (pop && e.key === 'Escape') { closeDeriveMenu(); e.stopPropagation(); } }, true);
