// Hear scale, guitar and ukulele: the real recordings are laid out as Hear scale does (js/app/reference.js) for every position and several roots, and the sound is measured:
// each note is a fresh pluck on its beat (each note starts within 15 ms of its beat), at the pitch asked once the pluck has settled (within 5 cents), at an even level, and there is never a slur.
// Needs ffmpeg for the recordings (tests/lib/samples-node.js); without it the test says SKIP.  Run: node tests/hear-plucked.js
const lib = require('./lib/load.js'), S = require('./lib/samples-node.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
if (!S.hasFfmpeg()) { console.log('SKIP: ffmpeg not found'); process.exit(0); }
const SR = 44100, hz = m => 440 * Math.pow(2, (m - 69) / 12);
for (const inst of ['guitar', 'ukulele']) {
  const v = lib.smVoice(S.bank(lib, inst)), pc = lib.controls(inst).position, poss = pc ? pc.options.map(o => o.value) : [undefined];
  for (const pos of poss) for (const root of [0, 2, 7, 9]) for (const span of [1, 2]) {
    const plan = lib.planScale(inst, root, span, pos); if (plan.clamped || !plan.fits) continue;
    const tl = lib.buildTimeline({ start: plan.start, type: 'major', span: plan.span, bpm: 80, slur: lib.slurSize(inst, 'slur4'), rootPc: root }), out = new Float32Array(Math.ceil((lib.timelineEndMs(tl) / 1000 + 3) * SR));
    tl.forEach(n => v(out, SR, { midi: n.midi, cents: 0, t0: n.startMs / 1000 + 0.2, dur: n.durationMs / 1000, amp: 0.3, vel: 1, a4: 440 }));
    let worstC = 0, lo = 1e9, hi = 0, unread = 0;
    tl.forEach(n => {
      const t = n.startMs / 1000 + 0.2, a = Math.round((t + 0.3) * SR), f = lib.yin(out.slice(a, a + 4096), SR, 60, 2000), fr = f && (f.freq || f.f0 || f);
      if (fr > 0) { const c = 1200 * Math.log2(fr / hz(n.midi)); if (Math.abs(c) > Math.abs(worstC)) worstC = c; } else unread++;
      let pk = 0; for (let k = Math.round(t * SR); k < Math.round((t + 0.3) * SR); k++) pk = Math.max(pk, Math.abs(out[k])); lo = Math.min(lo, pk); hi = Math.max(hi, pk);
    });
    ok(tl.every(n => n.slurStart) && unread === 0 && Math.abs(worstC) <= 5  && lo / hi > 0.6,
      `${inst} ${pos || ''} root ${root} ${plan.span} oct: no slur, pitch ${worstC.toFixed(1)}c, level ${(lo / hi).toFixed(2)}`);
  }
}
// Every note of the range played alone: it starts on its beat (the quiet touch of the pick before the pluck does not count), so no note sounds late.
for (const inst of ['guitar', 'ukulele']) {
  const v = lib.smVoice(S.bank(lib, inst)), late = [];
  for (let m = inst === 'guitar' ? 40 : 60; m <= 86; m++) {
    const out = new Float32Array(SR * 2); v(out, SR, { midi: m, cents: 0, t0: 0.5, dur: 0.6, amp: 0.3, vel: 1, a4: 440 });
    let pk = 0; for (let k = 0; k < SR * 1.2; k++) pk = Math.max(pk, Math.abs(out[k]));
    let on = 0; for (let k = Math.round(0.3 * SR); k < SR; k++) if (Math.abs(out[k]) > 0.2 * pk) { on = (k / SR - 0.5) * 1000; break; }
    if (Math.abs(on) > 15) late.push(m + ':' + on.toFixed(0));
  }
  ok(!late.length, `${inst}: every note starts within 15 ms of its beat ${late.join(' ')}`);
}
process.exit(fail ? 1 : 0);
