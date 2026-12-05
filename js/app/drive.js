// Google Drive (optional): pieces stored in the user's Drive, and practice history kept per player in Drive so it follows them to any device.
// Without Drive (not set up, not connected, offline) nothing changes: pieces and history stay in this browser exactly as before.
// Part of the app. Scripts in js/app load in the order listed in index.html and share one scope. Loaded after pieces.js; the hooks in scale-history.js
// (runsAdd) and piece-engine.js (peSaveRun) call driveRunSaved() inside functions, so the load order is fine.
//
// Layout in the user's Drive:   Tuner & Scale Trainer /  Pieces /  (files added with the Add to Drive button)
//                                                         Players / <player name> / history.json   ({scale: [...runs], piece: [...runs]})
// Sign-in uses Google Identity Services (token flow, no server). It needs an OAuth "Web application" client ID, which the owner makes once in Google Cloud
// Console (Authorised JavaScript origin = the site address) and pastes into Settings > Google Drive. Scope: drive.file only, so the app can see just the folders and files it created itself.
// Pieces are added with the Add to Drive button (files dropped into the folder by hand in Drive are not visible to this scope).

const DRV = { id: '', tok: '', exp: 0, root: '', pieces: '', files: [], busy: false, status: '', syncT: 0, gis: null };
// The app's own Google client ID (the owner makes it once; see TODO.md). When it is filled in, players only tap "Sign in with Google".
const DRV_CLIENT_ID = '802633835893-fr1ctdqk35e85lg8pf2g80uaaqq1c9af.apps.googleusercontent.com';
const DRV_KEY = 'tuner-drive-v1', DRV_ROOT = 'Tuner & Scale Trainer', DRV_API = 'https://www.googleapis.com/drive/v3', DRV_UP = 'https://www.googleapis.com/upload/drive/v3';
const DRV_SCOPE = 'https://www.googleapis.com/auth/drive.file';   // only the files and folders this app made: nothing else in the Drive can be seen
const DRV_EXT = /\.(mid|midi|mxl|musicxml|xml)$/i;
try { const s = JSON.parse(localStorage.getItem(DRV_KEY) || '{}'); DRV.id = s.id || ''; if (s.scope !== DRV_SCOPE) { DRV.on = false; s.on = false; s.exp = 0; } if (s.exp > Date.now()) { DRV.tok = s.tok || ''; DRV.exp = s.exp; } DRV.on = DRV.on === false ? false : !!s.on; } catch {}
if (DRV_CLIENT_ID) DRV.id = DRV_CLIENT_ID;
const driveSave = () => { try { localStorage.setItem(DRV_KEY, JSON.stringify({ id: DRV.id, tok: DRV.tok, exp: DRV.exp, on: !!DRV.on, scope: DRV_SCOPE })); } catch {} };
const driveConnected = () => !!(DRV.id && DRV.on);
const driveStatus = t => { DRV.status = t; const e = $('drvStatus'); if (e) e.textContent = t; };

// ---- sign-in
function driveLoadGis() {
  return DRV.gis || (DRV.gis = new Promise((res, rej) => {
    if (window.google && google.accounts && google.accounts.oauth2) return res();
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { DRV.gis = null; rej(new Error('Google sign-in could not load. Check the internet connection.')); }; document.head.appendChild(s);
  }));
}
// interactive: true shows Google's sign-in window (needs a tap); false tries to renew quietly.
async function driveToken(interactive) {
  if (DRV.tok && DRV.exp - 60000 > Date.now()) return DRV.tok;
  if (!DRV.id) throw new Error('Add your Google client ID in Settings > Google Drive first.');
  await driveLoadGis();
  return new Promise((res, rej) => {
    const c = google.accounts.oauth2.initTokenClient({
      client_id: DRV.id, scope: DRV_SCOPE,
      callback: r => { if (r.error || !r.access_token) return rej(new Error(r.error_description || r.error || 'Sign-in was not completed.')); DRV.tok = r.access_token; DRV.exp = Date.now() + (+r.expires_in || 3600) * 1000; DRV.on = true; driveSave(); res(DRV.tok); },
      error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'The sign-in window was closed.' : 'Sign-in was not completed.')),
    });
    c.requestAccessToken({ prompt: interactive ? 'select_account' : '' });
  });
}
async function driveFetch(url, opt, retry) {
  const tok = await driveToken(false);
  const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + tok }, opt && opt.headers) }));
  if (r.status === 401 && !retry) { DRV.tok = ''; DRV.exp = 0; return driveFetch(url, opt, true); }
  if (!r.ok) throw new Error('Google Drive said ' + r.status + '.');
  return r;
}
const driveQ = q => DRV_API + '/files?fields=files(id,name,mimeType,modifiedTime,appProperties)&pageSize=200&orderBy=name&q=' + encodeURIComponent(q);
const driveEsc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

