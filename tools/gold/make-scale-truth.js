// Builds a gold clip (trimmed WAV + truth file) from a downloaded scale video whose title says what is played.
//   node tools/gold/make-scale-truth.js <videoId> <name> <rootMidi> <pattern> "<title>" "<player>"
//     videoId   a folder tests/audio/yt_<videoId>/ holding src.webm (from yt-dlp) and clip.f32 (ffmpeg -ac 1 -ar 44100 -f f32le)
//     name      the gold clip name, written to tests/audio/gold/<name>.wav and <name>.truth.json
//     rootMidi  the first note, e.g. 60 = C4, 62 = D4, 69 = A4
//     pattern   S = one major scale up and down (8 notes up, 7 down), A = one major arpeggio up and down (4 up, 3 down); e.g. SSAA
//               (add a letter here for minor scales, m = natural minor scale, if a clip needs it)
// What it does: tracks the pitch with yin, keeps every run of one semitone that lasts 100 ms or more (clarity over 0.9), drops short
// sub-octave slips of yin, checks that the sequence is exactly the written notes, and only then writes the files. Starts are shifted
// +46 ms because yin's window starts at the sample time. The note times are NOT checked by ear; no cents are written, so the player's
// own intonation counts against an engine. Audio stays in tests/audio/ (git-ignored): never commit it. It prints a refusal and writes
// nothing when the sequence does not match, so a wrong title or a clip with talking in it is not turned into a gold clip by mistake.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..'), lib = require(path.join(root, 'tests', 'lib', 'load.js')), sr = 44100, HALF = 0.046;
const [id, name, rootMidi, pattern, title, who] = process.argv.slice(2);
if (!id || !name || !rootMidi || !pattern) { console.log('usage: node tools/gold/make-scale-truth.js <videoId> <name> <rootMidi> <pattern S/A/m> "<title>" "<player>"'); process.exit(2); }
const SCALE = { S: [0, 2, 4, 5, 7, 9, 11, 12], m: [0, 2, 3, 5, 7, 8, 10, 12], A: [0, 4, 7, 12], a: [0, 3, 7, 12] };
const updown = a => a.concat(a.slice(0, -1).reverse());
const dir = path.join(root, 'tests', 'audio', 'yt_' + id), b = fs.readFileSync(path.join(dir, 'clip.f32')), x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
const at = t => { const i = Math.round(t * sr), r = lib.yin(x.subarray(i, i + 4096), sr, 190, 2600, 0.15); return r && r.freq > 0 && r.clarity > 0.9 ? Math.round(69 + 12 * Math.log2(r.freq / 440)) : null; };
const runs = [];
for (let t = 0; t < x.length / sr - 0.1; t += 0.02) { const m = at(t); if (m === null) continue; const l = runs[runs.length - 1]; if (l && l.m === m && t - l.t1 < 0.07) l.t1 = t; else runs.push({ m, t0: t, t1: t }); }
const slips = [];
const keep = runs.filter(r => r.t1 - r.t0 >= 0.1).filter((r, i, a) => { const p = a[i - 1]; if (p && [12, 24, 36].includes(Math.abs(r.m - p.m)) && r.t1 - r.t0 < 0.4) { slips.push(lib.midiName(r.m) + ' after ' + lib.midiName(p.m) + ' at ' + r.t0.toFixed(1) + ' s'); return false; } return true; });
const want = []; for (const ch of pattern) want.push(...updown(SCALE[ch]).map(v => +rootMidi + v));
const ok = keep.length === want.length && keep.every((r, i) => r.m === want[i]);
console.log(name + ': found ' + keep.length + ' notes, expected ' + want.length + '; sequence ' + (ok ? 'matches' : 'DOES NOT MATCH') + (slips.length ? '; yin octave slips left out: ' + slips.join(', ') : ''));
if (!ok) { console.log('found:    ' + keep.map(r => lib.midiName(r.m)).join(' ')); console.log('expected: ' + want.map(m => lib.midiName(m)).join(' ')); process.exit(1); }
const first = keep[0].t0 + HALF, SH = Math.max(0, first - 1.0), end = keep[keep.length - 1].t1 + HALF + 0.6;
const truth = { instrument: 'violin', a4: 440, device: 'YouTube video (digital copy)', player: (who || '') + ', ' + (title || ''), source: 'https://www.youtube.com/watch?v=' + id,
  note: 'Local test clip only (tests/audio is git-ignored). Written notes from the video title, checked against the f0 track: each note is a run of one semitone for 100 ms or more (yin, clarity over 0.9), starts and ends shifted +46 ms. Not checked by ear. No cents given.',
  clipStartInVideoSec: +SH.toFixed(3), notes: keep.map(r => ({ midi: r.m, start: +(r.t0 + HALF - SH).toFixed(3), dur: Math.round((r.t1 - r.t0) * 1000) })) };
const gold = path.join(root, 'tests', 'audio', 'gold'); fs.mkdirSync(gold, { recursive: true });
fs.writeFileSync(path.join(gold, name + '.truth.json'), JSON.stringify(truth, null, 1));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', SH.toFixed(3), '-t', (end - SH).toFixed(3), '-i', path.join(dir, 'src.webm'), '-ac', '1', '-ar', '48000', path.join(gold, name + '.wav')]);
console.log('written tests/audio/gold/' + name + '.wav and .truth.json (clip = ' + SH.toFixed(1) + ' s to ' + end.toFixed(1) + ' s of the video). Next: node tests/gold.js --clip ' + name);
