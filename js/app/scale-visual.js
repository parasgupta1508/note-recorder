// Scale practice displays. Four views of the same timeline, chosen with the buttons above the display:
//   Staff        notation with key signature, slurs, finger numbers and a cursor that follows the click (the instrument below it)
//   Tab          one line per string, the fret or finger number on it, scrolling to a playhead
//   Fingerboard  the neck (violin, guitar, ukulele) or the keys (piano) with the finger to place next
//   Piano roll   one bar per note on a pitch grid, scrolling to a playhead
// The numbers come from js/core/visual.js; this file only draws. Part of the app: scripts in js/app share one scope, in the order index.html lists them.
//
// Why custom SVG and not a notation library: a scale needs noteheads, a key signature, ledger lines, accidentals and slurs, nothing else. A library would add a large file the
// offline cache has to hold, and it re-lays-out the whole score on every change. Here each view is built once per scale. While you play, a note's colour changes, and one
// element moves (the cursor on the staff, the group of notes in Tab and Roll), so 60 frames a second cost almost nothing.

const SV = { key: '', nodes: [], where: [], rows: [], geo: [], hints: [], places: [], neckDot: null, raf: 0, curRow: -1, W: 0, view: 'staff', hw: null, hwNodes: [], hwCur: 0, hwKey: '', neckKey: '' };
const SV_LG = 10, SV_ST = SV_LG / 2, SV_SP = 54, SV_PPB = 72;   // staff line gap, pixels per step, space per note, pixels per beat in Tab and Roll
const SV_NECK_KEY = 'tuner-scneck', SV_ENG_KEY = 'tuner-sceng', SV_GHOST_KEY = 'tuner-scghost';
// Ghost notes (simple staff): a second head for what the player played, beside the written note: left/right = early/late, up/down = sharp/flat, colour = the grade.
const SV_VIEWS = ['staff', 'tab', 'board', 'roll'], SV_VIEW_KEY = 'tuner-scview';
const svSharp = n => n.replace('#', '♯').replace(/^([A-G])b/, '$1♭');
const svFont = '"Noto Music","Segoe UI Symbol","Apple Symbols",serif';
try { SV.showNeck = localStorage.getItem(SV_NECK_KEY) === '1'; SV.eng = localStorage.getItem(SV_ENG_KEY) === '1'; SV.ghost = localStorage.getItem(SV_GHOST_KEY) === '1'; } catch {}
try { const v = localStorage.getItem(SV_VIEW_KEY); if (SV_VIEWS.includes(v)) SV.view = v; } catch {}

const svIsFretted = inst => ruleFor(inst).fingering === 'fretted', svIsBowed = inst => ruleFor(inst).fingering === 'bowed';
// Tab and Fingerboard need strings; the piano has keys instead (its Fingerboard view is the keyboard, its Tab view is not offered).
const svTabOk = inst => !!ruleFor(inst).fingering;
// The view that is actually shown: the chosen one, unless this instrument cannot show it.
const svEffective = inst => SV.view === 'tab' && !svTabOk(inst) ? 'staff' : SV.view;

// What the finger or fret is for one note: violin finger numbers, guitar and ukulele fret numbers.
function svFingerLabel(inst, hint, midi, strings) {
  const pl = visPlace(hint, strings, midi); if (!pl) return '';
  return svIsBowed(inst) ? pl.finger : pl.offset === 0 ? '0' : String(pl.offset);
}
// Everything per note that more than one view needs: the fingering hint and where it falls on the neck. Cached by scale.
function svPlan() {
  const p = sc.plan, strings = stringsOf(p.inst), fing = ruleFor(p.inst).fingering;
  SV.hints = p.tl.map(n => fing ? fingerHint(p.inst, n.midi, strings, p.pos) : null);
  SV.places = p.tl.map((n, i) => visPlace(SV.hints[i], strings, n.midi));
  return strings;
}
const svNoteName = i => svSharp(sc.tl[i].noteName);

