// Violin melody over a band (chords, bass, a second violin): can the one tune be picked out of what Basic Pitch hears? A ratchet like the others.
// node tests/melody-mix.js [--update]     METHOD=extractMelody|melodyLine   DBG="harmony" prints expected and found
// Real Basic Pitch model in Node (needs tools/node_modules), the app's bpToEvents / markAttacks / refineEvents, then the melody picker under test.
const fs = require('fs'), path = require('path');
const S = require('./lib/synth.js'), lib = require('./lib/load.js'), nm = path.join(lib.root, 'tools', 'node_modules'), BASE = path.join(__dirname, 'baselines', 'melody-mix.json');
const tf = require(path.join(nm, '@tensorflow', 'tfjs')), BPm = require(path.join(nm, '@spotify', 'basic-pitch'));
const SR = 22050, BEAT = 0.45;
// level = band loudness relative to the violin
const MIXES = { 'band -6dB': { amp: 0.5 }, 'band equal': { amp: 1 }, 'band +4dB': { amp: 1.6 }, 'harmony': { amp: 0.8, harmony: true } };
function tune(seed) {                                    // 16 violin notes, scale-like steps, one or two beats each
  S.setSeed(seed); const out = []; let t = 0.5, m = 69 + Math.floor(S.rnd() * 5);
  for (let i = 0; i < 16; i++) { m = Math.max(60, Math.min(84, m + [-4, -3, -2, -2, -1, 1, 2, 2, 3, 4][Math.floor(S.rnd() * 10)])); const d = BEAT * (S.rnd() < 0.5 ? 1 : 2); out.push({ midi: m, t, d: d * 0.92 }); t += d; }
  return { notes: out, len: t + 0.8 };
}
function render(ph, mix, seed) {
  const b = S.mk(ph.len, SR); S.setSeed(seed + 99);
  ph.notes.forEach(n => S.INST.violin(b, n.midi, n.t, n.d, { sr: SR, vib: 16, attack: 0.04, rel: 0.04, amp: 0.3 }));
  for (let t = 0.5, k = 0; t < ph.len - 0.6; t += BEAT * 2, k++) {                 // a chord every two beats and a bass note on every beat
    const root = 48 + [0, 5, 7, 5, 2, 9][k % 6], third = [3, 4][k % 2], A = 0.3 * mix.amp;
    [root + 12, root + 12 + third, root + 19].forEach((m, i) => S.INST.guitar(b, m, t + i * 0.02, BEAT * 2, { sr: SR, amp: A * 0.9 }));
    S.INST.guitar(b, root - 12, t, BEAT, { sr: SR, amp: A }); S.INST.guitar(b, root - 12, t + BEAT, BEAT, { sr: SR, amp: A });
  }
  if (mix.harmony) ph.notes.forEach(n => S.INST.violin(b, n.midi - 9, n.t, n.d, { sr: SR, vib: 12, attack: 0.05, rel: 0.05, amp: 0.3 * 0.6 }));   // a second violin a sixth below
  S.noise(b, 0.002); return b;
}
function match(found, truth) {
  let hit = 0, wrong = 0; const used = new Set();
  for (const t of truth) { const j = found.findIndex((f, i) => !used.has(i) && Math.abs(f.start - t.t) < 0.15 && f.midi === t.midi); if (j >= 0) { used.add(j); hit++; } }
  wrong = found.length - hit; return { hit, extra: wrong, n: truth.length };
}
(async () => {
  const dir = path.join(nm, '@spotify', 'basic-pitch', 'model'), mj = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'))), bin = fs.readFileSync(path.join(dir, 'group1-shard1of1.bin'));
  const model = tf.loadGraphModel(tf.io.fromMemory({ modelTopology: mj.modelTopology, weightSpecs: mj.weightsManifest[0].weights, weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length), format: mj.format, generatedBy: mj.generatedBy, convertedBy: mj.convertedBy }));
  const BP = new BPm.BasicPitch(model), pick = process.env.METHOD || (lib.melodyLine ? 'melodyLine' : 'extractMelody'), res = {};
  for (const [name, mix] of Object.entries(MIXES)) {
    let hit = 0, extra = 0, n = 0;
    for (const seed of [3, 4, 5, 6]) {
      const ph = tune(seed), b = render(ph, mix, seed), F = [], O = [], C = [];
      await BP.evaluateModel(b, (f, o, c) => { for (let i = 0; i < f.length; i++) { F.push(f[i]); O.push(o[i]); } for (let i = 0; i < c.length; i++) C.push(c[i]); }, () => {});
      const raw = BPm.noteFramesToTime(BPm.addPitchBendsToNoteEvents(C, BPm.outputToNotesPoly(F, O, 0.5, 0.3, 11, true, 3500, 100)));
      let ev = lib.bpToEvents(raw, 440); if (lib.markAttacks) ev = lib.markAttacks(ev, b, SR); if (lib.refineEvents) ev = lib.refineEvents(ev, b, SR, { a4: 440, poly: true });
      const found = lib[pick](ev, { lo: 58, hi: 90, poly: false });
      if (process.env.DBG && name.includes(process.env.DBG)) { console.log('--', name, seed); console.log(' expected', ph.notes.map(t => t.midi + '@' + t.t.toFixed(2)).join(' ')); console.log(' found   ', found.map(f => f.midi + '@' + f.start.toFixed(2)).join(' ')); }
      const r = match(found, ph.notes); hit += r.hit; extra += r.extra; n += r.n;
    }
    const prec = hit / Math.max(1, hit + extra), rec = hit / n; res[name] = +(prec + rec ? 2 * prec * rec / (prec + rec) : 0).toFixed(3);
    console.log(name.padEnd(12), 'F1', res[name], 'found', hit + '/' + n, 'extra', extra);
  }
  const mean = +(Object.values(res).reduce((a, b) => a + b, 0) / Object.keys(res).length).toFixed(3); console.log('MEAN F1', mean, '(' + pick + ')');
  const old = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null; let bad = 0;
  if (old) { for (const k in res) if (old.cases[k] !== undefined && res[k] < old.cases[k] - 0.05) { console.log('REGRESSION', k, res[k], 'was', old.cases[k]); bad++; } if (mean < old.mean - 0.02) { console.log('REGRESSION mean', mean, 'was', old.mean); bad++; } if (!bad) console.log('OK - nothing got worse'); }
  if (bad) process.exit(1);
  if (process.argv.includes('--update') || !old) { const cases = {}; for (const k in res) cases[k] = Math.max(res[k], old && old.cases[k] || 0); fs.writeFileSync(BASE, JSON.stringify({ mean: Math.max(mean, old ? old.mean : 0), cases }, null, 1)); console.log('Baseline saved.'); }
})().catch(e => { console.error(e); process.exit(1); });
