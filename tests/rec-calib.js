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
ok(r.fmin <= 196 && r.fmin >= 55, `fmin ${r.fmin} covers the lowest note (G3 = 196)`);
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
process.exit(bad ? 1 : 0);
