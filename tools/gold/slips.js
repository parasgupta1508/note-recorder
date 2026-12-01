// Where does yin() read the wrong octave on the gold clips? For every 20 ms frame inside a written note, compares yin's answer with the written pitch.
//   node tools/gold/slips.js [substring] [--detail]      uses tests/audio/gold/*.wav + truth.json (git-ignored). Counts: ok, -24 / -12 (too low), +12 / +24 (too high), other.
// Only frames with clarity over 0.8 are counted (what the app would act on). Prints totals by written pitch so a weak range is visible.
const fs = require('fs'), path = require('path'), lib = require(path.join(__dirname, '..', '..', 'tests', 'lib', 'load.js'));
const dir = path.join(__dirname, '..', '..', 'tests', 'audio', 'gold'), only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '', detail = process.argv.includes('--detail');
function wav(file) {
  const b = fs.readFileSync(file); let p = 12, rate = 48000, data = null;
  while (p < b.length - 8) { const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') rate = b.readUInt32LE(p + 12); if (id === 'data') { data = b.subarray(p + 8, p + 8 + n); break; } p += 8 + n + (n & 1); }
  const x = new Float32Array(data.length >> 1); for (let i = 0; i < x.length; i++) x[i] = data.readInt16LE(i * 2) / 32768; return { x, rate };
}
const tot = { ok: 0, lo24: 0, lo12: 0, hi12: 0, hi24: 0, other: 0, n: 0 }, byMidi = {};
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.truth.json') && f.includes(only) && /^(abrsm-g[2-5]|trinity)/.test(f)).sort()) {
  const name = f.replace('.truth.json', ''), { x, rate } = wav(path.join(dir, name + '.wav')), t = JSON.parse(fs.readFileSync(path.join(dir, f))), c = { ok: 0, lo24: 0, lo12: 0, hi12: 0, hi24: 0, other: 0, n: 0 };
  for (const n of t.notes) for (let s = n.start + 0.06; s < n.start + n.dur / 1000 - 0.05; s += 0.02) {
    const k = Math.round(s * rate), r = lib.yin(x.subarray(k, k + 4096), rate, 190, 2600, 0.15); if (!r || !(r.freq > 0) || r.clarity < 0.8) continue;
    const st = 12 * Math.log2(r.freq / (440 * 2 ** ((n.midi - 69) / 12))), key = Math.abs(st) < 0.5 ? 'ok' : Math.abs(st + 24) < 0.5 ? 'lo24' : Math.abs(st + 12) < 0.5 ? 'lo12' : Math.abs(st - 12) < 0.5 ? 'hi12' : Math.abs(st - 24) < 0.5 ? 'hi24' : 'other';
    c[key]++; c.n++; tot[key]++; tot.n++; const b = byMidi[n.midi] = byMidi[n.midi] || { n: 0, bad: 0 }; b.n++; if (key !== 'ok') b.bad++;
  }
  if (detail || c.n - c.ok > 0.002 * c.n) console.log(name.padEnd(40), JSON.stringify(c));
}
console.log('TOTAL', JSON.stringify(tot), ((100 * (tot.n - tot.ok)) / tot.n).toFixed(3) + '% wrong');
console.log('wrong share by written pitch (midi: wrong/frames):', Object.keys(byMidi).map(Number).sort((a, b) => a - b).filter(m => byMidi[m].bad).map(m => lib.midiName(m) + ' ' + byMidi[m].bad + '/' + byMidi[m].n).join('  '));
