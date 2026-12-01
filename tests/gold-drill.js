// How the REAL Scale-drill listening does on the teacher-demo gold clips (made by tools/gold/inbox-to-gold.js; git-ignored audio).
//   node tests/gold-drill.js [substring] [--detail]
// It runs the same chain as the live loop in js/app/profiles.js, frame by frame at 60 a second: the microphone filters (high-pass 70 Hz and a 4th-order low-pass, as WebAudio
// computes them), the noise gate (0.004) with its hysteresis, the pitch search limited to the scale's own range plus 5 semitones, sustain tracking, the pitch confidence (0.85),
// the engine named "f0" for scales, and AttemptDetector (js/core/segmenter.js) with the listening that listenFor() gives. The written notes are the clip's truth file.
// Reported per clip: found (a written note heard as an attempt of the right pitch while it sounded), missed, WRONG (an attempt that is no written note: the drill would mark it
// as a wrong note and take 3 points), DUP (the same note heard twice). A good player must show wrong = 0 and dup = 0. Not a ratchet: the number is printed only.
const fs = require('fs'), path = require('path'), lib = require('./lib/load.js');
const dir = path.join(__dirname, 'audio', 'gold'), args = process.argv.slice(2), detail = args.includes('--detail'), only = args.find(a => !a.startsWith('--')) || '';
function wav(file) {
  const b = fs.readFileSync(file); let p = 12, rate = 48000, data = null;
  while (p < b.length - 8) { const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') rate = b.readUInt32LE(p + 12); if (id === 'data') { data = b.subarray(p + 8, p + 8 + n); break; } p += 8 + n + (n & 1); }
  const x = new Float32Array(data.length >> 1); for (let i = 0; i < x.length; i++) x[i] = data.readInt16LE(i * 2) / 32768; return { x, rate };
}
// WebAudio BiquadFilterNode, lowpass / highpass (Q is in dB there). Returns y.
function biquad(x, sr, type, f, qDb) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Math.pow(10, qDb / 20)), a0 = 1 + al;
  const b0 = (type === 'lp' ? (1 - c) / 2 : (1 + c) / 2) / a0, b1 = (type === 'lp' ? 1 - c : -(1 + c)) / a0, b2 = b0, a1 = -2 * c / a0, a2 = (1 - al) / a0, y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; y[i] = v; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; } return y;
}
const TR = (args.find(a => a.startsWith('--trace=')) || '').slice(8).split(',').map(Number), TRC = TR.length === 2 ? TR : null;
const ENG = (args.find(a => a.startsWith('--engine=')) || '').slice(9), f0 = ENG ? lib.findEngine('f0', ENG) : (lib.engineFor ? lib.engineFor('f0', 'scale') : lib.getEngine('f0')), CONF = +(args.find(a => a.startsWith('--conf=')) || '--conf=0.85').slice(7), A4 = 440;
// Conditions: the clean clip, and the ways a real device or room spoils it (seeded, so a run can be repeated).
const COND = (args.find(a => a.startsWith('--cond=')) || '--cond=clean').slice(7);
const rng = seed => { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
const rmsOf = x => { let s = 0; for (let i = 0; i < x.length; i += 7) s += x[i] * x[i]; return Math.sqrt(s / Math.ceil(x.length / 7)); };
function degrade(x, sr, cond) {
  if (cond === 'clean') return x;
  if (cond === 'lowcut') return biquad(biquad(x, sr, 'hp', 300, 1), sr, 'hp', 300, 1);   // a laptop or phone microphone: the low notes lose their fundamental
  if (cond === 'quiet') return x.map(v => v * 0.03);                                       // played far from the microphone (-30 dB)
  if (cond === 'noise20' || cond === 'noise10') {                                          // room noise (low-passed, with a little mains hum) at 20 or 10 dB under the playing
    const r = rng(7), w = new Float32Array(x.length); for (let i = 0; i < w.length; i++) w[i] = r() + r() + r() + r() - 2;
    const n = biquad(w, sr, 'lp', 1500, 0), g = rmsOf(x) / Math.pow(10, (cond === 'noise20' ? 20 : 10) / 20) / Math.max(1e-9, rmsOf(n)), y = new Float32Array(x.length);
    for (let i = 0; i < y.length; i++) y[i] = x[i] + g * (n[i] + 0.3 * Math.sin(2 * Math.PI * 50 * i / sr)); return y;
  }
  if (cond === 'reverb') {                                                                 // a bare room: 40 echoes over 0.5 s, fading
    const r = rng(11), taps = Array.from({ length: 40 }, () => { const d = Math.floor((0.01 + r() * 0.5) * sr); return [d, (r() < 0.5 ? -1 : 1) * 0.18 * Math.exp(-6.9 * d / sr / 0.6)]; }), y = Float32Array.from(x);
    for (const [d, g] of taps) for (let i = d; i < y.length; i++) y[i] += g * x[i - d]; return y;
  }
  throw new Error('unknown condition ' + cond);
}
const cents = (a, b) => 1200 * Math.log2(a / b), noteHz = m => A4 * 2 ** ((m - 69) / 12);
function drillOn(clipName) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, clipName + '.truth.json'))), W = wav(path.join(dir, clipName + '.wav')), sr = W.rate, raw = degrade(W.x, sr, COND);
  const lo = noteHz(Math.min(...t.notes.map(n => n.midi)) - 5), hi = noteHz(Math.max(...t.notes.map(n => n.midi)) + 5), cut = Math.min(6000, Math.max(1000, hi * 3));
  const x = biquad(biquad(biquad(raw, sr, 'hp', 70, 1), sr, 'lp', cut, 0.5412), sr, 'lp', cut, 1.3066);
  const tl = t.notes.map(n => ({ startMs: n.start * 1000 })), NEEDN = +(args.find(a => a.startsWith('--need=')) || '--need=10').slice(7), dl = lib.listenFor(tl, sr, lo, 1 / 60, NEEDN > 6 ? { slowNeed: NEEDN } : null), attempts = [];
  const expectAt = tt => { let c = -1; t.notes.forEach((n, i) => { if (n.start <= tt) c = i; }); return [-1, 0, 1, 2].map(k => t.notes[c + k]).filter(Boolean).map(n => n.midi); };
  const hist = []; let nowT = 0;
  const det = new lib.AttemptDetector(a => { const at = hist.filter(h => h[0] <= a.t + 1e-6 && h[0] > a.t - 0.5), pk = Math.max(...at.map(h => h[1]), 1e-9), here = (hist.find(h => h[0] >= a.t) || [0, 0])[1], now = hist.length ? hist[hist.length - 1][1] : 0; attempts.push(Object.assign(a, { rel: here / pk, relNow: now / pk, lvl: here })); }); det.need = dl.need; det.farNeed = dl.far || 0;  det.fold = !args.includes('--nofold');
  // The gate the app sets by itself when a scale drill starts (startAutoCalib(gentle) in js/app/audio.js): the room noise of the first 1.5 s (median-guarded, as the app does it) sets it between 0.002 and 0.006.
  let G = 0.004; if (!args.includes('--fixedgate')) { const v = []; for (let tt = 0.2; tt < 1.5; tt += 1 / 60) { const e = Math.round(tt * sr); let s = 0; for (let i = e - 4096; i < e; i++) s += x[i] * x[i]; v.push(Math.sqrt(s / 4096)); } v.sort((a, b) => a - b); const q = p => v[Math.min(v.length - 1, Math.floor(v.length * p))] || 0, p95 = Math.min(q(0.95), q(0.5) * 3); const GMIN = +(args.find(a => a.startsWith('--gatemin=')) || '--gatemin=0.002').slice(10); G = Math.min(0.006, Math.max(GMIN, Math.round(Math.max(p95 * 1.5, q(0.5) * 2.2) * 100000) / 100000)); }
  const FR = [], FM = []; let gateOn = false, trkF = 0, trkT = -9;
  for (let tt = 0.5; tt * sr + 1 < x.length; tt += 1 / 60) {
    const end = Math.round(tt * sr), buf = x.subarray(end - 4096, end); if (buf.length < 4096) continue;
    let s = 0; for (let i = 0; i < 4096; i++) s += buf[i] * buf[i]; const rms = Math.sqrt(s / 4096); let sf = 0; for (let i = 4096 - 1024; i < 4096; i++) sf += buf[i] * buf[i]; const fast = Math.sqrt(sf / 1024);
    FR.push([tt, rms]); hist.push([tt, rms]); if (hist.length > 90) hist.shift(); gateOn = rms > G || (gateOn && rms > G * 0.6);
    const track = trkF > 0 && tt - trkT < 0.4; let f = null;
    if (gateOn || (track && rms > G * 0.2)) {
      const yb = dl.win < buf.length ? buf.subarray(buf.length - dl.win) : buf, r = f0.frame(yb, sr, lo, hi), near = r && track && Math.abs(cents(r.freq, trkF)) < 45;
      if (r && (gateOn ? r.clarity > CONF : near && r.clarity > 0.5) || (near && r.clarity > 0.5)) f = r.freq;
    }
    if (f) { trkF = f; trkT = tt; }
    if (TRC && tt >= TRC[0] && tt <= TRC[1]) { const nn = t.notes.find(n => tt - 0.046 >= n.start && tt - 0.046 <= n.start + n.dur / 1000); console.log(tt.toFixed(2), 'rms', rms.toFixed(4), 'gate', gateOn ? 1 : 0, 'f', f ? lib.midiName(Math.round(69 + 12 * Math.log2(f / 440))) + ' ' + f.toFixed(1) : '-', 'written', nn ? lib.midiName(nn.midi) : '-'); }
    FM.push(f ? Math.round(69 + 12 * Math.log2(f / 440)) : null);
    det.expect = expectAt(tt - 0.1);
    det.frame(tt, f, A4, rms, false, fast);
  }
  const stat = { hit: [], wrong: [] };
  const used = new Array(t.notes.length).fill(0), wrong = [], dup = [];
  for (const a of attempts) {
    let hit = -1; for (let i = 0; i < t.notes.length; i++) { const n = t.notes[i]; if (n.midi === a.midi && a.t >= n.start - 0.25 && a.t <= n.start + n.dur / 1000 + 0.15) { hit = i; if (!used[i]) break; } }
    (hit < 0 ? stat.wrong : stat.hit).push({ rel: a.rel, now: a.relNow, lvl: a.lvl });
    if (hit < 0) { let nb = null; for (const n of t.notes) { const e = n.start + n.dur / 1000; if (a.t >= n.start - 0.4 && a.t <= e + 0.4 && (!nb || Math.abs(n.midi - a.midi) < Math.abs(nb.midi - a.midi))) nb = n; }
      const dm = nb ? a.midi - nb.midi : null, kind = nb == null ? 'stray' : Math.abs(dm) % 12 === 0 ? 'octave' : Math.abs(dm) <= 2 ? 'neighbour' : 'other', inside = nb && a.t >= nb.start && a.t <= nb.start + nb.dur / 1000;
      wrong.push(lib.midiName(a.midi) + '@' + a.t.toFixed(1) + ':' + kind + (nb ? (inside ? 'in' : 'gap') : '')); } else if (used[hit]++) dup.push(lib.midiName(a.midi) + '@' + a.t.toFixed(1));
  }
  const causes = [];
  if (args.includes('--causes')) {
    const lvlAt = tm => { let b = null; for (const q of FR) { if (q[0] >= tm) { b = q[1]; break; } } return b == null ? 0 : b; }, pkIn = (a, b) => FR.reduce((m, q) => q[0] >= a && q[0] <= b ? Math.max(m, q[1]) : m, 1e-9);
    for (const a of attempts) {
      const ok = t.notes.some(n => n.midi === a.midi && a.t >= n.start - 0.25 && a.t <= n.start + n.dur / 1000 + 0.15); if (ok) continue;
      const i0 = FR.findIndex(q => q[0] >= a.t - 1e-6); let k = i0, miss = 0; while (k < FR.length && miss < 3) { if (FM[k] === a.midi) miss = 0; else miss++; k++; }   // the attempt lasts while the tracker keeps reading its pitch (3 quiet or other frames end it)
      const dur = Math.max(0, FR[Math.max(i0, k - 1 - miss)][0] - a.t) + 1 / 60;
      let prev = null, next = null; for (const n of t.notes) { const e = n.start + n.dur / 1000; if (e <= a.t + 0.05 && (!prev || e > prev.e)) prev = { m: n.midi, e, s: n.start }; if (n.start > a.t - 0.05 && (!next || n.start < next.s)) next = { m: n.midi, s: n.start }; }
      const here = lvlAt(a.t), before = pkIn(a.t - 0.3, a.t - 0.05), fall = here / before, rise = here / Math.max(1e-9, lvlAt(a.t - 0.1));
      const dP = prev ? a.midi - prev.m : null, dN = next ? a.midi - next.m : null, sincePrev = prev ? a.t - prev.e : null, toNext = next ? next.s - a.t : null;
      const between = prev && next && a.midi >= Math.min(prev.m, next.m) && a.midi <= Math.max(prev.m, next.m);
      let cause;
      if ((sincePrev == null || sincePrev > 0.6) && (toNext == null || toNext > 0.6)) cause = 'outside';
      else if ((dP != null && Math.abs(dP) % 12 === 0 && sincePrev < 0.6) || (dN != null && Math.abs(dN) % 12 === 0 && toNext < 0.6)) cause = 'octave';
      else if (sincePrev != null && sincePrev < 0.5 && fall < 0.85) cause = 'release-tail';
      else if (between) cause = 'passing';
      else if (toNext != null && toNext < 0.5 && Math.abs(dN) <= 2) cause = 'approach';
      else if (sincePrev != null && sincePrev < 0.5 && Math.abs(dP) <= 2) cause = 'after-note';
      else cause = 'other';
      causes.push({ cause, clip: clipName, t: +a.t.toFixed(2), note: lib.midiName(a.midi), dur: +dur.toFixed(2), fall: +fall.toFixed(2), rise: +rise.toFixed(2), dP, dN, since: sincePrev == null ? null : +sincePrev.toFixed(2), toNext: toNext == null ? null : +toNext.toFixed(2) });
    }
  }
  const missed = t.notes.map((n, i) => used[i] ? null : lib.midiName(n.midi) + '@' + n.start.toFixed(1)).filter(Boolean);
  const regOf = m => m <= 62 ? 'low' : m >= 81 ? 'high' : 'mid', reg = { low: [0, 0], mid: [0, 0], high: [0, 0] };
  t.notes.forEach((n, i) => { const g = reg[regOf(n.midi)]; g[0]++; if (used[i]) g[1]++; });
  const tuner = { frames: 0, ok: 0, oct: 0, other: 0, none: 0, byReg: { low: [0, 0], mid: [0, 0], high: [0, 0] } };   // the tuner: one frame at a time, inside the written notes (clarity over 0.85)
  for (const n of t.notes) for (let s = n.start + 0.1; s < n.start + n.dur / 1000 - 0.05; s += 0.04) {
    const k = Math.round(s * sr), r = f0.frame(x.subarray(k, k + 4096), sr, 180, 2800), g = tuner.byReg[regOf(n.midi)]; tuner.frames++; g[0]++;
    if (!r || !(r.freq > 0) || r.clarity <= CONF) { tuner.none++; continue; }
    const st = 12 * Math.log2(r.freq / noteHz(n.midi)); if (Math.abs(st) < 0.5) { tuner.ok++; g[1]++; } else if ([12, -12, 24, -24].some(o => Math.abs(st - o) < 0.5)) tuner.oct++; else tuner.other++;
  }
  return { causes, reg, tuner, stat, name: clipName, n: t.notes.length, found: t.notes.length - missed.length, missed, wrong, dup };
}
const names = fs.readdirSync(dir).filter(f => f.endsWith('.truth.json') && (only && fs.existsSync(path.join(dir, only + '.truth.json')) ? f === only + '.truth.json' : f.includes(only)) && /^(abrsm-g[2-5]|trinity)/.test(f)).map(f => f.replace('.truth.json', '')).sort();
if (args.includes('--child')) { process.stdout.write(JSON.stringify(drillOn(names[0]))); process.exit(0); }
const { spawn } = require('child_process');
function runOne(n) { return new Promise(res => { let out = ''; const p = spawn(process.execPath, [__filename, n, '--child', ...args.filter(a => a.startsWith('--engine=') || a.startsWith('--cond=') || a === '--fixedgate' || a.startsWith('--conf=') || a.startsWith('--gatemin=') || a === '--nofold' || a === '--causes' || a.startsWith('--need='))], { stdio: ['ignore', 'pipe', 'inherit'] }); p.stdout.on('data', d => out += d); p.on('close', () => { try { res(JSON.parse(out)); } catch { res({ name: n, n: 0, found: 0, missed: [], wrong: [], dup: [], stat: { hit: [], wrong: [] }, failed: true }); } }); }); }
(async () => {
  const res = [], todo = names.slice(); await Promise.all(Array.from({ length: Math.min(10, names.length) }, async () => { while (todo.length) res.push(await runOne(todo.shift())); }));
  res.sort((a, b) => a.name < b.name ? -1 : 1);
  for (const r of res) console.log(r.name.padEnd(36), r.found + '/' + r.n, 'missed', r.missed.length, 'WRONG', r.wrong.length, 'DUP', r.dup.length, detail || r.wrong.length + r.dup.length + r.missed.length ? ' | m:' + r.missed.slice(0, 6).join(' ') + ' | w:' + r.wrong.slice(0, 8).join(' ') + ' | d:' + r.dup.slice(0, 6).join(' ') : '');
  const kinds = {}; res.forEach(r => r.wrong.forEach(w => { const k = w.split(':')[1]; kinds[k] = (kinds[k] || 0) + 1; })); console.log('wrong notes by kind', JSON.stringify(kinds));
  const sum = k => res.reduce((s, r) => s + (typeof r[k] === 'number' ? r[k] : r[k].length), 0);
  console.log('TOTAL clips ' + res.length + ' notes ' + sum('n') + ' found ' + sum('found') + ' missed ' + sum('missed') + ' WRONG ' + sum('wrong') + ' DUP ' + sum('dup') + '  (clips with no wrong/dup/missed: ' + res.filter(r => !r.wrong.length && !r.dup.length && !r.missed.length).length + ')');
  if (args.includes('--causes')) {
    const C = res.flatMap(r => r.causes || []), by = {}; C.forEach(c => (by[c.cause] = by[c.cause] || []).push(c)); const med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
    console.log('WRONG NOTES BY CAUSE (' + C.length + '): cause | n | median length s | median level now/peak before | share longer than 0.17 s | examples');
    for (const k of Object.keys(by).sort((a, b) => by[b].length - by[a].length)) { const L = by[k]; console.log(' ', k.padEnd(13), String(L.length).padStart(3), '|', med(L.map(c => c.dur)), '|', med(L.map(c => c.fall)), '|', (100 * L.filter(c => c.dur >= 0.17).length / L.length).toFixed(0) + '%', '|', L.slice(0, 4).map(c => c.clip.replace(/-(d)oct.*/, '') + '@' + c.t + ' ' + c.note + ' ' + c.dur + 's').join('; ')); }
    fs.writeFileSync(path.join(dir, '_logs', 'causes.json'), JSON.stringify(C, null, 1)); }
  if (args.includes('--summary')) { const S = { engine: ENG || 'yin', cond: COND, clips: res.length, notes: sum('n'), found: sum('found'), wrong: sum('wrong'), dup: sum('dup'), clean: res.filter(r => !r.wrong.length && !r.dup.length && !r.missed.length).length, reg: { low: [0, 0], mid: [0, 0], high: [0, 0] }, tuner: { frames: 0, ok: 0, oct: 0, other: 0, none: 0, byReg: { low: [0, 0], mid: [0, 0], high: [0, 0] } } };
    for (const r of res) { if (!r.reg) continue; for (const k of ['low', 'mid', 'high']) { S.reg[k][0] += r.reg[k][0]; S.reg[k][1] += r.reg[k][1]; S.tuner.byReg[k][0] += r.tuner.byReg[k][0]; S.tuner.byReg[k][1] += r.tuner.byReg[k][1]; } for (const k of ['frames', 'ok', 'oct', 'other', 'none']) S.tuner[k] += r.tuner[k]; }
    console.log('SUMMARY ' + JSON.stringify(S)); }
  if (args.includes('--rel')) { const q = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(p * (a.length - 1))].toFixed(2) : '-'; };
    for (const k of ['hit', 'wrong']) { const L = res.flatMap(r => r.stat[k]); console.log(k, L.length, 'level at attempt start / peak of the previous 0.5 s, p5 p25 p50 p75 p95:', [.05, .25, .5, .75, .95].map(p => q(L.map(o => o.rel), p)).join(' ')); } }
})();
