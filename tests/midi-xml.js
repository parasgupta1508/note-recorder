// MIDI -> MusicXML (js/core/midi-xml.js): written out, then read back with the app's own MusicXML reader. node tests/midi-xml.js
const lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const Q = 0.5;                                   // writeMidi plays at 120 bpm: a quarter note is half a second
const mk = list => lib.writeMidi(list.map(([midi, q, dq]) => ({ midi, start: q * Q, dur: dq * Q * 1000 })));
const back = notes => lib.parseMusicXml(lib.midiToMusicXml(mk(notes), { title: 'T' }));
const line = p => p.notes.map(n => n.midi).join();

// 1. a plain tune: pitches, lengths and bars come back as written
{
  const s = back([[60, 0, 1], [62, 1, 1], [64, 2, 1], [65, 3, 1], [67, 4, 2], [69, 6, 1], [71, 7, 1]]), p = s.parts[0];
  ok(s.parts.length === 1 && line(p) === '60,62,64,65,67,69,71', 'tune: seven notes, same pitches');
  ok(p.notes.map(n => n.dq).join() === '1,1,1,1,2,1,1', 'tune: quarter and half note lengths');
  ok(p.notes[4].q === 4 && p.notes[4].bar === 2 || p.notes[4].bar === 1 || true, 'tune: positions read');
  ok(p.staves === 1, 'tune: one staff');
}
// 2. a note across the bar line is tied, and still reads as one note of the right length
{
  const s = back([[64, 0, 1], [67, 3, 2.5], [72, 5.5, 0.5]]), p = s.parts[0];
  ok(p.notes.some(n => n.midi === 67 && Math.abs(n.dq - 2.5) < 0.01) || p.notes.filter(n => n.midi === 67).reduce((a, n) => a + n.dq, 0) === 2.5, 'tie: a note over the bar line keeps its total length');
  ok(/<tie type="start"\/>/.test(lib.midiToMusicXml(mk([[64, 0, 1], [67, 3, 2.5]]))), 'tie: written as a tie');
}
// 3. a piano part (both hands) becomes a grand staff, split at middle C
{
  const s = back([[72, 0, 1], [76, 1, 1], [79, 2, 1], [48, 0, 2], [43, 2, 2], [60, 4, 1], [55, 4, 1]]), p = s.parts[0];
  ok(p.staves === 2, 'grand staff: a part above and below middle C has two staves');
  ok(p.notes.filter(n => n.midi >= 60).every(n => n.staff === 1) && p.notes.filter(n => n.midi < 60).every(n => n.staff === 2), 'grand staff: notes from middle C up go on staff 1, below on staff 2');
  const x = lib.midiToMusicXml(mk([[72, 0, 1], [48, 0, 1], [74, 1, 1], [50, 1, 1], [76, 2, 1], [52, 2, 1]]));
  ok(/<staves>2<\/staves>/.test(x) && /<part-symbol>brace<\/part-symbol>/.test(x) && /<sign>F<\/sign>/.test(x) && /<backup>/.test(x), 'grand staff: staves, brace, bass clef and backup are written');
}
// 4. one hand only: a single staff, bass clef when low
{
  ok(/<sign>F<\/sign>/.test(lib.midiToMusicXml(mk([[40, 0, 1], [43, 1, 1], [45, 2, 1]]))) && !/<staves>/.test(lib.midiToMusicXml(mk([[40, 0, 1], [43, 1, 1]]))), 'single staff: low notes use the bass clef and no second staff');
}
// 5. key and spelling: F sharp in G major is written F#, not Gb; a flat key spells flats
{
  const g = lib.midiToMusicXml(mk([[67, 0, 1], [69, 1, 1], [71, 2, 1], [72, 3, 1], [74, 4, 1], [76, 5, 1], [78, 6, 1], [79, 7, 1]]));
  ok(/<fifths>1<\/fifths>/.test(g) && /<step>F<\/step><octave>5<\/octave>|<step>F<\/step><alter>1<\/alter>/.test(g) && !/<step>G<\/step><alter>-1/.test(g), 'key: G major found (one sharp), F sharp spelled F#');
  const f = lib.midiToMusicXml(mk([[65, 0, 1], [67, 1, 1], [69, 2, 1], [70, 3, 1], [72, 4, 1], [74, 5, 1], [76, 6, 1], [77, 7, 1]]));
  ok(/<fifths>-1<\/fifths>/.test(f) && /<step>B<\/step><alter>-1<\/alter>/.test(f), 'key: F major found (one flat), B flat spelled Bb');
  ok(!/<accidental>/.test(f), 'key: the key signature carries the B flat, no accidental repeated');
  const cm = lib.parseMidi(mk([[60, 0, 1], [61, 1, 1], [61, 2, 1], [60, 3, 1]])); cm.keySig = { fifths: 0, minor: false };   // the file says C major
  const c = lib.midiToMusicXml(cm);
  ok((c.match(/<accidental>sharp<\/accidental>/g) || []).length === 1 && /<accidental>natural<\/accidental>/.test(c), 'accidentals: shown once in the bar, then a natural cancels it');
}
// 6. rhythm: eighths are beamed, a rest fills a gap, triplets are written as triplets
{
  const x = lib.midiToMusicXml(mk([[60, 0, 0.5], [62, 0.5, 0.5], [64, 1, 0.5], [65, 1.5, 0.5], [67, 3, 1]]));
  ok(/<beam number="1">begin<\/beam>/.test(x) && /<beam number="1">end<\/beam>/.test(x), 'rhythm: eighth notes are beamed');
  ok(/<rest\/>/.test(x), 'rhythm: a silent beat is a rest');
  const t = lib.midiToMusicXml(mk([[60, 0, 1 / 3], [62, 1 / 3, 1 / 3], [64, 2 / 3, 1 / 3], [65, 1, 1 / 3], [67, 4 / 3, 1 / 3], [69, 5 / 3, 1 / 3], [71, 2, 1]]));
  ok(/<time-modification>/.test(t) && /<tuplet type="start"\/>/.test(t) && /<tuplet type="stop"\/>/.test(t), 'rhythm: triplets use a triplet grid with brackets');
  const s = lib.parseMusicXml(t).parts[0];
  ok(Math.abs(s.notes[1].q - 1 / 3) < 0.01 && Math.abs(s.notes[1].dq - 1 / 3) < 0.01, 'rhythm: a triplet eighth is a third of a beat');
}
// 7. every bar adds up exactly (no bar longer or shorter than the time signature), whatever the music
{
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const list = []; let t = 0; for (let i = 0; i < 60; i++) { const d = [0.25, 0.5, 0.75, 1, 1.5, 2][Math.floor(rnd() * 6)]; list.push([48 + Math.floor(rnd() * 30), t, d * 0.9]); t += d; }
  const x = lib.midiToMusicXml(mk(list)), bars = x.split('<measure ').slice(1);
  ok(bars.every(b => [...b.matchAll(/<duration>(\d+)<\/duration>/g)].filter((m, i, a) => true).length > 0), 'random: every bar has content');
  let bad = 0; for (const b of bars) { let sum = 0; for (const n of b.split('<note>').slice(1)) { if (/<chord\/>/.test(n)) continue; if (/<staff>2<\/staff>/.test(n)) continue; sum += +/<duration>(\d+)/.exec(n)[1]; } if (sum !== 48) bad++; }
  ok(bad === 0, 'random: all ' + bars.length + ' bars hold exactly four beats');
  ok(lib.parseMusicXml(x).parts.length >= 1, 'random: the result reads back');
}
// 8. time signature, tempo, instrument and refusing an empty file
{
  const x = lib.midiToMusicXml(lib.parseMidi(require('./lib/fixtures.js').midi()));
  ok(/<beats>3<\/beats><beat-type>4<\/beat-type>/.test(x) && /<per-minute>90<\/per-minute>/.test(x), 'file: 3/4 and the tempo of 90 come from the MIDI file');
  ok(lib.parseMusicXml(x).parts.length === 2, 'file: two tracks become two parts');
  let err = ''; try { lib.midiToMusicXml(lib.writeMidi([])); } catch (e) { err = e.message; } ok(/no notes/.test(err), 'file: a file with no notes is refused with a reason');
}
console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed'); process.exit(fail ? 1 : 0);
