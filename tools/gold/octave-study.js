// Studies the octave-too-high error of yin() on the gold clips (the guard in js/core/pitch.js only fixes a half-period when the f/2 line is at least 10% of the reading's).
//   node tools/gold/octave-study.js
// For every 20 ms frame inside a written note (clarity over 0.85) it repeats the first part of yin() and records, when the signal repeats at twice the period,
//   ratio = spectral line at f/2 over the line at the reading, floor = that line over the quiet bins (0.5 and 0.75 of f/2), and whether the reading really is an octave
//   too high (wrong) or right. Prints how many wrong / right frames each cut-off would turn, so the cut-off can be set from the data, not guessed.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process'), lib = require(path.join(__dirname, '..', '..', 'tests', 'lib', 'load.js'));
const dir = path.join(__dirname, '..', '..', 'tests', 'audio', 'gold'), args = process.argv.slice(2);
function wav(file) {
  const b = fs.readFileSync(file); let p = 12, rate = 48000, data = null;
  while (p < b.length - 8) { const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') rate = b.readUInt32LE(p + 12); if (id === 'data') { data = b.subarray(p + 8, p + 8 + n); break; } p += 8 + n + (n & 1); }
  const x = new Float32Array(data.length >> 1); for (let i = 0; i < x.length; i++) x[i] = data.readInt16LE(i * 2) / 32768; return { x, rate };
}
function study(buf, sr, fmin, fmax) {   // the first part of yin(), returns the candidate numbers for k = 2 or null
  const N = buf.length, W = N >> 1, tauMin = Math.max(2, Math.floor(sr / fmax)), tauMax = Math.min(W - 1, Math.ceil(sr / fmin)), d = new Float32Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1 && tau < W; tau++) { let s = 0; for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; s += x * x; } d[tau] = s; }
  let run = 0; d[0] = 1; for (let tau = 1; tau <= tauMax + 1 && tau < W; tau++) { run += d[tau]; d[tau] = run === 0 ? 1 : d[tau] * tau / run; }
  let tau = -1; for (let t = tauMin; t <= tauMax; t++) if (d[t] < 0.15) { while (t + 1 <= tauMax && d[t + 1] < d[t]) t++; tau = t; break; }
  if (tau < 0 || tau * 2 + 2 > tauMax) return null;
  const dmin = t => { let m = t; for (let j = Math.max(1, t - 2); j <= t + 2 && j <= tauMax; j++) if (d[j] < d[m]) m = j; return { v: d[m], m }; };
  const d0 = dmin(tau).v, q = dmin(tau * 2), f = sr / tau, fs = sr / q.m, B = (b, g) => lib.binMag(b, sr, g);
  const mf = Math.max(B(buf, f * 0.993), B(buf, f), B(buf, f * 1.007)), ms = Math.max(B(buf, fs * 0.993), B(buf, fs), B(buf, fs * 1.007)), floor = Math.max(B(buf, fs * 0.5), B(buf, fs * 0.75));
  return { f, d0, dq: q.v, ratio: ms / mf, over: ms / Math.max(floor, 1e-9) };
}
if (args[0] === '--child') {
  const name = args[1], t = JSON.parse(fs.readFileSync(path.join(dir, name + '.truth.json'))), { x, rate } = wav(path.join(dir, name + '.wav')), out = [];
  for (const n of t.notes) for (let s = n.start + 0.08; s < n.start + n.dur / 1000 - 0.05; s += 0.04) {
    const k = Math.round(s * rate), b = x.subarray(k, k + 4096), r = study(b, rate, 190, 2600); if (!r) continue;
    const y = lib.yin(b, rate, 190, 2600, 0.15); if (!y || y.clarity < 0.85) continue;
    const st = 12 * Math.log2(y.freq / (440 * 2 ** ((n.midi - 69) / 12))), wrongHi = Math.abs(st - 12) < 0.5, ok = Math.abs(st) < 0.5, sub = Math.abs(Math.log2(r.f / y.freq)) > 0.04;   // sub: yin already moved to f/2 (or f/3)
    if (!wrongHi && !ok) continue;
    out.push([wrongHi ? 1 : 0, +r.ratio.toFixed(4), +r.over.toFixed(2), +r.dq.toFixed(3), +r.d0.toFixed(3), n.midi, sub ? 1 : 0]);
  }
  process.stdout.write(JSON.stringify(out)); process.exit(0);
}
const names = fs.readdirSync(dir).filter(f => f.endsWith('.truth.json') && /^(abrsm-g[2-5]|trinity)/.test(f)).map(f => f.replace('.truth.json', ''));
const run = n => new Promise(res => { let o = ''; const p = spawn(process.execPath, [__filename, '--child', n], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', d => o += d); p.on('close', () => { try { res(JSON.parse(o)); } catch { res([]); } }); });
(async () => {
  const todo = names.slice(), all = []; await Promise.all(Array.from({ length: 10 }, async () => { while (todo.length) all.push(...await run(todo.shift())); }));
  const wrong = all.filter(a => a[0] && !a[6]), right = all.filter(a => !a[0] && !a[6]), fixedAlready = all.filter(a => a[6]);
  console.log('frames with a repeat at 2x the period:', all.length, '| reading an octave too HIGH:', wrong.length, '| right:', right.length, '| yin already moved to f/2:', fixedAlready.length);
  const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(p * (a.length - 1))] : null; };
  console.log('ratio (f/2 line over reading line), p5 p25 p50 p75 p95  WRONG:', [.05, .25, .5, .75, .95].map(p => q(wrong.map(a => a[1]), p)).join(' '), ' RIGHT:', [.05, .25, .5, .75, .95].map(p => q(right.map(a => a[1]), p)).join(' '));
  console.log('over  (f/2 line over the quiet bins), p5 p25 p50 p75 p95  WRONG:', [.05, .25, .5, .75, .95].map(p => q(wrong.map(a => a[2]), p)).join(' '), ' RIGHT:', [.05, .25, .5, .75, .95].map(p => q(right.map(a => a[2]), p)).join(' '));
  console.log('cut-offs, as: wrong frames turned right / right frames broken (the f/2 line must stand "over" times above the quiet bins and be at least "ratio" of the reading line):');
  for (const ov of [6, 10, 15, 25, 40]) console.log('  over >= ' + String(ov).padEnd(3), [0.1, 0.07, 0.05, 0.04, 0.03, 0.02].map(c => 'ratio>=' + c + ': ' + wrong.filter(a => a[1] >= c && a[2] >= ov && a[3] <= 0.1).length + '/' + right.filter(a => a[1] >= c && a[2] >= ov && a[3] <= 0.1).length).join('  '));
})();