// ================= Staff =================
// The staff fills the display: one row is only about 175 px tall, so it is drawn bigger (a uniform zoom) until it meets the frame's height or its width.
// It is laid out for the narrower width W / f first, so the notes keep their spacing and nothing needs to scroll.
function svBuildStaff(W) {
  const vis = $('scVis'), box = $('scStaff'), room = vis && vis.clientHeight > 200 ? vis.clientHeight - 28 : 0;
  SV.f = 1; svBuildStaff0(W);
  if (room && !document.querySelector('#tab-scale .player.fs, #scPlayer:fullscreen')) {
    const n = sc.plan.tl.length, left = 62 + 14 * (visKeySig(sc.plan.pc, sc.plan.type, prefersFlats(sc.plan.pc, sc.plan.type, useFlats ? true : null)).n), minW = left + n * SV_SP + 14;
    const f = Math.max(1, Math.min(2.4, room / (SV.sh || 175), W / minW));
    if (f > 1.06) { SV.f = f; svBuildStaff0(Math.floor(W / f)); const st = box.querySelector('.stin'); if (st) st.style.zoom = f; }
  }
}
function svBuildStaff0(W) {
  const p = sc.plan, tl = p.tl, inst = p.inst, strings = stringsOf(inst), flats = prefersFlats(p.pc, p.type, useFlats ? true : null);
  const sig = visKeySig(p.pc, p.type, flats), left = 62 + 14 * sig.n, n = tl.length;
  // one row, never squeezed: at least 54px per note (wider when the screen has room, so nothing is left empty); a longer scale scrolls sideways and the cursor keeps itself centred
  const zm = SV.f > 1 ? 1 : plZoom(), sp = Math.min(84 * zm, Math.max(SV_SP * zm, (W - left - 14) / n)), full = left + n * sp + 14, SW = Math.max(W, Math.ceil(full)); SV.sw = SW; SV.sp = sp;
  const rows = visLayout(tl, { perRow: n, beatsPerBar: sigBeats(), octaveShift: inst === 'guitar' ? 1 : 0, sig, left, spacing: sp, noShift: true });
  const hints = SV.hints, slurs = visSlurs(tl), glyph = typeof clefGlyphs === 'function' && clefGlyphs();
  let y = 6, out = '', pre = '';   // pre: clef, key and time signature, drawn in their own layer that stays put while the notes scroll
  SV.geo = []; SV.where = new Array(tl.length); SV.rows = rows;
  // A piano is written on a grand staff: treble for middle C and above, bass below it (the same drawing as Piece practice). Everything else: one treble staff.
  const grand = inst === 'chromatic', TREB = 28, bassLedgers = step => { const l = []; for (let e = 16; e >= step; e -= 2) l.push(e); return l; };   // 28 = C4; the bass staff's lines are G2 (18) to A3 (26)
  rows.forEach((row, r) => {
    const bowed = svIsBowed(inst), nT = grand ? row.notes.filter(n => n.step >= TREB) : row.notes, nB = grand ? row.notes.filter(n => n.step < TREB) : [];
    const exT = { hi: Math.max(VIS_TOP, ...nT.map(n => n.step)), lo: Math.min(VIS_BOTTOM, ...nT.map(n => n.step)) };
    const top = y + 46 + SV_ST * (exT.hi - VIS_TOP), yS = s => top + (VIS_TOP - s) * SV_ST, bottom = yS(VIS_BOTTOM);
    let bYS = null, bBottom = bottom, base = yS(Math.min(exT.lo, VIS_BOTTOM));
    if (grand) {
      const exB = { hi: Math.max(26, ...nB.map(n => n.step)), lo: Math.min(18, ...nB.map(n => n.step)) }, bTop = base + 34 + SV_ST * (exB.hi - 26);   // room between the staves for middle C's ledger line
      bYS = s => bTop + (26 - s) * SV_ST; bBottom = bYS(18); base = bYS(Math.min(exB.lo, 18));
    }
    const end = base + 66;
    SV.geo.push({ top, bottom: bBottom, y0: y, y1: end });
    const lines = (t, x2) => { let o = ''; for (let k = 0; k < 5; k++) o += `<line class="sl" x1="4" x2="${x2}" y1="${t + k * SV_LG}" y2="${t + k * SV_LG}"/>`; return o; };
    out += lines(top, SW - 4); pre += lines(top, left);
    if (grand) { out += lines(bYS(26), SW - 4); pre += lines(bYS(26), left); }
    pre += `<line class="sl" x1="4" x2="4" y1="${top}" y2="${bBottom}"/>`;   // the line at the left joins both staves of a grand staff
    pre += glyph ? `<text class="clef" x="8" y="${yS(32) + 9}" font-family='${svFont}' font-size="${SV_LG * 5.4}">\u{1D11E}</text>` : `<text class="clef" x="10" y="${yS(32) + 11}" font-family="serif" font-size="38" font-style="italic" font-weight="700">G</text>`;
    if (grand) pre += glyph ? `<text class="clef" x="8" y="${bYS(24) + 3}" font-family='${svFont}' font-size="${SV_LG * 4.6}">\u{1D122}</text>` : `<text class="clef" x="10" y="${bYS(24) + 12}" font-family="serif" font-size="34" font-style="italic" font-weight="700">F</text>`;
    sig.marks.forEach((m, k) => { const mk = sig.kind === 'flat' ? '♭' : '♯'; pre += `<text class="ks" x="${46 + k * 13}" y="${yS(m.step) + 8}" font-size="26" font-family='${svFont}'>${mk}</text>`; if (grand) pre += `<text class="ks" x="${46 + k * 13}" y="${bYS(m.step - 14) + 8}" font-size="26" font-family='${svFont}'>${mk}</text>`; });
    if (r === 0) { const bt = sigBeats(), ts = [bt, bt === 2 ? 2 : 4], tx = 50 + 13 * sig.n + 8, tsAt = (fn, s0) => `<text class="ts" x="${tx}" y="${fn(s0) + 6}" text-anchor="middle" font-size="${SV_LG * 2.2}" font-weight="700">${ts[0] || 4}</text><text class="ts" x="${tx}" y="${fn(s0) + 6 + SV_LG * 2}" text-anchor="middle" font-size="${SV_LG * 2.2}" font-weight="700">${ts[1] || 4}</text>`; pre += tsAt(yS, 36); if (grand) pre += tsAt(bYS, 24); }
    if (row.label) out += `<text class="oct" x="${left}" y="${y + 20}" font-size="12" font-style="italic">${row.label}</text>`;
    row.bars.forEach(x => { out += `<line class="bar" x1="${x}" x2="${x}" y1="${top}" y2="${bBottom}"/>`; });
    for (const g of slurs) {   // the part of a slur that falls in this row
      const a = Math.max(g.from, row.from), b = Math.min(g.to, row.to); if (b <= a) continue;
      const na = row.notes.find(n => n.i === a), nb = row.notes.find(n => n.i === b); if (!na || !nb) continue;
      const hi = Math.max(...row.notes.filter(n => n.i >= a && n.i <= b).map(n => n.step + (n.step < 34 ? 7 : 1))), yy = yS(Math.max(hi, VIS_TOP + 2) + 1);
      out += `<path class="slur" d="M${na.x} ${yy} Q${(na.x + nb.x) / 2} ${yy - 16} ${nb.x} ${yy}"/>`;
    }
    for (const n of row.notes) {
      const onB = grand && n.step < TREB, ys = onB ? bYS : yS, cy = ys(n.step), up = n.step < (onB ? 22 : 34), sx = up ? n.x + 6.4 : n.x - 6.4, sy = up ? cy - 33 : cy + 33;
      SV.where[n.i] = { r, x: n.x, y: cy };
      out += `<g class="nh${n.d === 'down' ? ' dn' : ''}" data-i="${n.i}"><circle class="halo" cx="${n.x}" cy="${cy}" r="14"/>`;
      for (const l of onB ? bassLedgers(n.step) : n.ledgers) out += `<line class="led" x1="${n.x - 12}" x2="${n.x + 12}" y1="${ys(l)}" y2="${ys(l)}"/>`;
      if (n.acc) out += `<text class="acc" x="${n.x - 19}" y="${cy + 7}" font-size="22" font-family='${svFont}'>${{ '#': '♯', b: '♭', n: '♮' }[n.acc]}</text>`;
      out += `<line class="stem" x1="${sx}" y1="${cy}" x2="${sx}" y2="${sy}"/><ellipse class="head" cx="${n.x}" cy="${cy}" rx="7.4" ry="5.4" transform="rotate(-20 ${n.x} ${cy})"/><ellipse class="gh" cx="${n.x}" cy="${cy}" rx="7.4" ry="5.4" visibility="hidden"/></g>`;
      const f = hints[n.i] ? svFingerLabel(inst, hints[n.i], tl[n.i].midi, strings) : '';
      out += `<text class="nm" x="${n.x}" y="${base + 28}" text-anchor="middle" font-size="12">${svNoteName(n.i)}</text>`;
      if (f !== '') out += `<text class="fing" x="${n.x}" y="${y + 20}" text-anchor="middle" font-size="16">${f}</text>`;
    }
    {
      let a = 0; const ns = row.notes;
      while (a < ns.length) {
        let b = a; const q = SV.places[ns[a].i]; while (b + 1 < ns.length && SV.places[ns[b + 1].i] && q && SV.places[ns[b + 1].i].row === q.row) b++;
        if (q && b > a) { const x1 = ns[a].x - 12, x2 = ns[b].x + 12, nm = midiName(strings[strings.length - 1 - q.row]).replace(/-?\d+$/, '');
          out += `<path class="sbr" d="M${x1} ${base + 40} v5 H${x2} v-5"/><text class="sbt" x="${(x1 + x2) / 2}" y="${base + 61}" text-anchor="middle" font-size="12.5">${svSharp(nm)} string</text>`; }
        a = b + 1;
      }
    }
    y = end + 6;
  });
  out = `<rect id="svBand" class="bandhl" x="-18" width="36" y="0" height="0" rx="4" style="display:none"/>` + out + `<line id="svCur" class="cur" x1="0" x2="0" y1="0" y2="0" style="display:none"/>`;
  SV.sh = y; $('scStaff').innerHTML = `<div class="stin" style="width:${SW}px"><svg class="stk" style="width:${left}px;height:${y}px" viewBox="0 0 ${left} ${y}" aria-hidden="true"><rect class="stbg" width="${left}" height="${y}"/>${pre}</svg><svg class="stm" viewBox="0 0 ${SW} ${y}" style="width:${SW}px;height:${y}px;margin-top:-${y}px" role="img" aria-label="Scale notation: ${tl.length} notes">${out}</svg></div>`;
  SV.nodes = [...$('scStaff').querySelectorAll('g.nh')].reduce((a, g) => (a[+g.dataset.i] = g, a), []);
  SV.curEl = $('svCur'); SV.bandEl = $('svBand'); SV.curRow = -1;
}

