// Free record -> Google Drive: the WAV writer (js/core/wav.js) and driveSaveRecording (js/app/drive.js) with Drive replaced by a recorder of what would be sent.
// node tests/rec-save.js      The sign-in and a real upload need a person and a Google account; see TODO.md.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

// ---- the WAV file
const a = Int16Array.from([0, 1000, -1000, 32767]), b = Int16Array.from([-32768, 5]), w = lib.writeWav16([a, b], 6, 8000), dv = new DataView(w.buffer);
const txt = (o, n) => String.fromCharCode(...w.slice(o, o + n));
ok(w.length === 44 + 12 && txt(0, 4) === 'RIFF' && txt(8, 4) === 'WAVE' && txt(36, 4) === 'data', 'wav: a 44-byte header and two bytes a sample');
ok(dv.getUint32(24, true) === 8000 && dv.getUint16(22, true) === 1 && dv.getUint16(34, true) === 16 && dv.getUint32(40, true) === 12, 'wav: 8000 Hz, mono, 16 bit, 12 data bytes');
ok(dv.getInt16(46, true) === 1000 && dv.getInt16(52, true) === -32768 && dv.getInt16(54, true) === 5, 'wav: samples run on from one chunk into the next');

// ---- what is sent to Drive
const src = fs.readFileSync(path.join(root, 'js/app/drive.js'), 'utf8'), calls = [];
const ctx = vm.createContext({ Blob: class { constructor(p) { this.parts = p; } }, JSON, Date, profile: 'Paras', DRV: { root: 'ROOT' }, DRV_UP: 'https://up', calls });
vm.runInContext('async function driveToken() {} async function driveEnsure() {} async function driveFolder(n, p) { calls.push(["folder", n, p]); return "F-" + n; } async function driveUniqueName(f, b, e) { return b + "." + e; } async function driveFetch(u, o) { calls.push(["upload", u, o.body]); return { ok: true }; }', ctx);
vm.runInContext(src.slice(src.indexOf('async function driveSaveRecording'), src.indexOf('// Start-up: if Drive was connected before')), ctx);
(async () => {
  const saved = await vm.runInContext('driveSaveRecording("2026-12-06 10.30 Violin recording", [{ ext: "musicxml", mime: "application/xml", body: "<x/>" }, { ext: "mid", mime: "audio/midi", body: new Uint8Array([1]) }, { ext: "wav", mime: "audio/wav", body: new Uint8Array([2]) }], { instrument: "violin", notes: "12" })', ctx);
  ok(calls[0][0] === 'folder' && calls[0][1] === 'Recordings' && calls[0][2] === 'ROOT', 'drive: the folder is "Recordings" under the app folder, not under Pieces');
  ok(saved.join('|') === '2026-12-06 10.30 Violin recording.musicxml|2026-12-06 10.30 Violin recording.mid|2026-12-06 10.30 Violin recording.wav', 'drive: the score, the MIDI and the sound are saved under one name');
  const ups = calls.filter(c => c[0] === 'upload'), meta = JSON.parse(ups[0][2].parts[0].split('\r\n\r\n')[1].split('\r\n')[0]);
  ok(ups.length === 3 && ups.every(u => u[1].startsWith('https://up/files?uploadType=multipart')), 'drive: three uploads');
  ok(meta.parents[0] === 'F-Recordings' && meta.appProperties.kind === 'recording' && meta.appProperties.owner === 'Paras' && meta.appProperties.notes === '12', 'drive: filed in Recordings, tagged as a recording with the player and note count');

  // ---- the recorder side: the whole pipeline on a short melody, as the Save button runs it
  const notes = [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => ({ midi: m, start: i * 0.5, dur: 450, vel: 80 })), r = lib.audioToScore(notes, {});
  const xml = lib.midiToMusicXml(lib.writeMidi(r.midiNotes, { bpm: r.bpm, name: 'x' }), { title: 'x' });
  ok(r.notes.length === 8 && /<score-partwise/.test(xml) && lib.parseMusicXml(xml, {}).parts.length === 1, 'save: eight recorded notes become a MusicXML score that reads back');
  ok(/id="recSave"/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')) && /recSave\)\.onclick|\$\('recSave'\)\.onclick/.test(fs.readFileSync(path.join(root, 'js/app/recorder.js'), 'utf8')), 'save: the button exists and is wired');

  // ---- the saved list: files of one recording are one entry, newest first
  vm.runInContext(src.slice(src.indexOf('function driveGroupRecordings'), src.indexOf('async function driveListRecordings')), ctx);
  ctx.__f = [
    { id: '1', name: '2026-12-05 09.00 Violin recording.mid', modifiedTime: '2026-12-05T09:00:01Z', appProperties: { notes: '5' } },
    { id: '2', name: '2026-12-06 10.30 Violin recording.wav', modifiedTime: '2026-12-06T10:30:02Z', appProperties: { seconds: '12' } },
    { id: '3', name: '2026-12-06 10.30 Violin recording.musicxml', modifiedTime: '2026-12-06T10:30:01Z', appProperties: { notes: '12', instrument: 'violin' } },
    { id: '4', name: '2026-12-06 10.30 Violin recording.mid', modifiedTime: '2026-12-06T10:30:01Z', appProperties: {} },
    { id: '5', name: 'notes.txt', modifiedTime: '2026-12-07T00:00:00Z' }];
  const g = vm.runInContext('driveGroupRecordings(__f)', ctx);
  ok(g.length === 2 && g[0].base === '2026-12-06 10.30 Violin recording' && g[1].base === '2026-12-05 09.00 Violin recording', 'list: two recordings, newest first, other files left out');
  ok(g[0].xml.id === '3' && g[0].mid.id === '4' && g[0].wav.id === '2' && !g[1].wav && g[1].mid.id === '1', 'list: the score, MIDI and sound are matched by name');
  ok(g[0].props.notes === '12' && g[0].props.seconds === '12', 'list: the notes and seconds come from the file tags');
  ok(/id="recListBox"/.test(fs.readFileSync(path.join(root, 'index.html'), 'utf8')), 'list: the panel is in index.html');
  process.exit(fail ? 1 : 0);
})();
