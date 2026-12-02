// App shell: the folding left menu (laptop widths). The choice is one per-device preference.
// Loaded before main.js; touches only #railToggle, the nav buttons' tooltips and a class on <html>.
(function () {
  const root = document.documentElement, btn = document.getElementById('railToggle');
  const get = () => { try { return localStorage.getItem('tuner-rail') === 'min'; } catch { return false; } };
  const set = min => { root.classList.toggle('rail-min', min); if (btn) { btn.setAttribute('aria-expanded', String(!min)); btn.setAttribute('aria-label', min ? 'Open the menu' : 'Fold the menu'); } try { localStorage.setItem('tuner-rail', min ? 'min' : 'open'); } catch {} };
  document.querySelectorAll('nav.tabs button').forEach(b => { b.title = b.textContent.trim(); });   // the folded menu shows the name on hover
  set(get());
  if (btn) btn.onclick = () => set(!root.classList.contains('rail-min'));
})();