// ================= Neck and keys =================
// big: the Fingerboard view (taller, all notes optional, a readout of the finger to place); small: the instrument shown under the staff.
// The Fingerboard/Fretboard/Keys fill the height of the display frame: row height (or key height) grows with the room the frame has, never below the old size.
function neckFitH(box, big, rowsN, base, pad, max) {
  const room = big && box.clientHeight ? box.clientHeight - pad : 0;
  return Math.max(base, Math.min(max, Math.floor(room / rowsN)));
}
function svBuildNeck(W, big) {
  const p = sc.plan, inst = p.inst, tl = p.tl, strings = stringsOf(inst), box = $('scNeck'), showAll = big && $('scShow').value === 'all', inScale = new Set(tl.map(n => n.midi % 12));
  if (inst === 'chromatic') {   // piano keys
    // the keys fill the width (up to a sensible key size, then centred), tall enough to read, with the note name on every key of the scale
    const lo = Math.min(...tl.map(n => n.midi)), hi = Math.max(...tl.map(n => n.midi)), kb = visKeys(lo - 1, hi + 1), kw = Math.min(big ? 72 : 60, (W - 8) / kb.units), H = big ? neckFitH(box, true, 1, 170, 70, 460) : 110, ox = Math.max(4, (W - kb.units * kw) / 2), inMidi = new Set(tl.map(n => n.midi));
    let out = '';
    for (const k of kb.keys.filter(k => !k.black)) out += `<rect class="pk${inMidi.has(k.midi) ? ' sc' : ''}" data-m="${k.midi}" x="${ox + k.x * kw}" y="2" width="${kw - 1.5}" height="${H}" rx="4"/>` + (inMidi.has(k.midi) || k.midi % 12 === 0 ? `<text class="kn${inMidi.has(k.midi) ? ' sc' : ''}" x="${ox + k.x * kw + (kw - 1.5) / 2}" y="${H - 8}" text-anchor="middle" font-size="${big ? 13 : 12}">${svSharp(midiName(k.midi))}</text>` : '');
    for (const k of kb.keys.filter(k => k.black)) out += `<rect class="pk blk${inMidi.has(k.midi) ? ' sc' : ''}" data-m="${k.midi}" x="${ox + k.x * kw}" y="2" width="${k.w * kw}" height="${H * 0.6}" rx="3"/>` + (inMidi.has(k.midi) ? `<text class="kn blkn" x="${ox + k.x * kw + k.w * kw / 2}" y="${H * 0.6 - 7}" text-anchor="middle" font-size="${big ? 11 : 10}">${svSharp(midiName(k.midi).replace(/-?\d+$/, ''))}</text>` : '');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H + 6}" role="img" aria-label="Keyboard">${out}</svg>` + (big ? '<div id="svRead" class="sv-read mut" aria-live="polite"></div>' : ''); SV.neckDot = null; return;
  }
  const bowed = svIsBowed(inst), places = SV.places, rowsN = strings.length, vp = VIOLIN_POSITIONS[p.pos] ? VIOLIN_POSITIONS[p.pos][1] : VIOLIN_POSITIONS[1][1];
  const maxOff = Math.max(5, ...places.filter(Boolean).map(q => q.offset)), total = bowed ? Math.max(big ? 9 : 8, maxOff + 2) : Math.min(15, Math.max(big ? 8 : 5, maxOff + 1));
  const x0 = 52, bw = W - x0 - 10, rh = big ? neckFitH(box, true, rowsN, 40, 110, 120) : 28, nk = rh / 40, H = 14 + rowsN * rh, xAt = n => x0 + visFretX(n, total) * bw, yRow = r => 12 + r * rh + rh / 2 - 2;
  const xDot = off => off === 0 ? x0 - 18 : bowed ? xAt(off) : (xAt(off - 1) + xAt(off)) / 2, openOf = r => strings[strings.length - 1 - r];
  let out = `<defs><linearGradient id="svWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3422"/><stop offset=".5" stop-color="#2c1f14"/><stop offset="1" stop-color="#1a120b"/></linearGradient><linearGradient id="svStr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1f3f8"/><stop offset="1" stop-color="#9aa3b8"/></linearGradient></defs><rect class="board" x="${x0}" y="8" width="${bw}" height="${rowsN * rh}" rx="4"/>`;
  if (!bowed) for (let f = 0; f <= total; f++) out += `<line class="fret${f === 0 ? ' nut' : ''}" x1="${xAt(f)}" x2="${xAt(f)}" y1="8" y2="${8 + rowsN * rh}"/>` + (f > 0 && (big || [3, 5, 7, 9, 12, 15].includes(f)) ? `<text class="fn" x="${(xAt(f - 1) + xAt(f)) / 2}" y="${H + 9}" text-anchor="middle" font-size="9">${f}</text>` : '');
  else out += `<line class="fret nut" x1="${x0}" x2="${x0}" y1="8" y2="${8 + rowsN * rh}"/>`;
  for (let r = 0; r < rowsN; r++) { out += `<line class="str" x1="${x0 - 30}" x2="${x0 + bw}" y1="${yRow(r)}" y2="${yRow(r)}" stroke-width="${1.2 + (rowsN - 1 - r) * 0.45}"/>`; out += `<circle class="snc" cx="14" cy="${yRow(r)}" r="11"/><text class="sn" x="14" y="${yRow(r) + 4.5}" text-anchor="middle" font-size="12">${svSharp(midiName(openOf(r)).replace(/-?\d+$/, ''))}</text>`; }
  const seen = new Set(), dots = [];
  places.forEach(q => { if (!q) return; const k = q.row + ':' + q.offset; if (seen.has(k)) return; seen.add(k); dots.push({ row: q.row, off: q.offset, scale: true, f: q.finger }); });
  if (showAll) for (let r = 0; r < rowsN; r++) for (let off = 0; off <= (bowed ? vp.f1 + 6 : total - 0); off++) {   // every note in reach of the position
    if (seen.has(r + ':' + off)) continue;
    let f = ''; if (bowed) { const d = FINGER_BY_DELTA[off - vp.f1]; if (off === 0) f = '0'; else if (d) f = d[0]; else continue; } else if (off > total) continue;
    seen.add(r + ':' + off); dots.push({ row: r, off, scale: inScale.has((openOf(r) + off) % 12), f });
  }
  dots.sort((a, b) => a.scale - b.scale).forEach(d => { out += `<circle class="dot${d.scale ? ' sc' : ''} f${/^\d$/.test(d.f) ? d.f : 'x'}" cx="${xDot(d.off)}" cy="${yRow(d.row)}" r="${big ? (d.scale ? 12 : 6) * Math.max(1, nk) : (d.scale ? 8 : 4)}"/>` + (d.scale && d.f !== '' && (big || d.off === 0) ? `<text class="df" x="${xDot(d.off)}" y="${yRow(d.row) + (big ? 4.5 * Math.max(1, nk) : 3.5)}" text-anchor="middle" font-size="${big ? 13 * Math.max(1, nk) : 10}">${d.f}</text>` : ''); });
  out += `<g id="svDot" style="display:none"><circle class="ring" r="${big ? 19 : 14}"/><circle class="on" r="${big ? 14 : 10}"/><text class="dn2" text-anchor="middle" y="${big ? 5 : 4}" font-size="${big ? 14 : 12}"></text></g>`;
  const legend = '';
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="${bowed ? 'Fingerboard' : 'Fretboard'}">${out}</svg>` + legend + (big ? '<div id="svRead" class="sv-read mut" aria-live="polite"></div>' : '');
  SV.neckDot = $('svDot'); SV.dotAt = places.map(q => q ? { x: xDot(q.offset), y: yRow(q.row), t: bowed ? q.finger : q.offset === 0 ? '0' : String(q.offset) } : null);
}

// ================= Tab and Piano roll: notes scroll toward a playhead =================
// Both views put every note in one group that is moved as time passes. x = beat number * SV_PPB, so the note on the playhead is the one being played.
function svHighwayFrame(W, H, dyn, stat, tag, clipX, pill) {
  const playX = Math.max(84, Math.round(W * 0.3));
  const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const defs = `<clipPath id="hwc${pill ? 'T' : 'R'}"><rect x="${clipX}" y="0" width="${W}" height="${H}"/></clipPath>` + grad('rbBlue', '#3b6bff', '#27c4ee') + grad('rbOk', '#1f9d6c', '#34d399') + grad('rbClose', '#c98a12', '#fbbf24') + grad('rbBad', '#c24545', '#f87171') + grad('rbCur', '#bff6ff', '#22d3ee');
  const mark = pill ? `<rect class="pill" x="${playX - 26}" y="1" width="52" height="19" rx="9.5"/><text class="pilt" x="${playX}" y="14.5" text-anchor="middle" font-size="11" font-weight="700">NOW</text>` : `<path class="pmark" d="M${playX - 7} 1 h14 l-7 10z"/>`;
  return { playX, svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${tag}"><defs>${defs}</defs>${stat}<g clip-path="url(#hwc${pill ? 'T' : 'R'})"><g id="svHw">${dyn}</g></g><rect class="playglow" x="${playX - 14}" y="0" width="28" height="${H}" rx="6"/><line class="play" x1="${playX}" x2="${playX}" y1="${pill ? 20 : 8}" y2="${H - 2}"/>${mark}</svg>` };
}
function svBuildTab(W) {
  const p = sc.plan, tl = p.tl, inst = p.inst, strings = stringsOf(inst), bowed = svIsBowed(inst), ppb = SV_PPB * plZoom(), vertical = plTabDir() === 'v';
  SV.ppb = ppb; SV.tabV = vertical;
  const fr = tabBuild({ pre: 'sv', W, ppb, vertical, n: tl.length, rows: strings.length, beatOf: i => i, dq: () => 1, rowOf: i => SV.places[i] ? SV.places[i].row : -1,
    label: i => bowed ? SV.places[i].finger : String(SV.places[i].offset), name: svNoteName, rowName: r => svSharp(midiName(strings[strings.length - 1 - r]).replace(/-?\d+$/, '')), beats: tl.length, per: sigBeats(), firstBar: 1, tag: `Tab: ${tl.length} notes` });
  SV.playX = fr.play; $('scTab').innerHTML = fr.svg + tabFlipBtn(vertical); SV.hw = $('scTab').querySelector('#svHw');   // look inside this view: Tab and Piano roll both have a #svHw
  SV.hwNodes = [...$('scTab').querySelectorAll('g.hn')].reduce((a, g) => (a[+g.dataset.i] = g, a), []);
}
function svBuildRoll(W) {
  // falling notes onto a keyboard (falling-roll.js): one note per beat, so a note's start is its index times the beat
  const p = sc.plan, tl = p.tl, beat = 60000 / sc.bpm;
  const fr = fallBuild({ tl, ppm: FL_PPB / beat * plZoom(), W, H: $('scRoll').clientHeight > 150 ? $('scRoll').clientHeight : undefined, pre: 'sv', onsetMs: i => i * beat, grid: { stepMs: beat, count: tl.length }, name: svNoteName, sharp: svSharp, hands: p.inst === 'chromatic', tag: `Piano roll: ${tl.length} notes` });
  SV.fallPpm = FL_PPB / beat * plZoom(); SV.fall = fallMount($('scRoll'), fr); SV.hw = SV.fall.hw;
  SV.hwNodes = [...$('scRoll').querySelectorAll('g.hn')].reduce((a, g) => (a[+g.dataset.i] = g, a), []);
}

