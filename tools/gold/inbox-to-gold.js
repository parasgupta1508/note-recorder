// Turns the plain scale / arpeggio / chromatic mp3s in tests/audio/inbox/ into gold clips (tests/audio/gold/<name>.wav + .truth.json).
//   node tools/gold/inbox-to-gold.js [substring] [--write]      without --write it only prints the table (dry run)
// How the truth is made (the notes are NOT taken from the pitch tracker, only their times are):
//   1. The title says root, mode (major / harmonic / melodic / plain minor), octaves, scale and/or arpeggio, or chromatic.
//   2. Every candidate written sequence (scale x1-2 then arpeggio x0-2, up and down) is lined up with the notes yin finds (runs of one
//      semitone of 100 ms or more, clarity over 0.9) by edit distance. The best one wins. An octave slip of yin keeps its time but gets the
//      written pitch; a written note with no run is dropped; extra short runs (tracker slips) are ignored.
//   3. It refuses (writes nothing) when more than 6% of the written notes have no run or a wrong pitch class, so a wrong title, talking,
//      or a player who stopped is not turned into a gold clip. Intonation is not judged: no cents are written, as in make-scale-truth.js.
// Skipped on purpose (later, one kind at a time): double stops (thirds, sixths), bowing exercises, one-string / open-string exercises,
// partial scales (first 5 notes, descending only), dominant / diminished 7th, the long "Daily Practice" files.
// Decoded audio and note runs are cached in tests/audio/inbox/_work/. Everything stays in tests/audio/ (git-ignored): never commit audio.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const root = path.join(__dirname, '..', '..'), lib = require(path.join(root, 'tests', 'lib', 'load.js')), sr = 44100, HALF = 0.046;
const inbox = path.join(root, 'tests', 'audio', 'inbox'), work = path.join(inbox, '_work'), gold = path.join(root, 'tests', 'audio', 'gold');
fs.mkdirSync(work, { recursive: true }); fs.mkdirSync(gold, { recursive: true });
const args = process.argv.slice(2), WRITE = args.includes('--write'), only = args.find(a => !a.startsWith('--')) || '';
const SKIP = /Grade 2 ｜ C Major - 1 Octave|thirds|sixths|bowing|spiccato|one string|open strings|first 5|descending only|dominant|diminished|technical|Daily Practice/i;
const TYPES = {
  major: [0, 2, 4, 5, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11], melodic: [0, 2, 3, 5, 7, 9, 11], natural: [0, 2, 3, 5, 7, 8, 10],
  majarp: [0, 4, 7], minarp: [0, 3, 7], chrom: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] };
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const slug = f => f.replace(/\.mp3$/, '').replace(/[^A-Za-z0-9]+/g, '-').slice(0, 70);
function parse(f) {
  const t = f.replace(/\.mp3$/, '');
  let m = t.match(/chromatic.*?starting on\s+([A-G])\s?(#|b|flat|sharp)?/i);
  if (m) m[1] = m[1].toUpperCase();
  const acc = a => !a ? 0 : (a === '#' || a === 'sharp') ? 1 : -1;
  const oct = +((t.match(/(\d)\s*Octave/i) || [])[1] || (/one octave/i.test(t) ? 1 : 1));
  if (m) return { kind: 'chrom', pc: (PC[m[1]] + acc(m[2]) + 12) % 12, oct, key: m[1] + (m[2] ? (acc(m[2]) > 0 ? 's' : 'b') : '') + 'chrom' };
  m = t.match(/\b([A-G])\s?(#|b|flat|sharp)?\s+(?:(?:harmonic|melodic)\s+)?(Major|major|Minor|minor)\b/);
  if (!m) return null;
  const major = /major/i.test(m[3]), mode = major ? ['major'] : /harmonic/i.test(t) ? ['harmonic'] : /melodic/i.test(t) ? ['melodic'] : ['harmonic', 'melodic', 'natural'];
  return { kind: major ? 'major' : 'minor', modes: mode, pc: (PC[m[1]] + acc(m[2]) + 12) % 12, oct, key: m[1] + (m[2] ? (acc(m[2]) > 0 ? 's' : 'b') : '') + (major ? 'major' : 'minor' + (mode.length === 1 ? mode[0].slice(0, 3) : '')) };
}
const updown = a => a.concat(a.slice(0, -1).reverse());
const climb = (iv, oct, root) => { const up = []; for (let o = 0; o < oct; o++) iv.forEach(i => up.push(root + 12 * o + i)); up.push(root + 12 * oct); return up; };
function seqOf(p, mode, root, pat) {   // melodic minor goes up with the raised sixth and seventh and comes down as the natural minor
  const out = [];
  for (const ch of pat) {
    if (ch === 'S') {
      if (p.kind === 'chrom') out.push(...updown(climb(TYPES.chrom, p.oct, root)));
      else if (mode === 'melodic') { const up = climb(TYPES.melodic, p.oct, root), dn = climb(TYPES.natural, p.oct, root); out.push(...up, ...dn.slice(0, -1).reverse()); }
      else out.push(...updown(climb(TYPES[mode], p.oct, root)));
    } else out.push(...updown(climb(p.kind === 'major' ? TYPES.majarp : TYPES.minarp, p.oct, root)));
  }
  return out;
}
const ins = r => 0.15 + 0.85 * Math.min(1, Math.max(0, (r.t1 - r.t0) - 0.1) / 0.3);   // an extra run costs more the longer it sounds: a sustained sound is a note, a 100 ms blip is a tracker slip
function align(E, F) {  // edit distance; returns {cost, pairs:[expectedIndex -> foundIndex|-1, 'slip'|'ok'|'wrong']}
  const n = E.length, m = F.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), B = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  const sub = (e, f) => e === f ? 0 : (e - f) % 12 === 0 ? 0.5 : 1.2;
  for (let i = 1; i <= n; i++) { D[i][0] = i; B[i][0] = 1; } for (let j = 1; j <= m; j++) { D[0][j] = D[0][j - 1] + ins(F[j - 1]); B[0][j] = 2; }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    let c = D[i - 1][j - 1] + sub(E[i - 1], F[j - 1].m), b = 0; const d1 = D[i - 1][j] + 1, d2 = D[i][j - 1] + ins(F[j - 1]);
    if (d1 < c) { c = d1; b = 1; } if (d2 < c) { c = d2; b = 2; } D[i][j] = c; B[i][j] = b;
  }
  const pairs = new Array(n).fill(null); let i = n, j = m;
  while (i > 0 || j > 0) { const b = B[i][j]; if (i > 0 && j > 0 && b === 0) { pairs[i - 1] = j - 1; i--; j--; } else if (i > 0 && (b === 1 || j === 0)) i--; else j--; }
  return { cost: D[n][m], pairs };
}
function runsOf(f) {
  const rj = path.join(work, slug(f) + '.runs.json'); if (fs.existsSync(rj)) return JSON.parse(fs.readFileSync(rj));
  const o = path.join(work, slug(f) + '.f32');
  if (!fs.existsSync(o)) spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(inbox, f), '-ac', '1', '-ar', String(sr), '-f', 'f32le', o]);
  const b = fs.readFileSync(o), x = new Float32Array(b.buffer, b.byteOffset, b.length >> 2);
  const at = t => { const i = Math.round(t * sr), r = lib.yin(x.subarray(i, i + 4096), sr, 190, 2600, 0.15); return r && r.freq > 0 && r.clarity > 0.9 ? Math.round(69 + 12 * Math.log2(r.freq / 440)) : null; };
  const runs = [];
  for (let t = 0; t < x.length / sr - 0.1; t += 0.02) { const m = at(t); if (m === null) continue; const l = runs[runs.length - 1]; if (l && l.m === m && t - l.t1 < 0.07) l.t1 = t; else runs.push({ m, t0: t, t1: t }); }
  const keep = runs.filter(r => r.t1 - r.t0 >= 0.1).filter((r, i, a) => { const p = a[i - 1]; return !(p && [12, 24, 36].includes(Math.abs(r.m - p.m)) && r.t1 - r.t0 < 0.4); })
    .map(r => ({ m: r.m, t0: +r.t0.toFixed(3), t1: +r.t1.toFixed(3) }));
  fs.writeFileSync(rj, JSON.stringify(keep)); return keep;
}
const files = fs.readdirSync(inbox).filter(f => f.endsWith('.mp3') && f.includes(only)).sort();
const rows = [], done = [];
for (const f of files) {
  if (SKIP.test(f)) { rows.push([f.slice(0, 58), 'skipped (not a plain scale, later, or already a gold clip)']); continue; }
  const p = parse(f); if (!p) { rows.push([f.slice(0, 58), 'title not understood']); continue; }
  const F = runsOf(f); let best = null;
  const modes = p.kind === 'chrom' ? ['chrom'] : p.modes;
  for (const mode of modes) for (let root = 48; root <= 72; root++) if (root % 12 === p.pc) for (const pat of ['S', 'SS', 'SA', 'SSA', 'SAA', 'SSAA', 'A', 'AA', 'AAA']) {
    if (p.kind === 'chrom' && /A/.test(pat)) continue;
    const E = seqOf(p, mode, root, pat), al = align(E, F), rel = al.cost / E.length;
    if (!best || rel < best.rel - 0.002) best = { mode, root, pat, E, al, rel };
  }
  const { E, al } = best; let ok = 0, slip = 0, miss = 0;
  const notes = [];
  E.forEach((m, i) => { const j = al.pairs[i]; if (j === null || j === undefined) { miss++; return; } const r = F[j];
    if (r.m === m) ok++; else if ((r.m - m) % 12 === 0) slip++; else { miss++; return; }
    notes.push({ midi: m, t0: r.t0, t1: r.t1, j }); });
  // yin can split one sounding note (an octave flip in the middle): runs of the same pitch class that sit next to the matched run, with nothing matched between, belong to it.
  const matchedJ = new Set(notes.map(n => n.j)); let merged = 0;
  for (const n of notes) {
    for (const dir of [-1, 1]) for (let k = n.j + dir; k >= 0 && k < F.length && !matchedJ.has(k); k += dir) {
      const q = F[k]; if (((q.m - n.midi) % 12 + 12) % 12 !== 0 || (dir < 0 ? n.t0 - q.t1 : q.t0 - n.t1) > 0.4) break;
      if (dir < 0) n.t0 = Math.min(n.t0, q.t0); else n.t1 = Math.max(n.t1, q.t1); merged++;
    }
  }
  const bad = (miss) / E.length, extra = F.length - ok - slip - miss - merged;
  const acc = { abrsm: /^ABRSM/.test(f) }, grade = (f.match(/Grade\s?(\d)/i) || [])[1] || 'x';
  const name = (acc.abrsm ? 'abrsm' : 'trinity') + '-g' + grade + '-' + p.key.toLowerCase() + '-' + p.oct + 'oct-' + best.pat.toLowerCase() + (best.mode !== 'major' && p.kind === 'minor' && modes.length > 1 ? '-' + best.mode.slice(0, 3) : '');
  const verdict = bad > 0.06 ? 'REFUSED' : 'ok';
  rows.push([f.slice(0, 58), name, 'pat ' + best.pat + (modes.length > 1 ? '/' + best.mode : ''), E.length + ' written', ok + ' exact', slip + ' octave-slip', miss + ' missing', extra + ' extra', verdict]);
  if (verdict === 'ok' && WRITE) {
    const first = notes[0].t0 + HALF, SH = Math.max(0, first - 1.0), end = notes[notes.length - 1].t1 + HALF + 0.6;
    const truth = { instrument: 'violin', a4: 440, device: 'YouTube video (mp3 copy)', player: p.key + ', ' + f.replace(/\.mp3$/, ''), source: 'tests/audio/inbox/' + f,
      note: 'Local test clip only. Written notes from the title (' + best.pat + ' ' + p.oct + ' oct), their times from the yin track (runs of one semitone, 100 ms or more, +46 ms). ' + slip + ' notes had an octave slip in the tracker (written pitch kept), ' + miss + ' written notes had no run and are left out. Not checked by ear. No cents given.',
      clipStartInVideoSec: +SH.toFixed(3), notes: notes.map(r => ({ midi: r.midi, start: +(r.t0 + HALF - SH).toFixed(3), dur: Math.round((r.t1 - r.t0) * 1000) })) };
    fs.writeFileSync(path.join(gold, name + '.truth.json'), JSON.stringify(truth, null, 1));
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', SH.toFixed(3), '-t', (end - SH).toFixed(3), '-i', path.join(inbox, f), '-ac', '1', '-ar', '48000', path.join(gold, name + '.wav')]);
    done.push(name);
  }
}
for (const r of rows) console.log(r.join(' | '));
console.log(WRITE ? 'written: ' + done.length + ' clips' : 'dry run (add --write to write the clips)');
