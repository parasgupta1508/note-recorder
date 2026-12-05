// The chrome that the Scale drills and Piece practice share: the display switch (Staff / Tab / Fingerboard / Piano roll), the "Show" menu,
// the neck button, the full screen button in the display's corner, and the settings pop-up behind the ⚙ button. ONE place for all of it,
// so a change here shows up on both screens. Loaded before scale-visual.js and piece-visual.js; it fills the placeholders in index.html:
//   <div class="vis-bar" data-chrome="sc" data-show="Scale notes" [data-eng="1"]></div>   the bar's display controls (ids  scView, scShow, scNeckBtn ...)
//   <div data-chrome-fs="sc"></div>                                                        the full screen button (id scFs) inside the display
// The ids are the screen's own prefix + View / ShowW / Show / EngBtn / NeckBtn / Fs, so each screen's own code finds them as before.
const PL_VIEWS = [['staff', 'Staff', 'Standard sheet music with a moving cursor'], ['tab', 'Tab', 'One line per string with the fret or finger number'],
  ['board', 'Fingerboard', 'The neck or keys with the finger to place next'], ['roll', 'Piano roll', 'Bars on a pitch grid scrolling to a playhead']];
function plViewBar(p, showLabel, eng, ghost) {
  return `<div class="seg" id="${p}View" role="group" aria-label="Display">` + PL_VIEWS.map(([v, t, tip], i) => `<button type="button" data-v="${v}"${i ? '' : ' class="on"'} aria-pressed="${i ? 'false' : 'true'}" title="${tip}">${t}</button>`).join('') + '</div>' +
    `<label class="field" id="${p}ShowW" hidden><select id="${p}Show" aria-label="Show ${showLabel.toLowerCase()} or all notes" title="Show ${showLabel.toLowerCase()} or all notes"><option value="scale">${showLabel}</option><option value="all">All notes</option></select></label>` +
    (eng ? `<button id="${p}EngBtn" class="sec" type="button" aria-pressed="false" title="Engraved notation: the score drawn like printed music (Verovio; about 2.4 MB the first time)">🎼</button>` : '') +
    (ghost ? `<button id="${p}GhostBtn" class="sec" type="button" aria-pressed="false" aria-label="Ghost notes: show how the last pass was played" title="Ghost notes: show or hide how your last pass was played, as a ring in its colour round each note">👻</button>` : '') +
    `<button id="${p}CurBtn" class="sec" type="button" aria-pressed="true" aria-label="Show the cursor" title="Show or hide the cursor on the staff">⏐</button>` +
    `<button id="${p}NeckBtn" class="sec" type="button" aria-pressed="false" aria-label="Show the instrument under the notation" title="Show or hide the instrument under the notation"></button>` +
    `<span class="zoomg"><button id="${p}ZmBtn" class="sec" type="button" aria-label="Zoom out" title="Zoom out (every display)">−</button><button id="${p}ZpBtn" class="sec" type="button" aria-label="Zoom in" title="Zoom in (every display)">+</button></span>`;
}
const plFsButton = p => `<button id="${p}Fs" class="sec pl-fs" type="button" aria-label="Full screen" title="Full screen (Esc to leave)">⛶</button>`;
document.querySelectorAll('[data-chrome]').forEach(el => { el.innerHTML = plViewBar(el.dataset.chrome, el.dataset.show || 'Scale notes', !!el.dataset.eng, !!el.dataset.ghost); });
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

// ================= Zoom (every display) and the Tab's direction =================
// One zoom for the whole app (tuner-zoom): the staff's note spacing and the engraved score's size, the Tab's and the Piano roll's distance per beat, the neck and keys' size. Each screen re-renders on 'pl-zoom'.
// The Tab (not the Piano roll, which has its own) can be horizontal (default: notes slide in from the right) or vertical (notes fall onto the NOW line): tuner-tabdir, event 'tab-orient'.
const PL_ZOOM_KEY = 'tuner-zoom', PL_TABDIR_KEY = 'tuner-tabdir';
let PL_ZOOM = 1, PL_TABDIR = 'h';
try { const z = +localStorage.getItem(PL_ZOOM_KEY); if (z >= 0.5 && z <= 3) PL_ZOOM = z; else if (innerWidth >= 1100) PL_ZOOM = Math.min(1.5, 1 + (innerWidth - 1000) / 1200);   // no saved choice: a wider screen starts bigger (1366 px: 1.3, 1920 px: 1.5)
   if (localStorage.getItem(PL_TABDIR_KEY) === 'v') PL_TABDIR = 'v'; } catch {}
