// Scale-run history: the compact record saved for every completed run, and the figures the Progress view shows (trend, personal best, day streak).
// Pure logic: no DOM and no storage, so it also runs in Node. Where the records are kept is decided in js/app/scale-history.js.

const HIST_VERSION = 1, HIST_MAX = 400;   // records kept per device; the oldest fall off

const histR = (x, d = 1) => x == null || !isFinite(x) ? null : Math.round(x * Math.pow(10, d)) / Math.pow(10, d);

// ev: result of evaluateRun. info: { t, player, inst, type, root, span, pos, bow, bpm, mode, label, pass }
function histRecord(ev, info) {
  const dir = o => ({ n: o.n, played: o.played, bias: histR(o.bias), abs: histR(o.abs), pitch: histR(o.pitch, 0) });
  return {
    v: HIST_VERSION, t: info.t, p: info.player || '', inst: info.inst, type: info.type, root: info.root, span: info.span, pos: info.pos || '', bow: info.bow || '',
    bpm: info.bpm, mode: info.mode, label: info.label || '', pass: info.pass || 1,
    total: ev.total, band: ev.band, pitch: histR(ev.pitch, 0), fluency: histR(ev.fluency, 0), tone: histR(ev.tone, 0), pulse: histR(ev.pulse, 0), continuity: histR(ev.continuity, 0),
    eng: ev.engine || '', off: ev.offset == null ? null : histR(ev.offset),
    lag: histR(ev.lagMs, 0), cov: histR(ev.coverage, 2), wrong: ev.wrongNotes, skipped: ev.skipped, retries: ev.retries, stalls: ev.stalls, slots: ev.slots, played: ev.played,
    up: dir(ev.up), down: dir(ev.down),
    notes: ev.notes.map(x => ({ n: x.name, m: x.midi, d: x.d === 'up' ? 'u' : 'd', k: x.played ? 1 : 0, c: histR(x.dev), s: histR(x.s), e: x.e == null ? null : Math.round(x.e) })),
  };
}

// Newest last. Keeps only the newest HIST_MAX.
const histAdd = (runs, rec) => { const a = runs.concat([rec]); return a.length > HIST_MAX ? a.slice(a.length - HIST_MAX) : a; };

// Runs of one player, optionally one instrument and one scale (type id). 'all' or '' means no filter. Sorted oldest first.
function histFilter(runs, f = {}) {
  return runs.filter(r => (!f.player || r.p === f.player) && (!f.inst || f.inst === 'all' || r.inst === f.inst) && (!f.type || f.type === 'all' || r.type === f.type)
    && (!f.scale || f.scale === 'all' || histScaleKey(r) === f.scale)).sort((a, b) => a.t - b.t);
}
// One scale as the person thinks of it: root, type and span ("G major · 1 oct"), the same for every instrument.
const histScaleKey = r => `${r.root}:${r.type}:${r.span}`;
const histTrend = runs => runs.map(r => ({ t: r.t, y: r.total, band: r.band }));

// The best run (the earliest one when two tie).
function histBest(runs) { let b = null; for (const r of runs) if (!b || r.total > b.total) b = r; return b; }
// Does this run beat everything before it? Needs at least one earlier run; ties do not count.
function histIsBest(prior, rec) { return prior.length > 0 && rec.total > Math.max(...prior.map(r => r.total)); }

// Consecutive calendar days (local time) with at least one run, counted back from today. A streak stays alive until the end of the next day.
function histDayStreak(runs, now = Date.now()) {
  const day = t => { const d = new Date(t); return Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime() / 86400000); };
  const days = new Set(runs.map(r => day(r.t))), today = day(now);
  let d = days.has(today) ? today : days.has(today - 1) ? today - 1 : null, n = 0;
  if (d == null) return 0;
  while (days.has(d)) { n++; d--; }
  return n;
}

