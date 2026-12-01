// Grades the real teacher-demo gold clips with the app's Scale-drill graders (Strict and Practical). These clips are 90%+ performances, so a good grader must
// give them Distinction-level marks (87+). A low score on one of them means the grader (or the detector feeding it) is too harsh, not that the player was weak.
//   node tests/gold-grade.js [substring]        (needs the gold clips made by tools/gold/inbox-to-gold.js; they are git-ignored)
// Each clip is cut into its passes from the name (ssaa = scale, scale, arpeggio, arpeggio; one scale = up and down). The slots are built the way
// tests/scale-scorers.js builds them: per-note frames (yin at 20 ms steps, after the grader's dev()), holdStats, steadiness, onset error from the clip's own pulse
// (a straight line fitted to the onsets: the demos have no click, so only evenness can count). Not a ratchet: results are printed only.
const fs = require('fs'), path = require('path'), lib = require('./lib/load.js');
const dir = path.join(__dirname, 'audio', 'gold'), only = process.argv[2] || '';
const strict = lib.findEngine('scorer', 'strict'), prac = lib.findEngine('scorer', 'practical');
const rule = lib.ruleFor('violin'), params = { tolerance: 12, expressive: 1, drift: 70 };
function wav(file) {   // 16-bit PCM mono WAV written by ffmpeg
  const b = fs.readFileSync(file); let p = 12, rate = 48000, data = null;
  while (p < b.length - 8) { const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') rate = b.readUInt32LE(p + 12); if (id === 'data') { data = b.subarray(p + 8, p + 8 + n); break; } p += 8 + n + (n & 1); }
  const x = new Float32Array(data.length >> 1); for (let i = 0; i < x.length; i++) x[i] = data.readInt16LE(i * 2) / 32768; return { x, rate };
}
const median = a => { const s = a.slice().sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
function passesOf(name, oct) {
  const pat = (name.match(/-(s|a|ss|sa|ssa|saa|ssaa|aa|aaa)(?:-[a-z]{3})?$/) || [])[1] || 's', chrom = /chrom/.test(name), out = [];
  for (const ch of pat) out.push(ch === 's' ? (chrom ? 24 * oct + 2 : 14 * oct + 1) : 6 * oct + 1);
  return out;
}
const rows = [];
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.truth.json') && f.includes(only) && /^(abrsm-g[2-5]|trinity)/.test(f)).sort()) {
  const name = f.replace('.truth.json', ''), wf = path.join(dir, name + '.wav'); if (!fs.existsSync(wf)) continue;
  const t = JSON.parse(fs.readFileSync(path.join(dir, f))), { x, rate } = wav(wf), oct = +(name.match(/-(\d)oct/) || [])[1] || 1, sizes = passesOf(name, oct);
  if (sizes.reduce((s, n) => s + n, 0) > t.notes.length + 8) { rows.push([name, 'pattern does not fit notes']); continue; }
  let at = 0; const res = { P: [], S: [] };
  for (const size of sizes) {
    const notes = t.notes.slice(at, at + size); at += size; if (notes.length < size * 0.9) continue;
    const slots = [], ons = notes.map(n => n.start), beat = median(ons.slice(1).map((v, i) => v - ons[i])) * 1000;
    const bs = [0]; for (let i = 1; i < ons.length; i++) bs.push(bs[i - 1] + Math.max(1, Math.round((ons[i] - ons[i - 1]) * 1000 / beat)));   // a held note (long tonic, held top note) is 2 beats, not unevenness
    const mb = bs.reduce((s, v) => s + v, 0) / bs.length, mo = ons.reduce((s, v) => s + v, 0) / ons.length;   // least-squares line of onset time against beats
    const slope = bs.reduce((s, v, i) => s + (v - mb) * (ons[i] - mo), 0) / bs.reduce((s, v) => s + (v - mb) ** 2, 0);
    const lo = Math.min(...notes.map(n => n.midi));
    notes.forEach((n, i) => {
      const frames = [], midi = n.midi, t0 = n.start, t1 = n.start + n.dur / 1000;
      for (let s = t0; s < t1 - 0.05; s += 0.02) {
        const k = Math.round(s * rate), r = lib.yin(x.subarray(k, k + 4096), rate, 190, 2600, 0.15);
        if (r && r.freq > 0 && r.clarity > 0.8) { const m = Math.round(69 + 12 * Math.log2(r.freq / 440)); if (m === midi) frames.push(prac.dev(1200 * Math.log2(r.freq / (440 * 2 ** ((midi - 69) / 12))), { midi, root: lo % 12, fretless: true, params })); }
      }
      if (frames.length < 3) { slots.push({ index: i, pass: 1, name: 'n' + i, midi, d: 'up', k: 'h', c: 0, m: 0, a: 0, s: 1, e: 0, sp: 0, wrong: 0, rt: 0, missed: 1 }); return; }
      const st = lib.holdStats(frames, 10, rule.smooth), body = lib.smoothCents(frames.slice(Math.min(3, frames.length >> 2)), rule.smooth), m = lib.evalMedian(body);
      slots.push({ index: i, pass: 1, name: 'n' + i, midi, d: i < (size + 1) / 2 ? 'up' : 'down', k: 'h', c: st.c, m, a: st.a, s: st.s, e: (ons[i] - (mo + slope * (bs[i] - mb))) * 1000, sp: Math.abs(frames[0] - m), wrong: 0, rt: 0 });
    });
    for (const [eng, key] of [[prac, 'P'], [strict, 'S']]) { const r = eng.evaluate(slots, { beatMs: beat, mode: 'tempo', wobbleCap: rule.wobble, params }); res[key].push(r); }
  }
  const avg = (k, g) => (res[k].reduce((s, r) => s + (g(r) || 0), 0) / Math.max(1, res[k].length));
  const tot = r => r.total != null ? r.total : r.score;
  rows.push([name, 'Practical ' + avg('P', tot).toFixed(0) + ' (' + res.P.map(r => tot(r).toFixed(0)).join('/') + ')', 'Strict ' + avg('S', tot).toFixed(0), 'pillars(P) ' + ['pitch', 'fluency', 'tone'].map(k => avg('P', r => (r.pillars || r)[k]).toFixed(0)).join('/')]);
}
for (const r of rows) console.log(r.join(' | '));
