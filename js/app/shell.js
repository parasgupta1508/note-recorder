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

// ---------- Scale drills sidebar (laptop widths) ----------
// At 1100 px and wider the settings pop-up (#scSetPop) is docked as a left panel instead of dropping over the display (CSS, css/shell.css).
// Root and Scale are also shown as a note grid and a list. They only drive the real selects (value + a 'change' event), so the practice code is untouched.
(function () {
  const $ = id => document.getElementById(id), tabEl = $('tab-scale'), pop = $('scSetPop'), btn = $('scSetBtn');
  if (!tabEl || !pop || !btn || !$('scRoot') || !$('scType')) return;
  const SIDE_KEY = 'tuner-scside', wide = matchMedia('(min-width:1100px)');
  const off = () => { try { return localStorage.getItem(SIDE_KEY) === 'off'; } catch { return false; } };
  const apply = o => { tabEl.classList.toggle('side-off', o); if (wide.matches) btn.setAttribute('aria-expanded', String(!o)); try { localStorage.setItem(SIDE_KEY, o ? 'off' : 'on'); } catch {} };
  tabEl.classList.toggle('side-off', off());
  const fix = () => { if (wide.matches) btn.setAttribute('aria-expanded', String(!tabEl.classList.contains('side-off'))); };
  btn.addEventListener('click', () => { if (wide.matches) { pop.hidden = true; apply(!tabEl.classList.contains('side-off')); } });   // runs after the drop-down's own handler: docked, the button only folds the panel
  ['scStart', 'scDemo'].forEach(i => $(i) && $(i).addEventListener('click', () => setTimeout(fix, 0)));   // Start closes the drop-down (and sets aria-expanded): keep the button honest
  wide.addEventListener('change', fix); fix();

  function mirror(selId, cls, title) {
    const sel = $(selId), host = document.createElement('div'); host.className = 'sd-sec ' + cls; host.dataset.title = title;
    sel.closest('label').classList.add('sd-src');
    let key = '';
    const render = () => {
      key = sel.value + '|' + sel.options.length + '|' + sel.innerHTML.length; host.textContent = '';
      for (const ch of sel.children) {
        if (ch.tagName === 'OPTGROUP') { const g = document.createElement('div'); g.className = 'sd-grp'; g.textContent = ch.label; host.appendChild(g); for (const o of ch.children) host.appendChild(item(o)); }
        else host.appendChild(item(ch));
      }
    };
    const item = o => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sd-opt sec' + (o.value === sel.value ? ' on' : ''); b.textContent = o.textContent; b.dataset.v = o.value; b.setAttribute('aria-pressed', String(o.value === sel.value)); return b; };
    host.addEventListener('click', e => { const b = e.target.closest('.sd-opt'); if (!b) return; sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); render(); });
    render();
    setInterval(() => { if (!wide.matches || tabEl.classList.contains('hide')) return; if (key !== sel.value + '|' + sel.options.length + '|' + sel.innerHTML.length) render(); }, 400);   // the selects are also set by Random, the Trainer and saved settings
    return host;
  }
  pop.prepend(mirror('scRoot', 'sd-roots', 'Root note'), mirror('scType', 'sd-scales', 'Scale'));
})();
