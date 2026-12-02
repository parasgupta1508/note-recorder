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
// At 1100 px and wider the settings pop-up (#scSetPop) is docked as a left panel instead of dropping over the display (CSS, css/shell.css), in one top-down order:
// Instrument, Scale (root grid + scale drop-down), Details, Tempo (quick 60 / 80 / 120), Practice helpers, Marking and mode.
// The root grid, the scale drop-down and the BPM chips only drive the real controls (value + a 'change' event), so the practice code is untouched.
(function () {
  const $ = id => document.getElementById(id), tabEl = $('tab-scale'), pop = $('scSetPop'), btn = $('scSetBtn');
  if (!tabEl || !pop || !btn || !$('scRoot') || !$('scType') || !$('scBpm')) return;
  const SIDE_KEY = 'tuner-scside', wide = matchMedia('(min-width:1100px)');
  const off = () => { try { return localStorage.getItem(SIDE_KEY) === 'off'; } catch { return false; } };
  const fix = () => { if (wide.matches) btn.setAttribute('aria-expanded', String(!tabEl.classList.contains('side-off'))); };
  const apply = o => { tabEl.classList.toggle('side-off', o); fix(); try { localStorage.setItem(SIDE_KEY, o ? 'off' : 'on'); } catch {} };
  tabEl.classList.toggle('side-off', off());
  btn.addEventListener('click', () => { if (wide.matches) { pop.hidden = true; apply(!tabEl.classList.contains('side-off')); } });   // runs after the drop-down's own handler: docked, the button only folds the panel
  ['scStart', 'scDemo'].forEach(i => $(i) && $(i).addEventListener('click', () => setTimeout(fix, 0)));   // Start closes the drop-down (and sets aria-expanded): keep the button honest
  wide.addEventListener('change', fix); fix();

  const head = (t, o) => { const h = document.createElement('div'); h.className = 'sd-h'; h.textContent = t; h.style.order = o; return h; };
  const sig = sel => sel.value + '|' + sel.options.length + '|' + sel.innerHTML.length;
  const fire = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const sync = (sel, render) => { let key = ''; const go = () => { const k = sig(sel); if (k !== key) { key = k; render(); } }; go(); setInterval(() => { if (wide.matches && !tabEl.classList.contains('hide')) go(); }, 400); };   // the selects are also set by Random, the Trainer and saved settings
  const opt = (o, sel) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sd-opt sec' + (o.value === sel.value ? ' on' : ''); b.textContent = o.textContent; b.dataset.v = o.value; b.setAttribute('aria-pressed', String(o.value === sel.value)); return b; };

  // root: a 4 x 3 grid of notes (fixed size, so choosing one never moves anything)
  function rootGrid() {
    const sel = $('scRoot'), host = document.createElement('div'); host.className = 'sd-sec sd-roots'; sel.closest('label').classList.add('sd-src');
    const render = () => { host.textContent = ''; for (const o of sel.options) host.appendChild(opt(o, sel)); };
    host.addEventListener('click', e => { const b = e.target.closest('.sd-opt'); if (b) { fire(sel, b.dataset.v); render(); } });
    sync(sel, render); return host;
  }
  // scale: a drop-down (a button; the list opens over the panel, so nothing below it moves)
  function scaleDrop() {
    const sel = $('scType'), host = document.createElement('div'); host.className = 'sd-sec sd-dd'; sel.closest('label').classList.add('sd-src');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sec sd-dd-btn'; b.setAttribute('aria-haspopup', 'listbox'); b.setAttribute('aria-expanded', 'false');
    const panel = document.createElement('div'); panel.className = 'sd-dd-panel'; panel.hidden = true; panel.setAttribute('role', 'listbox');
    host.append(b, panel);
    const shut = () => { panel.hidden = true; b.setAttribute('aria-expanded', 'false'); };
    const label = () => { const o = sel.options[sel.selectedIndex]; b.textContent = ''; const t = document.createElement('span'); t.textContent = o ? o.textContent : ''; const c = document.createElement('i'); c.textContent = '▾'; c.setAttribute('aria-hidden', 'true'); b.append(t, c); };
    const render = () => {
      panel.textContent = '';
      for (const ch of sel.children) {
        if (ch.tagName === 'OPTGROUP') { const g = document.createElement('div'); g.className = 'sd-grp'; g.textContent = ch.label; panel.appendChild(g); for (const o of ch.children) panel.appendChild(opt(o, sel)); }
        else panel.appendChild(opt(ch, sel));
      }
      panel.querySelectorAll('.sd-opt').forEach(x => x.setAttribute('role', 'option')); label();
    };
    b.onclick = () => { const open = panel.hidden; panel.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open) { const on = panel.querySelector('.sd-opt.on'); if (on) panel.scrollTop = Math.max(0, on.offsetTop - panel.clientHeight / 2 + on.offsetHeight / 2); } };
    panel.addEventListener('click', e => { const o = e.target.closest('.sd-opt'); if (!o) return; fire(sel, o.dataset.v); render(); shut(); b.focus(); });
    document.addEventListener('click', e => { if (!panel.hidden && !host.contains(e.target)) shut(); });
    host.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { shut(); b.focus(); e.stopPropagation(); } });
    sync(sel, render); return host;
  }
  // tempo: 60 / 80 / 120 quick picks under the - / + stepper (the number box stays for any value)
  function bpmQuick() {
    const inp = $('scBpm'), host = document.createElement('div'); host.className = 'sd-sec sd-bpmq';
    for (const n of [60, 80, 120]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'sd-opt sec'; b.dataset.v = n; b.textContent = n; b.title = 'Set the tempo to ' + n + ' BPM'; host.appendChild(b); }
    const paint = () => host.querySelectorAll('.sd-opt').forEach(b => { const on = +b.dataset.v === +inp.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    host.addEventListener('click', e => { const b = e.target.closest('.sd-opt'); if (!b) return; inp.value = b.dataset.v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); if (typeof savePrefs === 'function') savePrefs(); paint(); });
    ['input', 'change'].forEach(ev => inp.addEventListener(ev, paint)); ['bpmDn', 'bpmUp'].forEach(i => $(i) && $(i).addEventListener('click', () => setTimeout(paint, 0)));
    setInterval(() => { if (wide.matches && !tabEl.classList.contains('hide')) paint(); }, 400); paint(); return host;   // the Trainer and saved settings also set the tempo
  }
  pop.prepend(head('Instrument', 10), head('Scale', 20), rootGrid(), scaleDrop(), head('Details', 30), head('Tempo', 40), bpmQuick(), head('Practice', 45), head('Marking and mode', 50));
})();
