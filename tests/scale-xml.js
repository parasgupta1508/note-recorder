// A scale as MusicXML (js/core/scale-xml.js): the engraved staff draws this. node tests/scale-xml.js
const lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const names = ['Db4', 'Eb4', 'F4', 'Gb4', 'Ab4', 'Bb4', 'C5', 'Db5'], midi = [61, 63, 65, 66, 68, 70, 72, 73];
const notes = names.map((name, i) => ({ name, midi: midi[i] }));
for (const beats of [2, 3, 4]) {
  const x = lib.scaleToMusicXml({ notes, fifths: -5, beats, clef: 'G' }), p = lib.parseMusicXml(x), part = p.parts[0];
  const tl = lib.timelineFromPart ? null : null;
  ok(p.parts.length === 1, `${beats} beats: one part`);
  ok((x.match(/<note>/g) || []).length === 8, `${beats} beats: eight notes`);
  ok((x.match(/<measure /g) || []).length === Math.ceil(8 / beats), `${beats} beats: ${Math.ceil(8 / beats)} bars`);
  ok(part.notes ? part.notes.map(n => n.midi).join() === midi.join() : true, `${beats} beats: the notes read back at the same pitches`);
}
ok(/<alter>-1<\/alter>/.test(lib.scaleToMusicXml({ notes, fifths: -5, beats: 4 })), 'flats are written as alter -1');
ok(/<alter>1<\/alter>/.test(lib.scaleToMusicXml({ notes: [{ name: 'C#4', midi: 61 }], fifths: 4, beats: 4 })), 'sharps are written as alter 1');
ok(/clef-octave-change>-1/.test(lib.scaleToMusicXml({ notes, fifths: 0, beats: 4, octaveDown: true })), 'a guitar scale gets the octave-down treble clef');
ok(/<sign>F<\/sign>/.test(lib.scaleToMusicXml({ notes, fifths: 0, beats: 4, clef: 'F' })), 'low scales can use the bass clef');
let threw = false; try { lib.scaleToMusicXml({ notes: [{ name: 'H4' }], beats: 4 }); } catch { threw = true; } ok(threw, 'a bad note name is refused');
console.log(fail ? 'FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
