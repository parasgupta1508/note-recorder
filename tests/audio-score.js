// Recording -> written line (js/core/audio-score.js): tempo, bar grid, note values. A ratchet like the other benchmarks. node tests/audio-score.js [--update]
// The notes of a known melody are played the way a person plays them (timing jitter, a drifting tempo, shortened notes, a few spurious blips)
// and must come back as the same written line. The pitch finding itself is tested by tests/detailed-strings.js; this tests what happens after it.
const fs = require('fs'), path = require('path'), lib = require('./lib/load.js');
const BASE = path.join(__dirname, 'baselines', 'audio-score.json');
let seed = 1; const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const BARS = [[1, 1, 1, 1], [2, 1, 1], [.5, .5, 1, 2], [1.5, .5, 1, 1], [.5, .5, .5, .5, 1, 1], [.25, .25, .5, 1, 2], [1, 1, 2], [3, 1], [1, .5, .5, 2], [.5, .5, .5, .5, .5, .5, 1]];
function melody() {                                       // truth: [{ midi, beat, dur }] in quarter notes, 8 bars of 4/4, a few rests
  const out = []; let b = 0, m = 67 + Math.floor(rnd() * 8);
  for (let bar = 0; bar < 8; bar++) for (const d of BARS[Math.floor(rnd() * BARS.length)]) {
    const step = [-4, -3, -2, -1, 1, 2, 3, 4][Math.floor(rnd() * 8)]; m = Math.max(55, Math.min(88, m + step));
    const rest = d >= 1 && rnd() < 0.2 ? 0.5 : 0; out.push({ midi: m, beat: b, dur: d - rest, ioi: d }); b += d;
  }
  return out;
}
const CONDS = {
  steady: { jit: 0.008, drift: 0, art: [0.9, 1], blips: 0 },
  human: { jit: 0.02, drift: 0.03, art: [0.8, 1], blips: 0 },
  noisy: { jit: 0.02, drift: 0.03, art: [0.8, 1], blips: 0.04 },
  tapped: { jit: 0.02, drift: 0.03, art: [0.8, 1], blips: 0, tap: 1.04 },
  rubato: { jit: 0.025, drift: 0.08, art: [0.75, 1], blips: 0 },
};
function play(truth, bpm, c) {                            // -> heard notes + which input index is which truth note
  const p = 60 / bpm, L = 10 + rnd() * 8, ph = rnd() * 6.28, D = c.drift * p * L / 6.2832, T = b => b * p + D * Math.sin(2 * Math.PI * b / L + ph) - D * Math.sin(ph), heard = [], of = [];
  truth.forEach((n, i) => {
    const s = T(n.beat) + gauss() * c.jit, e = T(n.beat + n.dur), played = (e - T(n.beat)) * (n.dur < n.ioi ? 0.9 : c.art[0] + rnd() * (c.art[1] - c.art[0]));
    of.push(heard.length); heard.push({ midi: n.midi, start: Math.max(0, s), dur: played * 1000 });
    if (rnd() < c.blips) heard.push({ midi: n.midi + (rnd() < 0.5 ? 12 : -12), start: s + 0.02 + rnd() * p * 0.3, dur: 25 });
  });
  return { heard, of };
}
const TEMPOS = [60, 76, 92, 108, 126, 144], SEEDS = 4, res = {};
for (const [name, c] of Object.entries(CONDS)) {
  let tempo = 0, onset = 0, dur = 0, bar = 0, n = 0, runs = 0;
  for (const bpm of TEMPOS) for (let s = 0; s < SEEDS; s++) {
    seed = 1000 * bpm + s * 7 + name.length; const truth = melody(), { heard, of } = play(truth, bpm, c), r = lib.audioToScore(heard, c.tap ? { bpm: bpm * c.tap } : {});
    const by = new Map(r.notes.map(x => [x.src, x])); runs++; if (Math.abs(r.bpm - bpm) / bpm <= 0.03) tempo++;
    let on0 = onset; truth.forEach((t, i) => { const g = by.get(of[i]); n++; if (!g) return; if (Math.abs(g.startBeats - t.beat) < 1e-6) onset++; if (Math.abs(g.durBeats - t.dur) < 1e-6) dur++; if (g.bar === Math.floor(t.beat / 4) + 1) bar++; });
    if (process.env.DBG2 === name + bpm + s) console.log(truth.map((t, k) => { const g = by.get(of[k]); return g ? (g.startBeats - t.beat).toFixed(2) : "x"; }).join(" "), "|", heard.slice(0, 6).map((h, k) => h.start.toFixed(3) + "/" + truth[k].beat).join(" "), r.bpm.toFixed(1));
    if (process.env.DBG === name) console.log(name, bpm, "got", r.bpm.toFixed(1), "onset", ((onset - on0) / truth.length).toFixed(2), "fit", (1 - r.tempoScore).toFixed(2));
  }
  res[name] = { tempo: +(tempo / runs).toFixed(3), onset: +(onset / n).toFixed(3), dur: +(dur / n).toFixed(3), bar: +(bar / n).toFixed(3) };
}
const names = Object.keys(res), mean = k => +(names.reduce((a, x) => a + res[x][k], 0) / names.length).toFixed(3);
const summary = { tempo: mean('tempo'), onset: mean('onset'), dur: mean('dur'), bar: mean('bar') };
console.log('condition   tempo  onset  dur    bar'); for (const x of names) console.log(x.padEnd(11), ['tempo', 'onset', 'dur', 'bar'].map(k => String(res[x][k]).padEnd(6)).join(' '));
console.log('MEAN       ', Object.values(summary).map(v => String(v).padEnd(6)).join(' '));
let bad = 0; const old = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
if (old) {
  for (const x of names) for (const k of Object.keys(summary)) if (old.cases[x] && res[x][k] < old.cases[x][k] - 0.03) { console.log(`REGRESSION ${x} ${k}: ${res[x][k]} (was ${old.cases[x][k]})`); bad++; }
  for (const k of Object.keys(summary)) if (summary[k] < old.summary[k] - 0.015) { console.log(`REGRESSION mean ${k}: ${summary[k]} (was ${old.summary[k]})`); bad++; }
  if (!bad) console.log('OK - nothing got worse');
}
if (bad) process.exit(1);
if (process.argv.includes('--update') || !old) {
  const keep = (a, b) => a === undefined ? b : Math.max(a, b), cases = {};
  for (const x of names) { cases[x] = {}; for (const k of Object.keys(summary)) cases[x][k] = keep(old && old.cases[x] && old.cases[x][k], res[x][k]); }
  const sm = {}; for (const k of Object.keys(summary)) sm[k] = keep(old && old.summary[k], summary[k]);
  fs.writeFileSync(BASE, JSON.stringify({ summary: sm, cases }, null, 1)); console.log('Baseline saved.');
}
