// Reads every mp3 in tests/audio/inbox/, decodes it (ffmpeg, 14 in parallel), finds the notes with yin (runs of one semitone of 100 ms or more,
// clarity over 0.9, short octave slips dropped, same as make-scale-truth.js) and prints the note sequence. Writes tests/audio/inbox/_work/<n>.f32
// and <n>.runs.json so later steps do not decode again.   node tools/gold/probe-inbox.js [substring]   (only files whose name has the substring)
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const root = path.join(__dirname, '..', '..'), lib = require(path.join(root, 'tests', 'lib', 'load.js')), sr = 44100;
const inbox = path.join(root, 'tests', 'audio', 'inbox'), work = path.join(inbox, '_work'); fs.mkdirSync(work, { recursive: true });
const only = process.argv[2] || '';
const files = fs.readdirSync(inbox).filter(f => f.endsWith('.mp3') && !f.startsWith('Scales in') && f.includes(only)).sort();
const slug = f => f.replace(/\.mp3$/, '').replace(/[^A-Za-z0-9]+/g, '-').slice(0, 70);
const decode = f => new Promise(res => { const o = path.join(work, slug(f) + '.f32'); if (fs.existsSync(o)) return res(o);
  spawn('ffmpeg', ['-v', 'error', '-y', '-i', path.join(inbox, f), '-ac', '1', '-ar', String(sr), '-f', 'f32le', o]).on('close', () => res(o)); });
function runsOf(x) {
  const at = t => { const i = Math.round(t * sr), r = lib.yin(x.subarray(i, i + 4096), sr, 190, 2600, 0.15); return r && r.freq > 0 && r.clarity > 0.9 ? Math.round(69 + 12 * Math.log2(r.freq / 440)) : null; };
  const runs = [];
  for (let t = 0; t < x.length / sr - 0.1; t += 0.02) { const m = at(t); if (m === null) continue; const l = runs[runs.length - 1]; if (l && l.m === m && t - l.t1 < 0.07) l.t1 = t; else runs.push({ m, t0: t, t1: t }); }
  return runs.filter(r => r.t1 - r.t0 >= 0.1).filter((r, i, a) => { const p = a[i - 1]; return !(p && [12, 24, 36].includes(Math.abs(r.m - p.m)) && r.t1 - r.t0 < 0.4); });
}
(async () => {
  const done = []; let next = 0;
  await Promise.all(Array.from({ length: 14 }, async () => { while (next < files.length) { const f = files[next++]; done.push([f, await decode(f)]); } }));
  for (const [f, o] of done.sort()) {
    const b = fs.readFileSync(o), x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2), runs = runsOf(x);
    fs.writeFileSync(path.join(work, slug(f) + '.runs.json'), JSON.stringify(runs.map(r => ({ m: r.m, t0: +r.t0.toFixed(3), t1: +r.t1.toFixed(3) }))));
    console.log(slug(f) + '  (' + (x.length / sr).toFixed(0) + ' s, ' + runs.length + ' notes)\n  ' + runs.map(r => lib.midiName(r.m)).join(' '));
  }
})();
