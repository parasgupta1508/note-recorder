var AS_A = 0.4;   // how fast the grid follows the player (phase gain; the tempo gain follows from it)
// Notes heard in a recording -> a written line: tempo, a bar grid, note values. Pure logic (no DOM), loaded by Node tests as it is.
// Input : notes in the app's own shape { midi, start (seconds), dur (milliseconds) }, one melodic line (what the transcriber gives).
// Output: { bpm, unit (seconds of a sixteenth), timeSig, notes: [{ midi, src, startBeats, durBeats, bar, beatInBar }], dropped, warnings, midiNotes }
//   startBeats / durBeats are in quarter notes counted from the first kept note (which is taken to start on a beat: a pick-up bar is set by hand).
//   `bpm` in the options is a first guess (a tapped tempo): it replaces the estimate, and the grid still follows the player.
//   midiNotes is the same line on a fixed 120 bpm timeline (1 beat = 0.5 s) so writeMidi + midiToMusicXml can write it; `bpm` is the real tempo.
// A constant tempo is fitted, then refined by least squares so a slow drift does not move notes off their grid. Free rubato cannot be written on a
// fixed grid: the result then carries a warning and the preview lets the player fix the tempo.

// Follow the player: each note is put on the grid, then the grid is nudged toward where the note was heard (a slowly drifting tempo is followed).
// fit = how far the notes sit from the grid compared with notes dropped at random on it (0 = exactly on it, 1 = no better than chance).
function asTrack(onsets, bpm, follow = true, div = 2) {   // div = grid steps per beat: 2 = eighths (robust), 4 = sixteenths
  const u0 = 60 / bpm / div; let unit = u0, g = 0, sq = 0, worst = 0; const idx = [0], res = [0];
  for (let i = 1; i < onsets.length; i++) {
    const nn = Math.max(0, Math.round((onsets[i] - g) / unit)), e = onsets[i] - (g + nn * unit); g += nn * unit; idx.push(idx[i - 1] + nn);
    res.push(e); sq += e * e; worst = Math.max(worst, Math.abs(e) / unit);
    if (follow && nn > 0) { g += AS_A * e; unit = Math.min(u0 * 1.15, Math.max(u0 / 1.15, unit + AS_A * AS_A / (2 - AS_A) * e / nn)); }
  }
  const last = idx[idx.length - 1], avg = last > 0 ? onsets[onsets.length - 1] / last : u0;
  return { idx, res, unit: avg, fit: Math.sqrt(sq / Math.max(1, onsets.length - 1)) / (u0 / Math.sqrt(12)), worst };
}
function asRefine(onsets, bpm) {                           // the best fit within 6% of a tempo the player gave
  let r = { bpm, fit: asTrack(onsets, bpm, true, 2).fit };
  for (let b = bpm * 0.94; b <= bpm * 1.06; b += bpm * 0.002) { const t = asTrack(onsets, b, true, 2); if (t.fit < r.fit) r = { bpm: b, fit: t.fit }; }
  return { bpm: r.bpm, score: Math.max(0, 1 - r.fit) };
}
function asEstimateTempo(onsets, lo = 50, hi = 160) {    // -> { bpm, score }  score 0..1, 1 = sits exactly on the grid
  // A finer grid can always be made to fit, and a coarse one fits easily (60, 120, 240 all fit a melody of eighths). So the fit is judged against
  // chance, and the tempos are ranked by it plus a pull toward an average note about one beat long: melodies are mostly quarters and eighths.
  const mean = (onsets[onsets.length - 1] - onsets[0]) / Math.max(1, onsets.length - 1); let best = null;
  for (let b = lo; b <= hi; b += 0.5) { const t = asTrack(onsets, b, true, 2), cost = t.fit + Math.abs(Math.log2(mean * b / 60)); if (!best || cost < best.cost) best = { bpm: b, cost, fit: t.fit }; }
  let r = best; for (let b = best.bpm - 1; b <= best.bpm + 1; b += 0.1) { const t = asTrack(onsets, b, true, 2); if (t.fit < r.fit) r = { bpm: b, cost: 0, fit: t.fit }; }
  return { bpm: r.bpm, score: Math.max(0, 1 - r.fit) };
}