// ---- result-card insights (pure) ----
// How this run compares with the earlier runs of the same scale on the same instrument.
function histCompare(prior, rec) {
  const loose = prior.filter(r => r.inst === rec.inst && histScaleKey(r) === histScaleKey(rec) && r.t < rec.t).sort((a, b) => a.t - b.t);
  // Same bowing and position first: a new option is harder, so a lower score is not a decline. Fewer than 2 such runs: use all runs of the scale and say so.
  const exact = loose.filter(r => (r.bow || '') === (rec.bow || '') && (r.pos || '') === (rec.pos || ''));
  const same = exact.length >= 2 || !loose.length ? exact : loose, mixed = same !== exact;
  const changed = mixed ? [(loose[loose.length - 1].bow || '') !== (rec.bow || '') ? 'bowing' : '', (loose[loose.length - 1].pos || '') !== (rec.pos || '') ? 'position' : ''].filter(Boolean) : [];
  const avg = (a, k) => { const v = a.map(r => r[k]).filter(x => typeof x === 'number'); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const recent = same.slice(-5), prev = same[same.length - 1] || null;
  const d = (k, from) => from == null || rec[k] == null ? null : Math.round(rec[k] - from);
  return {
    n: same.length, prev, best: histBest(same), mixed, changed,
    dPrev: prev ? rec.total - prev.total : null,
    dAvg: recent.length ? d('total', avg(recent, 'total')) : null,
    dPitch: recent.length ? d('pitch', avg(recent, 'pitch')) : null,
    dFluency: recent.length ? d('fluency', avg(recent, 'fluency')) : null,
    dTone: recent.length ? d('tone', avg(recent, 'tone')) : null,
    series: same.slice(-7).map(r => r.total).concat([rec.total]),
  };
}

// The weakest notes of one run, worst first: not played, or the furthest from centre (10 cents or more).
function histSpots(rec, max = 4) {
  const out = [];
  for (const x of rec.notes || []) {
    const dir = x.d === 'u' ? 'going up' : 'coming down';
    if (!x.k) out.push({ name: x.n, dir, miss: true, c: null, w: 100 });
    else if (typeof x.c === 'number' && Math.abs(x.c) >= 10) out.push({ name: x.n, dir, miss: false, c: x.c, w: Math.abs(x.c) });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, max);
}

// Habit insights from the whole history of one player. Returns { stats, tips } where tips are short plain sentences.
// A "session" is a run of practice with no gap longer than 30 minutes.
function histHabits(runs, rec, now = Date.now()) {
  const all = runs.slice().sort((a, b) => a.t - b.t), DAY = 86400000, tips = [];
  const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); };
  const week = all.filter(r => now - r.t < 7 * DAY), days = new Set(week.map(r => dayKey(r.t)));
  const today = all.filter(r => dayKey(r.t) === dayKey(now));
  // current session
  let i = all.length - 1; const sess = [];
  while (i >= 0 && (sess.length === 0 || sess[0].t - all[i].t < 30 * 60000)) { sess.unshift(all[i]); i--; }
  const stats = { weekRuns: week.length, weekDays: days.size, todayRuns: today.length, sessionRuns: sess.length, sessionMin: sess.length > 1 ? Math.max(1, Math.round((sess[sess.length - 1].t - sess[0].t) / 60000)) : 0 };

  if (days.size >= 5) tips.push(`You practised on ${days.size} of the last 7 days. That regularity is what moves the score.`);
  else if (days.size >= 1 && days.size <= 2 && all.length >= 6) tips.push(`Only ${days.size} practice day${days.size > 1 ? 's' : ''} in the last 7. Ten short minutes on four days beats one long hour.`);

  // warm-up or tiring inside this session
  if (sess.length >= 4) {
    const h = Math.floor(sess.length / 2), a = sess.slice(0, h), b = sess.slice(h), m = x => x.reduce((s, r) => s + r.total, 0) / x.length;
    const d = m(b) - m(a);
    if (d >= 4) tips.push(`You warm up well: the second half of this session scored ${Math.round(d)} higher than the first. Start with a slow scale to get there sooner.`);
    else if (d <= -4) tips.push(`Scores fell ${Math.round(-d)} points in the second half of this session. A short rest, or stopping here, may help more than another run.`);
  }
  // tempo habit on this scale
  if (rec) {
    const same = all.filter(r => r.inst === rec.inst && histScaleKey(r) === histScaleKey(rec) && (r.bow || '') === (rec.bow || '') && (r.pos || '') === (rec.pos || '')).slice(-8);
    if (same.length >= 5 && same.every(r => r.bpm === same[0].bpm) && same.slice(-3).every(r => r.total >= 80))
      tips.push(`The last ${same.length} runs of this scale were all at ${same[0].bpm} BPM and scoring well. Time to raise the tempo.`);
    else if (same.length >= 5 && same.slice(-5).every(r => r.total < 70)) tips.push(`Five runs of this scale in a row under 70. Slow down 10 to 15 BPM and aim for clean, not fast.`);
    if (same.length >= 3) { const st = same.slice(-3), up = st.every((r, k) => k === 0 || r.total >= st[k - 1].total); if (up && st[2].total > st[0].total) tips.push(`Three runs rising in a row (${st.map(r => r.total).join(' → ')}). Keep this scale for one more session.`); }
  }
  // variety: one scale taking nearly all the practice
  const last = all.slice(-12);
  if (last.length >= 8) {
    const cnt = {}; last.forEach(r => { const k = scaleShort0(r); cnt[k] = (cnt[k] || 0) + 1; });
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    if (top[1] / last.length >= 0.75) tips.push(`${top[1]} of your last ${last.length} runs were ${top[0]}. Add a second scale so your ear does not only learn one pattern.`);
  }
  // mode habit
  const m10 = all.slice(-10);
  if (m10.length >= 8 && m10.every(r => r.mode === 'wait')) tips.push('You have only used Wait for note lately. Try Tempo-locked: it trains the pulse, which is 30% of the score.');
  // time of day (needs enough runs in two parts of the day)
  if (all.length >= 12) {
    const part = t => { const h = new Date(t).getHours(); return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; }, g = {};
    all.slice(-60).forEach(r => { (g[part(r.t)] = g[part(r.t)] || []).push(r.total); });
    const ps = Object.entries(g).filter(([, v]) => v.length >= 4).map(([k, v]) => [k, v.reduce((s, x) => s + x, 0) / v.length]).sort((a, b) => b[1] - a[1]);
    if (ps.length >= 2 && ps[0][1] - ps[ps.length - 1][1] >= 4) tips.push(`You score best in the ${ps[0][0]} (${Math.round(ps[0][1])} on average, against ${Math.round(ps[ps.length - 1][1])} in the ${ps[ps.length - 1][0]}). Put the hard work there.`);
  }
  return { stats, tips };
}
const scaleShort0 = r => `${r.label || ''}`.split(' · ').slice(0, 2).join(' · ') || `${r.root} ${r.type}`;

