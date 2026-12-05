// Pieces tab: the library (instrument tabs, search, categories, packs) and the single "Add a piece" screen.
// Whatever arrives (dropped or picked file, pasted link) is detected, never chosen. MIDI and MusicXML become exact pieces; audio, video, PDF and YouTube are
// recognised and explained, and wait for the importers of the next phase. Pieces live only on this device (IndexedDB, see library-db.js), never in the code.
// The pure logic is in js/core/piece.js, musicxml.js and library.js. The piece view (listen, loop, transpose) is in piece-view.js. Part of the app: shared scope.

const PC = { lib: [], packs: [], src: 'device', type: '', flt: '', shown: 60, dest: '', inst: 'violin', path: [], q: '', f: {}, adding: [], tagOpen: null };
const pcEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pcMin = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pcInfo = p => { const n = pieceNotes(p); return `${n.length} notes · ${pcMin(pieceSeconds(p))}${p.bpm ? ' · ' + Math.round(p.bpm) + ' BPM' : ''}${p.timeSig ? ' · ' + p.timeSig.join('/') : ''}`; };
async function pcInflate(b) { const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(b); w.close(); return new Uint8Array(await new Response(ds.readable).arrayBuffer()); }
const pcInstKey = () => 'tuner-libinst-' + (profile || '');
const pcMsg = (t, cls) => { for (const id of ['pcMsg', 'pcMsg2']) { const e = $(id); if (e) { e.textContent = t; e.className = 'hint2 ' + (cls || ''); } } };   // one line on the Add pieces screen, one in the chooser

// ----- views: the chooser pop-up (home = the list, piece = one piece's own page) on Piece practice, and the Add pieces screen -----
const pcPop = on => { $('pcPop').classList.toggle('hide', !on); document.body.style.overflow = on ? 'hidden' : ''; };
function pcView(v) {
  if (v === 'add') { pcPop(false); if (tab !== 'pieces') showTab('pieces'); scrollTo(0, 0); return; }
  if (tab !== 'piece') showTab('piece');
  pcPop(true);
  $('pcHome').classList.toggle('hide', v !== 'home'); $('pcPiece').classList.toggle('hide', v !== 'piece');
  if (v === 'home') pcRenderHome();
}
$('pcPopX').onclick = () => pcPop(false);
$('pcPop').addEventListener('click', e => { if (e.target === $('pcPop')) pcPop(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('pcPop').classList.contains('hide')) pcPop(false); });

