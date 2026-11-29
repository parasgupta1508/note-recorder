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
    const song = cut > 0 ? base.slice(0, cut).trim() : base, ver = [f.dir, cut > 0 ? base.slice(cut + 3).trim() : ''].filter(Boolean).join(' · '), key = f.dir + '|' + base.toLowerCase();
    const S = songs.get(song.toLowerCase()) || { song, vers: new Map() }; songs.set(song.toLowerCase(), S);
    const V = S.vers.get(key) || { name: ver || 'Score', xml: null, mid: null, by: (f.appProperties && f.appProperties.owner) || '' }; S.vers.set(key, V);
    if (DRV_MIDI.test(f.name)) V.mid = f; else V.xml = f;
  }
  DRV.songs = [...songs.values()].sort((x, y) => x.song.localeCompare(y.song)).map(S => ({ song: S.song, vers: [...S.vers.values()].sort((x, y) => x.name.localeCompare(y.name)) }));
  DRV.files = raw.filter(f => DRV_EXT.test(f.name)); DRV.multi = new Set(DRV.songs.flatMap(S => S.vers.map(V => V.by)).filter(Boolean)).size > 1; driveRenderSel(); return DRV.files;
}
const driveInst = n => (/violin|fiddle/i.test(n) ? 'violin' : /guitar/i.test(n) ? 'guitar' : /ukulele|uke/i.test(n) ? 'ukulele' : /piano|keys/i.test(n) ? 'piano' : '');
function driveRenderSel() {
  const s = $('drvSel'); if (!s) return; s.hidden = $('drvAdd').hidden = !driveConnected(); $('drvPick').hidden = true; if (!DRV.songs) DRV.songs = [];
  s.innerHTML = `<option value="">☁ Drive pieces (${DRV.songs.length})</option>` + DRV.songs.map((S, i) => `<optgroup label="${pcEsc(S.song)}">` + S.vers.map((V, j) => `<option value="${i}|${j}">${pcEsc(S.song + (S.vers.length > 1 || V.name !== 'Score' ? ' — ' + V.name : ''))}${V.xml ? '' : ' (listen only)'}${V.by && DRV.multi ? ' · ' + pcEsc(V.by) : ''}</option>`).join('') + '</optgroup>').join('') + '<option value="~refresh">↻ Refresh list</option>';
}
async function driveBytes(f) { return new Uint8Array(await (await driveFetch(DRV_API + '/files/' + f.id + '?alt=media')).arrayBuffer()); }
function driveChoose(i, j) {
  const S = DRV.songs[i], V = S && S.vers[j]; if (!V) return; DRV.cur = { S, V };
  $('drvPickTitle').textContent = S.song + (V.name !== 'Score' ? ' — ' + V.name : '') + (V.xml ? '' : ' · listen only');
  $('drvListen').disabled = false; $('drvPractise').hidden = !V.xml; $('drvPick').hidden = false;
  if (!V.xml) driveGo(true);   // a MIDI alone can only be listened to: start it
}
// listen: the MIDI when there is one, otherwise the notes of the score. practise: the score, with scoring.
async function driveGo(listen) {
  const c = DRV.cur; if (!c) return; const V = c.V, f = listen ? (V.mid || V.xml) : V.xml; if (!f) return;
  try { await driveToken(true); } catch (e) { pcMsg(e.message || String(e), 'bad-t'); return; }
  pcMsg('Opening “' + f.name + '” from Google Drive…');
  try {
    const bytes = await driveBytes(f), inst = driveInst(V.name) || driveInst(c.S.song) || PC.inst;
    if (!listen) { pcMsg(''); const ok = await ppOpenBytes(bytes, f.name, 'file'); showTab('piece'); if (!ok) ppShowLib(true); return; }
    const opt = { name: f.name, instrument: inst }, p = DRV_MIDI.test(f.name) ? pieceFromMidi(bytes, opt) : pieceFromMusicXml(/\.mxl$/i.test(f.name) ? await mxlToXml(bytes, pcInflate) : new TextDecoder().decode(bytes), opt);
    Object.assign(p, { id: 'drive:' + f.id, title: cleanTitle(c.S.song + (V.name !== 'Score' ? ' — ' + V.name : ''), 'Untitled'), categoryPath: ['Google Drive'], instrument: inst, builtin: false, favourite: false, verified: true, pack: null });
    PC.lib = PC.lib.filter(x => x.id !== p.id).concat(p); pcMsg(''); pvOpen(p.id, true);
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
  let t = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s*\((\d+|copy)\)\s*$/i, '').replace(/[<>:"/\\|?*]+/g, '').replace(/\s+/g, ' ').trim();
  t = t.split(' ').map(w => w === w.toLowerCase() || w === w.toUpperCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');
  return { title: t || 'Untitled', ext };
}
async function driveInstOf(f, title) {
  const g = driveInst(title); if (g) return g;
  try {
    const head = new Uint8Array(await f.slice(0, 8).arrayBuffer()), det = detectInput({ name: f.name, type: f.type }, head), bytes = new Uint8Array(await f.arrayBuffer());
    const p = det.kind === 'midi' ? pieceFromMidi(bytes, { name: f.name, instrument: PC.inst }) : pieceFromMusicXml(det.kind === 'mxl' ? await mxlToXml(bytes, pcInflate) : await f.text(), { name: f.name, instrument: PC.inst });
    const found = new Set((p.parts || []).map(x => driveInst(x.name || '')).filter(Boolean));
    if (found.size === 1) return [...found][0];
    if (found.size > 1) return 'full';   // several instruments in one file
  } catch {}
  return PC.inst || 'piano';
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
$('drvSel').onchange = async e => {
  const v = e.target.value; e.target.value = ''; if (!v) return;
  if (v === '~refresh') { try { await driveToken(true); await driveList(); pcMsg('Drive list updated.', 'ok-t'); } catch (er) { pcMsg(er.message || String(er), 'bad-t'); } return; }
  const [i, j] = v.split('|'); driveChoose(+i, +j);
};
$('drvListen').onclick = () => driveGo(true); $('drvPractise').onclick = () => driveGo(false);

// Add to Drive: uploads .mid / .mxl / .musicxml files from this device into the Pieces folder (the app made the folder, so the app can see them).
async function driveUpload(files) {
  try { await driveToken(true); await driveEnsure(); } catch (e) { pcMsg(e.message || String(e), 'bad-t'); return; }
  let n = 0; const done = [];
  for (const f of files) {
    if (!DRV_EXT.test(f.name)) { pcMsg('“' + f.name + '” is not a MIDI or MusicXML file.', 'bad-t'); continue; }
    if (f.size > 25 * 1024 * 1024) { pcMsg('“' + f.name + '” is larger than 25 MB.', 'bad-t'); continue; }
    try {
      const c = driveCleanName(f.name), inst = await driveInstOf(f, c.title), folderName = inst === 'full' ? 'Full scores' : DRV_INSTS[inst] || 'Other', folder = await driveFolder(folderName, DRV.pieces);
      const title = c.title.replace(/\s*-\s*(violin|guitar|ukulele|piano)$/i, ''), name = await driveUniqueName(folder, title, c.ext), bd = 'tnr' + Date.now() + n;
      const meta = { name, parents: [folder], appProperties: { owner: (typeof profile !== 'undefined' && profile) || '', instrument: inst, original: f.name.slice(0, 100) } };
      const head = `--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/octet-stream\r\n\r\n`;
      await driveFetch(DRV_UP + '/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + bd }, body: new Blob([head, await f.arrayBuffer(), `\r\n--${bd}--`]) }); n++; done.push(folderName + ' / ' + name);
    } catch (e) { pcMsg('Could not upload “' + f.name + '”: ' + (e.message || e), 'bad-t'); }
  }
  if (n) { await driveList().catch(() => {}); pcMsg('Added to Google Drive: ' + done.join('; ') + '.', 'ok-t'); }
}
$('drvAdd').onclick = () => $('drvFile').click();
$('drvFile').onchange = () => { const f = [...$('drvFile').files]; $('drvFile').value = ''; if (f.length) driveUpload(f); };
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