// ---- folders
async function driveFolder(name, parent) {
  const q = `mimeType='application/vnd.google-apps.folder' and name='${driveEsc(name)}' and trashed=false` + (parent ? ` and '${parent}' in parents` : " and 'root' in parents");
  const got = (await (await driveFetch(driveQ(q))).json()).files;
  if (got && got[0]) return got[0].id;
  const r = await driveFetch(DRV_API + '/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: parent ? [parent] : [] }) });
  return (await r.json()).id;
}
async function driveEnsure() {
  if (!DRV.root) DRV.root = await driveFolder(DRV_ROOT);
  if (!DRV.pieces) DRV.pieces = await driveFolder('Pieces', DRV.root);
}

// ---- pieces
// Files are filed by the app as Pieces/<Instrument>/<Title>.<ext>. A song's title is its file name (or the part before " - "). A .mid and a .mxl/.musicxml/.xml with the same name in the same
// folder are one version: the score is practised, the MIDI is listened to. A MIDI with no score is "listen only".
const DRV_SCORE = /\.(mxl|musicxml|xml)$/i, DRV_MIDI = /\.midi?$/i, DRV_FOLDER = 'application/vnd.google-apps.folder';
async function driveKids(folder) { return (await (await driveFetch(driveQ(`'${folder}' in parents and trashed=false`))).json()).files; }
async function driveList() {
  await driveEnsure();
  const top = await driveKids(DRV.pieces), raw = top.filter(f => f.mimeType !== DRV_FOLDER).map(f => Object.assign(f, { dir: '' }));
  for (const d of top.filter(f => f.mimeType === DRV_FOLDER).slice(0, 40)) raw.push(...(await driveKids(d.id)).filter(f => f.mimeType !== DRV_FOLDER).map(f => Object.assign(f, { dir: d.name })));
  const songs = new Map();
  for (const f of raw.filter(f => DRV_EXT.test(f.name))) {
    const base = f.name.replace(DRV_EXT, '').trim(), cut = base.lastIndexOf(' - ');
    const song = cut > 0 ? base.slice(0, cut).trim() : base, suf = cut > 0 ? base.slice(cut + 3).trim() : '', ver = [f.dir, suf].filter(Boolean).join(' · '), key = f.dir + '|' + base.toLowerCase();
    const S = songs.get(song.toLowerCase()) || { song, vers: new Map() }; songs.set(song.toLowerCase(), S);
    const V = S.vers.get(key) || { name: ver || 'Score', label: suf, inst: Object.keys(DRV_INSTS).find(k => DRV_INSTS[k] === f.dir) || '', xml: null, mid: null, by: (f.appProperties && f.appProperties.owner) || '' }; S.vers.set(key, V);
    if (DRV_MIDI.test(f.name)) V.mid = f; else V.xml = f;
  }
  DRV.songs = [...songs.values()].sort((x, y) => x.song.localeCompare(y.song)).map(S => ({ song: S.song, vers: [...S.vers.values()].sort((x, y) => x.name.localeCompare(y.name)) }));
  DRV.files = raw.filter(f => DRV_EXT.test(f.name)); DRV.multi = new Set(DRV.songs.flatMap(S => S.vers.map(V => V.by)).filter(Boolean)).size > 1; driveRenderSel(); return DRV.files;
}
const driveInst = n => (/violin|fiddle/i.test(n) ? 'violin' : /guitar/i.test(n) ? 'guitar' : /ukulele|uke/i.test(n) ? 'ukulele' : /piano|keys/i.test(n) ? 'piano' : '');
// The Practise screen's "Google Drive" source: the same kind of rows as the library, for the instrument chosen above.
function driveRenderSel() {
  if (!DRV.songs) DRV.songs = [];
  pcRenderHome();
}
// Favourites: the Drive files the player hearted (by file id), kept on this device.
const DRV_FAV = new Set((() => { try { return JSON.parse(localStorage.getItem('tuner-drive-fav-v1')) || []; } catch { return []; } })());
const driveFavSave = () => { try { localStorage.setItem('tuner-drive-fav-v1', JSON.stringify([...DRV_FAV])); } catch {} };
function driveRenderRows() {
  $('pcFilters').innerHTML = '';
  const q = PC.q.trim().toLowerCase(), rows = [];
  DRV.songs.forEach((S, i) => S.vers.forEach((V, j) => {
    if ((V.inst && PC.flt && V.inst !== PC.flt) || (q && !S.song.toLowerCase().includes(q)) || (PC.type && PC.type !== (V.xml ? 'score' : 'midi'))) return;
    const small = [V.label, V.by ? 'added by ' + V.by : '', V.xml ? '' : 'listen only'].filter(Boolean).join(' · ') || 'Google Drive';
    const fid = (V.xml || V.mid).id, fav = DRV_FAV.has(fid); if (PC.src === 'fav' && !fav) return;
    rows.push(`<div class="pc-item"><div><b>${pcEsc(S.song)}</b><small><span class="pc-typ">${V.xml ? 'Score' : 'MIDI'}</span>${pcEsc(small)}</small></div><div class="pc-acts"><button type="button" class="pc-ic${fav ? ' on' : ''}" data-dfav="${pcEsc(fid)}" aria-pressed="${fav}" aria-label="${fav ? 'Remove from favourites' : 'Add to favourites'}" title="Favourite">${fav ? '♥' : '♡'}</button>${V.xml ? '' : `<button type="button" class="sec" data-dl="${i}|${j}">▶ Hear</button>`}<button type="button" class="sec" data-dp="${i}|${j}">Practise</button></div></div>`);
  }));
  $('pcCount').textContent = rows.length ? `${rows.length} piece${rows.length === 1 ? '' : 's'}` : '';
  const more = rows.length - PC.shown;
  $('pcList').innerHTML = rows.length ? rows.slice(0, PC.shown).join('') + (more > 0 ? `<button type="button" class="sec pc-more" data-more>Show more (${more} more)</button>` : '') : '<div class="home-card"><b>' + (PC.src === 'fav' && !PC.flt && !PC.type && !q ? 'No favourites yet</b><p class="mut">Tap the heart on a piece to keep it here.</p></div>' : 'Nothing in your Google Drive' + (PC.flt || PC.type || q ? ' for this choice' : ' yet') + '</b><p class="mut">Add pieces on the Add pieces screen and save them to Google Drive.</p></div>');
}
$('pcList').addEventListener('click', e => {
  const hb = e.target.closest('[data-dfav]'); if (hb) { const id = hb.dataset.dfav; DRV_FAV.has(id) ? DRV_FAV.delete(id) : DRV_FAV.add(id); driveFavSave(); driveRenderRows(); return; }
  const l = e.target.closest('[data-dl]'), p = e.target.closest('[data-dp]'), x = l || p; if (!x) return;
  const [i, j] = (l ? l.dataset.dl : p.dataset.dp).split('|'), S = DRV.songs[+i], V = S && S.vers[+j]; if (!V) return;
  DRV.cur = { S, V }; driveGo(!!l);
});
async function driveBytes(f) { return new Uint8Array(await (await driveFetch(DRV_API + '/files/' + f.id + '?alt=media')).arrayBuffer()); }
// listen: the MIDI when there is one, otherwise the notes of the score. practise: the score, with scoring.
async function driveGo(listen) {
  const c = DRV.cur; if (!c) return; const V = c.V, f = listen ? (V.mid || V.xml) : (V.xml || V.mid);   // a MIDI-only piece is practised too: it is written out as MusicXML on the way in if (!f) return;
  try { await driveToken(true); } catch (e) { pcMsg(e.message || String(e), 'bad-t'); return; }
  pcMsg('Opening “' + f.name + '” from Google Drive…');
  try {
    const bytes = await driveBytes(f), inst = driveInst(V.name) || driveInst(c.S.song) || PC.inst;
    if (!listen) { pcMsg(''); const ok = await ppOpenBytes(bytes, f.name, 'file'); showTab('piece'); if (!ok) ppShowLib(true); else pcPop(false); return; }
    const opt = { name: f.name, instrument: inst }, p = DRV_MIDI.test(f.name) ? pieceFromMidi(bytes, opt) : pieceFromMusicXml(/\.mxl$/i.test(f.name) ? await mxlToXml(bytes, pcInflate) : new TextDecoder().decode(bytes), opt);
    Object.assign(p, { id: 'drive:' + f.id, title: cleanTitle(c.S.song + (V.name !== 'Score' ? ' — ' + V.name : ''), 'Untitled'), categoryPath: ['Google Drive'], instrument: inst, builtin: false, favourite: false, verified: true, pack: null });
    PC.lib = PC.lib.filter(x => x.id !== p.id).concat(p); pcMsg(''); pvOpen(p.id, true);   // the piece's own page opens inside the chooser
  } catch (e) { pcMsg('Could not open it from Google Drive: ' + (e.message || e), 'bad-t'); }
}

// ---- history: one history.json per player, merged both ways (a run is identified by its time)
async function driveHistFileFor(player) {
  await driveEnsure();
  const players = await driveFolder('Players', DRV.root), who = await driveFolder(player || 'Player', players);
  const got = (await (await driveFetch(driveQ(`name='history.json' and '${who}' in parents and trashed=false`))).json()).files;
  return { who, id: got && got[0] ? got[0].id : '' };
}
const driveHistFile = () => driveHistFileFor((typeof profile !== 'undefined' && profile) || 'Player');
async function driveWriteHist(f, obj) {
  const meta = JSON.stringify(f.id ? {} : { name: 'history.json', parents: [f.who], mimeType: 'application/json' }), bd = 'tnr' + Date.now();
  await driveFetch(`${DRV_UP}/files${f.id ? '/' + f.id : ''}?uploadType=multipart&fields=id`, { method: f.id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: `--${bd}\r\nContent-Type: application/json\r\n\r\n${meta}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(obj)}\r\n--${bd}--` });
}
const driveMerge = (a, b) => { const m = new Map(); for (const r of (a || []).concat(b || [])) if (r && Number.isFinite(+r.t) && !m.has(r.t + '|' + (r.sid || r.type || ''))) m.set(r.t + '|' + (r.sid || r.type || ''), r); return [...m.values()].sort((x, y) => x.t - y.t); };
async function driveSync() {
  if (!driveConnected() || DRV.busy || !navigator.onLine) return;
  DRV.busy = true; await (DRV.q || Promise.resolve());
  try {
    driveStatus('Syncing history…');
    const player = (typeof profile !== 'undefined' && profile) || '';
    const f = await driveHistFile(), remote = f.id ? await (await driveFetch(DRV_API + '/files/' + f.id + '?alt=media')).json() : { scale: [], piece: [] };
    const myScale = RUNS.filter(r => r.p === player), myPiece = peRuns().filter(r => !r.p || r.p === player);
    const scale = driveMerge(myScale, runsClean(remote.scale || [], player)), piece = driveMerge(myPiece, remote.piece || []);
    const newScale = scale.filter(r => !myScale.some(x => x.t === r.t));   // runs this device had not seen yet
    newScale.forEach(r => { RUNS = histAdd(RUNS, r); }); if (newScale.length) { if (RUNS_LS) lsSet(RUNS_KEY, RUNS); else runsTx('readwrite', st => { newScale.forEach(r => st.add(r)); }).catch(runsPersistFail); if (typeof renderAnalysis === 'function') renderAnalysis(); }
    if (piece.length > myPiece.length) { try { localStorage.setItem(PE_RUNS_KEY, JSON.stringify(driveMerge(peRuns().filter(r => !(!r.p || r.p === player)), []).concat(piece).slice(-120))); } catch {} }
    await driveWriteHist(f, { v: 1, player, saved: Date.now(), scale: scale.map(r => { const c = Object.assign({}, r); delete c.id; return c; }), piece });
    driveStatus(`Connected. History synced ${new Date().toLocaleTimeString()}.`);
  } catch (e) { driveStatus('Not synced: ' + (e.message || e) + ' It stays safe on this device and will sync next time.'); }
  DRV.busy = false;
}
// Called after every finished run (hooks in scale-history.js and piece-engine.js). Waits a few seconds so a burst of runs is one upload.
function driveRunSaved() { if (!driveConnected()) return; clearTimeout(DRV.syncT); DRV.syncT = setTimeout(driveSync, 4000); }

// ---- players: each player has a folder; a reset on the device is a reset in Drive too (otherwise the next sync would bring the runs back)
async function driveEnsurePlayer(name) {
  if (!driveConnected() || !navigator.onLine || !name) return;
  try { await driveEnsure(); await driveFolder(name, await driveFolder('Players', DRV.root)); } catch {}
}
// piece false: empty the scale runs only; piece true: empty the piece runs too (a removed player). The history file stays, empty.
function driveWipe(player, piece) {
  if (!driveConnected() || !navigator.onLine || window.stActive) return;
  DRV.q = (DRV.q || Promise.resolve()).then(async () => {
    try {
      const f = await driveHistFileFor(player); if (!f.id) return;
      const cur = await (await driveFetch(DRV_API + '/files/' + f.id + '?alt=media')).json();
      await driveWriteHist(f, { v: 1, player, saved: Date.now(), scale: [], piece: piece ? [] : (cur.piece || []) });
    } catch (e) { driveStatus('Could not clear Drive history: ' + (e.message || e)); }
  });
}
// ---- upload: the app names and files each piece itself: Pieces/<Instrument>/<Clean title>.<ext>, tagged with the player who added it
const DRV_INSTS = { violin: 'Violin', guitar: 'Guitar', ukulele: 'Ukulele', piano: 'Piano' };
function driveCleanName(name) {
  const m = /\.([^.]+)$/.exec(name), ext = (m ? m[1] : '').toLowerCase().replace('midi', 'mid').replace(/^xml$/, 'musicxml');
  return { title: tidyTitle(name), ext };
}
async function driveUniqueName(folder, base, ext) {
  let n = base + '.' + ext, i = 2;
  for (;;) {
    const got = (await (await driveFetch(driveQ(`name='${driveEsc(n)}' and '${folder}' in parents and trashed=false`))).json()).files;
    if (!got.length) return n; n = `${base} (${i++}).${ext}`;
  }
}

// ---- screens
async function driveConnect() {
  if (!DRV_CLIENT_ID) DRV.id = $('drvId').value.trim(); if (!DRV.id) { driveStatus('Google sign-in is not set up in this app yet (the owner adds the client ID under Advanced).'); return; }
  driveSave(); driveStatus('Waiting for Google…');
  try { await driveToken(true); DRV.root = DRV.pieces = ''; await driveList(); driveStatus('Connected.'); if (typeof PROFILES !== 'undefined') for (const n of PROFILES) await driveEnsurePlayer(n); await driveSync(); } catch (e) { DRV.on = false; driveSave(); driveStatus(e.message || String(e)); }
  driveRenderSettings();
}
function driveDisconnect() {
  try { if (DRV.tok && window.google) google.accounts.oauth2.revoke(DRV.tok, () => {}); } catch {}
  DRV.tok = ''; DRV.exp = 0; DRV.on = false; DRV.root = DRV.pieces = ''; DRV.files = []; driveSave(); driveStatus('Not connected. Pieces and history stay in this browser.'); driveRenderSettings(); driveRenderSel();
}
function driveRenderSettings() {
  const on = driveConnected(); if (!$('drvId')) return;
  $('drvId').value = DRV.id; $('drvAdv').hidden = !!DRV_CLIENT_ID; $('drvConnect').hidden = on; $('drvOff').hidden = !on; $('drvSync').hidden = !on; $('drvOpen').hidden = !on || !DRV.root;
  if (DRV.root) $('drvOpen').href = 'https://drive.google.com/drive/folders/' + DRV.root;
  driveStatus(DRV.status || (on ? 'Connected.' : 'Not connected. Pieces and history stay in this browser.'));
}
$('drvConnect').onclick = driveConnect; $('drvOff').onclick = driveDisconnect;
$('drvSync').onclick = async () => { try { await driveToken(true); await driveList(); } catch (e) { driveStatus(e.message || String(e)); return; } driveSync(); };
// Save to Google Drive, from the Add pieces screen. Each item is { file, piece, name }: the file and what the Add screen already read from it.
// Nothing is sent until the file has passed driveCheck, so a bad or repeated file cannot fill the Drive with clutter. Returns the items that are now in Drive (uploaded or already there).
function driveCheck(item) {
  const f = item && item.file, p = item && item.piece;
  if (!f || !p) return 'it could not be read as MIDI or MusicXML';
  if (!DRV_EXT.test(f.name)) return 'it is not a MIDI or MusicXML file';
  if (f.size > 25 * 1024 * 1024) return 'it is larger than 25 MB';
  const notes = [].concat(...(p.parts || []).map(x => x.notes || []));
  if (notes.length < 4) return 'it has fewer than 4 notes';
  if (notes.some(n => !Number.isFinite(n.midi) || n.midi < 0 || n.midi > 127)) return 'some of its notes are not valid';
  if (!(pieceSeconds(p) >= 1)) return 'it is shorter than one second';
  return '';
}
const driveHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function driveUpload(items) {
  const done = [], skipped = [], sent = [], warned = [];
  try { await driveToken(true); await driveEnsure(); } catch (e) { pcMsg(e.message || String(e), 'bad-t'); return done; }
  const seen = new Set();
  for (const it of items) {
    const why = driveCheck(it); if (why) { skipped.push(`${it.name}: ${why}`); continue; }
    try {
      const buf = await it.file.arrayBuffer(), sha = driveHex(await crypto.subtle.digest('SHA-256', buf));
      if (seen.has(sha)) { skipped.push(`${it.name}: the same file is in this list twice`); done.push(it); continue; }
      seen.add(sha);
      const dup = (await (await driveFetch(driveQ(`appProperties has { key='sha' and value='${sha}' } and trashed=false`))).json()).files;
      if (dup.length) { skipped.push(`${it.name}: already in your Drive as “${dup[0].name}”`); done.push(it); continue; }
      const ext = driveCleanName(it.file.name).ext, title = tidyTitle(it.piece.title || it.name), inst = driveInst(it.name) || driveInst(it.piece.title) || driveInst(((it.piece.parts[it.piece.part] || {}).name) || '') || PC.inst || 'piano', folderName = DRV_INSTS[inst] || 'Other', folder = await driveFolder(folderName, DRV.pieces);
      const name = await driveUniqueName(folder, title, ext), bd = 'tnr' + Date.now() + done.length, tags = pieceTags(Object.assign({}, it.piece, { instrument: inst, title }), { original: it.file.name });
      const meta = { name, description: [tags.kind === 'midi' ? 'MIDI' : 'Score', DRV_INSTS[inst], tags.key, tags.time && tags.time + ' time', tags.bpm && tags.bpm + ' BPM', tags.notes + ' notes'].filter(Boolean).join(' · '), parents: [folder], appProperties: Object.assign({ owner: (typeof profile !== 'undefined' && profile) || '', sha }, tags) };
      for (const k of Object.keys(meta.appProperties)) if (!meta.appProperties[k] || k.length + String(meta.appProperties[k]).length > 120) delete meta.appProperties[k];
      const warn = pieceWarnings(Object.assign({}, it.piece, { instrument: inst })); if (warn.length) warned.push(name + ': ' + warn.join(' and '));
      const head = `--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/octet-stream\r\n\r\n`;
      await driveFetch(DRV_UP + '/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: new Blob([head, buf, `\r\n--${bd}--`]) });
      done.push(it); sent.push(folderName + ' / ' + name);
    } catch (e) { skipped.push(`${it.name}: ${e.message || e}`); }
  }
  if (sent.length) await driveList().catch(() => {});
  pcMsg((sent.length ? 'Added to Google Drive: ' + sent.join('; ') + '. ' : '') + (skipped.length ? 'Not uploaded: ' + skipped.join('; ') + '. ' : '') + (warned.length ? 'Check: ' + warned.join('; ') + '.' : ''), skipped.length && !sent.length ? 'bad-t' : 'ok-t');
  return done;
}
// ---- recordings from Free record: Tuner & Scale Trainer / Recordings / <date> <instrument> recording.<ext>  (their own folder, apart from the Pieces)
// files: [{ ext, mime, body (Uint8Array | string) }]  ->  the names saved
async function driveSaveRecording(base, files, tags) {
  await driveToken(true); await driveEnsure();
  const folder = await driveFolder('Recordings', DRV.root), saved = [];
  for (const f of files) {
    const name = await driveUniqueName(folder, base, f.ext), bd = 'tnr' + Date.now() + saved.length;
    const meta = { name, description: 'Free record', parents: [folder], appProperties: Object.assign({ owner: (typeof profile !== 'undefined' && profile) || '', kind: 'recording' }, tags || {}) };
    for (const k of Object.keys(meta.appProperties)) if (!meta.appProperties[k]) delete meta.appProperties[k];
    const head = `--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: ${f.mime}\r\n\r\n`;
    await driveFetch(DRV_UP + '/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: new Blob([head, f.body, `\r\n--${bd}--`]) });
    saved.push(name);
  }
  return saved;
}
// The files in the Recordings folder, one entry per recording (the score, the MIDI and the sound share a name), newest first.
// files: [{ id, name, modifiedTime, appProperties }]  ->  [{ base, when, props, xml, mid, wav }]
function driveGroupRecordings(files) {
  const by = new Map();
  for (const f of files || []) {
    const m = /^(.*)\.(musicxml|mid|wav)$/i.exec(f.name || ''); if (!m) continue;
    const e = by.get(m[1]) || { base: m[1], when: '', props: {}, xml: null, mid: null, wav: null };
    e[{ musicxml: 'xml', mid: 'mid', wav: 'wav' }[m[2].toLowerCase()]] = f; if ((f.modifiedTime || '') > e.when) e.when = f.modifiedTime; Object.assign(e.props, f.appProperties || {}); by.set(m[1], e);
  }
  return [...by.values()].sort((a, b) => (b.when || '').localeCompare(a.when || '') || b.base.localeCompare(a.base));
}
async function driveListRecordings() {
  await driveToken(true); await driveEnsure();
  return driveGroupRecordings(await driveKids(await driveFolder('Recordings', DRV.root)));
}
// Start-up: if Drive was connected before, fetch the list and sync quietly (a quiet renewal can need a tap; the Sync button asks).
function driveStart() {
  driveRenderSettings(); driveRenderSel();
  if (driveConnected() && navigator.onLine && DRV.tok && DRV.exp > Date.now()) driveList().then(driveSync).catch(e => driveStatus('Drive: ' + (e.message || e)));
  else if (driveConnected()) driveStatus('Connected. Tap “Sync now” to refresh the Drive list.');
}
setTimeout(driveStart, 2500);
// A rename or a new file in Drive shows when the app is opened again or comes back to the front (at most once every 30 s).
let driveLastList = 0;
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible' || !driveConnected() || !navigator.onLine || !DRV.tok || DRV.exp < Date.now() || Date.now() - driveLastList < 30000) return; driveLastList = Date.now(); driveList().catch(() => {}); });
// The sign-in lasts about an hour. The first tap after that renews it quietly, so nothing has to be done by hand.
document.addEventListener('pointerdown', function renew() { if (!driveConnected() || (DRV.tok && DRV.exp - 60000 > Date.now())) return; driveToken(false).then(() => driveList()).then(driveSync).catch(() => {}); }, { passive: true });