// What to do about a sharp or flat note, in the words of the instrument.
function histFixWord(inst, sharp) {
  if (inst === 'guitar' || inst === 'ukulele') return sharp ? 'press closer behind the fret and ease the pressure' : 'press nearer the fret wire, fingertip just behind it';
  if (inst === 'violin') return sharp ? 'place the finger a touch lower (nearer the scroll)' : 'place the finger a touch higher (nearer the bridge)';
  return sharp ? 'lower the pitch a little' : 'raise the pitch a little';
}
// A bowing or position hint when the run's own figures point at it. Violin only; null when nothing stands out.
function histSetupHint(rec) {
  const lost = (rec.skipped || 0) + (rec.retries || 0);
  if (rec.inst === 'violin' && /^slur[0-9]/.test(rec.bow || '') && lost >= 2 && (rec.fluency == null || rec.fluency < 75)) return 'Notes were lost under the slur. Practise this scale with fewer notes to a bow (two, then four) before going back.';
  if (rec.inst === 'violin' && rec.pos && !/^(1|first|1st)$/i.test(rec.pos) && rec.pitch != null && rec.pitch < 70) return 'In a higher position the pitch drops first. Play the scale in first position to hear the intervals, then return and fix the hand frame with the first note.';
  return null;
}

// ---- Progress page figures (pure) ----
const HIST_DAY = 86400000;
// One set of cut-offs for the whole Progress page (cells, dots, the note chart and the result card all use these): a note is "in tune" within HIST_INTUNE cents of where the
// grader wanted it (after the grader's own allowances: the just / Pythagorean zone on bowed strings and the forgiven overall offset), "near" within HIST_NEAR.
const HIST_INTUNE = 10, HIST_NEAR = 20;
// One yardstick for every colour, percentage and weak spot on the Notes panel: the SHARE OF TRIES that were in tune, a note that was not heard counting as not in tune (the drill's pitch score
// gives an unplayed note 0 as well). Green from HIST_GOOD, red below HIST_WEAK.
const HIST_GOOD = 0.85, HIST_WEAK = 0.65;
// Runs inside the last `days` days (0 = all of them).
const histInRange = (runs, days, now = Date.now()) => days ? runs.filter(r => now - r.t < days * HIST_DAY) : runs;

