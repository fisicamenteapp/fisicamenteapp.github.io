// Comune alle due bozze: tema (lo stesso dell'app, fs.theme) e piccoli attrezzi.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
export const it = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
export const appUrl = id => `../app.html${id ? `?exp=${id}` : ''}`;
export function themeButton(btn, onChange) {
  const root = document.documentElement, name = () => btn.setAttribute('aria-label', root.dataset.theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro');
  name();
  btn.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('fs.theme', JSON.stringify(root.dataset.theme)); } catch { /* navigazione privata */ }
    document.querySelector('meta[name=theme-color]').content = root.dataset.theme === 'dark' ? '#0b0b0d' : '#f6f3ea';
    name(); onChange?.();
  });
}