// Put every note back on the grid using its neighbours: a straight line through the nearby notes (time against grid step) says which step a note
// belongs to, so one early wrong rounding does not shift everything after it.
function asSettle(onsets, idx0, unit) {
  let idx = idx0.slice(); const n = idx.length, R = 5;
  for (let pass = 0; pass < 4; pass++) {
    const nx = idx.slice();
    for (let i = 1; i < n; i++) {
      const a = Math.max(0, i - R), b = Math.min(n - 1, i + R); let sk = 0, st = 0, skk = 0, skt = 0, m = 0;
      for (let j = a; j <= b; j++) { sk += idx[j]; st += onsets[j]; skk += idx[j] * idx[j]; skt += idx[j] * onsets[j]; m++; }
      const d = m * skk - sk * sk; let slope = d > 1e-9 ? (m * skt - sk * st) / d : unit; if (!(slope > unit * 0.85 && slope < unit * 1.18)) slope = unit;
      const icpt = (st - slope * sk) / m; nx[i] = Math.max(nx[i - 1], Math.round((onsets[i] - icpt) / slope));
    }
    let same = true; for (let i = 0; i < n; i++) if (nx[i] !== idx[i]) same = false; idx = nx; if (same) break;
  }
  return idx;
}

function audioToScore(notes, o = {}) {
  const minDurMs = o.minDurMs || 45, ts = o.timeSig || [4, 4], warnings = [], dropped = [];
  const src = notes.map((n, i) => ({ midi: Math.round(n.midi), start: n.start, dur: n.dur, src: i })).sort((a, b) => a.start - b.start);
  const line = [];
  for (const n of src) { if (n.dur < minDurMs) { dropped.push(n.src); continue; } line.push(n); }
  for (let i = 0; i + 1 < line.length; i++) { const nx = line[i + 1]; if (line[i].start + line[i].dur / 1000 > nx.start) line[i].dur = Math.max(1, (nx.start - line[i].start) * 1000); }
  if (line.length < 4) return { bpm: o.bpm || 100, unit: 0, timeSig: ts, notes: [], dropped, warnings: ['Too few notes to find a tempo.'], midiNotes: [] };
  const t0 = line[0].start, onsets = line.map(n => n.start - t0);
  const est = o.bpm ? asRefine(onsets, o.bpm) : asEstimateTempo(onsets, o.loBpm, o.hiBpm);
  let tr = asTrack(onsets, est.bpm, true);
  { const first = tr; for (let pass = 0; pass < 2; pass++) tr = asTrack(onsets, 60 / (tr.unit * 2), true);   // start again from the tempo the first pass measured
    if (Math.abs(tr.unit / first.unit - 1) > 0.08) tr = first; }
  const u8 = tr.unit, unit = u8 / 2, worst = tr.worst, half = tr.idx.map((k, i) => 2 * k + (Math.abs(tr.res[i]) > 0.3 * u8 ? Math.sign(tr.res[i]) : 0));   // eighths first; a sixteenth only where a note is clearly off the eighth
  for (let i = 1; i < half.length; i++) if (half[i] < half[i - 1]) half[i] = half[i - 1];
  const idx = asSettle(onsets, half, unit);
  const bpm = 60 / (unit * 4), out = [];
  for (let i = 0; i < line.length; i++) {
    const n = line[i], k = idx[i], nk = i + 1 < line.length ? idx[i + 1] : null;
    if (nk !== null && nk === k) { dropped.push(n.src); continue; }   // two notes on one grid point: keep the earlier, longer one
    let len = Math.max(1, Math.round(n.dur / 1000 / unit));
    if (nk !== null) { const gapT = line[i + 1].start - n.start, unplayed = gapT - n.dur / 1000; len = unplayed < 0.35 * gapT ? nk - k : Math.min(len, nk - k); }
    out.push({ midi: n.midi, src: n.src, startBeats: k / 4, durBeats: len / 4 });
  }
  const per = ts[0] * 4 / ts[1];
  for (const n of out) { n.bar = Math.floor(n.startBeats / per + 1e-9) + 1; n.beatInBar = n.startBeats - (n.bar - 1) * per; }
  if (est.score < 0.3) warnings.push('The beat is not steady enough to be sure of the tempo; check it in the preview.');
  if (worst > 0.35) warnings.push('Some notes sit between beats (a free tempo); they were moved to the nearest one.');
  return { bpm, unit, timeSig: ts, notes: out, dropped, warnings, tempoScore: est.score, midiNotes: out.map(n => ({ midi: n.midi, start: n.startBeats * 0.5, dur: n.durBeats * 500, vel: 80 })) };
}