// Every note of the scale across the runs, low to high: attempts, how often it was in tune (10 cents or less), the average lean and the
// run-by-run distance from centre. `runs` are the runs to include (already filtered by instrument, scale and period).
function histNoteStats(runs) {
  const by = new Map();
  for (const r of runs.slice().sort((a, b) => a.t - b.t)) {
    const seen = new Map();   // one run can play a note twice (up and down): average them for the run-by-run line
    for (const x of r.notes || []) {
      if (typeof x.m !== 'number') continue;
      const o = by.get(x.m) || { m: x.m, name: x.n, tries: 0, played: 0, ok: 0, sum: 0, abs: 0, series: [] };
      o.name = x.n; o.tries++;
      if (x.k && typeof x.c === 'number') { o.played++; o.sum += x.c; o.abs += Math.abs(x.c); if (Math.abs(x.c) <= HIST_INTUNE) o.ok++; (seen.get(x.m) || seen.set(x.m, []).get(x.m)).push(x.c); }
      by.set(x.m, o);
    }
    for (const [m, cs] of seen) by.get(m).series.push({ t: r.t, c: cs.reduce((s, v) => s + v, 0) / cs.length });
  }
  return [...by.values()].map(o => ({ m: o.m, name: o.name, tries: o.tries, played: o.played, missed: o.tries - o.played, ok: o.ok, share: o.tries ? o.ok / o.tries : null,
    inTune: o.played ? o.ok / o.played : null, bias: o.played ? o.sum / o.played : null, abs: o.played ? o.abs / o.played : null, series: o.series })).sort((a, b) => a.m - b.m);
}
// The notes that need the most work: the ones in the red on the Notes panel (under HIST_WEAK of their tries in tune, a miss counting against), worst first. Needs 3 attempts. A note that was
// never heard is the worst case and is included ("missed 5 of 5"): the run's own result names a not-played note first, too.
const histWeakNotes = (stats, max = 3) => stats.filter(s => s.tries >= 3 && s.share != null && s.share < HIST_WEAK)
  .sort((a, b) => a.share - b.share || (b.abs || 0) - (a.abs || 0)).slice(0, max);
// The player's overall tuning offset over these runs (cents, + = sharp): the median of what the Practical grader measured and reported for each run (`off`). The drill forgives most of
// it (70%, at most 12 cents) before the notes are marked, so the per-note figures hide it; this puts it back. Null with fewer than 3 runs that recorded one (Strict runs record none).
function histOffset(runs) {
  const v = runs.map(r => r.off).filter(x => typeof x === 'number' && isFinite(x)).sort((a, b) => a - b);
  if (v.length < 3) return null;
  const h = v.length >> 1; return { n: v.length, median: v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2 };
}

// One row per scale (root, type and span) with its runs: best, latest and the change from the first runs to the latest ones.
function histScaleStats(runs) {
  const by = new Map();
  for (const r of runs.slice().sort((a, b) => a.t - b.t)) { const k = histScaleKey(r); (by.get(k) || by.set(k, []).get(k)).push(r); }
  const avg = a => a.reduce((s, r) => s + r.total, 0) / a.length;
  return [...by.entries()].map(([key, rs]) => {
    const k = Math.min(3, Math.floor(rs.length / 2));
    return { key, label: `${rs[rs.length - 1].label || ''}`.split(' · ').slice(0, 2).join(' · ') || key, runs: rs.length, best: Math.max(...rs.map(r => r.total)), latest: rs[rs.length - 1].total,
      t: rs[rs.length - 1].t, change: k ? Math.round(avg(rs.slice(-k)) - avg(rs.slice(0, k))) : null };
  }).sort((a, b) => b.t - a.t);
}
// Average total of the period against the same length just before it, for the "up or down" figure. Null when either side is empty.
function histPeriodChange(runs, days, now = Date.now()) {
  if (!days) return null;
  const cur = runs.filter(r => now - r.t < days * HIST_DAY), prev = runs.filter(r => now - r.t >= days * HIST_DAY && now - r.t < 2 * days * HIST_DAY);
  if (!cur.length || !prev.length) return null;
  const a = x => x.reduce((s, r) => s + r.total, 0) / x.length;
  return Math.round(a(cur) - a(prev));
}
// Moving average with a window that shrinks at the start, so the line reaches the first point.
const histSmooth = (v, win = 5) => v.map((_, i) => { const a = v.slice(Math.max(0, i - win + 1), i + 1); return a.reduce((s, x) => s + x, 0) / a.length; });

