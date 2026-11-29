// Piece practice, the pure parts: instrument detection from <part-list>, one melodic line, the scale-style timeline, bars, backing events, GitHub URLs and file lists.
// node tests/piece-practice.js
const lib = require('./lib/load.js'), F = require('./lib/fixtures.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- a small score (written here, no copyrighted music): D major, 4/4, quarter = 100
const score = F.etudeXml;

const px = lib.parseMusicXml(score());
const v = px.parts[0];

// ---- the parser keeps what the scan needs
ok(px.key.fifths === 2 && !px.key.minor, 'parse: key signature (2 sharps)');
ok(v.inst === 'Violin' && v.program === 41, 'parse: instrument name and General MIDI program come from the score-part');
ok(v.bars.length === 4 && v.bars.join() === '0,4,8,12', 'parse: where every measure starts, in quarter notes');
ok(v.notes[1].name === 'F#5' && v.notes[4].name === 'Bb5' && v.notes[0].name === 'D5', 'parse: notes keep their written spelling (F#5, Bb5)');
ok(v.notes.every(n => near(n.dq, n.dur / 1000 / (60 / 100))) && near(v.notes[5].dq, 2), 'parse: note length in quarter notes (dq)');
ok(px.parts[2].staves === 2 && px.parts[0].staves === 1, 'parse: staves per part (a grand staff is 2)');

// ---- Case A / B: the part list
const sum = lib.summariseParts(px);
ok(sum.length === 5 && sum[0].key === 'violin' && sum[0].exact && sum[0].label === 'Violin', 'parts: violin found by its instrument name');
ok(sum[1].key === 'guitar' && sum[1].label === 'Guitar', 'parts: "Acoustic Guitar" is a guitar');
ok(sum[2].key === 'chromatic' && sum[2].label === 'Piano' && sum[2].polyphonic, 'parts: piano, and it has chords or two staves');
ok(sum[3].key === 'chromatic' && !sum[3].exact && sum[3].label === 'Cello', 'parts: a cello is named as a cello but scored with the piano rule (not an exact match)');
ok(sum[4].key === 'guitar' && sum[4].exact, 'parts: an unnamed part is found by its MIDI program (26 = guitar)');
ok(lib.detectPartInstrument({ name: 'Bass Guitar' }).key !== 'guitar', 'parts: a bass guitar is not a guitar');
ok(lib.detectPartInstrument({ name: 'Violin I' }).key === 'violin' && lib.detectPartInstrument({ name: 'Ukulele' }).key === 'ukulele', 'parts: "Violin I", "Ukulele"');
ok(lib.detectPartInstrument({ name: 'Mystery' }).exact === false, 'parts: an unknown instrument is not claimed');

// ---- the timeline
const t = lib.timelineFromPart(v, { bpm: 100, flats: false, timeSig: px.timeSig });
ok(t.tl.length === 8 && t.fromBar === 1 && t.toBar === 4, 'timeline: every note of the part, all four bars');
ok(t.tl.map(n => n.noteName).join() === 'D5,F#5,A5,A5,Bb5,A5,G5,D5', 'timeline: names are the spelling in the score');
ok(near(t.tl[1].startMs, 600) && near(t.tl[4].startMs, 5 * 600) && near(t.tl[4].beat, 5), 'timeline: starts follow the beat (a rest leaves a gap: Bb5 is the 6th beat, at 5 beats in)');
ok(t.tl[4].startMs === 3000 && t.tl[4].bar === 2 && t.tl[0].bar === 1, 'timeline: each note knows its bar');
ok(t.tl.every((n, i) => n.index === i && n.direction === 'up' && n.slurStart === true), 'timeline: the fields the scale engine reads');
ok(near(t.tl[5].dq, 2) && t.tl[5].durationMs < t.tl[5].dq * 600 && t.tl[5].durationMs > 0.9 * 2 * 600, 'timeline: a half note lasts two beats (a little shorter, so notes do not run together)');
ok(t.beats === 16, 'timeline: loop length is the four bars (16 beats)');
const t2 = lib.timelineFromPart(v, { bpm: 50, fromBar: 3, toBar: 4, timeSig: px.timeSig });
ok(t2.tl.length === 2 && near(t2.tl[0].startMs, 0) && near(t2.tl[1].startMs, 4 * 1200) && t2.beats === 8 && t2.fromBar === 3, 'timeline: a range of bars starts at its first bar line, at its own tempo');
const t3 = lib.timelineFromPart(v, { bpm: 100, fromBar: 2, toBar: 2, timeSig: px.timeSig });
ok(near(t3.tl[0].startMs, 600) && t3.tl[0].noteName === 'Bb5', 'timeline: a rest at the start of the range is kept (the first note is one beat in)');
const t4 = lib.timelineFromPart(v, { bpm: 100, shift: -12, timeSig: px.timeSig });
ok(t4.tl[0].midi === v.notes[0].midi - 12 && t4.tl[0].noteName === 'D4' && t4.tl[1].noteName === 'F#4', 'timeline: an octave shift moves the notes and keeps their spelling');
const t5 = lib.timelineFromPart(v, { bpm: 100, range: [55, 70], timeSig: px.timeSig });
ok(t5.outside === 8 && t5.warnings.some(w => /outside/.test(w)), 'timeline: notes outside the instrument range are counted and warned about');
ok(lib.timelineFromPart(v, { bpm: 100, fromBar: 9, toBar: 9 }).fromBar === 4, 'timeline: a bar number past the end is clamped');

// ---- chords and inner voices become one line
const piano = px.parts[2], top = lib.timelineFromPart(piano, { bpm: 100, timeSig: px.timeSig }), bot = lib.timelineFromPart(piano, { bpm: 100, line: 'bottom', timeSig: px.timeSig });
ok(top.tl.map(n => n.noteName).join() === 'G4,B4,C5,G3' && top.dropped === 1, 'line: a chord is played as its top note (E3+G3 -> G3), and the dropped note is counted');
ok(bot.tl.map(n => n.noteName).join() === 'G4,B4,C5,E3', 'line: or as its bottom note');
const inner = [{ midi: 72, q: 0, dq: 1, bar: 1 }, { midi: 72, q: 1, dq: 3, bar: 1 }, { midi: 48, q: 0, dq: 4, bar: 1 }, { midi: 50, q: 2, dq: 2, bar: 1 }];   // a melody over a held bass note and a lower inner note
ok(lib.monoLine(inner, 'top').map(n => n.midi).join() === '72,72', 'line: a bass note that starts under a sounding melody note is not part of the top line');
const over = lib.monoLine([{ midi: 60, q: 0, dq: 4, bar: 1 }, { midi: 62, q: 2, dq: 2, bar: 1 }], 'top');
ok(over.length === 2 && near(over[0].dq, 2), 'line: a held note is cut where the next note starts');

// ---- octave fit, key, bars
ok(lib.fitOctaveShift([40, 44, 47], [55, 103]) === 24 && lib.fitOctaveShift([60, 64], [55, 103]) === 0 && lib.fitOctaveShift([100, 105], [55, 103]) === -12, 'fit: shifts a part by octaves into the instrument range, and leaves a part that fits');
const k = lib.keyInfo(px.key), kf = lib.keyInfo({ fifths: -3, minor: true });
ok(k.pc === 2 && !k.flats && k.label === 'D major' && kf.pc === 3 && kf.flats && kf.label === 'C minor', 'key: tonic of the matching major key (for the notation) and a readable name');
ok(lib.ppSigBeats([6, 8]) === 3 && lib.ppSigBeats([4, 4]) === 4 && lib.ppSigBeats([2, 2]) === 4 && lib.ppSigBeats([2, 4]) === 2 && lib.ppSigBeats([3, 4]) === 3 && lib.ppSigBeats([12, 8]) === 4, 'sig: the count-in length is 2, 3 or 4 quarter-note beats');
const long = { notes: Array.from({ length: 1000 }, (_, i) => ({ midi: 60 + (i % 5), q: i, dq: 1, bar: 1 + Math.floor(i / 4) })), bars: Array.from({ length: 250 }, (_, i) => i * 4) };
const dr = lib.ppDefaultRange(long, 'top', 400);
ok(dr.last === 250 && dr.from === 1 && dr.to === 100, 'range: a long part starts with the first bars that hold up to 400 notes');
ok(lib.timelineFromPart(long, { bpm: 100, timeSig: [4, 4] }).tl.length === 400 && lib.timelineFromPart(long, { bpm: 100 }).warnings.some(w => /first 400/.test(w)), 'timeline: at most 400 notes, with a warning');

// ---- notation geometry for a piece (the Scale drills' own geometry is reused, not changed)
const sig = lib.visKeySig(k.pc, 'major', k.flats);
ok(sig.kind === 'sharp' && sig.n === 2, 'notation: a piece in D major gets two sharps');
const lay = lib.pwLayout(t.tl, { sig, left: 50, spacing: 54 });
ok(lay[0].bars.length === 3, 'notation: bar lines come from each note\'s bar (4 bars -> 3 lines), not from counting notes');

// ---- time: beats and positions
const sc8 = lib.buildTimeline({ start: 60, type: 'major', span: 1, bpm: 80 });
ok([-1, 0, 2.5, 7, 9.25].every(b => near(lib.pwPosOf(sc8, b), b)) && [-1, 0, 2.5, 7].every(f => near(lib.pwBeatOf(sc8, f), f)), 'time: for a scale the position and the beat are the same number');
ok(near(lib.pwPosOf(t.tl, -2), -2) && near(lib.pwPosOf(t.tl, 0.5), 0.5) && near(lib.pwPosOf(t.tl, 4), 3.5) && near(lib.pwPosOf(t.tl, 4.5), 3.75) && near(lib.pwPosOf(t.tl, 100), 7 + (100 - 12)), 'time: the position moves between two notes in proportion to the beats between them (beat 4 is half way from the 4th note, on beat 3, to the 5th, on beat 5)');
ok([0.2, 1.7, 3.25, 4.9, 6].every(f => near(lib.pwPosOf(t.tl, lib.pwBeatOf(t.tl, f)), f, 1e-9)), 'time: position -> beat -> position gives the same place');

// ---- backing
const back = lib.backingEvents(px.parts, 0, { bpm: 100, shift: 0, startQ: t.startQ, endQ: t.endQ });
ok(back.length === px.parts.slice(1).reduce((s, p) => s + p.notes.length, 0) && back[0].startMs === 0 && back.every((e, i) => i === 0 || e.startMs >= back[i - 1].startMs), 'backing: every note of the other parts, in time order');
ok(lib.backingEvents(px.parts, 0, { bpm: 100, startQ: 4, endQ: 8 }).every(e => e.startMs >= 0 && e.startMs < 4 * 600) && lib.backingEvents(px.parts, 0, { bpm: 100, startQ: 4, endQ: 8 }).length === 2, 'backing: only the bars being practised, starting at 0');
ok(lib.backingEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16, only: [1] }).length === 1, 'backing: the player can pick which parts');

