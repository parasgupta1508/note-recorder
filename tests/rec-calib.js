// Free record calibration (js/core/rec-calib.js): a quiet room plus a played passage -> boost, gate, pitch range.
const L = require('./lib/load.js'); let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const quiet = lvl => Array.from({ length: 120 }, () => lvl * (0.7 + 0.6 * rnd()));
// a violin-like passage: notes G3..E6, soft to loud
const play = (soft, loud, lo, hi, pk = 0.3) => Array.from({ length: 480 }, (_, i) => ({ rms: soft + (loud - soft) * ((i % 40) / 40), pk, f: 440 * Math.pow(2, (lo + (hi - lo) * rnd() - 69) / 12), c: 0.95 }));
let r = L.recCalibSolve(quiet(0.002), play(0.01, 0.1, 55, 88), { boost: 1, a4: 440 });
ok(r.ok, 'quiet room + music calibrates');
ok(r.gate <= 0.019 * r.boost * 0.5 + 1e-9, `gate ${r.gate} is under half the softest note`);
ok(r.gate > 0.002 * r.boost, 'gate is over the room noise');
ok(r.fmin <= 175 && r.fmin >= 55, `fmin ${r.fmin} covers the lowest note (G3 = 196)`);
ok(r.fmax >= 1319, `fmax ${r.fmax} covers the highest note (E6 = 1319)`);
r = L.recCalibSolve(quiet(0.002), play(0.01, 0.1, 55, 88, 0.99), { boost: 4, a4: 440 });
ok(r.ok && r.clip && r.boost < 4, `clipping lowers the boost (${r.boost})`);
r = L.recCalibSolve(quiet(0.002), play(0.002, 0.01, 55, 88), { boost: 1, a4: 440 });
ok(r.ok && r.boost > 1, `a faint player gets more boost (${r.boost})`);
r = L.recCalibSolve(quiet(0.02), play(0.025, 0.1, 55, 88), { boost: 1, a4: 440 });
ok(r.ok && r.tight && /quieter|closer/.test(r.advice), 'a loud room is called out');
r = L.recCalibSolve(quiet(0.002), play(0.01, 0.1, 55, 88).map(p => ({ ...p, f: null })), { boost: 1 });
ok(!r.ok, 'no clear pitch heard is refused');
r = L.recCalibSolve([], [], {});
ok(!r.ok, 'no microphone sound is refused');

// End to end on a violin passage from soft to loud: calibrate from the sound, then record with the calibrated boost, gate and range.
const S = require('./lib/synth.js'), sr = 44100, f0 = L.getEngine('f0', 'violin', 'live');
const amps = [0.5, 0.3, 0.15, 0.08, 0.04, 0.02, 0.3, 0.15, 0.06, 0.03, 0.2, 0.1, 0.05, 0.03];
function passage(seed, nz) { S.setSeed(seed); const b = S.mk(amps.length * 0.6 + 1, sr), notes = []; let m = 62;
  amps.forEach((a, i) => { m = Math.max(55, Math.min(88, m + [-5, -2, -1, 2, 3, 5][Math.floor(S.rnd() * 6)])); const t = 0.4 + i * 0.6; notes.push({ midi: m, t }); S.violin(b, m, t, 0.5, { sr, amp: a, vib: S.rnd() < 0.6 ? 18 : 0, attack: 0.04, rel: 0.04 }); }); S.noise(b, nz); return { b, notes }; }
const lvl = (x, e) => { let s = 0, pk = 0; for (let i = e - 4096; i < e; i++) { s += x[i] * x[i]; pk = Math.max(pk, Math.abs(x[i])); } return [Math.sqrt(s / 4096), pk]; };
for (const nz of [0.002, 0.005]) for (const seed of [5, 6]) {
  const { b, notes } = passage(seed, nz), q = S.mk(2.5, sr); S.noise(q, nz); const quiet = [], played = [];
  for (let e = 4096; e < q.length; e += 735) quiet.push(lvl(q, e)[0]);
  for (let e = 4096; e < b.length; e += 735) { const [rms, pk] = lvl(b, e), r = f0.frame(b.subarray(e - 4096, e), sr, 55, 2200); played.push({ rms, pk, f: r && r.freq, c: r ? r.clarity : 0 }); }
  const R = L.recCalibSolve(quiet, played, { boost: 1, a4: 440 }); ok(R.ok, `violin passage, room ${nz}: calibrated`); if (!R.ok) continue;
  const x = Float32Array.from(b, v => v * R.boost), found = L.getEngine('segmenter').run({ x, sr }, { m: L.REC_MODES.fast, auto: true, fmin: R.fmin, fmax: R.fmax, conf: 0.85, a4: 440, gate: R.gate });
  const hit = notes.filter(e => found.some(f => f.midi === e.midi && Math.abs(f.start - e.t) < 0.15)).length, floor = nz * 2.5;   // notes quieter than the room (amp under ~2.5x the noise) cannot be heard by anything
  const audible = notes.filter((e, i) => amps[i] * 0.3 > floor).length;
  ok(hit >= audible - 1 && found.length <= notes.length + 1, `violin passage, room ${nz}, seed ${seed}: ${hit}/${notes.length} found (${audible} are above the room), ${found.length - hit} extra, range ${R.fmin}-${R.fmax} Hz`);
}
process.exit(bad ? 1 : 0);