// ---- tempo and setup changes (pure) ----
// A run this good (score out of 100) counts as "played well" at its tempo, on the tempo chart and in the scales list alike. NOT the Scale Trainer's rule: the Trainer's 85 is the share of
// notes in tune in one pass, a different number from the 100-point score.
const HIST_CLEAN = 85;
// Per scale (root, type, span) of one instrument's runs: the fastest tempo played clean, the latest tempo, and the points of the climb.
function histTempo(runs) {
  const by = new Map();
  for (const r of runs.slice().sort((a, b) => a.t - b.t)) { if (r.mode === 'wait' || !r.bpm) continue; const k = histScaleKey(r); (by.get(k) || by.set(k, []).get(k)).push(r); }
  const out = new Map();
  for (const [k, rs] of by) {
    const clean = rs.filter(r => r.total >= HIST_CLEAN);
    out.set(k, { bestClean: clean.length ? Math.max(...clean.map(r => r.bpm)) : null, latest: rs[rs.length - 1].bpm, fastest: Math.max(...rs.map(r => r.bpm)) });
  }
  return out;
}
// The tempo line for the chart: after each run, the fastest BPM reached so far in runs that scored at least `min`. Runs before the first such run are left out.
function histTempoClimb(runs, min = HIST_CLEAN) {
  let top = 0; const out = [];
  for (const r of runs.slice().sort((a, b) => a.t - b.t)) { if (r.mode === 'wait' || !r.bpm) continue; if (r.total >= min && r.bpm > top) top = r.bpm; if (top) out.push({ t: r.t, y: top, run: r }); }
  return out;
}
// Which runs changed the setup since the run before them (same instrument and scale): 'bowing', 'position' or 'grading' (Strict against Practical marks the same playing differently,
// so a jump there is the marking, not the playing; older runs without a grader are not compared). Returns a Map from run to labels.
function histSetupChanges(runs) {
  const last = new Map(), out = new Map();
  for (const r of runs.slice().sort((a, b) => a.t - b.t)) {
    const k = r.inst + '|' + histScaleKey(r), p = last.get(k);
    if (p) { const c = []; if ((p.bow || '') !== (r.bow || '')) c.push('bowing'); if ((p.pos || '') !== (r.pos || '')) c.push('position'); if (p.eng && r.eng && p.eng !== r.eng) c.push('grading'); if (c.length) out.set(r, c); }
    last.set(k, r);
  }
  return out;
}

