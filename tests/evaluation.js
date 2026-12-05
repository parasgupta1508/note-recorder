// Scale evaluation, history, teacher coach and notation geometry (all pure code). node tests/evaluation.js
const lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };

// A run of n slots, half going up and half down. f(i) returns overrides for slot i.
const mkSlots = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => Object.assign({ index: i, name: 'N' + i, midi: 60 + i, d: i < n / 2 ? 'up' : 'down', k: 'h', c: 0, m: 0, a: 1, s: 3, e: 0, sp: 0, wrong: 0, rt: 0 }, f(i)));
const BEAT = 750;

// ---- bands
ok(lib.evalBand(100) === 'Distinction' && lib.evalBand(87) === 'Distinction' && lib.evalBand(86.4) === 'Merit' && lib.evalBand(86.6) === 'Distinction', 'bands: 87+ Distinction (rounded), 86 Merit');
ok(lib.evalBand(75) === 'Merit' && lib.evalBand(74) === 'Pass' && lib.evalBand(60) === 'Pass' && lib.evalBand(59) === 'Below Pass' && lib.evalBand(0) === 'Below Pass', 'bands: 75 Merit, 60 Pass, below 60 Below Pass');
ok(Math.abs(lib.EVAL_WEIGHTS.pitch + lib.EVAL_WEIGHTS.fluency + lib.EVAL_WEIGHTS.tone - 1) < 1e-9 && lib.EVAL_WEIGHTS.pitch === 0.5 && lib.EVAL_WEIGHTS.fluency === 0.3 && lib.EVAL_WEIGHTS.tone === 0.2, 'weights are 50 / 30 / 20');

// ---- a perfect run and a poor one
let r = lib.evaluateRun(mkSlots(15), { beatMs: BEAT, mode: 'tempo', wobbleCap: 40 });
ok(r.total === 100 && r.band === 'Distinction' && r.pitch === 100 && r.fluency === 100 && r.tone === 100, 'perfect run scores 100 (' + r.total + ')');
ok(lib.evaluateRun([], {}) === null, 'an empty run has no evaluation');
r = lib.evaluateRun(mkSlots(15, () => ({ k: 's', c: null, m: null, a: 0, s: null, e: null })), { beatMs: BEAT });
ok(r.total === 0 && r.band === 'Below Pass' && r.skipped === 15, 'a run with nothing played scores 0');

// ---- pitch (50%)
const pitchOf = dev => lib.evaluateRun(mkSlots(10, () => ({ m: dev, c: dev, a: Math.abs(dev) <= 10 ? 1 : 0 })), { beatMs: BEAT, wobbleCap: 40 }).pitch;
ok(pitchOf(0) === 100 && pitchOf(5) === 100, 'pitch: within 6 cents is full marks');
ok(pitchOf(15) < pitchOf(5) && pitchOf(30) < pitchOf(15) && pitchOf(50) <= 1, 'pitch falls steadily with the deviation (' + [5, 15, 30, 50].map(pitchOf).map(x => x.toFixed(0)).join(', ') + ')');
ok(pitchOf(-20) === pitchOf(20), 'sharp and flat count the same');
// the attack: a scooped start (c is the mean including it) must not cost pitch when the median after the attack is in tune
const scoop = lib.evaluateRun(mkSlots(10, () => ({ c: 14, m: 1, sp: 0, a: 0.8 })), { beatMs: BEAT, wobbleCap: 40 }).pitch;
const noScoop = lib.evaluateRun(mkSlots(10, () => ({ c: 14, m: 14, sp: 0, a: 0.8 })), { beatMs: BEAT, wobbleCap: 40 }).pitch;
ok(scoop > noScoop + 5, 'pitch uses the median after the attack, not the mean that includes it (' + scoop.toFixed(0) + ' vs ' + noScoop.toFixed(0) + ')');
const w0 = lib.evaluateRun(mkSlots(10), { beatMs: BEAT }).pitch, w3 = lib.evaluateRun(mkSlots(10, i => ({ wrong: i < 3 ? 1 : 0 })), { beatMs: BEAT }).pitch, w20 = lib.evaluateRun(mkSlots(10, () => ({ wrong: 5 })), { beatMs: BEAT }).pitch;
ok(w0 - w3 === 9 && w20 === 70, 'each wrong note costs 3 points, at most 30 (' + (w0 - w3) + ', ' + w20 + ')');
ok(lib.evaluateRun(mkSlots(10, i => i === 0 ? { k: 's', c: null, m: null, a: 0, e: null } : {}), { beatMs: BEAT }).pitch === 90, 'a skipped note scores 0 for pitch (1 in 10 = -10)');

// ---- fluency & pulse (30%)
const fl = (f, mode = 'tempo') => lib.evaluateRun(mkSlots(15, f), { beatMs: BEAT, mode, wobbleCap: 40 });
ok(fl(() => ({ e: 0 })).pulse === 100, 'pulse: on the beat is 100');
ok(fl(() => ({ e: 200 })).pulse === 100 && Math.abs(fl(() => ({ e: 200 })).lagMs - 200) < 1e-9, 'pulse: a steady lag is reported, not punished');
const uneven = fl(i => ({ e: (i % 2 ? 1 : -1) * 220 }));
ok(uneven.pulse < 60 && uneven.fluency < fl(() => ({ e: 0 })).fluency, 'pulse: uneven onsets score lower (' + uneven.pulse.toFixed(0) + ')');
ok(fl(() => ({ e: null }), 'wait').pulse === null && fl(() => ({ e: null }), 'wait').fluency === 100, 'Wait-for-note: no pulse score, fluency is continuity');
const stop = fl(i => ({ e: i < 8 ? 0 : 900 }));
ok(stop.stalls === 1 && stop.continuity < 100, 'a long stop mid-scale counts as a stall (continuity ' + stop.continuity.toFixed(0) + ')');
ok(fl(i => i < 3 ? { rt: 1 } : {}).continuity < 100 && fl(i => i === 5 ? { k: 's', c: null, m: null, a: 0, s: null, e: null } : {}).continuity < 100, 'retries and skipped notes lower continuity');

