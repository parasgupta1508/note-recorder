// The engraved staff, shared by Piece practice (ids pz...) and the Scale drills (ids sc...): the score drawn by Verovio (https://www.verovio.org, LGPL-3.0, vendor/verovio/), with the same colours and cursor as the simple staff.
// Verovio draws the chosen part exactly as written (beams, ties, slurs, rests, dynamics, grand staff ...). This file only loads it, hands it the part and the bars, finds which drawn note
// is which of our timeline notes (by time and pitch), then paints and moves a cursor over them. The simple staff in piece-visual.js stays as the fallback.
// Part of the app. Scripts in js/app load in the order listed in index.html and share one scope.

// One drawing state per screen, by id prefix ('pz', 'sc'): PGS[pre] = { key, els, cls, mapped }.
const PG = { tk: null, loading: null, failed: false }, PGS = {}, PG_SCALE = 58;   // PG_SCALE: Verovio scale of a piece (a staff space of about 12 pixels at zoom 1)
const pgS = pre => PGS[pre] || (PGS[pre] = { key: '', els: [], cls: [], mapped: 0 });
const PG_FILES = ['vendor/verovio/verovio-module.mjs', 'vendor/verovio/verovio.mjs'];
const pgMsg = (pre, t, bad) => { const m = $(pre + 'EngMsg'); m.textContent = t; m.className = 'hint2' + (bad ? ' bad-t' : ''); };
// The engine is 2.4 MB (compressed): fetched the first time it is wanted, then kept by the service worker like the other vendor files.
async function pgLoad() {
  if (PG.tk) return PG.tk;
  if (!PG.loading) PG.loading = (async () => {
    const url = f => new URL(f, document.baseURI).href;
    const [mod, api] = await Promise.all(PG_FILES.map(f => import(url(f))));
    PG.tk = new api.VerovioToolkit(await mod.default()); return PG.tk;
  })().catch(e => { PG.loading = null; throw e; });
  return PG.loading;
}
const pgOpts = (W, scale = 40) => ({ scale, pageWidth: Math.round(W * 100 / scale), pageHeight: 60000, adjustPageHeight: true, breaks: 'auto', header: 'none', footer: 'none', svgViewBox: true, pageMarginLeft: 30, pageMarginRight: 30, pageMarginTop: 30, pageMarginBottom: 30 });
// What a screen hands in: src = { key, xml, tl, shift, from, to, last, byOrder }
//   key      changes when the drawing must be redone;  xml  the MusicXML of the one part;  tl  the timeline notes (with beat and midi, or only the order when byOrder);
//   scale    Verovio's size in percent (default 40; a scale has few notes, so it is drawn larger)
//   from/to/last  the bars to draw out of the last bar (a piece may show a range);  byOrder  the notes are one per beat, so the n-th drawn note is the n-th timeline note.
// pgPieceSource() / pgScaleSource() build it. Called by pwRender / svRender while the engraved staff is on; does nothing when nothing changed.
function pgPieceSource() {
  const p = PE.plan; if (!p || !PP.xml) return null;
  const part = PP.parsed.parts[PP.idx], last = ppLastBar(part), gh = ppGhosts(), ids = [part.id].concat(gh.map(g => PP.parsed.parts[g.j].id));   // nothing practised: every ticked part is drawn (a full score); practising: the one part
  return { key: [p.key, PP.id, PP.idx, ids.join()].join('|'), xml: ppPartXml(PP.xml, ids), tl: p.tl, shift: p.shift, from: p.from, to: p.to, last, byOrder: false };
}
async function pgRender(pre, W, src) {
  if (!src) return;
  const st = pgS(pre), key = src.key + '|' + W + '|' + plZoom(); if (st.key === key) return; st.key = key; st.els = []; st.cls = []; st.mapped = 0;
  const first = !PG.tk; pgMsg(pre, first ? 'Loading the engraving engine (about 2.4 MB, only the first time)…' : 'Drawing…');
  try {
    const tk = await pgLoad(); if (st.key !== key) return;
    tk.setOptions(pgOpts(W, (src.scale || PG_SCALE) * plZoom())); tk.loadData(src.xml);
    if (src.from > 1 || src.to < src.last) { tk.select({ measureRange: `${src.from}-${src.to}` }); tk.redoLayout(); }
    const n = Math.min(tk.getPageCount(), 12); let svg = ''; for (let i = 1; i <= n; i++) svg += tk.renderToSVG(i);
    $(pre + 'Eng').innerHTML = svg;
    pgMap(pre, tk, src); pgMsg(pre, st.mapped < src.tl.length ? `${st.mapped} of ${src.tl.length} notes could be matched to the drawing; the rest are not coloured.` : '');
    pgPaint(pre, -1, () => 'pend', true);
  } catch (e) { st.key = ''; pgMsg(pre, 'The engraved staff could not be drawn: ' + (e && e.message || e), true); $(pre + 'Eng').innerHTML = '';
    if (pre === 'pz') { PG.failed = true; PW.key = ''; if (typeof pwRender === 'function') pwRender(); }   // the simple staff takes over, the message stays
  }
}
// Which drawn note is each timeline note: Verovio's timemap gives the notes that start at each moment (in quarter notes); ours carry their beat. The two clocks may start at different
// places (a pickup bar), so the offset is taken from the first note that matches, then every note is found by moment and pitch.
function pgMap(pre, tk, p) {
  const st = pgS(pre), box = $(pre + 'Eng');
  const tm = tk.renderToTimemap({ includeRests: false, includeMeasures: false }), ev = [];
  for (const e of Array.isArray(tm) ? tm : JSON.parse(tm)) for (const id of e.on || []) { if (!box.querySelector('#' + CSS.escape(id))) continue; const v = tk.getMIDIValuesForElement(id); ev.push({ id, q: e.qstamp, pitch: v && v.pitch }); }   // (a repeated bar's second pass has copies of the notes that are not drawn: skipped)
  if (p.byOrder) { const seen = new Set(); ev.filter(e => !seen.has(e.id) && seen.add(e.id)).sort((x, y) => x.q - y.q).forEach((e, i) => { const el = box.querySelector('#' + CSS.escape(e.id)); if (el && i < p.tl.length) { st.els[i] = el; st.mapped++; } }); return; }
  const byQ = new Map(); for (const e of ev) { const k = Math.round(e.q * 1000); (byQ.get(k) || byQ.set(k, []).get(k)).push(e); }
  const tl = p.tl, want = i => tl[i].midi - p.shift; let off = null;
  for (const e of ev) if (e.pitch === want(0)) { off = e.q - tl[0].beat; break; }
  if (off == null) return;
  const used = new Set(), take = (i, c) => { used.add(c.id); const el = box.querySelector('#' + CSS.escape(c.id)); if (el) { st.els[i] = el; st.mapped++; } };
  tl.forEach((n, i) => { const c = (byQ.get(Math.round((n.beat + off) * 1000)) || []).find(e => e.pitch === want(i) && !used.has(e.id)); if (c) take(i, c); });
  // A repeat: Verovio's timeline plays the repeated bars twice, ours reads each bar once, so after a repeat the times no longer agree. Notes still unmatched are found by order instead:
  // the first unused drawn note with the right pitch after the note matched just before them (each drawn note counted once, at its first moment).
  if (st.mapped < tl.length) {
    const seen = new Set(), U = ev.filter(e => !seen.has(e.id) && seen.add(e.id)), at = new Map(U.map((e, j) => [e.id, j]));
    let last = -1;
    tl.forEach((n, i) => {
      const done = st.els[i] && st.els[i].id; if (done != null && at.has(done)) { last = at.get(done); return; }
      if (st.els[i]) return;
      for (let j = last + 1; j < U.length; j++) if (U[j].pitch === want(i) && !used.has(U[j].id)) { take(i, U[j]); last = j; break; }
    });
  }
}
// colour = how the note was played; glow = where the clock is (the same classes as the simple staff, with the pg- prefix)
function pgPaint(pre, idx, gradeOf, force) {
  const st = pgS(pre);
  st.els.forEach((el, i) => {
    if (!el) return; const c = `${gradeOf(i)}${i === idx ? ' cur' : ''}`;
    if (!force && st.cls[i] === c) return; st.cls[i] = c;
    el.classList.remove('pg-ok', 'pg-close', 'pg-bad', 'pg-pend', 'pg-cur'); for (const k of c.split(' ')) el.classList.add('pg-' + k);
  });
}
// The cursor: a line over the system the current note is in, sliding between this note and the next when they are on the same system.
function pgCursor(pre, f) {
  const st = pgS(pre), cur = $(pre + 'EngCur'), box = $(pre + 'EngBox');
  if (f == null || !st.els.length) { cur.style.display = 'none'; return; }
  const fc = Math.max(0, f), i = Math.min(st.els.length - 1, Math.floor(fc)), a = st.els[i]; if (!a) { cur.style.display = 'none'; return; }
  const bx = box.getBoundingClientRect(), ra = a.getBoundingClientRect(), sys = (a.closest('.system') || a).getBoundingClientRect();
  let x = ra.left + ra.width / 2;
  const b = st.els[i + 1]; if (b) { const rb = b.getBoundingClientRect(); if (Math.abs(rb.top - ra.top) < sys.height) x += (rb.left + rb.width / 2 - x) * (fc - i); }
  cur.style.display = 'block'; cur.style.left = (x - bx.left + box.scrollLeft).toFixed(1) + 'px'; cur.style.top = (sys.top - bx.top + box.scrollTop).toFixed(1) + 'px'; cur.style.height = sys.height.toFixed(1) + 'px';
  const top = sys.top - bx.top;   // keep the system in view
  if (top < 0 || top + sys.height > box.clientHeight) box.scrollTo({ top: box.scrollTop + top - 20, behavior: 'smooth' });
}
// Ghost heads (Scale drills): a copy of each drawn notehead, shifted by what the player did and coloured by its grade. fn(i) -> { c: cents, e: ms or null, cls } or null; beatMs turns a timing error into a share of the note spacing.
// The copy is put beside the note, not inside it (the cursor measures the note). Shifts are in the drawing's own units: a staff space is the notehead's height; 50 cents = one space, the whole note spacing = 0.9 of a beat.
function pgGhosts(pre, fn, beatMs) {
  const st = pgS(pre); st.gh = st.gh || [];
  st.els.forEach((note, i) => {
    if (!note) return; const a = fn(i); let g = st.gh[i];
    if (g && !g.el.isConnected) g = st.gh[i] = null;   // the staff was redrawn
    if (!a) { if (g) g.el.style.display = 'none'; return; }
    if (!g) {
      const nh = note.querySelector('.notehead'); if (!nh || !note.parentNode) return;
      const rect = nh.getBoundingClientRect(), bb = nh.getBBox(); if (!rect.height || !bb.height) return;
      const el = nh.cloneNode(true); el.removeAttribute('id'); el.querySelectorAll('[id]').forEach(x => x.removeAttribute('id')); el.classList.add('pg-gh'); note.parentNode.appendChild(el);
      const k = bb.height / rect.height, ra = note.getBoundingClientRect(), other = st.els[i + 1] || st.els[i - 1], ro = other ? other.getBoundingClientRect() : null;
      const px = ro && Math.abs(ro.top - ra.top) < rect.height * 4 ? Math.abs(ro.left - ra.left) : rect.width * 4;   // the note spacing on screen
      g = st.gh[i] = { el, h: bb.height, sp: px * k };
    }
    const dx = a.e == null ? 0 : Math.max(-0.45, Math.min(0.45, a.e / beatMs)) * g.sp, dy = -Math.max(-1.4, Math.min(1.4, a.c / 50)) * g.h;
    g.el.setAttribute('transform', `translate(${dx.toFixed(1)} ${dy.toFixed(1)})`); g.el.setAttribute('class', 'notehead pg-gh pg-gh-' + a.cls); g.el.style.display = '';
  });
}