// ----- the library -----
// Favourites and tags of every piece (the built-in and generated ones have no stored record, so this is kept apart, by piece id): { id: { f: 1 | 0, t: ['tag', ...] } }.
// The tag names themselves are a list the player keeps in Settings > Piece tags. Only this small list is saved; a piece that was favourited before (p.favourite) stays a favourite until it is changed here.
const PCM_KEY = 'tuner-piece-meta-v1', PCT_KEY = 'tuner-piece-tags-v1', pcLs = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
let PCMETA = pcLs(PCM_KEY, {}), PCTAGS = pcLs(PCT_KEY, []).filter(t => typeof t === 'string');
const pcSaveMeta = () => { try { localStorage.setItem(PCM_KEY, JSON.stringify(PCMETA)); localStorage.setItem(PCT_KEY, JSON.stringify(PCTAGS)); } catch {} };
const pcFav = p => PCMETA[p.id] && PCMETA[p.id].f != null ? !!PCMETA[p.id].f : !!p.favourite;
const pcTagsOf = p => ((PCMETA[p.id] && PCMETA[p.id].t) || []).filter(t => PCTAGS.includes(t));
const pcDeco = p => Object.assign({}, p, { favourite: pcFav(p), tags: pcTagsOf(p) });
function pcToggleFav(p) { const m = PCMETA[p.id] = PCMETA[p.id] || {}; m.f = pcFav(p) ? 0 : 1; pcSaveMeta(); }
function pcToggleTag(id, tag) { const m = PCMETA[id] = PCMETA[id] || {}, t = new Set(m.t || []); t.has(tag) ? t.delete(tag) : t.add(tag); m.t = [...t]; pcSaveMeta(); }
const pcAllFor = inst => PC.lib.filter(p => p.instrument === inst).concat(generatorPieces(inst)).map(pcDeco);
const pcFind = id => PC.lib.find(p => p.id === id) || [].concat(...LIB_INSTRUMENTS.map(generatorPieces)).find(p => p.id === id) || null;
async function pcLoad() {
  try {
    try { const old = JSON.parse(localStorage.getItem('tuner-pieces-v1')); if (Array.isArray(old) && old.length) { await LIBDB.put(old.map(p => Object.assign({ categoryPath: ['My imports'], builtin: false, favourite: false, verified: true }, p))); } localStorage.removeItem('tuner-pieces-v1'); } catch {}   // pieces saved by the first Add-a-piece version
    PC.lib = await LIBDB.all(); PC.packs = await LIBDB.packs();
  } catch (e) { PC.lib = []; PC.packs = []; pcMsg('The library could not be opened on this device: ' + (e.message || e), 'bad-t'); }
  pcRenderHome();
}
function pcSetInst(k, fromUi) {
  if (!LIB_INSTRUMENTS.includes(k)) k = 'violin';
  PC.inst = k; PC.path = []; try { localStorage.setItem(pcInstKey(), k); } catch {}
  if (fromUi && prof.k !== k) applyProfile(k);                  // the Tuner, Scale drills, pitch range and Recorder follow the instrument
  pcRenderHome();
}
// Filters: Built-in, Scales (the "Scales and arpeggios" folder), Pieces (everything else), Favourites, and one chip per tag the player made in Settings.
const PC_FILTERS = [['favourite', '♥ Favourites']];
function pcRenderFilters() {
  $('pcFilters').innerHTML = PC_FILTERS.map(([k, n]) => `<button type="button" class="chip${PC.f[k] ? ' on' : ''}" data-f="${k}" aria-pressed="${!!PC.f[k]}">${n}</button>`).join('')
    + PCTAGS.map(t => `<button type="button" class="chip tag${PC.f.tag === t ? ' on' : ''}" data-t="${pcEsc(t)}" aria-pressed="${PC.f.tag === t}">#${pcEsc(t)}</button>`).join('');
}
// The chooser's list is one flat, sorted list that is searched and filtered (no folders to open): the instrument chips (none chosen = all), the kind of file, favourites and tags, then the search.
// The scales and arpeggios are not stored anywhere: the app makes them (js/core/library.js), so they are only listed under the Scales kind.
const PC_PAGE = 60, pcByTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
function pcPool() {
  const insts = PC.flt ? [PC.flt] : LIB_INSTRUMENTS;
  const all = PC.type === 'scale' ? [].concat(...insts.map(generatorPieces)) : PC.lib.filter(p => insts.includes(p.instrument));
  return all.map(pcDeco).filter(x => !PC.type || pcTypeOf(x) === PC.type);
}
function pcRenderHome() {
  for (const x of $('pcLibInst').children) { const on = (x.dataset.i || '') === PC.flt; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  for (const x of $('pcSrc').children) { const on = x.dataset.s === PC.src; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  for (const x of $('pcTypes').children) { const on = (x.dataset.k || '') === PC.type; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
  if (PC.f.tag && !PCTAGS.includes(PC.f.tag)) PC.f.tag = '';
  const drive = PC.src === 'drive' || PC.src === 'fav';
  $('pcFilters').hidden = drive;
  if (drive) {
    if (typeof driveConnected === 'function' && driveConnected()) { driveRenderRows(); return; }   // the pieces kept in Google Drive (drive.js)
    $('pcFilters').innerHTML = ''; $('pcCount').textContent = '';
    $('pcList').innerHTML = '<div class="home-card"><b>Google Drive is not connected</b><p class="mut">Sign in once under Settings > Google Drive and your pieces appear here, on every device.</p><button type="button" data-gdrive>Open Settings</button></div>'; return;
  }
  pcRenderFilters();
  const found = searchPieces(pcPool(), PC.q, PC.f).sort(pcByTitle), shown = found.slice(0, PC.shown);
  $('pcCount').textContent = found.length ? `${found.length} piece${found.length === 1 ? '' : 's'}` : '';
  let html = shown.map(pcRow).join('');
  if (found.length > shown.length) html += `<button type="button" class="sec pc-more" data-more>Show more (${found.length - shown.length} more)</button>`;
  if (!html) html = PC.q.trim() || PC.f.favourite || PC.f.tag || PC.type || PC.flt ? '<p class="mut">Nothing matches.</p>' : '<div class="home-card"><b>Nothing saved here yet</b><p class="mut">Pieces you add on the Add pieces screen to this device are listed here.</p></div>';
  $('pcList').innerHTML = html;
}
// A row: title and where it is filed; the favourite heart, the tag button and Practise. (No Listen on built-in and MusicXML pieces: Piece practice has Hear piece, the Scale drills Hear scale.)
const pcTypeOf = p => p.generator ? 'scale' : p.source === 'midi' ? 'midi' : 'score';
const PC_TYPE_NAME = { score: 'Score', midi: 'MIDI', scale: 'Scale' };
const pcRow = p => {
  const listen = p.builtin || (typeof plUsable === 'function' && plUsable(p)) ? '' : `<button type="button" data-listen="${pcEsc(p.id)}">Listen</button>`, tags = (p.tags || []).map(t => ` · #${pcEsc(t)}`).join('');
  const menu = PC.tagOpen === p.id ? `<div class="pc-tagmenu">${PCTAGS.length ? PCTAGS.map(t => `<label class="check"><input type="checkbox" data-tg="${pcEsc(p.id)}" data-tag="${pcEsc(t)}"${(p.tags || []).includes(t) ? ' checked' : ''}> <span>#${pcEsc(t)}</span></label>`).join('') : '<span class="mut">No tags yet.</span>'} <button type="button" class="lnk" data-settags>${PCTAGS.length ? 'Manage tags' : 'Add tags in Settings'}</button></div>` : '';
  return `<div class="pc-item"><div><b>${pcEsc(p.title)}</b><small><span class="pc-typ">${PC_TYPE_NAME[pcTypeOf(p)]}</span>${pcEsc((p.categoryPath || []).join(' › '))}${tags}</small></div><div class="pc-acts">${listen}`
    + `<button type="button" class="pc-ic${p.favourite ? ' on' : ''}" data-fav="${pcEsc(p.id)}" aria-pressed="${!!p.favourite}" aria-label="${p.favourite ? 'Remove from favourites' : 'Add to favourites'}" title="Favourite">${p.favourite ? '♥' : '♡'}</button>`
    + `<button type="button" class="pc-ic${(p.tags || []).length || PC.tagOpen === p.id ? ' on' : ''}" data-tag="${pcEsc(p.id)}" aria-expanded="${PC.tagOpen === p.id}" aria-label="Tags" title="Tags">🏷</button>`
    + `<button type="button" class="sec" data-practise="${pcEsc(p.id)}">${pcTypeOf(p) === 'midi' ? 'Play along' : 'Practise'}</button></div>${menu}</div>`;
};
// A generated scale or arpeggio is practised in the Scale drills (which score it and play it), set to that instrument, root, type and span. Returns false for any other piece.
function pcPractiseScale(id) {
  const p = pcFind(id); if (!p || !p.generator) return false;
  const g = p.generator, root = GEN_ROOTS.indexOf(g.root) >= 0 ? GEN_ROOTS.indexOf(g.root) : +g.root;
  showTab('scale');
  const set = (el, v) => { $(el).value = v; $(el).dispatchEvent(new Event('change', { bubbles: true })); };
  set('scInst', practiceInstrument(p.instrument)); set('scRoot', root); set('scType', g.type); set('scSpan', Math.min(MAX_SPAN, g.octaves));
  return true;
}
$('pcList').addEventListener('click', e => {
  const fv = e.target.closest('[data-fav]'); if (fv) { const p = pcFind(fv.dataset.fav); if (p) { pcToggleFav(p); pcRenderHome(); } return; }
  const tg = e.target.closest('button[data-tag]'); if (tg) { PC.tagOpen = PC.tagOpen === tg.dataset.tag ? null : tg.dataset.tag; pcRenderHome(); return; }
  if (e.target.closest('[data-more]')) { PC.shown += PC_PAGE; pcRenderHome(); return; }
  if (e.target.closest('[data-gdrive]')) { pcPop(false); showTab('settings'); if (typeof setLay !== 'undefined' && setLay !== 'classic') { setCur = 'drive'; renderSet(); } scrollTo(0, 0); return; }
  if (e.target.closest('[data-settags]')) { pcPop(false); showTab('settings'); if (typeof setLay !== 'undefined' && setLay !== 'classic') { setCur = 'piecetags'; renderSet(); } scrollTo(0, 0); return; }
  const f = e.target.closest('[data-folder]'); if (f) { PC.path.push(f.dataset.folder); pcRenderHome(); return; }
  const l = e.target.closest('[data-listen]'), pr = e.target.closest('[data-practise]');
  if (l) pvOpen(l.dataset.listen, true); else if (pr) { if (pcPractiseScale(pr.dataset.practise)) return; if (typeof ppOpenLibPiece === 'function' && ppOpenLibPiece(pr.dataset.practise)) return; pvOpen(pr.dataset.practise, false); }   // a MusicXML piece is practised with scoring in Piece practice
});
$('pcList').addEventListener('change', e => { const c = e.target.closest('input[data-tg]'); if (c) { pcToggleTag(c.dataset.tg, c.dataset.tag); pcRenderHome(); } });
$('pcLibInst').addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) { PC.flt = b.dataset.i || ''; PC.shown = PC_PAGE; pcRenderHome(); } });
$('pcFilters').addEventListener('click', e => {
  const t = e.target.closest('button[data-t]'); if (t) { PC.f.tag = PC.f.tag === t.dataset.t ? '' : t.dataset.t; PC.shown = PC_PAGE; pcRenderHome(); return; }
  const b = e.target.closest('button[data-f]'); if (!b) return; const k = b.dataset.f; PC.f[k] = !PC.f[k];
  if (k === 'scales' && PC.f.scales) PC.f.pieces = false; if (k === 'pieces' && PC.f.pieces) PC.f.scales = false;   // a piece is a scale or it is not
  PC.shown = PC_PAGE; pcRenderHome();
});
$('pcSearch').addEventListener('input', () => { PC.q = $('pcSearch').value; PC.shown = PC_PAGE; pcRenderHome(); });
$('pcTypes').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (!b || b.disabled) return; PC.type = b.dataset.k; PC.shown = PC_PAGE; pcRenderHome(); });
$('pcSrc').addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; if (b.dataset.s === 'device') { pcPop(false); $('ppFile').click(); return; } PC.src = b.dataset.s === 'fav' ? 'fav' : 'drive'; PC.shown = PC_PAGE; pcRenderHome(); });   // This device = the file picker, one tap; the pieces themselves live in Google Drive
// ----- Add pieces: one drop zone; what can be done with the input depends on its type -----
async function pcAddFiles(files) {
  pcMsg('');
  for (const f of files) {
    let head = null; try { head = new Uint8Array(await f.slice(0, 8).arrayBuffer()); } catch {}
    const det = detectInput({ name: f.name, type: f.type }, head), item = { name: f.name, file: f, det, piece: null, error: '' };
    if (det.exact) {
      try {
        if (det.kind === 'midi') item.piece = pieceFromMidi(new Uint8Array(await f.arrayBuffer()), { name: f.name, instrument: PC.inst });
        else item.piece = pieceFromMusicXml(det.kind === 'mxl' ? await mxlToXml(new Uint8Array(await f.arrayBuffer()), pcInflate) : await f.text(), { name: f.name, instrument: PC.inst });
        if (item.piece) item.piece.title = tidyTitle(item.piece.title && !/^(midi|musicxml) piece$/i.test(item.piece.title) ? item.piece.title : f.name);   // no prefixes, suffixes or site junk
      } catch (err) { item.error = err.message || String(err); }
    }
    PC.adding.push(item);
  }
  pcRenderQueue();
}
function pcAddLink(url) {
  url = url.trim(); if (!url) return;
  PC.adding.push({ name: url, link: url, det: detectInput({ link: url }), piece: null, error: '' }); $('pcLink').value = ''; pcRenderQueue();
}
const pcCap = s => s.charAt(0).toUpperCase() + s.slice(1);
function pcRenderQueue() {
  const drive = typeof driveConnected === 'function' && driveConnected();
  $('pcQueue').innerHTML = PC.adding.map((q, i) => {
    const rm = `<button type="button" class="sec" data-rm="${i}">Remove</button>`, head = `<b>${pcEsc(q.name)}</b><p class="hint2">Detected: ${pcEsc(q.det.label)}</p>`;
    if (q.error) return `<div class="pc-card pc-bad" role="alert">${head}<p>Could not read this file: ${pcEsc(q.error)}</p>${rm}</div>`;
    if (q.det.unsupported || q.det.kind === 'pdf' || q.det.kind === 'video') return `<div class="pc-card">${head}<p class="mut">${pcEsc(pcCap(q.det.unsupported ? q.det.note : 'not read yet; use MusicXML, MIDI, audio or a YouTube link'))}.</p>${rm}</div>`;
    if (q.piece) {
      const xml = q.det.kind !== 'midi', bad = drive && typeof driveCheck === 'function' && driveCheck(q), inst = driveInst(q.name) || driveInst(q.piece.title) || PC.inst, warn = pieceWarnings(q.piece), ext = driveCleanName(q.name).ext;
      return `<div class="pc-card">${head}<p class="hint2">${pcEsc(pcInfo(q.piece))}</p><p class="hint2">Will be saved as <b>${pcEsc((DRV_INSTS[inst] || 'Other') + ' / ' + tidyTitle(q.piece.title) + '.' + ext)}</b>${[keyName(q.piece.key), q.piece.timeSig && q.piece.timeSig.join('/') + ' time', q.piece.bpm && Math.round(q.piece.bpm) + ' BPM'].filter(Boolean).map(x => ' · ' + pcEsc(x)).join('')}</p>${warn.length ? `<p class="hint2 bad-t">Check: ${pcEsc(warn.join(' and '))}.</p>` : ''}${bad ? `<p class="hint2 bad-t" role="alert">Cannot be saved to Google Drive: ${pcEsc(bad)}.</p>` : ''}
        <div class="row"><button type="button" data-act="hear" data-i="${i}">Hear</button>${xml ? `<button type="button" data-act="practise" data-i="${i}">Practise now</button>` : ''}<button type="button" class="sec" data-act="drive" data-i="${i}"${drive && !bad ? '' : ' disabled'}>Save to Google Drive</button>${rm}</div>${drive ? '' : '<p class="hint2">Sign in under Settings > Google Drive to save pieces.</p>'}</div>`;
    }
    if (q.link) return pcYtCard(q, i, head, rm);
    return `<div class="pc-card">${head}<div class="row"><button type="button" data-act="lab" data-i="${i}">Open in Lab</button>${rm}</div><p class="hint2">The Lab turns ${q.link ? 'the video' : 'the recording'} into notes.${q.det.needs === 'helper' ? ' It needs the helper running on your computer.' : ''}</p></div>`;
  }).join('');
}
// ----- a YouTube link: fetch the audio only (the helper on this computer does it; no video is kept) -----
function pcYtCard(q, i, head, rm) {
  const y = q.yt || (q.yt = { start: 0, len: 60, busy: false, msg: '', bad: false, res: null }), lab = `<button type="button" class="sec" data-act="lab" data-i="${i}">Open in Lab</button>`;
  if (y.res) return pcYtMelodyCard(q, i, head, rm, lab);
  return `<div class="pc-card">${head}<div class="row"><label>Start (s) <input type="number" min="0" max="1200" value="${y.start}" data-yt="start" data-i="${i}" style="width:5em"></label><label>Length (s) <input type="number" min="5" max="300" value="${y.len}" data-yt="len" data-i="${i}" style="width:5em"></label>
    <button type="button" data-act="ytget" data-i="${i}"${y.busy ? ' disabled' : ''}>${y.busy ? 'Working…' : 'Get audio only'}</button>${lab}${rm}</div>
    <p class="hint2${y.bad ? ' bad-t' : ''}"${y.bad ? ' role="alert"' : ''}>${pcEsc(y.msg || 'Takes the sound only, never the video. Needs the helper running on this computer.')}</p></div>`;
}
// ----- from the audio to a written line, checked here before anything is added -----
function pcYtRoll(r) {                                                 // a small picture of the notes found: time across, pitch up
  const ns = r.notes; if (!ns.length) return ''; const W = 640, H = 120, end = Math.max(...ns.map(n => n.startBeats + n.durBeats)), lo = Math.min(...ns.map(n => n.midi)) - 1, hi = Math.max(...ns.map(n => n.midi)) + 1, per = r.timeSig[0] * 4 / r.timeSig[1];
  let g = ''; for (let b = 0; b <= end; b += per) g += `<line x1="${(b / end * W).toFixed(1)}" x2="${(b / end * W).toFixed(1)}" y1="0" y2="${H}" stroke="currentColor" opacity=".18"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="The notes found, time across and pitch up" style="background:rgba(127,127,127,.08);border-radius:6px">${g}${ns.map(n => `<rect x="${(n.startBeats / end * W).toFixed(1)}" y="${(H - (n.midi - lo) / (hi - lo) * (H - 6) - 6).toFixed(1)}" width="${Math.max(2, n.durBeats / end * W - 1).toFixed(1)}" height="5" rx="2" fill="#34d399"/>`).join('')}</svg>`;
}
function pcYtMelodyCard(q, i, head, rm, lab) {
  const y = q.yt, m = y.mel, busy = y.busy ? ' disabled' : '';
  const audio = `<p class="hint2">Audio ready: <b>${pcEsc(y.res.title || q.name)}</b> · ${Math.round(y.res.len || y.len)} s from ${Math.round(y.res.start || 0)} s</p><audio controls preload="none" src="${pcEsc(labBase() + '/api/item/' + y.res.id + '/audio')}"></audio>`;
  if (!m) return `<div class="pc-card">${head}${audio}<div class="row"><label class="lab-check"><input type="checkbox" data-yt="band" data-i="${i}"${y.band === false ? '' : ' checked'}> Other instruments play too (separate them first; slower)</label><label>Skip the first (s) <input type="number" min="0" max="300" value="${y.skip || 0}" data-yt="skip" data-i="${i}" style="width:5em"></label></div>
    <div class="row"><button type="button" data-act="ytmel" data-i="${i}"${busy}>${y.busy ? 'Working…' : 'Find the melody'}</button><button type="button" class="sec" data-act="ytagain" data-i="${i}"${busy}>Choose another part</button>${lab}${rm}</div>
    <p class="hint2${y.bad ? ' bad-t' : ''}"${y.bad ? ' role="alert"' : ''}>${pcEsc(y.msg || 'Listens to the sound and writes down the tune. Nothing is saved until you press Add to pieces.')}</p></div>`;
  const r = m.score, bars = r.notes.length ? Math.max(...r.notes.map(n => n.bar)) : 0;
  return `<div class="pc-card">${head}${audio}<p><b>Check before adding:</b> ${r.notes.length} notes · ${bars} bars · ${Math.round(r.bpm)} BPM</p>${pcYtRoll(r)}
    ${r.warnings.map(w => `<p class="hint2 bad-t">${pcEsc(w)}</p>`).join('')}
    <div class="row"><label>Skip the first (s) <input type="number" min="0" max="300" value="${y.skip || 0}" data-yt="skip" data-i="${i}" style="width:5em"></label><label>BPM <input type="number" min="30" max="240" value="${Math.round(r.bpm)}" data-yt="bpm" data-i="${i}" style="width:5em"></label>
      <button type="button" class="sec" data-act="ytbpm" data-f="0.5" data-i="${i}">÷ 2</button><button type="button" class="sec" data-act="ytbpm" data-f="2" data-i="${i}">× 2</button><button type="button" class="sec" data-act="ytbpm" data-f="1" data-i="${i}">Apply</button></div>
    <div class="row"><button type="button" data-act="ythear" data-i="${i}">Hear it</button><button type="button" data-act="ytview" data-i="${i}">Staff, roll and tab</button><button type="button" data-act="ytadd" data-i="${i}">Add to pieces</button><button type="button" class="sec" data-act="ytagain" data-i="${i}">Choose another part</button>${rm}</div>
    <p class="hint2${y.bad ? ' bad-t' : ''}">${pcEsc(y.msg || 'Compare with the audio above. Wrong tempo? Use ÷ 2 or × 2, or type the BPM. Notes before the tune starts? Raise Skip.')}</p></div>`;
}
async function pcYtMelody(q) {                                         // the helper separates (optional) and listens; here: pick the tune and write it out
  const y = q.yt; y.busy = true; y.bad = false; y.msg = 'Listening…'; pcRenderQueue();
  try {
    const stem = y.band === false ? '' : 'other', body = { id: y.res.id, engine: 'basicpitch' }; if (stem) body.stem = stem;
    const { job } = await labFetchJson('/api/midi', body);
    await labWait(job, u => { y.msg = (u.log || []).slice(-1)[0] || 'Working…'; pcRenderQueue(); });
    const j = await labFetchJson('/api/item/' + y.res.id + '/basicpitch' + (stem ? '.' + stem : '') + '.json');
    y.heard = (j.notes || []).map(n => ({ ...n, amp: (n.vel || 80) / 127 }));
    y.msg = ''; pcYtScore(q);
  } catch (err) { y.bad = true; y.msg = err.message; }
  y.busy = false; pcRenderQueue();
}
function pcYtScore(q, bpm) {                                           // quick: runs again whenever the skip or the tempo changes
  const y = q.yt, from = Math.max(0, +y.skip || 0), line = melodyLine((y.heard || []).filter(n => n.start >= from), { lo: 55, hi: 100 });
  if (line.length < 4) { y.mel = null; y.bad = true; y.msg = 'No clear single melody was found in this part. Try another part, or switch the separating on or off.'; return; }
  y.bad = false; y.mel = { line, score: audioToScore(line, bpm ? { bpm } : {}) }; y.bpm = y.mel.score.bpm;
}
function pcYtXml(q) {
  const r = q.yt.mel.score, title = tidyTitle(q.yt.res.title || 'YouTube piece');
  return { title, xml: midiToMusicXml(writeMidi(r.midiNotes, { bpm: r.bpm, name: title }), { title }) };
}
async function pcYtGet(q) {
  const y = q.yt; y.busy = true; y.bad = false; y.msg = 'Checking the helper…'; pcRenderQueue();
  try {
    let st; try { st = await labFetchJson('/api/status?fresh=1'); } catch { throw new Error('The helper is not running. In a terminal in the project folder run: node tools/lab/server.js (first time: node tools/lab/setup.js), then try again.'); }
    if (!st.tools.ytdlp) throw new Error('yt-dlp is not set up. Run: node tools/lab/setup.js'); if (!st.tools.ffmpeg) throw new Error('ffmpeg is missing on this computer.');
    const start = Math.min(1200, Math.max(0, +y.start || 0)), len = Math.min(300, Math.max(5, +y.len || 60));
    const { job } = await labFetchJson('/api/fetch', { url: q.link, start, len });
    y.res = await labWait(job, u => { y.msg = (u.log || []).slice(-1)[0] || 'Working…'; pcRenderQueue(); });
    if (!y.res || !y.res.id) throw new Error('The helper did not return any audio.'); y.res.start = start; y.res.len = y.res.len || len; y.msg = '';
  } catch (err) { y.bad = true; y.msg = err.message; }
  y.busy = false; pcRenderQueue();
}
$('pcQueue').addEventListener('input', e => { const f = e.target.dataset && e.target.dataset.yt, q = f && PC.adding[+e.target.dataset.i]; if (q && q.yt) q.yt[f] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; });
$('pcQueue').addEventListener('click', async e => {
  const rm =e.target.closest('[data-rm]'); if (rm) { PC.adding.splice(+rm.dataset.rm, 1); pcRenderQueue(); return; }
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const q = PC.adding[+b.dataset.i]; if (!q) return;
  if (b.dataset.act === 'hear') { const p = q.piece; p.id = 'add:' + p.id.replace(/^add:/, ''); Object.assign(p, { categoryPath: ['Just added'], builtin: false, favourite: false, verified: true, pack: null }); PC.lib = PC.lib.filter(x => x.id !== p.id).concat(p); pvOpen(p.id, true); }   // plays the notes, nothing else is needed
  else if (b.dataset.act === 'practise') { const ok = await ppOpenBytes(new Uint8Array(await q.file.arrayBuffer()), q.name, 'file'); if (ok !== false) { showTab('piece'); PC.adding.splice(PC.adding.indexOf(q), 1); pcRenderQueue(); } }
  else if (b.dataset.act === 'drive') { b.disabled = true; try { const done = await driveUpload([q]); PC.adding = PC.adding.filter(x => !done.includes(x)); } finally { pcRenderQueue(); } }
  else if (b.dataset.act === 'ytget') { if (!q.yt.busy) pcYtGet(q); }
  else if (b.dataset.act === 'ytagain') { q.yt.res = null; q.yt.mel = null; q.yt.heard = null; q.yt.msg = ''; pcRenderQueue(); }
  else if (b.dataset.act === 'ytmel') { if (!q.yt.busy) pcYtMelody(q); }
  else if (b.dataset.act === 'ytbpm') { const y = q.yt, f = +b.dataset.f, cur = f === 1 ? +y.bpm : y.mel.score.bpm * f; y.msg = ''; pcYtScore(q, Math.max(30, Math.min(240, cur))); pcRenderQueue(); }
  else if (b.dataset.act === 'ythear') { try { const { title, xml } = pcYtXml(q), p = pieceFromMusicXml(xml, { name: title + '.musicxml', instrument: 'violin' }); p.title = title; p.id = 'add:yt-' + q.yt.res.id; Object.assign(p, { categoryPath: ['Just added'], builtin: false, favourite: false, verified: true, pack: null }); PC.lib = PC.lib.filter(x => x.id !== p.id).concat(p); pvOpen(p.id, true); } catch (err) { q.yt.bad = true; q.yt.msg = err.message; pcRenderQueue(); } }
  else if (b.dataset.act === 'ytview') { const { title, xml } = pcYtXml(q), ok = await ppOpenBytes(new TextEncoder().encode(xml), title + '.musicxml', 'file'); if (ok !== false) showTab('piece'); }
  else if (b.dataset.act === 'ytadd') { const { title, xml } = pcYtXml(q), f = new File([xml], title + '.musicxml', { type: 'application/vnd.recordare.musicxml+xml' }); PC.adding.splice(PC.adding.indexOf(q), 1); await pcAddFiles([f]); }
  else if (b.dataset.act === 'lab') { showTab('lab'); if (q.link) $('labYt').value = q.link; else if (typeof labFileChosen === 'function') labFileChosen(q.file); PC.adding.splice(PC.adding.indexOf(q), 1); pcRenderQueue(); }
});