// ---- tone & steadiness (20%)
const tn = (f, cap = 40) => lib.evaluateRun(mkSlots(10, f), { beatMs: BEAT, wobbleCap: cap }).tone;
ok(tn(() => ({ s: 2 })) === 100 && tn(() => ({ s: 2, sp: 0 })) === 100, 'tone: a steady note entered cleanly is 100');
ok(tn(() => ({ s: 25 }), 20) < tn(() => ({ s: 25 }), 40), 'tone: the same wobble costs more on a guitar than on a violin (vibrato allowance)');
ok(tn(() => ({ s: 2, sp: 30 })) < tn(() => ({ s: 2, sp: 0 })), 'tone: scooping into notes costs');
ok(tn(() => ({ s: null })) > 0 && tn(() => ({ s: null })) < 100, 'tone: an unmeasured wobble is neutral, not full marks');

// ---- the three parts make the total
r = lib.evaluateRun(mkSlots(15, i => ({ m: 12, c: 12, a: 0.5, e: i % 2 ? 90 : -90, s: 14 })), { beatMs: BEAT, mode: 'tempo', wobbleCap: 40 });
ok(r.total === Math.round(0.5 * r.pitch + 0.3 * r.fluency + 0.2 * r.tone), 'total = 50% pitch + 30% fluency + 20% tone (' + r.total + ')');

// ---- directions
r = lib.evaluateRun(mkSlots(10, i => ({ m: i < 5 ? -12 : 20, c: i < 5 ? -12 : 20 })), { beatMs: BEAT });
ok(r.up.n === 5 && r.down.n === 5 && Math.abs(r.up.bias + 12) < 1e-9 && Math.abs(r.down.bias - 20) < 1e-9 && r.up.pitch > r.down.pitch, 'up and down are kept apart (up -12, down +20)');
ok(r.notes.length === 10 && r.notes[0].dev === -12, 'per-note figures are kept');

// ---- history records
const info = { t: Date.UTC(2026, 10, 20, 10), player: 'P', inst: 'violin', type: 'major', root: 7, span: 1, pos: '1', bow: 'separate', bpm: 80, mode: 'tempo', label: 'G major' };
const rec = lib.histRecord(lib.evaluateRun(mkSlots(15), { beatMs: BEAT, wobbleCap: 40 }), info);
ok(rec.v === 1 && rec.total === 100 && rec.band === 'Distinction' && rec.notes.length === 15 && rec.up.n === 8 && JSON.stringify(rec).length < 3000, 'a record is compact (' + JSON.stringify(rec).length + ' bytes for 15 notes)');
ok(JSON.parse(JSON.stringify(rec)).notes[0].d === 'u', 'a record survives JSON');
let runs = []; for (let i = 0; i < 450; i++) runs = lib.histAdd(runs, { ...rec, t: i, total: i % 100 });
ok(runs.length === 400 && runs[0].t === 50, 'history keeps the newest 400');
const at = (day, total, extra = {}) => ({ ...rec, t: new Date(2026, 10, day, 12).getTime(), total, ...extra });
const set = [at(1, 60), at(2, 70, { inst: 'guitar' }), at(3, 75, { type: 'minor' }), at(4, 82), at(5, 78)];
ok(lib.histFilter(set, { inst: 'violin' }).length === 4 && lib.histFilter(set, { inst: 'all' }).length === 5 && lib.histFilter(set, { inst: 'violin', type: 'minor' }).length === 1, 'filter by instrument and scale type');
ok(lib.histFilter(set, { scale: '7:major:1' }).length === 4 && lib.histFilter(set, { player: 'Q' }).length === 0, 'filter by scale key and player');
ok(lib.histBest(set).total === 82 && lib.histBest([]) === null, 'personal best');
ok(lib.histIsBest(set.slice(0, 3), at(4, 82)) && !lib.histIsBest(set.slice(0, 4), at(5, 82)) && !lib.histIsBest([], at(1, 99)), 'a new best must beat every earlier run, and needs an earlier run');
ok(lib.histTrend(set).map(p => p.y).join() === '60,70,75,82,78', 'trend values in time order');
const noon = d => new Date(2026, 10, d, 12).getTime();
ok(lib.histDayStreak(set, noon(5)) === 5 && lib.histDayStreak(set, noon(6)) === 5 && lib.histDayStreak(set, noon(7)) === 0, 'streak: counts back from today or yesterday, breaks after a missed day');
ok(lib.histDayStreak([at(1, 1), at(2, 1), at(4, 1)], noon(4)) === 1 && lib.histDayStreak([at(5, 1), at(5, 2)], noon(5)) === 1 && lib.histDayStreak([], noon(5)) === 0, 'streak: a gap resets it, two runs on one day count once');

// ---- coach
const runRec = (total, o = {}) => {
  const slots = mkSlots(15, o.f || (() => ({})));
  const r = lib.histRecord(lib.evaluateRun(slots, { beatMs: BEAT, wobbleCap: 40, mode: o.mode || 'tempo' }), { ...info, t: o.t || 1, bpm: o.bpm || 80, mode: o.mode || 'tempo', bow: o.bow || 'separate' });
  if (total != null) r.total = total; return r;
};
let cr = lib.coachReview(runRec(), []);
ok(/baseline/.test(cr.focus.join(' ')) && cr.strengths.length >= 1 && /Distinction/.test(cr.headline), 'first run: says it is the baseline');
// improvement against history
const hist = [runRec(60), runRec(62), runRec(64)]; hist.forEach((h, i) => { h.pitch = 60; h.fluency = 60; h.tone = 60; h.t = i + 1; });
const better = runRec(80); better.pitch = 80; better.fluency = 75; better.tone = 70;
cr = lib.coachReview(better, hist, { best: true });
ok(/personal best/i.test(cr.strengths[0]) && cr.strengths.some(s => /intonation improved by 20/.test(s)), 'strengths: personal best and the sub-score that improved');
// a recurring problem note: midi 64 sharp in four runs
const sharpNote = o => (i => i === 4 ? { m: 18, c: 18 } : {});
const hs = [1, 2, 3].map(t => runRec(null, { f: sharpNote(), t }));
cr = lib.coachReview(runRec(null, { f: sharpNote(), t: 9 }), hs);
ok(cr.focus.some(f => /N4 was sharp in 4 of your last 4 runs/.test(f) && /lower/.test(f)), 'focus: a note sharp in 4 runs is named with advice: ' + cr.focus[0]);
cr = lib.coachReview(runRec(null, { f: sharpNote(), t: 9 }), hs.slice(0, 1));
ok(!cr.focus.some(f => /N4 was/.test(f)), 'focus: two runs are not yet a pattern');
// ascending vs descending
const drift = t => runRec(null, { f: i => ({ m: i < 7.5 ? 0 : 14, c: i < 7.5 ? 0 : 14 }), t });
cr = lib.coachReview(drift(9), [drift(1), drift(2), drift(3)]);
ok(cr.focus.some(f => /Coming down you are 14¢ sharper than going up, as in 3 of your last 3 runs/.test(f)), 'focus: descending drift across sessions: ' + cr.focus.join(' | '));
// timing
cr = lib.coachReview(runRec(null, { f: () => ({ e: 150 }) }), []);
ok(cr.focus.some(f => /150 ms behind the click/.test(f)), 'focus: behind the click');
cr = lib.coachReview(runRec(null, { f: () => ({ e: 150 }), mode: 'wait' }), []);
ok(!cr.focus.some(f => /click/.test(f)), 'no click advice in Wait-for-note');
// readiness to move on
const good = t => runRec(90, { t }), cur90 = runRec(90, { t: 9, bow: 'separate' });
cr = lib.coachReview(cur90, [good(1), good(2), good(3)]);
ok(cr.focus.some(f => /raise the tempo to 88/.test(f) && /two notes to a bow/.test(f)), 'focus: three good runs suggest a faster tempo and slurs: ' + cr.focus.join(' | '));
cr = lib.coachReview(runRec(40), [runRec(50)]);
ok(cr.focus.some(f => /Slow down to about 68 BPM/.test(f)), 'focus: a weak run suggests slowing down');
ok(lib.coachReview(runRec(null, { f: () => ({ s: 38 }) }), []).focus.some(f => /bow/.test(f)), 'focus: a wobbly violin run mentions the bow');
cr = lib.coachReview(runRec(), [runRec(50, { t: 1 })]);
ok(cr.strengths.length <= 4 && cr.focus.length >= 1 && cr.focus.length <= 4, 'at most four lines in each list, never an empty "improve" list');
// other instruments are not mixed in
const guitarHist = [1, 2, 3].map(t => ({ ...runRec(null, { f: sharpNote(), t }), inst: 'guitar' }));
ok(!lib.coachReview(runRec(null, { f: sharpNote(), t: 9 }), guitarHist).focus.some(f => /N4 was/.test(f)), "a guitar's history is not used for a violin run");

