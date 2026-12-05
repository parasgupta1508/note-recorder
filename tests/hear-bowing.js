// Hear scale, violin: the real recordings are laid out as Hear scale does (js/app/reference.js refSchedule) and the sound is measured.
// A new bow (a slur start, or any note when bowing is Separate) must leave a gap in the sound; a note inside a slur must run on without one.
// Needs ffmpeg for the recordings (tests/lib/samples-node.js); without it the test says SKIP.  Run: node tests/hear-bowing.js
const lib = require('./lib/load.js'), S = require('./lib/samples-node.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
if (!S.hasFfmpeg()) { console.log('SKIP: ffmpeg not found'); process.exit(0); }
const SR = 44100, v = lib.smVoice(S.bank(lib, 'violin'));
for (const [slur, type, span] of [[1, 'major', 1], [2, 'major', 1], [3, 'major', 2], [4, 'major', 1], [6, 'major', 2], [8, 'major', 2]]) {
  const tl = lib.buildTimeline({ start: 55, type, span, bpm: 80, slur, rootPc: 7 }), out = new Float32Array(Math.ceil((lib.timelineEndMs(tl) / 1000 + 3) * SR)), gs = [];
  tl.forEach(n => { if (n.slurStart || !gs.length) gs.push([n]); else gs[gs.length - 1].push(n); });
  gs.forEach(g => g.forEach((n, i) => v(out, SR, { midi: n.midi, cents: 0, t0: n.startMs / 1000 + 0.2, dur: n.durationMs / 1000 + (i < g.length - 1 ? 0.02 : 0), amp: 0.3, vel: 1, a4: 440, legato: i > 0 })));
  const env = t => { let s = 0; const a = Math.round(t * SR), w = Math.round(0.01 * SR); for (let i = a; i < a + w; i++) s += out[i] * out[i]; return Math.sqrt(s / w); };
  let bad = 0;
  tl.slice(1).forEach(n => { const t = n.startMs / 1000 + 0.2; let m = 1e9; for (let x = -0.04; x <= 0.04; x += 0.005) m = Math.min(m, env(t + x)); const r = m / Math.max(env(t - 0.08), 1e-9); if (n.slurStart ? r > 0.3 : r < 0.5) bad++; });
  ok(bad === 0, `slur ${slur} ${type} ${span} oct: a gap at every new bow, none inside a slur (${bad} wrong of ${tl.length - 1})`);
}
process.exit(fail ? 1 : 0);