// ----- the drop zone -----
const pcPick = () => $('pcFile').click();
$('pcUpload').onclick = e => { e.stopPropagation(); pcPick(); };
$('pcDrop').addEventListener('click', pcPick);
$('pcDrop').addEventListener('keydown', e => { if (e.target === $('pcDrop') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pcPick(); } });
$('pcFile').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) pcAddFiles(f); };
for (const ev of ['dragenter', 'dragover']) $('pcDrop').addEventListener(ev, e => { e.preventDefault(); $('pcDrop').classList.add('over'); });
for (const ev of ['dragleave', 'drop']) $('pcDrop').addEventListener(ev, e => { e.preventDefault(); $('pcDrop').classList.remove('over'); });
$('pcDrop').addEventListener('drop', e => { const f = [...(e.dataTransfer ? e.dataTransfer.files : [])]; if (f.length) pcAddFiles(f); });
$('pcLink').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pcAddLink($('pcLink').value); } });
$('pcLink').addEventListener('paste', () => setTimeout(() => pcAddLink($('pcLink').value), 0));

function pcPlayerChanged() { let k = null; try { k = localStorage.getItem(pcInstKey()); } catch {} if (LIB_INSTRUMENTS.includes(k) && k !== PC.inst) pcSetInst(k, true); }