// ---- notation geometry
const tlOf = (start, type, span, root, flats) => lib.buildTimeline({ start, type, span, bpm: 60, rootPc: root, flats });
ok(lib.visParseNote('F#4').step === 4 * 7 + 3 && lib.visParseNote('F#4').alter === 1 && lib.visParseNote('Bb3').alter === -1 && lib.visParseNote('E4').step === lib.VIS_BOTTOM, 'note names to staff steps (E4 is the bottom line)');
const key = (pc, type) => lib.visKeySig(pc, type, lib.prefersFlats(pc, type, null));
ok(key(0, 'major').kind === 'none' && key(7, 'major').n === 1 && key(7, 'major').kind === 'sharp' && key(2, 'major').n === 2 && key(10, 'major').kind === 'flat' && key(10, 'major').n === 2, 'key signatures: C none, G 1 sharp, D 2 sharps, Bb 2 flats');
ok(key(9, 'naturalMinor').n === 0 && key(4, 'naturalMinor').n === 1 && key(7, 'naturalMinor').kind === 'flat' && key(7, 'naturalMinor').n === 2, 'minor keys use the relative major (A none, E 1 sharp, G 2 flats)');
ok(key(2, 'dorian').n === 0 && key(0, 'chromatic').n === 0 && key(3, 'wholeTone').n === 0 && key(1, 'major').kind === 'flat' && key(1, 'major').n === 5 && key(6, 'major').n === 6, 'modes share the relative major; chromatic and whole tone have none; Db 5 flats, F# 6 sharps');
ok(key(7, 'major').marks[0].step === 38 && key(10, 'major').marks.map(m => m.step).join() === '34,37', 'the F# sits on the top line, the B flat on the middle line');
ok(lib.visLedgers(30).length === 0 && lib.visLedgers(28).join() === '28' && lib.visLedgers(24).join() === '28,26,24' && lib.visLedgers(40).join() === '40' && lib.visLedgers(39).length === 0 && lib.visLedgers(43).join() === '40,42', 'ledger lines: C4 has one, A3 has two, A5 has one');
const g = tlOf(55, 'major', 1, 7), sigG = key(7, 'major'), L = lib.visLayout(g.slice(0, 8), { perRow: 8, beatsPerBar: 4, sig: sigG, left: 50, spacing: 30 });
ok(L.length === 1 && L[0].notes.length === 8 && L[0].notes[0].step === 3 * 7 + 4 && L[0].notes[6].acc === '' && L[0].notes[6].step === 4 * 7 + 3, 'G major: F# carries no accidental (the key signature has it); first note G3');
ok(L[0].bars.length === 1 && L[0].bars[0] === 50 + 4 * 30, 'one barline after four notes');
const C = tlOf(60, 'harmonicMinor', 1, 9), La = lib.visLayout(tlOf(57, 'harmonicMinor', 1, 9).slice(0, 8), { perRow: 8, beatsPerBar: 8, sig: key(9, 'harmonicMinor') });
ok(La[0].notes[6].acc === '#' && La[0].notes[7].acc === '', 'A harmonic minor: the G# gets a sharp sign, the A after it does not');
const chrom = lib.visLayout(tlOf(60, 'chromatic', 1, 0), { perRow: 25, beatsPerBar: 4, sig: key(0, 'chromatic') });
ok(chrom[0].notes.filter(n => n.acc).length > 5, 'chromatic: accidentals are written (' + chrom[0].notes.filter(n => n.acc).map(n => n.acc).join('') + ')');
// carry inside a bar: C# then C# again in the same bar shows the sign once, a new bar shows it again
const dup = lib.visLayout([{ noteName: 'C#5', direction: 'up' }, { noteName: 'C#5', direction: 'up' }, { noteName: 'D5', direction: 'up' }, { noteName: 'C#5', direction: 'up' }, { noteName: 'C#5', direction: 'up' }], { perRow: 8, beatsPerBar: 4, sig: { alter: {} } });
ok(dup[0].notes.map(n => n.acc).join('|') === '#||||#', 'an accidental carries to the end of the bar and is repeated in the next');
// octave marks
const hiRow = lib.visLayout(tlOf(91, 'major', 1, 7), { perRow: 15, beatsPerBar: 4, sig: sigG });
ok(hiRow[0].label === '8va' && hiRow[0].notes.every(n => n.step <= lib.VIS_HI), 'a row above G6 is written 8va');
const loRow = lib.visLayout(tlOf(40, 'major', 1, 4), { perRow: 15, beatsPerBar: 4, sig: key(4, 'major'), octaveShift: 0 });
ok(loRow[0].label === '8vb' && loRow[0].notes.every(n => n.step >= lib.VIS_LO), 'a row below D3 is written 8vb');
const gtr = lib.visLayout(tlOf(40, 'major', 1, 4), { perRow: 15, beatsPerBar: 4, sig: key(4, 'major'), octaveShift: 1 });
ok(gtr[0].label === '' && gtr[0].notes[0].step === 2 * 7 + 2 + 7, 'guitar is written an octave above where it sounds (E2 is written E3: step ' + gtr[0].notes[0].step + ')');
const big = lib.visLayout(tlOf(55, 'major', 3, 7), { perRow: 10, beatsPerBar: 4, sig: sigG });
ok(big.length === 5 && big.reduce((s, r) => s + r.notes.length, 0) === 43 && big.every(r => r.notes.every(n => n.step <= lib.VIS_HI && n.step >= lib.VIS_LO)), 'three octaves: 43 notes in 5 rows, every note drawable');
// slurs
const sl = lib.visSlurs(lib.buildTimeline({ start: 55, type: 'major', span: 1, bpm: 60, rootPc: 7, slur: 4 }));
ok(sl.length >= 3 && sl[0].from === 0 && sl[0].to === 3 && sl.every(s => s.to > s.from), 'slur groups of four notes (' + sl.map(s => s.from + '-' + s.to).join(' ') + ')');
ok(lib.visSlurs(lib.buildTimeline({ start: 55, type: 'major', span: 1, bpm: 60, rootPc: 7, slur: 1 })).length === 0, 'separate bows: no slurs');
// neck and keys
ok(lib.visFretX(0, 12) === 0 && lib.visFretX(12, 12) === 1 && Math.abs(lib.visFretX(12, 24) - 0.6667) < 1e-3 && lib.visFretX(5, 12) > 0.5, 'fret spacing: the octave sits at the middle of the string');
const vstr = [55, 62, 69, 76];   // G D A E
const pl = lib.visPlace({ string: 2, finger: '2', position: 1 }, vstr, 71);   // B4 on the A string (the second from the top) = 2 above A4
ok(pl.row === 1 && pl.offset === 2 && pl.finger === '2' && !pl.open, 'violin B on the A string: second row from the top, finger 2');
ok(lib.visPlace({ string: 1, finger: 'open' }, vstr, 76).open && lib.visPlace({ string: 1, finger: 'open' }, vstr, 76).finger === '0', 'open E string');
ok(lib.visPlace({ string: 6, fret: 3 }, [40, 45, 50, 55, 59, 64], 43).offset === 3 && lib.visPlace(null, vstr, 60) === null, 'guitar string 6 fret 3');
const kb = lib.visKeys(60, 72);
ok(kb.units === 8 && kb.keys.filter(k => !k.black).length === 8 && kb.keys.filter(k => k.black).length === 5 && kb.keys.find(k => k.midi === 61).black, 'keyboard C4 to C5: 8 white keys, 5 black');