// ---- Hear piece plays both staves of a grand staff (treble and bass), and the chips pick what is heard
{
  const n = (step, oct, dur, staff, extra = '') => `<note>${extra}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration><staff>${staff}</staff></note>`;
  const gx = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><staves>2</staves></attributes>${n('E', 5, 2, 1)}${n('D', 5, 2, 1)}<backup><duration>4</duration></backup>${n('C', 3, 4, 2)}</measure></part></score-partwise>`;
  const g = lib.parseMusicXml(gx), notes = g.parts[0].notes;
  ok(notes.length === 3 && notes.filter(x => x.staff === 1).length === 2 && notes.filter(x => x.staff === 2).length === 1, 'staff: every parsed note keeps its staff (1 treble, 2 bass)');
  const o = { bpm: 120, startQ: 0, endQ: 4 };
  ok(lib.backingEvents(g.parts, 0, o).length === 0, 'hear: the old accompaniment path never played the other staff of the practised part');
  const all = lib.hearEvents(g.parts, 0, { ...o, mainLine: 'top' });
  ok(all.length === 1 && all[0].midi === 48 && all[0].startMs === 0 && all[0].durationMs > 1500, 'hear: with the line played by the instrument, the bass staff is the extra sound');
  ok(lib.hearEvents(g.parts, 0, o).length === 3, 'hear: with the line muted, every chosen note is an event');
  ok(lib.hearEvents(g.parts, 0, { ...o, sel: (i, s) => s === 2 }).map(e => e.midi).join() === '48', 'hear: Bass chip only');
  ok(lib.hearEvents(g.parts, 0, { ...o, sel: (i, s) => s === 1 }).map(e => e.midi).join() === '76,74', 'hear: Treble chip only');
  ok(lib.hearEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16, mainLine: 'top' }).length === lib.backingEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16 }).length, 'hear: with no choice made, the other parts are heard as before');
  ok(lib.hearEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16, mainLine: 'top', sel: i => i === 1 }).length === 1, 'hear: a part chip picks one part');
  { const ev = lib.hearEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16, sel: () => true, instOf: i => 'bank' + i }), part = i => ev.filter(e => e.inst === 'bank' + i).length;
    ok(ev.length && ev.every(e => /^bank\d$/.test(e.inst)) && px.parts.every((p, i) => part(i) > 0), 'hear: every note says which instrument sounds it, one per part (violin parts keep the violin sound)');
    ok(lib.hearEvents(px.parts, 0, { bpm: 100, startQ: 0, endQ: 16 }).every(e => e.inst === undefined), 'hear: without instOf the sound is left to the caller (piano)'); }
}

// ---- identity
ok(lib.ppSourceId('Etude', 'Violin', 1, 4) === lib.ppSourceId('Etude', 'Violin', 1, 4) && lib.ppSourceId('Etude', 'Violin', 1, 4) !== lib.ppSourceId('Etude', 'Violin', 1, 8) && /^pc[0-9a-z]+$/.test(lib.ppSourceId('a', 'b', 1, 2)), 'id: stable per piece, part and bars');

// ---- one part of a score, for the engraved view
const xml = score(), one = lib.ppPartXml(xml, 'P3'), onep = lib.parseMusicXml(one);
ok(lib.parseMusicXml(lib.ppPartXml(xml, ['P1', 'P3'])).parts.length === 2, 'engraved: several ticked parts can be kept together (a full score)');
ok(onep.parts.length === 1 && onep.parts[0].id === 'P3' && onep.parts[0].notes.length === px.parts[2].notes.length && (one.match(/<score-part /g) || []).length === 1 && !/<part id="P1"/.test(one), 'engraved: a score cut down to one part keeps the notes of that part and its part-list entry');
ok(lib.ppPartXml("<score-partwise><part-list><part-group type='start' number='1'/><score-part id='A'><part-name>x</part-name></score-part><score-part id='B'></score-part><part-group type='stop' number='1'/></part-list><part id='A'><measure number='1'/></part><part id='B'><measure number='1'/></part></score-partwise>", 'B') === "<score-partwise><part-list><score-part id='B'></score-part></part-list><part id='B'><measure number='1'/></part></score-partwise>", 'engraved: single-quoted ids work and part groups are dropped');

// ---- built-in pieces shipped with the app
(async () => {
  const fs = require('fs'), path = require('path'), zlib = require('zlib'), dir = path.join(__dirname, '..', 'data', 'builtin'), list = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  ok(list.length >= 1 && list.every(b => b.id.startsWith('builtin:') && b.title && ['violin', 'guitar', 'piano', 'ukulele'].includes(b.instrument) && fs.existsSync(path.join(dir, b.file))) && new Set(list.map(b => b.id)).size === list.length, 'built-in: every listed piece has a file, a title, an instrument and a unique id');
  for (const b of list) {
    const bytes = fs.readFileSync(path.join(dir, b.file)), text = /\.mxl$/i.test(b.file) ? await lib.mxlToXml(bytes, d => zlib.inflateRawSync(Buffer.from(d))) : bytes.toString('utf8'), x = lib.parseMusicXml(text), sm = lib.summariseParts(x);
    ok(x.parts.length >= 1 && x.parts[0].bars.length > 0 && sm.some(p => p.exact), `built-in: ${b.title} parses (${x.parts[0].notes.length} notes) and its instrument is recognised`);
  }
  console.log(fail ? `\n${fail} FAILED` : '\nall piece practice checks pass'); process.exit(fail ? 1 : 0);
})();

// ---- restart recovery (the player goes back and starts a bar again)
{
  const seq = [60, 62, 64, 65, 67, 69, 71, 72];
  ok(lib.ppFindRestart(seq, [64, 65], 6) === 2, 'restart: two notes that repeat an earlier stretch are found');
  ok(lib.ppFindRestart(seq, [64], 6) === -1, 'restart: one note is never a restart');
  ok(lib.ppFindRestart(seq, [61, 63], 6) === -1, 'restart: notes that are not in the piece are just wrong');
  ok(lib.ppFindRestart(seq, [67, 69], 4) === -1, 'restart: notes AHEAD of the place are not a restart');
  ok(lib.ppFindRestart([60, 62, 60, 62, 64], [60, 62], 4) === 2, 'restart: the nearest earlier match wins');
  { const s7 = Array.from({ length: 100 }, (_, i) => 40 + (i % 7)); ok(lib.ppFindRestart(s7, [40, 41], 90, 3) === -1 && lib.ppFindRestart(s7, [40, 41], 90, 10) === 84, 'restart: lookback is limited'); }
}

// ---- a habit is not a drift
{
  const mk = (name, e) => ({ name, e });
  const run = [mk('A4', 5), mk('B4', 0), mk('A4', 90), mk('C5', -3), mk('A4', 100), mk('B4', 4), mk('A4', 95), mk('C5', 2)];
  const h = lib.ppHabits(run);
  ok(h.length === 1 && h[0].name === 'A4' && h[0].dir === 'late' && h[0].n === 4, 'habit: a note that is late each time is named (A4, late)');
  ok(lib.ppHabits(run.map(s => ({ name: s.name, e: s.e + 200 }))).length === 1, 'habit: a steady lag of the whole run is not a habit of one note');
  ok(lib.ppHabits([mk('A4', 90), mk('A4', 100)]).length === 0, 'habit: two plays are not enough');
  ok(lib.ppHabits([mk('A4', null), mk('A4', null), mk('A4', null)]).length === 0, 'habit: notes with no timing are ignored');
  ok(lib.ppHabits([mk('A4', -90), mk('B4', 0), mk('A4', -100), mk('B4', 0), mk('A4', -95), mk('B4', 3)])[0].dir === 'early', 'habit: early is named too');
}