// ----- start-up: the instrument the player used last (or the one in Settings), then the stored library -----
(() => { let k = null; try { k = localStorage.getItem(pcInstKey()); } catch {} PC.inst = LIB_INSTRUMENTS.includes(k) ? k : (LIB_INSTRUMENTS.includes(prof.k) ? prof.k : 'violin'); })();
pcLoad();

// ----- Settings > Piece tags: the names a piece can be tagged with -----
function pcRenderTagSettings() {
  $('ptList').innerHTML = PCTAGS.length ? PCTAGS.map(t => `<div class="pt-row"><span>#${pcEsc(t)}</span><button type="button" class="sec" data-rmtag="${pcEsc(t)}">Remove</button></div>`).join('') : '<p class="hint2">No tags yet. Add one below: for example "Exam", "Slow practice" or "Teacher".</p>';
  if (typeof renderSet === 'function') renderSet();
}
$('ptForm').addEventListener('submit', e => {
  e.preventDefault(); const name = $('ptName').value.trim().replace(/\s+/g, ' ').replace(/^#+/, '').slice(0, 24), m = $('ptMsg');
  if (!name || !/^[\p{L}\p{N} ._&+-]+$/u.test(name)) { m.textContent = 'Use letters, numbers and spaces, up to 24 characters.'; m.className = 'hint2 bad-t'; return; }
  if (PCTAGS.some(t => t.toLowerCase() === name.toLowerCase())) { m.textContent = 'That tag already exists.'; m.className = 'hint2 bad-t'; return; }
  if (PCTAGS.length >= 30) { m.textContent = 'You can keep up to 30 tags.'; m.className = 'hint2 bad-t'; return; }
  PCTAGS.push(name); pcSaveMeta(); $('ptName').value = ''; m.textContent = `Added #${name}. Tag a piece with the 🏷 button in Pieces.`; m.className = 'hint2 ok-t'; pcRenderTagSettings(); pcRenderHome();
});
$('ptList').addEventListener('click', e => {
  const b = e.target.closest('[data-rmtag]'); if (!b) return; const t = b.dataset.rmtag;
  PCTAGS = PCTAGS.filter(x => x !== t); for (const id in PCMETA) if (PCMETA[id].t) PCMETA[id].t = PCMETA[id].t.filter(x => x !== t); if (PC.f.tag === t) PC.f.tag = '';
  pcSaveMeta(); pcRenderTagSettings(); pcRenderHome();
});
pcRenderTagSettings();
