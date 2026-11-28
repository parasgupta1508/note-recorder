// The chrome that the Scale drills and Piece practice share: the display switch (Staff / Tab / Fingerboard / Piano roll), the "Show" menu,
// the neck button, the full screen button in the display's corner, and the settings pop-up behind the ⚙ button. ONE place for all of it,
// so a change here shows up on both screens. Loaded before scale-visual.js and piece-visual.js; it fills the placeholders in index.html:
//   <div class="vis-bar" data-chrome="sc" data-show="Scale notes" [data-eng="1"]></div>   the bar's display controls (ids  scView, scShow, scNeckBtn ...)
//   <div data-chrome-fs="sc"></div>                                                        the full screen button (id scFs) inside the display
// The ids are the screen's own prefix + View / ShowW / Show / EngBtn / NeckBtn / Fs, so each screen's own code finds them as before.
const PL_VIEWS = [['staff', 'Staff', 'Standard sheet music with a moving cursor'], ['tab', 'Tab', 'One line per string with the fret or finger number'],
  ['board', 'Fingerboard', 'The neck or keys with the finger to place next'], ['roll', 'Piano roll', 'Bars on a pitch grid scrolling to a playhead']];
function plViewBar(p, showLabel, eng) {
  return `<div class="seg" id="${p}View" role="group" aria-label="Display">` + PL_VIEWS.map(([v, t, tip], i) => `<button type="button" data-v="${v}"${i ? '' : ' class="on"'} aria-pressed="${i ? 'false' : 'true'}" title="${tip}">${t}</button>`).join('') + '</div>' +
    `<label class="field" id="${p}ShowW" hidden><select id="${p}Show" aria-label="Show ${showLabel.toLowerCase()} or all notes" title="Show ${showLabel.toLowerCase()} or all notes"><option value="scale">${showLabel}</option><option value="all">All notes</option></select></label>` +
    (eng ? `<button id="${p}EngBtn" class="sec" type="button" aria-pressed="false" title="Engraved notation: the score drawn like printed music (Verovio; about 2.4 MB the first time)">🎼</button>` : '') +
    `<button id="${p}CurBtn" class="sec" type="button" aria-pressed="true" aria-label="Show the cursor" title="Show or hide the cursor on the staff">⏐</button>` +
    `<button id="${p}NeckBtn" class="sec" type="button" aria-pressed="false" aria-label="Show the instrument under the notation" title="Show or hide the instrument under the notation"></button>`;
}
const plFsButton = p => `<button id="${p}Fs" class="sec pl-fs" type="button" aria-label="Full screen" title="Full screen (Esc to leave)">⛶</button>`;
document.querySelectorAll('[data-chrome]').forEach(el => { el.innerHTML = plViewBar(el.dataset.chrome, el.dataset.show || 'Scale notes', !!el.dataset.eng); });
// The staff cursor can be hidden (one preference for both screens, and for the plain and the engraved staff): CSS hides the line and its band while the page has class "nocursor".
const PL_CUR_KEY = 'tuner-staffcursor';
function plCursorSync() {
  const on = !document.documentElement.classList.contains('nocursor');
  document.querySelectorAll('[id$="CurBtn"]').forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
}
try { if (localStorage.getItem(PL_CUR_KEY) === '0') document.documentElement.classList.add('nocursor'); } catch {}
document.querySelectorAll('[id$="CurBtn"]').forEach(b => { b.onclick = () => { const off = document.documentElement.classList.toggle('nocursor'); try { localStorage.setItem(PL_CUR_KEY, off ? '0' : '1'); } catch {} plCursorSync(); }; });
plCursorSync();
document.querySelectorAll('[data-chrome-fs]').forEach(el => { el.outerHTML = plFsButton(el.dataset.chromeFs); });

// The settings pop-up: opens from the ⚙ button, closes on a click elsewhere, Esc, or when a run (or Hear) starts, so it never covers the display.
// o = { btn, pop, bpm, bpmTxt, bpmBtns: [down, up], shutOn: [ids] }; the button shows the tempo next to the scale or piece name.
function plWirePopover(o) {
  const g = id => document.getElementById(id), pop = g(o.pop), btn = g(o.btn);
  const bpmTxt = () => { const e = g(o.bpmTxt), b = g(o.bpm); if (e && b) e.textContent = (b.value || '') + ' BPM'; };
  const shut = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.onclick = e => { e.stopPropagation(); const open = pop.hidden; pop.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  document.addEventListener('click', e => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) shut(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) shut(); });
  (o.shutOn || []).forEach(id => g(id) && g(id).addEventListener('click', shut));
  g(o.bpm).addEventListener('input', bpmTxt); g(o.bpm).addEventListener('change', bpmTxt);
  (o.bpmBtns || []).forEach(id => g(id) && g(id).addEventListener('click', () => setTimeout(bpmTxt, 0)));
  bpmTxt();
  return { shut, bpmTxt };
}