// ---- the examiner rules (audit of the grader): a fault is not averaged away, no pillar carries the others, a flat scale is out of tune, uneven notes are heard
{
  const strict = lib.findEngine('scorer', 'strict'), prac = lib.findEngine('scorer', 'practical'), P = { tolerance: 12, expressive: 1, drift: 70 };
  const run = (e, slots, o = {}) => e.evaluate(slots, Object.assign({ beatMs: BEAT, mode: 'tempo', wobbleCap: 40, params: P }, o));
  const bad = (n, at, off) => mkSlots(n, i => at.includes(i) ? { c: off, m: off, a: 0 } : {});
  const one = run(strict, bad(15, [5], 40)), three = run(strict, bad(15, [3, 7, 11], 35)), long3 = run(strict, bad(43, [5, 20, 33], 35));
  ok(one.band === 'Distinction' && one.faults === 1, `one note 40 cents out in 15 still earns Distinction (${one.total})`);
  ok(three.band === 'Merit' && three.capped === 'pitch' && three.faults === 3, `three notes 35 cents out in 15 cannot be Distinction: pitch ${three.pitch.toFixed(0)} caps the run at Merit (${three.total})`);
  ok(long3.total < run(strict, mkSlots(43)).total - 3, `a fault costs points in a long scale too (3 faults in 43 notes: ${long3.total} against ${run(strict, mkSlots(43)).total})`);
  const weakPitch = run(strict, mkSlots(15, () => ({ c: 27, m: 27, a: 0 })));
  ok(weakPitch.pitch < 50 && weakPitch.total <= 74, `perfect rhythm and tone cannot carry poor intonation: pitch ${weakPitch.pitch.toFixed(0)} gives ${weakPitch.total}, at most a Pass`);
  const slow = run(strict, mkSlots(15, (i) => ({ e: i * 400 })));
  ok(slow.fluency < 100, 'a tempo that drifts away from the click costs fluency');
  // practical: a flat scale
  const flat = d => run(prac, mkSlots(15, () => ({ c: d, m: d, a: Math.abs(d) <= 10 ? 1 : 0 })));
  ok(flat(-10).band === 'Distinction' && flat(-10).offset === -10, 'practical: a scale 10 cents flat is forgiven and the offset is reported');
  ok(flat(-30).band !== 'Distinction' && flat(-30).offset === -30 && flat(-30).total < flat(-10).total - 8, `practical: a scale 30 cents flat is out of tune all the way through (${flat(-30).total} against ${flat(-10).total}) and the offset is still reported`);
  ok(prac.shift(Array(8).fill(-30), { params: P }) === -12 && prac.shift(Array(8).fill(-8), { params: P }) === -5.6, 'practical: the live meter forgives the same bounded share (12 cents at most)');
  // practical: the bowed-string zone and the free margin do not stack in full
  const ld = prac.dev(-24, { midi: 71, root: 0, fretless: true, params: P }), lead = run(prac, mkSlots(8, i => i === 3 ? { midi: 71, c: ld, m: ld, a: 1 } : {}));   // one leading note 24 cents flat (the zone takes 12 of it), the rest exact
  ok(lead.pitch < 100, `practical: a leading note 24 cents flat no longer gets full marks (${lead.pitch.toFixed(1)})`);
  // evenness: a constant lag is forgiven, uneven notes are not
  const lagged = run(strict, mkSlots(15, () => ({ e: 200 }))), uneven = run(strict, mkSlots(15, (i) => ({ e: i % 2 ? 130 : -130 }))), even0 = run(strict, mkSlots(15));
  ok(lagged.fluency === 100 && uneven.fluency < 85 && uneven.even < 50 && even0.even === 100, `evenness: a constant 200 ms lag costs nothing; notes alternately 130 ms early and late do (fluency ${uneven.fluency.toFixed(0)})`);
  // tone: cleanliness and the missing-measurement rule
  const clean = run(strict, mkSlots(15, () => ({ cl: 0.98 }))), noisyRoom = run(strict, mkSlots(15, () => ({ cl: 0.90 }))), scratchy = run(strict, mkSlots(15, i => ({ cl: i % 3 === 0 ? 0.86 : 0.98 })));
  ok(clean.tone === 100 && noisyRoom.tone === 100, 'tone: a poor room or microphone (every note clarity 0.90) is not held against the player');
  ok(scratchy.tone < 95 && scratchy.tone > 70, `tone: notes that are much less clearly pitched than the player's usual (scratch, bow noise) cost tone (${scratchy.tone.toFixed(0)})`);
  const unm = run(strict, mkSlots(15, () => ({ s: null })));
  ok(unm.tone === 75 && unm.toneMeasured === false, 'tone: when no note was long enough to measure, the mark is a neutral 75 and says so');
  // short notes
  const shorts = run(strict, mkSlots(15, (i) => ({ r: i % 2 ? 0.4 : 1 })));
  ok(shorts.shorts === 7 && shorts.continuity < 90, `notes held under 60% of their length are counted and cost continuity (${shorts.shorts} short, continuity ${shorts.continuity.toFixed(0)})`);
}