// ---- where the notes sit on the instrument (pure) ----
// A note sits on a different string and finger in another position (G4 is the 3rd finger on the D string in 1st position and the 1st finger in 3rd position), and the drill
// names it by the position the run was played in. So each run is placed with its own position: `pos` (violin '1'..'5'; guitar and ukulele 'open'/'mid'/'auto'), and runs saved
// without one use the drill's default.
function histPosOf(inst, r) {
  const set = ruleFor(inst).positions && POSITION_SETS[ruleFor(inst).positions];
  return set ? (set.table[r.pos] ? String(r.pos) : String(set.def)) : '';
}
// The merged figure for one note played in the same place in two groups of runs.
function histMergeStat(a, b) {
  const pa = a.played, pb = b.played, w = (x, y) => pa + pb ? ((x == null ? 0 : x) * pa + (y == null ? 0 : y) * pb) / (pa + pb) : null;
  const ok = (a.ok || 0) + (b.ok || 0), tries = a.tries + b.tries;
  return { m: a.m, name: b.name, tries, played: pa + pb, missed: a.missed + b.missed, ok, share: tries ? ok / tries : null, inTune: w(a.inTune, b.inTune), bias: w(a.bias, b.bias), abs: w(a.abs, b.abs),
    series: a.series.concat(b.series).sort((x, y) => x.t - y.t) };
}
// runs: the runs of ONE instrument (already filtered by scale and period). strings: open-string MIDI notes, lowest first.
function histBoardRuns(runs, inst, strings) {
  const by = new Map();
  for (const r of runs) { const p = histPosOf(inst, r); (by.get(p) || by.set(p, []).get(p)).push(r); }
  return histBoardGroups([...by].map(([pos, rs]) => ({ pos, stats: histNoteStats(rs) })), inst, strings);
}
// stats: histNoteStats() of one instrument, all placed in the one position `pos` (default: violin 1st position, guitar and ukulele 'auto').
const histBoard = (stats, inst, strings, pos) => histBoardGroups([{ pos, stats }], inst, strings);
// groups: [{ pos, stats }]. Each note gets its string and finger (violin) or string and fret zone (guitar, ukulele) from fingerHint(), so a weak finger or string shows up.
// Returns { dots, byString, byFinger, weak } or null when the instrument has no fingering.
function histBoardGroups(groups, inst, strings) {
  const fretted = ruleFor(inst).fingering === 'fretted';
  if (!ruleFor(inst).fingering || !strings || !strings.length) return null;
  const sum = () => ({ tries: 0, played: 0, ok: 0, missed: 0, abs: 0 });
  const add = (o, s) => { o.tries += s.tries; o.played += s.played; o.missed += s.missed; o.ok += s.ok != null ? s.ok : (s.inTune || 0) * s.played; o.abs += (s.abs || 0) * s.played; };
  const dots = new Map(), str = new Map(), fin = new Map(), combo = new Map();
  // '' = a note above the chosen position, 'lo' = one below it (needs a shift down); the keys order the bars: open, 1 to 4, then those two
  const FIN = { '0': 'Open string', '1': '1st finger', '2': '2nd finger', '3': '3rd finger', '4': '4th finger', '': 'Higher positions', lo: 'Lower positions' };
  const finOrd = k => k === '' ? 90 : k === 'lo' ? 91 : +k;
  const zone = o => o === 0 ? ['0', 'Open string'] : o <= 4 ? ['1', 'Frets 1 to 4'] : o <= 9 ? ['2', 'Frets 5 to 9'] : ['3', 'Frets 10 and up'];
  for (const g of groups) {
    const pos = g.pos || (fretted ? 'auto' : '1');
    for (const s of g.stats) {
      const h = fingerHint(inst, s.m, strings, pos), p = h && visPlace(h, strings, s.m);
      if (!p) continue;
      const sn = h.string, sName = PC_LETTER[strings[strings.length - sn] % 12];
      const fk = fretted ? zone(p.offset) : p.finger === '' ? [h.position > +pos ? '' : 'lo', FIN[h.position > +pos ? '' : 'lo']] : [p.finger, FIN[p.finger]];
      const dk = s.m + '|' + p.row + '|' + p.offset, was = dots.get(dk);
      dots.set(dk, was ? Object.assign(was, { stat: histMergeStat(was.stat, s) }) : { m: s.m, name: s.name, row: p.row, offset: p.offset, finger: p.finger, open: p.open, stat: s });
      const a = str.get(sn) || Object.assign(sum(), { key: sn, label: sName + ' string' }); add(a, s); str.set(sn, a);
      const b = fin.get(fk[0]) || Object.assign(sum(), { key: fk[0], label: fk[1] }); add(b, s); fin.set(fk[0], b);
      const ck = sn + '|' + fk[0], c = combo.get(ck) || Object.assign(sum(), { label: (fretted ? '' : fk[1] + ' on the ') + sName + ' string' + (fretted ? ', ' + fk[1].toLowerCase() : '') }); add(c, s); combo.set(ck, c);
    }
  }
  const share = o => o.tries ? o.ok / o.tries : null;
  const fin2 = o => Object.assign(o, { share: share(o) });
  const weakC = [...combo.values()].filter(c => c.tries >= 8 && share(c) < HIST_WEAK).sort((a, b) => share(a) - share(b))[0];
  return { dots: [...dots.values()].sort((a, b) => a.m - b.m || a.row - b.row), byString: [...str.values()].sort((a, b) => b.key - a.key).map(fin2),
    byFinger: [...fin.values()].sort((a, b) => finOrd(a.key) - finOrd(b.key)).map(fin2), weak: weakC ? { label: weakC.label, share: share(weakC), tries: weakC.tries } : null };
}