const plZoom = () => PL_ZOOM, plTabDir = () => PL_TABDIR;
function plSetZoom(k) { PL_ZOOM = Math.round(Math.max(0.5, Math.min(3, PL_ZOOM * k)) * 100) / 100; try { localStorage.setItem(PL_ZOOM_KEY, String(PL_ZOOM)); } catch {} document.dispatchEvent(new Event('pl-zoom')); }
document.querySelectorAll('[id$="ZmBtn"]').forEach(b => { b.onclick = () => plSetZoom(1 / 1.25); });
document.querySelectorAll('[id$="ZpBtn"]').forEach(b => { b.onclick = () => plSetZoom(1.25); });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.tabbox .flip')) { PL_TABDIR = PL_TABDIR === 'h' ? 'v' : 'h'; try { localStorage.setItem(PL_TABDIR_KEY, PL_TABDIR); } catch {} document.dispatchEvent(new Event('tab-orient')); } });

// The Tab, drawn once for both screens (Scale drills pre 'sv', Piece practice pre 'pw'). Every note is a BAR as long as the note lasts, starting on the NOW line, and the scroll is steady (the same distance for every beat).
// o = { pre, W, ppb (pixels per beat), vertical, n (notes), rows (strings), beatOf(i), dq(i) (length in beats), rowOf(i), label(i), name(i), rowName(r), beats (in the run), per (beats in a bar), firstBar, tag }
// Returns { svg, play, vertical }: play is the x (horizontal) or y (vertical) of the NOW line; move the note group #<pre>Hw with tabScroll().
function tabBuild(o) {
  const { pre, W, ppb, vertical, n, rows, per } = o, bw = i => Math.max(12, Math.max(0.05, o.dq(i)) * ppb - 3);
  let stat = '', dyn = '', play, H, mark, line, clip;
  if (!vertical) {
    const rh = 38, yRow = r => 30 + r * rh + rh / 2; H = 32 + rows * rh + 16; play = Math.max(84, Math.round(W * 0.3));
    for (let r = 0; r < rows; r++) stat += `<line class="tl" x1="34" x2="${W}" y1="${yRow(r)}" y2="${yRow(r)}"/><circle class="snc" cx="16" cy="${yRow(r)}" r="12"/><text class="sn" x="16" y="${yRow(r) + 4.5}" text-anchor="middle" font-size="12" font-weight="700">${o.rowName(r)}</text>`;
    for (let b = 0; b < o.beats; b++) { const x = (b * ppb).toFixed(1), bar = b % per === 0; dyn += `<line class="bt${bar ? ' bar' : ''}" x1="${x}" x2="${x}" y1="${bar ? 20 : 22}" y2="${H - 16}"/>` + (bar ? `<text class="bn" x="${(b * ppb + 4).toFixed(1)}" y="${H - 3}" font-size="10">${o.firstBar + b / per}</text>` : ''); }
    for (let i = 0; i < n; i++) {
      const r = o.rowOf(i); if (r == null || r < 0) continue; const x = +(o.beatOf(i) * ppb).toFixed(1), w = bw(i), cy = yRow(r);
      dyn += `<g class="hn" data-i="${i}"><rect x="${x}" y="${cy - 13}" width="${w.toFixed(1)}" height="26" rx="8"/><text x="${x + (w >= 26 ? 13 : w / 2)}" y="${cy + 5.5}" text-anchor="middle" font-size="${w >= 20 ? 15 : 12}" font-weight="700">${o.label(i)}</text>` + (w >= 30 ? `<text class="cap" x="${(x + w / 2).toFixed(1)}" y="${cy - 17}" text-anchor="middle" font-size="10">${o.name(i)}</text>` : '') + '</g>';
    }
    clip = `<rect x="34" y="0" width="${W}" height="${H}"/>`;
    mark = `<rect class="pill" x="${play - 26}" y="1" width="52" height="19" rx="9.5"/><text class="pilt" x="${play}" y="14.5" text-anchor="middle" font-size="11" font-weight="700">NOW</text>`;
    line = `<rect class="playglow" x="${play - 14}" y="0" width="28" height="${H}" rx="6"/><line class="play" x1="${play}" x2="${play}" y1="20" y2="${H - 2}"/>`;
  } else {
    H = Math.max(300, Math.min(520, Math.round((window.innerHeight || 800) * 0.6))); play = H - 62;
    const avail = W - 66, cw = Math.max(40, Math.min(90, avail / rows)), x0 = 58 + Math.max(0, (avail - cw * rows) / 2), colX = r => x0 + (rows - 1 - r) * cw + cw / 2, bwid = Math.min(cw - 10, 38);   // the lowest string is on the left
    for (let r = 0; r < rows; r++) stat += `<line class="tl" x1="${colX(r)}" x2="${colX(r)}" y1="0" y2="${H - 40}"/><circle class="snc" cx="${colX(r)}" cy="${H - 20}" r="12"/><text class="sn" x="${colX(r)}" y="${H - 15.5}" text-anchor="middle" font-size="12" font-weight="700">${o.rowName(r)}</text>`;
    for (let b = 0; b < o.beats; b++) { const y = (-b * ppb).toFixed(1), bar = b % per === 0; dyn += `<line class="bt${bar ? ' bar' : ''}" x1="${bar ? 40 : 52}" x2="${x0 + cw * rows}" y1="${y}" y2="${y}"/>` + (bar ? `<text class="bn" x="6" y="${(-b * ppb - 3).toFixed(1)}" font-size="10">${o.firstBar + b / per}</text>` : ''); }
    for (let i = 0; i < n; i++) {
      const r = o.rowOf(i); if (r == null || r < 0) continue; const hgt = bw(i), yb = +(-o.beatOf(i) * ppb).toFixed(1), cx = colX(r);
      dyn += `<g class="hn" data-i="${i}"><rect x="${(cx - bwid / 2).toFixed(1)}" y="${(yb - hgt).toFixed(1)}" width="${bwid}" height="${hgt.toFixed(1)}" rx="8"/><text x="${cx}" y="${(yb - (hgt >= 26 ? 8 : hgt / 2 - 4)).toFixed(1)}" text-anchor="middle" font-size="${hgt >= 20 ? 15 : 12}" font-weight="700">${o.label(i)}</text>` + (hgt >= 44 ? `<text class="cap" x="${cx}" y="${(yb - hgt + 13).toFixed(1)}" text-anchor="middle" font-size="10">${o.name(i)}</text>` : '') + '</g>';
    }
    clip = `<rect x="0" y="0" width="${W}" height="${H - 40}"/>`;
    mark = `<rect class="pill" x="4" y="${play - 10}" width="48" height="19" rx="9.5"/><text class="pilt" x="28" y="${play + 3.5}" text-anchor="middle" font-size="11" font-weight="700">NOW</text>`;
    line = `<rect class="playglow" x="0" y="${play - 14}" width="${W}" height="28" rx="6"/><line class="play" x1="56" x2="${W}" y1="${play}" y2="${play}"/>`;
  }
  return { vertical, play, svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.tag}"><defs><clipPath id="${pre}cT">${clip}</clipPath></defs>${stat}<g clip-path="url(#${pre}cT)"><g id="${pre}Hw">${dyn}</g></g>${line}${mark}</svg>` };
}
const tabScroll = (hw, vertical, play, px) => hw.setAttribute('transform', vertical ? `translate(0 ${(play + px).toFixed(1)})` : `translate(${(play - px).toFixed(1)} 0)`);
// a flip button for the Tab, like the Piano roll's
const tabFlipBtn = v => `<button type="button" class="flip" title="${v ? 'Flip to horizontal (notes slide in from the right)' : 'Flip to vertical (notes fall)'}" aria-label="${v ? 'Flip the tab to horizontal' : 'Flip the tab to vertical'}">${v ? '⇅' : '⇄'}</button>`;