// ---- the feedback the player reads (audit of what the app tells them)
{
  // spots to fix: a note that was not played comes before one that was merely out, when their scores tie; a note that was 40 cents out and one that was skipped both score 0
  const sl = mkSlots(10, i => i === 2 ? { c: 45, m: 45, a: 0 } : i === 6 ? { k: 's', c: null, m: null, a: 0, s: null, e: null } : i === 8 ? { c: 44, m: 44, a: 0 } : {});
  const sm = lib.summariseRun(sl, { tol: 10, beatMs: BEAT });
  ok(sm.spots.length === 3 && sm.spots[0].bias == null && sm.spots[0].name === 'N6' && sm.spots[1].name === 'N2' && sm.spots[2].name === 'N8', `spots to fix: the skipped note first, then the notes furthest out (${sm.spots.map(s => s.name + (s.bias == null ? ' not played' : ' ' + s.bias.toFixed(0) + 'c')).join(', ')})`);
  // a spot is only named when there is something to say: not "centred", a wrong note is described as one, and unsteadiness is said when that is the problem
  { const base = i => ({ index: i, pass: 1, name: 'N' + i, midi: 60 + i, d: 'up', k: 'h', c: 0, m: 0, a: 1, s: 3, e: 0, sp: 0, wrong: 0, rt: 0 }), run = [0, 1, 2, 3, 4, 5].map(base);
    run[1] = Object.assign(base(1), { c: 2, a: 0.3 });                                   // centred, only the share in tolerance is low (a wide vibrato): nothing to say
    run[2] = Object.assign(base(2), { k: 's', c: null, m: null, a: 0, s: null, wrong: 1 });   // a wrong note sounded instead
    run[3] = Object.assign(base(3), { k: 's', c: null, m: null, a: 0, s: null });            // not played at all
    run[4] = Object.assign(base(4), { c: 1, a: 0.2, s: 36 });                                // centred but very unsteady (violin allowance 40)
    const sp = lib.summariseRun(run, { tol: 10, beatMs: BEAT, wobbleCap: 40 }).spots, by = n => sp.find(x => x.name === n);
    ok(!by('N1'), 'a note that was centred, with nothing else wrong, is not named');
    ok(by('N2') && /different note sounded/.test(by('N2').text), `a missed note with a wrong note sounding is described as that (${by('N2') && by('N2').text})`);
    ok(by('N3') && by('N3').text === 'not played', 'a note that was simply not played says so');
    ok(by('N4') === undefined || /steadier/.test(by('N4').text), 'an unsteady note says to keep the pitch steadier'); }
  // the app's own listening delay is not the player's lag
  ok(Math.abs(lib.systemLagMs(4096 / 48000, 0) - (0.5 * 4096 / 48000 * 1000)) < 1e-9 && lib.systemLagMs(2048 / 48000, 0) < lib.systemLagMs(4096 / 48000, 0), 'the delay taken out of the timing is half the analysis window (a shorter window, a smaller delay)');
  ok(Math.abs(lib.systemLagMs(4096 / 48000, 0.03) - lib.systemLagMs(4096 / 48000, 0) - 30) < 1e-9 && lib.systemLagMs(4096 / 48000, 5) === lib.systemLagMs(4096 / 48000, 0) && lib.systemLagMs(0, 0) > 40, 'the click is heard outputLatency later (30 ms is taken out); an absurd value or an unknown window is ignored');
  // a whole run that sits sharp or flat is said on the first run
  const rec = (o) => Object.assign({ inst: 'guitar', type: 'major', root: 7, span: 1, mode: 'tempo', total: 70, pitch: 60, fluency: 95, tone: 95, pulse: 95, lag: 0, wrong: 0, skipped: 0, retries: 0, notes: [], up: { bias: 22, abs: 22 }, down: { bias: 22, abs: 22 }, off: null }, o);
  let rv = lib.coachReview(rec({}), [], {});
  ok(rv.focus.some(t => /whole scale sat about 22¢ sharp/.test(t)), 'a scale played 22 cents sharp throughout says so on the first run, with the fix for the instrument');
  rv = lib.coachReview(rec({ off: -18, up: { bias: -2, abs: 3 }, down: { bias: -2, abs: 3 } }), [], {});
  ok(rv.focus.some(t => /about 18¢ flat/.test(t)), 'the Practical grader\'s own measure of the offset is used when it has one');
  rv = lib.coachReview(rec({ up: { bias: 5, abs: 5 }, down: { bias: 4, abs: 4 } }), [], {});
  ok(!rv.focus.some(t => /whole scale/.test(t)), 'a small offset (5 cents) is not called out');
}