// ================= state, colours, cursor =================
function svReadout(idx) {
  const el = $('svRead'); if (!el) return;
  if (idx < 0 || idx >= sc.tl.length) { el.textContent = ''; return; }
  const n = sc.tl[idx], h = SV.hints[idx];
  el.innerHTML = `<b>${svNoteName(idx)}</b>${h ? '<span>' + h.text + '</span>' : ''}`;
}
// The note that is sounding NOW: from the same clock as the cursor, the click and the beat dots (so they all change on the same frame), not from what the microphone has heard yet.
//   Tempo-locked and Hear scale: the note whose beat the clock is in; Wait: the target note.
function svCurIdx() {
  const n = sc.tl.length;
  if (demoIdx >= 0) { const f = svPosF(); return f == null ? demoIdx : Math.min(n - 1, Math.floor(f + 0.02)); }
  if (!sc.running) return -1;
  if (sc.mode === 'tempo' && sc.clock != null) { const f = svPosF(); if (f != null) return Math.max(0, Math.min(n - 1, Math.floor(f + 0.02))); }
  return sc.pos;
}
// Ghost heads: where the player's note was, against the written one. The shift is exaggerated so it reads: 50 cents = one staff space up (sharp) or down (flat); the whole note spacing = 0.9 of a beat early (left) or late (right).
// What was played at position i this pass, or null: { c: cents, e: ms early(-)/late(+) or null, cls: ok | close | bad }.
function svGhostOf(i) {
  const g = sc.grades[i]; if (i >= sc.pos || !g || g === 'Skipped') return null;
  const a = sc.live && sc.live[sc.pass + ':' + i]; return a ? { c: a.c, e: a.e, cls: { 'In tune': 'ok', 'Close': 'close' }[g] || 'bad' } : null;
}
// Tab and Piano roll: a copy of each note's bar, drawn beside it in the same moving group, shifted along the time axis by the real timing error and across it by the pitch error.
// Roll: across is the pitch axis, 100 cents = 0.6 of a key (as a piano is built). Tab has no pitch axis (the rows are strings), so the pitch is a small exaggerated nudge: 50 cents = 10 px.
function svHwGhosts(v, on) {
  const beatMs = 60000 / (sc.bpm || 80), horiz = v === 'roll' ? fallOrient() === 'h' : !SV.tabV, ppm = v === 'roll' ? SV.fallPpm : SV.ppb / beatMs;   // ppm: pixels per ms along the time axis
  (SV.hwNodes || []).forEach((g, i) => {
    if (!g) return; const a = on ? svGhostOf(i) : null; let el = g._hg; if (el && !el.isConnected) el = g._hg = null;
    if (!a) { if (el) el.style.display = 'none'; return; }
    if (!el) { const body = g.querySelector('rect'); if (!body || !g.parentNode) return; el = g._hg = body.cloneNode(false); el.removeAttribute('style'); g.parentNode.appendChild(el); g._hgs = Math.min(+body.getAttribute(horiz === (v === 'roll') ? 'height' : 'width') || 30, 60); }
    const t = (a.e == null ? 0 : a.e) * ppm * (horiz ? 1 : -1), p = v === 'roll' ? Math.max(-1, Math.min(1, a.c / 100 * 0.6)) * (g._hgs || 30) : Math.max(-12, Math.min(12, a.c / 50 * 10));
    el.setAttribute('transform', horiz ? `translate(${t.toFixed(1)} ${(v === 'roll' ? p : -p).toFixed(1)})` : `translate(${p.toFixed(1)} ${t.toFixed(1)})`);
    el.setAttribute('class', 'hg hg-' + a.cls); el.style.display = '';
  });
}
function svGhosts(demo) {
  const on = !!SV.ghost && !demo; $('scStaff').toggleAttribute('data-gh', on); $('scEng').toggleAttribute('data-gh', on);
  const v = svEffective(sc.plan.inst); $('scTab').toggleAttribute('data-gh', on); $('scRoll').toggleAttribute('data-gh', on);
  if (v === 'tab' || v === 'roll') { svHwGhosts(v, on); return; }
  if (SV.eng) { pgGhosts('sc', on ? svGhostOf : () => null, 60000 / (sc.bpm || 80)); return; }
  const beatMs = 60000 / (sc.bpm || 80), sp = SV.sp || 54;
  SV.nodes.forEach((g, i) => {
    const el = g._gh || (g._gh = g.querySelector('.gh')); if (!el) return;
    const a = on && i < sc.pos && sc.grades[i] && sc.grades[i] !== 'Skipped' ? sc.live && sc.live[sc.pass + ':' + i] : null;
    if (!a) { el.setAttribute('visibility', 'hidden'); return; }
    const dx = a.e == null ? 0 : Math.max(-0.45, Math.min(0.45, a.e / beatMs)) * sp, dy = -Math.max(-14, Math.min(14, a.c / 50 * SV_LG));
    el.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)}) rotate(-20 ${el.getAttribute('cx')} ${el.getAttribute('cy')})`);
    el.setAttribute('class', 'gh ' + ({ 'In tune': 'ok', 'Close': 'close' }[sc.grades[i]] || 'bad')); el.setAttribute('visibility', 'visible');
  });
}
function svPaint() {
  const demo = demoIdx >= 0, idx = svCurIdx(), v = svEffective(sc.plan.inst);
  // colour = how the note was played (once heard), glow ('cur') = where the clock is
  const grade = i => demo ? (i < idx ? 'ok' : 'pend') : (i < sc.pos && sc.grades[i] ? ({ 'In tune': 'ok', 'Close': 'close', 'Skipped': 'pend' }[sc.grades[i]] || 'bad') : 'pend');
  const cls = i => `${grade(i)}${i === idx ? ' cur' : ''}${sc.tl[i].direction === 'down' ? ' dn' : ''}`;
  SV.paintIdx = idx;
  if (v === 'staff' && SV.eng) { pgPaint('sc', idx, grade); svGhosts(demo); }   // the engraved staff (piece-engrave.js)
  else if (v === 'staff') { SV.nodes.forEach((g, i) => g.setAttribute('class', `nh ${cls(i)}`)); svGhosts(demo); }
  if (v === 'tab' || v === 'roll') { SV.hwNodes.forEach((g, i) => g && g.setAttribute('class', `hn ${cls(i)}`)); svGhosts(demo); }
  if (v === 'roll') fallLight($('scRoll'), idx >= 0 && idx < sc.tl.length ? sc.tl[idx].midi : null);
  if (v === 'staff' || v === 'board') {
    if (SV.neckDot) {
      const d = idx >= 0 && idx < sc.tl.length ? SV.dotAt[idx] : null;
      SV.neckDot.style.display = d ? '' : 'none';
      if (d) { SV.neckDot.setAttribute('transform', `translate(${d.x} ${d.y})`); SV.neckDot.querySelector('text').textContent = d.t; }
    } else {
      $('scNeck').querySelectorAll('.pk.on').forEach(k => k.classList.remove('on'));
      const k = idx >= 0 && idx < sc.tl.length ? $('scNeck').querySelector(`.pk[data-m="${sc.tl[idx].midi}"]`) : null; if (k) k.classList.add('on');
    }
    if (v === 'board') svReadout(idx);
  }
}
// Where time is, in ms from the first note: from the click in Tempo-locked mode (negative during the count-in), else eased toward the target note.
// One continuous position for every mode, in notes (1.0 = one note further), so the cursor, the band, the Tab and the Piano roll all glide and never jump:
//   Tempo-locked  the audio clock (negative during the count-in)
//   Hear scale    the audio clock from the moment the demo was scheduled
//   Wait          eases toward the target note with a short time constant (about 90 ms), whatever the frame rate
// null = nothing is running.
function svPosF() {
  const n = sc.tl.length, beat = 60000 / sc.bpm, haveClock = typeof ctx !== 'undefined' && ctx;
  if (demoIdx >= 0) return haveClock && SV.demoT0 != null ? Math.max(0, Math.min(n - 1, ((ctx.currentTime - svLat() - SV.demoT0) * 1000) / beat)) : demoIdx;
  if (!sc.running || sc.pos >= n) { SV.glide = null; return null; }
  if (sc.mode === 'tempo' && sc.clock != null && haveClock) { SV.glide = null; return Math.min(n - 1, ((ctx.currentTime - svLat() - t0 - sc.clock) * 1000) / beat); }
  const now = performance.now(), dt = SV.glideT ? Math.min(100, now - SV.glideT) : 16; SV.glideT = now;
  if (SV.glide == null) SV.glide = sc.pos;
  SV.glide += (sc.pos - SV.glide) * (1 - Math.exp(-dt / 90)); if (Math.abs(sc.pos - SV.glide) < 0.003) SV.glide = sc.pos;
  return SV.glide;
}
// Where time is, in ms from the first note, for the Tab and the Piano roll (eases back to the start when nothing runs).
function svNowMs() {
  const beat = 60000 / sc.bpm, f = svPosF();
  if (f != null) { SV.hwCur = f * beat; return Math.max(-2 * beat, SV.hwCur); }
  SV.hwCur += (0 - SV.hwCur) * 0.25; if (Math.abs(SV.hwCur) < 2) SV.hwCur = 0;
  return SV.hwCur;
}
// Staff cursor position: a smooth place between notes in every mode. null = hidden.
function svCursorAt() { const f = svPosF(); return f == null ? null : Math.max(0, f); }
// What the player hears is later than what the audio clock says by the output latency (a few tens of ms on speakers, a few hundred on Bluetooth), so the cursor and the progress bar use the audio clock minus that.
const svLat = () => { const l = typeof ctx !== 'undefined' && ctx ? ctx.outputLatency : 0; return l > 0 && l < 0.5 ? l : 0; };
const svClock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function svProgress(now) {   // the bar under the display: time through the scale in Tempo-locked mode and in Hear scale, notes played in Wait mode
  const n = sc.tl.length, beat = 60000 / sc.bpm, total = n * beat, wait = demoIdx < 0 && sc.mode === 'wait';
  let frac = 0, txt;
  if (wait) { frac = n ? Math.min(1, (sc.running ? sc.pos : 0) / n) : 0; txt = `${sc.running ? Math.min(sc.pos, n) : 0} / ${n} notes`; }
  else { const t = Math.max(0, Math.min(total, now == null ? 0 : now + (demoIdx >= 0 ? 0 : 0))); frac = total ? t / total : 0; txt = `${svClock(t)} / ${svClock(total)}`; }
  $('scProgFill').style.width = (frac * 100).toFixed(1) + '%'; $('scTime').textContent = txt;
}
function svFrame() {
  SV.raf = 0; if (!sc.plan) return;
  if ((sc.running || demoIdx >= 0) && svCurIdx() !== SV.paintIdx) svPaint();   // the glow moves to the next note on the very frame the cursor reaches it
  if (sc.running || demoIdx >= 0) { const b = 60000 / sc.bpm; svProgress(demoIdx >= 0 ? (svPosF() || 0) * b : sc.mode === 'tempo' && sc.clock != null && typeof ctx !== 'undefined' && ctx ? (ctx.currentTime - svLat() - t0 - sc.clock) * 1000 : null); }
  const v = svEffective(sc.plan.inst), busy = sc.running || demoIdx >= 0;
  if (v === 'staff' && SV.eng) { pgCursor('sc', svPosF()); if (busy) SV.raf = requestAnimationFrame(svFrame); return; }
  if (v === 'tab' || v === 'roll') {
    if (!SV.hw) return;
    const now = svNowMs();
    if (v === 'roll') fallScroll(SV.fall, now);   // the shared piano roll (falling-roll.js): the note due now touches the keys
    else tabScroll(SV.hw, SV.tabV, SV.playX, now / (60000 / sc.bpm) * SV.ppb);
    if (busy || Math.abs(SV.hwCur) > 1) SV.raf = requestAnimationFrame(svFrame);
    return;
  }
  const f = v === 'staff' ? svCursorAt() : null, el = SV.curEl; if (!el || !SV.where.length) return;
  if (f == null) { el.style.display = 'none'; SV.bandEl.style.display = 'none'; return; }
  const i = Math.floor(f), a = SV.where[i], b = SV.where[Math.min(SV.where.length - 1, i + 1)];
  if (!a) return;
  const x = b && b.r === a.r ? a.x + (b.x - a.x) * (f - i) : a.x, g = SV.geo[a.r];
  if (SV.curRow !== a.r) { el.setAttribute('y1', g.top - 14); el.setAttribute('y2', g.bottom + 14); SV.bandEl.setAttribute('y', g.top - 14); SV.bandEl.setAttribute('height', g.bottom - g.top + 28); SV.curRow = a.r; }
  { const box = $('scStaff'); if (SV.sw > box.clientWidth + 4 && (sc.running || demoIdx >= 0)) { const want = Math.max(0, Math.min(SV.sw - box.clientWidth, x - box.clientWidth * 0.4)); box.scrollLeft += (want - box.scrollLeft) * 0.2; } }
  el.style.display = ''; SV.bandEl.style.display = ''; el.setAttribute('transform', `translate(${x.toFixed(1)} 0)`); SV.bandEl.setAttribute('transform', `translate(${x.toFixed(1)} 0)`);
  SV.raf = requestAnimationFrame(svFrame);   // keeps running while a run or a demo is on; svRender restarts it
}

function svRender() {
  const box = $('scStaff'); if (!box || !sc.plan) return;
  const p = sc.plan, inst = p.inst, v = svEffective(inst), vis = $('scVis');
  const W = Math.max(260, Math.floor(box.clientWidth && !box.hidden ? box.clientWidth : vis.clientWidth ? vis.clientWidth - 22 : 340));
  // the buttons: Tab is offered only where there are strings; the keyboard is the Fingerboard of a piano
  document.querySelectorAll('#scView button').forEach(b => { const ok = b.dataset.v !== 'tab' || svTabOk(inst), on = b.dataset.v === v; b.hidden = !ok; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); const narrow = vis.clientWidth < 440; if (b.dataset.v === 'board') b.textContent = inst === 'chromatic' ? 'Keys' : narrow ? 'Neck' : svIsBowed(inst) ? 'Fingerboard' : 'Fretboard'; if (b.dataset.v === 'roll') b.textContent = narrow ? 'Roll' : 'Piano roll'; });
  $('scVisTitle').textContent = `${svSharp(p.tl[0].noteName.replace(/-?\d+$/, ''))} ${SCALE_DEFS[p.type].label} — ${p.span} ${p.span > 1 ? 'Octaves' : 'Octave'}`;
  { const bp = $('scBpm'); $('scSetBpm').textContent = (bp && bp.value ? bp.value : '') + ' BPM'; }
  $('scShowW').hidden = v !== 'board' || inst === 'chromatic';
  const eng = v === 'staff' && SV.eng; $('scStaff').hidden = v !== 'staff' || eng; $('scEngBox').hidden = !eng; $('scEngBtn').hidden = v !== 'staff'; $('scCurBtn').hidden = v !== 'staff'; if ($('scGhostBtn')) $('scGhostBtn').hidden = v === 'board'; $('scEngBtn').classList.toggle('on', !!SV.eng); $('scEngBtn').setAttribute('aria-pressed', SV.eng ? 'true' : 'false'); $('scTab').hidden = v !== 'tab'; $('scNeck').hidden = !(v === 'board' || (v === 'staff' && SV.showNeck));
  { const nb = $('scNeckBtn'); nb.hidden = v !== 'staff'; nb.textContent = inst === 'chromatic' ? '🎹' : inst === 'guitar' ? '🎸' : inst === 'ukulele' ? '🪕' : '🎻'; nb.classList.toggle('on', !!SV.showNeck); nb.setAttribute('aria-pressed', SV.showNeck ? 'true' : 'false'); } $('scRoll').hidden = v !== 'roll'; $('scNeck').style.zoom = plZoom(); $('scNeck').style.setProperty('--z', plZoom());
  const base = [p.tl.map(n => n.midi).join(), inst, p.pc, p.type, p.pos, p.bow, sigBeats(), W, useFlats, plZoom()].join('|');
  if (base !== SV.key) { SV.key = base; svPlan(); SV.staffKey = SV.neckKey = SV.hwKey = ''; }
  if (v === 'staff' && !eng && SV.staffKey !== base + '|' + $('scVis').clientHeight) { SV.staffKey = base + '|' + $('scVis').clientHeight; svBuildStaff(W); }
  const nk = base + '|' + v + '|' + $('scShow').value + '|' + ($('scNeck').clientHeight || 0); if ((v === 'board' || (v === 'staff' && SV.showNeck)) && SV.neckKey !== nk) { SV.neckKey = nk; svBuildNeck(W, v === 'board'); }
  const hk = base + '|' + ($('scRoll').clientHeight || 0) + '|' + v + '|' + sc.bpm + '|' + fallOrient() + '|' + plTabDir(); if ((v === 'tab' || v === 'roll') && SV.hwKey !== hk) { SV.hwKey = hk; (v === 'tab' ? svBuildTab : svBuildRoll)(W); SV.hwCur = 0; }
  if (eng) pgRender('sc', W, pgScaleSource());
  svPaint(); if (!sc.running && demoIdx < 0) svProgress(0);
  if (!SV.raf && (sc.running || demoIdx >= 0 || ((v === 'tab' || v === 'roll') && SV.hw))) SV.raf = requestAnimationFrame(svFrame);
  else if (v === 'staff' && !sc.running && demoIdx < 0 && SV.curEl) { SV.curEl.style.display = 'none'; SV.bandEl.style.display = 'none'; }
}
document.querySelectorAll('#scView button').forEach(b => b.onclick = () => { SV.view = b.dataset.v; try { localStorage.setItem(SV_VIEW_KEY, SV.view); } catch {} svRender(); });
$('scShow').onchange = () => svRender();
document.addEventListener('fall-orient', () => { if (sc.plan) svRender(); }); document.addEventListener('pl-zoom', () => { if (sc.plan) svRender(); }); document.addEventListener('tab-orient', () => { if (sc.plan) svRender(); });   // the piano roll was flipped (horizontal / vertical)
if (typeof ResizeObserver !== 'undefined') { let rz = 0; new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { const w = $('scVis').clientWidth || 0; if (Math.abs(w - SV.W) > 8) { SV.W = w; SV.key = ''; svRender(); } }, 120); }).observe($('scVis')); }

// ---- full screen for the whole player card (the controls and the result stay usable); Esc leaves. Browsers without element full screen (iPhone) get a fixed overlay instead.
function svFull(on) {
  const el = $('scPlayer'), now = document.fullscreenElement === el || el.classList.contains('fs');
  if (on === undefined) on = !now;
  if (on && !now) { if (el.requestFullscreen) el.requestFullscreen().catch(() => el.classList.add('fs')); else el.classList.add('fs'); }
  else if (!on && now) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); el.classList.remove('fs'); }
  setTimeout(() => { SV.key = ''; svRender(); }, 200);
}
$('scFs').onclick = () => svFull();
document.addEventListener('fullscreenchange', () => { SV.key = ''; svRender(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('scPlayer').classList.contains('fs')) svFull(false); });
// the settings pop-up is shared with Piece practice (js/app/player-chrome.js)
plWirePopover({ btn: 'scSetBtn', pop: 'scSetPop', bpm: 'scBpm', bpmTxt: 'scSetBpm', bpmBtns: ['bpmDn', 'bpmUp'], shutOn: ['scStart', 'scDemo'] });
// the scorecard stays hidden until asked for, so the display has the screen
if ($('scCardBtn')) $('scCardBtn').onclick = () => { const p = $('scCardPanel'), open = p.hidden; p.hidden = !open; $('scCardBtn').setAttribute('aria-expanded', String(open)); if (open) { renderCard(); renderSummary(); p.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };

$('scSig').addEventListener('change', () => { SV.key = ''; svRender(); });   // the barlines and the time signature follow the Beats choice

$('scEngBtn').onclick = () => { SV.eng = !SV.eng; try { localStorage.setItem(SV_ENG_KEY, SV.eng ? '1' : '0'); } catch {} SV.key = ''; svRender(); };
const syncGhostBtn = () => { const b = $('scGhostBtn'); if (b) { b.classList.toggle('on', !!SV.ghost); b.setAttribute('aria-pressed', String(!!SV.ghost)); } };
if ($('scGhostBtn')) { syncGhostBtn(); $('scGhostBtn').onclick = () => { SV.ghost = !SV.ghost; try { localStorage.setItem(SV_GHOST_KEY, SV.ghost ? '1' : '0'); } catch {} syncGhostBtn(); if (sc.plan) { SV.key = ''; svRender(); } }; }
$('scNeckBtn').onclick = () => { SV.showNeck = !SV.showNeck; try { localStorage.setItem(SV_NECK_KEY, SV.showNeck ? '1' : '0'); } catch {} SV.neckKey = ''; svRender(); };   // the instrument under the notation is optional

// What the engraved staff draws for a scale: the scale written out as MusicXML (js/core/scale-xml.js), one note per beat, matched to the drawn notes by order.
function pgScaleSource() {
  const p = sc.plan; if (!p) return null;
  const flats = prefersFlats(p.pc, p.type, useFlats ? true : null), sig = visKeySig(p.pc, p.type, flats), inst = p.inst, lo = Math.max(...p.tl.map(n => n.midi));
  const xml = scaleToMusicXml({ notes: p.tl.map(n => ({ name: n.noteName, midi: n.midi })), fifths: sig.kind === 'flat' ? -sig.n : sig.n, beats: sigBeats(), clef: inst === 'chromatic' && lo < 60 ? 'F' : 'G', octaveDown: inst === 'guitar', title: $('scVisTitle').textContent });
  return { key: [p.tl.map(n => n.midi).join(), p.pc, p.type, sigBeats(), inst].join('|'), xml, tl: p.tl, from: 1, to: 1e6, last: 1e6, byOrder: true, scale: 75 };
}
