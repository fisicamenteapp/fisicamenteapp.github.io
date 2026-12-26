// Sul telefono, una volta sola: Fisicamente è pensata per iPad e computer. L'app resta usabile.
// Nella Home è una striscia sotto la ricerca; nell'app copre per poco la striscia dei casi, mai la scena.
const KEY = 'fs.phoneNote', SHOW_MS = 12000;
// Conta lo schermo, non la finestra: un iPad a schermo diviso o una finestra stretta sul Mac non sono telefoni.
const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const seen = () => { try { return !!localStorage.getItem(KEY); } catch { return true; } };

const CSS = `.phone-note{display:flex;align-items:center;gap:10px;box-sizing:border-box;min-height:50px;padding:2px 6px 2px 16px;
  font:500 13.5px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color:#1b1a17;background:#ece7d9;transition:opacity .3s}
[data-theme=dark] .phone-note{color:#ececec;background:#1b1c20}
.phone-note.over{position:fixed;left:0;right:0;z-index:19}
.phone-note.home{margin:0 16px 16px;border-radius:14px}
.phone-note.out{opacity:0;pointer-events:none}
.phone-note p{flex:1;margin:0}
.phone-note button{flex:none;min-height:44px;padding:0 10px;border:0;background:none;color:#176f92;font:inherit;font-weight:600;cursor:pointer}
[data-theme=dark] .phone-note button{color:#58c4dd}
@media (prefers-reduced-motion:reduce){.phone-note{transition:none}}`;

function show(strip) {
  try { localStorage.setItem(KEY, '1'); } catch { /* navigazione privata */ }
  const st = document.createElement('style'), el = document.createElement('div');
  st.textContent = CSS;
  el.className = 'phone-note'; el.setAttribute('role', 'status');
  el.innerHTML = '<p>Pensata per iPad e computer: sul telefono la scena è più piccola.</p><button type="button">Ho capito</button>';
  document.head.appendChild(st);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 320); };
  el.querySelector('button').onclick = close;
  if (!strip) { el.classList.add('home'); document.querySelector('.teca')?.prepend(el); return; }
  const r = strip.getBoundingClientRect();
  el.classList.add('over'); el.style.top = r.top + 'px'; el.style.minHeight = r.height + 'px';
  document.body.appendChild(el);
  // Se la striscia dei casi sparisce (lezione, pannello, telefono girato) l'avviso se ne va con lei.
  const t0 = performance.now(), id = setInterval(() => {
    if (!el.isConnected) clearInterval(id);
    else if (performance.now() - t0 > SHOW_MS || !strip.offsetHeight) { clearInterval(id); close(); }
  }, 250);
}

export function phoneNote(strip = null) {
  if (!isPhone() || seen()) return;
  if (!strip) { show(null); return; }
  // Prima la guida iniziale, se si apre; poi l'avviso.
  let n = 0;
  const id = setInterval(() => {
    if (++n > 150) { clearInterval(id); return; }
    if (document.body.classList.contains('tour-open') || document.querySelector('.toast') || !strip.offsetHeight) return;
    clearInterval(id);
    if (!seen()) show(strip);
  }, 1200);
}