// ---- result-card insights
{
  const now = Date.now(), mk = (i, total, extra = {}) => Object.assign({ t: now - (20 - i) * 60000, inst: 'violin', type: 'major', root: 7, span: 1, label: 'G major · 1 oct', bpm: 60, mode: 'tempo', total, pitch: total, fluency: total, tone: total, notes: [] }, extra);
  const prior = [mk(0, 60), mk(1, 64), mk(2, 70)], cur = mk(3, 80, { notes: [{ n: 'G4', m: 67, d: 'u', k: 1, c: 3 }, { n: 'A4', m: 69, d: 'u', k: 1, c: -22 }, { n: 'B4', m: 71, d: 'u', k: 0, c: null }, { n: 'C5', m: 72, d: 'd', k: 1, c: 12 }] });
  const c = lib.histCompare(prior, cur);
  ok(c.n === 3 && c.dPrev === 10 && c.dAvg === 15 && c.series.join() === '60,64,70,80', 'histCompare: change against last run, the recent average, and the series');
  ok(lib.histCompare([], cur).prev === null && lib.histCompare([], cur).dPrev === null, 'histCompare: first run has no comparison');
  const sp = lib.histSpots(cur);
  ok(sp.length === 3 && sp[0].name === 'B4' && sp[0].miss && sp[1].name === 'A4' && sp[1].c === -22 && sp[2].name === 'C5', 'histSpots: missed first, then furthest from centre, in-tune notes left out');
  const hb = lib.histHabits(prior.concat([cur]), cur, now);
  ok(hb.stats.sessionRuns === 4 && hb.stats.todayRuns >= 1 && Array.isArray(hb.tips), 'histHabits: session and day counts');
  const many = Array.from({ length: 6 }, (_, i) => mk(i, 85));
  ok(lib.histHabits(many, many[5], now).tips.some(x => /raise the tempo/.test(x)), 'histHabits: same tempo and good scores suggests a faster tempo');
}

{
  const now = Date.now(), mk = (i, total, e = {}) => Object.assign({ t: now - (20 - i) * 60000, inst: 'violin', type: 'major', root: 7, span: 1, label: 'G major · 1 oct', bpm: 60, mode: 'tempo', bow: 'separate', pos: '1', total, pitch: total, fluency: total, tone: total, notes: [] }, e);
  const prior = [mk(0, 80), mk(1, 82), mk(2, 84)], slur = mk(3, 60, { bow: 'slur4' });
  const c = lib.histCompare(prior, slur);
  ok(c.mixed && c.changed.join() === 'bowing' && c.n === 3, 'histCompare: a new bowing is flagged and compared with all runs of the scale');
  const same = lib.histCompare(prior.concat([mk(3, 70, { bow: 'slur4' }), mk(4, 72, { bow: 'slur4' })]), mk(5, 75, { bow: 'slur4' }));
  ok(!same.mixed && same.n === 2 && same.dPrev === 3, 'histCompare: with 2 runs of the same bowing only those are used');
  ok(/lower/.test(lib.histFixWord('violin', true)) && /fret/.test(lib.histFixWord('guitar', true)) && /fret/.test(lib.histFixWord('ukulele', false)), 'histFixWord is worded per instrument');
  ok(/slur/.test(lib.histSetupHint(mk(0, 60, { bow: 'slur4', skipped: 2, fluency: 60 }))) && lib.histSetupHint(mk(0, 90, { bow: 'slur4' })) === null && lib.histSetupHint(mk(0, 60, { inst: 'guitar', bow: 'slur4', skipped: 3, fluency: 50 })) === null, 'histSetupHint: slur hint only for violin with lost notes');
}
// ---- Progress page figures
{
  const now = new Date(2026, 5, 17, 15).getTime(), DAY = 86400000;
  const mk = (daysAgo, total, notes, e = {}) => Object.assign({ t: now - daysAgo * DAY, inst: 'violin', type: 'major', root: 7, span: 1, label: 'G major · 1 oct', bpm: 60, mode: 'tempo', total, notes }, e);
  const nt = (m, c, k = 1) => ({ n: 'N' + m, m, d: 'u', k, c: k ? c : null });
  const runs = [mk(10, 60, [nt(60, 20), nt(62, 2), nt(64, 0, 0)]), mk(5, 70, [nt(60, 16), nt(62, -3), nt(64, 0, 0)]), mk(1, 80, [nt(60, 18), nt(62, 1), nt(64, 4)]), mk(0, 82, [nt(60, 14), nt(62, 0), nt(64, 3)])];
  ok(lib.histInRange(runs, 7, now).length === 3 && lib.histInRange(runs, 0, now).length === 4, 'histInRange: by days, 0 = all');
  const ns = lib.histNoteStats(runs), n60 = ns.find(x => x.m === 60), n64 = ns.find(x => x.m === 64);
  ok(ns.map(x => x.m).join() === '60,62,64' && n60.tries === 4 && n60.played === 4 && Math.abs(n60.bias - 17) < 1e-9 && n60.inTune === 0 && n60.series.length === 4, 'histNoteStats: per note, low to high, bias and in-tune share');
  ok(n64.tries === 4 && n64.missed === 2 && n64.played === 2 && n64.inTune === 1, 'histNoteStats: a missed note counts as an attempt, not as a pitch');
  const weak = lib.histWeakNotes(ns);
  ok(weak.length === 1 && weak[0].m === 60, 'histWeakNotes: under 65% of the heard times in tune, needing 3 heard times (the note heard only twice is not judged), in-tune notes left out');
  const sc = lib.histScaleStats(runs.concat([mk(2, 50, [], { root: 2, label: 'D major · 1 oct' })]));
  ok(sc.length === 2 && sc.find(x => x.label === 'G major · 1 oct').runs === 4 && sc.find(x => x.label === 'G major · 1 oct').best === 82 && sc.find(x => x.label === 'G major · 1 oct').change === 16, 'histScaleStats: one row per scale, best and change');
  ok(lib.histPeriodChange(runs, 20, now) === null && lib.histPeriodChange(runs, 0, now) === null && lib.histPeriodChange(runs, 6, now) === 17, 'histPeriodChange: this period against the one before, null when either is empty');
  const sm = lib.histSmooth([10, 20, 30, 40], 2);
  ok(sm.join() === '10,15,25,35', 'histSmooth: moving average that reaches the first point');
}
// ---- tempo and setup changes
{
  const mk = (i, bpm, total, e = {}) => Object.assign({ t: 1000 + i * 1000, inst: 'violin', type: 'major', root: 7, span: 1, label: 'G major · 1 oct', bpm, mode: 'tempo', bow: 'separate', pos: '1', total, notes: [] }, e);
  const runs = [mk(0, 60, 70), mk(1, 60, 86), mk(2, 70, 82), mk(3, 80, 60), mk(4, 80, 88, { bow: 'slur4' }), mk(5, 90, 70, { mode: 'wait', bow: 'slur4' })];
  const tp = lib.histTempo(runs).get('7:major:1');
  ok(tp.bestClean === 80 && tp.latest === 80 && tp.fastest === 80, 'histTempo: fastest clean tempo (85+), wait runs left out');
  ok(lib.histTempoClimb(runs, 80).map(p => p.y).join() === '60,70,70,80', 'histTempoClimb: starts at the first good run and only climbs');
  const ch = lib.histSetupChanges(runs);
  ok(ch.size === 1 && ch.get(runs[4]).join() === 'bowing', 'histSetupChanges: a new bowing is marked on the run that changed it');
  ok(lib.histSetupChanges([mk(0, 60, 70), mk(1, 60, 70, { root: 2, bow: 'slur4' })]).size === 0, 'histSetupChanges: a different scale is not a change');
}
// ---- notes on the fingerboard
{
  const V = [55, 62, 69, 76], mkS = (m, name, ok, tries, missed = 0) => ({ m, name, tries, played: tries - missed, missed, inTune: tries - missed ? ok / (tries - missed) : null, bias: 0, abs: 5, series: [] });
  const b = lib.histBoard([mkS(55, 'G3', 9, 10), mkS(64, 'E4', 2, 10), mkS(69, 'A4', 9, 10), mkS(66, 'F#4', 3, 10)], 'violin', V);
  const g3 = b.dots.find(d => d.m === 55), e4 = b.dots.find(d => d.m === 64);
  ok(g3.open && g3.finger === '0' && g3.row === 3, 'histBoard: the open G is on the lowest string, no finger');
  ok(e4.row === 2 && e4.finger === '1', 'histBoard: E4 is the first finger on the D string in first position');
  ok(b.byString.length === 3 && b.byFinger.some(f => f.key === '0') && Math.abs(b.byString.find(s => s.label === 'D string').share - 0.25) < 1e-9, 'histBoard: figures per string and per finger (misses count against the share)');
  ok(b.weak && /1st finger on the D string/.test(b.weak.label) && b.weak.share < 0.7, 'histBoard: the weakest finger and string together is named');
  ok(lib.histBoard([mkS(60, 'C4', 9, 10)], 'chromatic', V) === null, 'histBoard: nothing for an instrument without fingering');
  const g = lib.histBoard([mkS(40, 'E2', 8, 10), mkS(45, 'A2', 8, 10), mkS(52, 'E3', 1, 10)], 'guitar', [40, 45, 50, 55, 59, 64]);
  ok(g.dots.length === 3 && g.byString.length >= 2 && g.byFinger.every(f => /string|Frets/.test(f.label)), 'histBoard: guitar notes are grouped by string and fret zone');
}
// ---- Progress page accuracy: placed the way the drill places it, one set of cut-offs, nothing hidden
{
  const V = [55, 62, 69, 76], notes = ms => ms.map((m, i) => ({ n: 'N' + m, m, d: 'u', k: 1, c: m === 67 ? 18 : 2 }));
  const G4_SCALE = [67, 69, 71, 72, 74, 76, 78, 79];   // G major from G4
  const mkRun = (t, pos, e = {}) => Object.assign({ t, inst: 'violin', type: 'major', root: 7, span: 1, label: 'G major · 1 oct', bpm: 60, mode: 'tempo', bow: 'separate', pos, total: 80, notes: notes(G4_SCALE) }, e);
  const runs3 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => mkRun(i, '3'));
  const b3 = lib.histBoardRuns(runs3, 'violin', V), g4 = b3.dots.find(d => d.m === 67);
  // the drill names G4 in 3rd position "D string · finger 1 (3rd pos)" (tests/scales.js): Progress must say the same, not "3rd finger" from 1st position
  ok(g4.finger === '1' && g4.row === 2, 'histBoardRuns: a run in 3rd position puts G4 on the 1st finger of the D string, as the drill shows it');
  ok(b3.weak && /1st finger on the D string/.test(b3.weak.label), 'histBoardRuns: the weak finger is the one the player really used');
  const b1 = lib.histBoardRuns(runs3.map(r => Object.assign({}, r, { pos: '1' })), 'violin', V);
  ok(b1.dots.find(d => d.m === 67).finger === '3' && b1.dots.find(d => d.m === 69).open, 'histBoardRuns: the same notes in 1st position are the 3rd finger, and A is the open string');
  const bOld = lib.histBoardRuns(runs3.map(r => Object.assign({}, r, { pos: '' })), 'violin', V);
  ok(bOld.dots.find(d => d.m === 67).finger === '3', 'histBoardRuns: a run saved without a position is read as 1st position (the drill default)');
  const mixed = lib.histBoardRuns(runs3.slice(0, 5).concat(runs3.slice(5).map(r => Object.assign({}, r, { pos: '1' }))), 'violin', V);
  ok(mixed.dots.filter(d => d.m === 67).length === 1 && mixed.dots.find(d => d.m === 67).stat.tries === 10 && ['1', '3'].every(k => mixed.byFinger.some(f => f.key === k && f.tries >= 5)),
    'histBoardRuns: one note played in two positions is one spot on the neck (same string, same pitch), every try counted once, and each finger gets its own tries');
  ok(lib.histBoardRuns(runs3.slice(0, 5).concat(runs3.slice(5)), 'violin', V).dots.find(d => d.m === 67).stat.tries === 10, 'histBoardRuns: the same place in the same position is merged into one dot');
  // a note above the chosen position is "Higher positions" and sorts last, not before the open string
  const hi = lib.histBoard([{ m: 55, name: 'G3', tries: 10, played: 10, missed: 0, inTune: 1, bias: 0, abs: 3, series: [] }, { m: 88, name: 'E6', tries: 10, played: 10, missed: 0, inTune: 1, bias: 0, abs: 3, series: [] }], 'violin', V);
  ok(hi.byFinger.map(f => f.label).join() === 'Open string,Higher positions', 'histBoard: higher positions come after the open string');
  const lo = lib.histBoard([{ m: 56, name: 'G#3', tries: 10, played: 10, missed: 0, inTune: 1, bias: 0, abs: 3, series: [] }], 'violin', V, '5');
  ok(lo.byFinger.length === 1 && lo.byFinger[0].label === 'Lower positions', 'histBoard: a note below the chosen position is "Lower positions", not "Higher"');
  // guitar: the run's own position, not always "auto"
  const gS = [40, 45, 50, 55, 59, 64], gRun = (pos) => ({ t: 1, inst: 'guitar', type: 'major', root: 4, span: 1, pos, notes: [64, 64, 64].map(m => ({ n: 'E4', m, d: 'u', k: 1, c: 0 })) });
  const gOpen = lib.histBoardRuns([gRun('open')], 'guitar', gS).dots[0], gMid = lib.histBoardRuns([gRun('mid')], 'guitar', gS).dots[0];
  ok(gOpen.offset === 0 && gMid.offset >= 5 && gMid.offset <= 9, 'histBoardRuns: guitar notes sit where the run was played (open string, or frets 5 to 9 in mid-neck)');
  // notes that were not heard are not judged (they can be the microphone, not the playing)
  const never = [{ m: 60, name: 'C4', tries: 5, played: 0, missed: 5, ok: 0, share: null, inTune: null, bias: null, abs: null, series: [] }, { m: 62, name: 'D4', tries: 5, played: 5, missed: 0, ok: 5, share: 1, inTune: 1, bias: 1, abs: 2, series: [] }];
  ok(lib.histWeakNotes(never).length === 0, 'histWeakNotes: a note that was never heard is not in the weak list');
  // overall offset, from what the grader reported
  ok(lib.histOffset([{ off: 8 }, { off: 12 }, { off: 6 }, { off: null }]).median === 8 && lib.histOffset([{ off: 8 }, { off: 12 }]) === null && lib.histOffset([{}, {}, {}]) === null, 'histOffset: the middle of the reported offsets, nothing with fewer than 3');
  // marks from another grader are not a decline
  const g = [{ t: 1, inst: 'violin', type: 'major', root: 7, span: 1, eng: 'practical', pos: '1', bow: 'separate' }, { t: 2, inst: 'violin', type: 'major', root: 7, span: 1, eng: 'strict', pos: '1', bow: 'separate' }, { t: 3, inst: 'violin', type: 'major', root: 7, span: 1, pos: '1', bow: 'separate' }];
  ok(lib.histSetupChanges(g).get(g[1]).join() === 'grading' && !lib.histSetupChanges(g).has(g[2]), 'histSetupChanges: a change of grader is marked; an older run without one is not compared');
  // one tempo mark: the chart default and the scales list agree
  const tr = [{ t: 1, bpm: 60, total: 82 }, { t: 2, bpm: 70, total: 88 }, { t: 3, bpm: 80, total: 84 }];
  ok(lib.histTempoClimb(tr).map(p => p.y).join() === '70,70' && lib.HIST_CLEAN === 85, 'histTempoClimb: the default is the same 85 as the scales list (a score of 82 is not "played well")');
  ok(lib.HIST_INTUNE === 10 && lib.HIST_NEAR === 20, 'one set of cut-offs: in tune 10, near 20');
}
// ---- one yardstick: the colour, the percentage, the finger and the weak spot all say the same thing, and a note that was not heard is not part of any of them
{
  const V = [55, 62, 69, 76], nt = (m, c, k = 1) => ({ n: 'N' + m, m, d: 'u', k, c: k ? c : null });
  // F4 (2nd finger on the D string): 30 tries, 7 not heard, 13 of the 23 heard within 10 cents. A4 (open A): 9 not heard, every heard one in tune. D4 (open D): all in tune.
  const mk = f4miss => [...Array(30)].map((_, i) => ({ t: i, inst: 'violin', pos: '1', type: 'major', root: 0, span: 1, notes: [nt(62, 2), nt(65, i < f4miss ? 0 : i < 20 ? 3 : 25, i < f4miss ? 0 : 1), nt(69, 1, i < 9 ? 0 : 1)] }));
  const runs = mk(7), st = lib.histNoteStats(runs), f4 = st.find(x => x.m === 65), a4 = st.find(x => x.m === 69), d4 = st.find(x => x.m === 62);
  ok(Math.abs(f4.share - 13 / 23) < 1e-9 && f4.share === f4.inTune && f4.ok === 13 && f4.missed === 7, 'histNoteStats: share = in tune out of the HEARD times (57%); the 7 not heard are only counted');
  ok(a4.share === 1 && a4.missed === 9, 'histNoteStats: an always-in-tune note that was often not heard is 100%, not marked down');
  const b = lib.histBoardRuns(runs, 'violin', V), fin2 = b.byFinger.find(f => f.key === '2'), open = b.byFinger.find(f => f.key === '0');
  ok(Math.abs(fin2.share - f4.share) < 1e-9, 'the 2nd-finger meter is the same number as the F4 cell');
  ok(Math.abs(open.share - (d4.ok + a4.ok) / (d4.played + a4.played)) < 1e-9, 'the open-string meter is made of the heard times of its cells');
  ok(b.weak && /2nd finger on the D string/.test(b.weak.label) && Math.abs(b.weak.share - 13 / 23) < 1e-9, 'the weak spot is named from the same figures (2nd finger on the D string, 57%)');
  ok(b.dots.find(d => d.m === 65).stat.share === f4.share && lib.histWeakNotes(st).map(x => x.m).join() === '65', 'a dot carries the same share as its cell; only F4 is in the weak list, A4 (often not heard) is not');
  // the same playing with more notes not heard added gives the same figures everywhere
  const bm = r => { const bb = lib.histBoardRuns(r, 'violin', V); return bb.byString.concat(bb.byFinger).map(x => x.label + Math.round(x.share * 100)).join() + '|' + (bb.weak ? bb.weak.label : '') + '|' + lib.histNoteStats(r).map(x => x.m + ':' + (x.share == null ? '-' : Math.round(x.share * 100))).join(); };
  const more = runs.map(r => Object.assign({}, r, { notes: r.notes.concat([nt(62, 0, 0), nt(62, 0, 0), nt(69, 0, 0), nt(65, 0, 0)]) }));
  ok(bm(more) === bm(runs) && lib.histNoteStats(more).find(x => x.m === 65).missed === 7 + 30, 'notes that were not heard change no colour, percentage, meter or weak spot (only the not-heard count)');
}
console.log(fail ? `${fail} FAILED` : 'all evaluation tests passed'); process.exit(fail ? 1 : 0);
