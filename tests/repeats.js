// Repeat signs and numbered endings are unfolded into the order they are played (opt-in: parseMusicXml(text, { expandRepeats: true })).
// node tests/repeats.js
const lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const note = s => `<note><pitch><step>${s}</step><octave>4</octave></pitch><duration>4</duration></note>`;
const meas = (n, step, extra = '') => `<measure number="${n}">${n === 1 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : ''}${extra.split('|')[0] || ''}${note(step)}${extra.split('|')[1] || ''}</measure>`;
const xml = body => `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">${body}</part></score-partwise>`;
const names = x => x.parts[0].notes.map(n => 'CDEFGAB'[({ 60: 0, 62: 1, 64: 2, 65: 3, 67: 4, 69: 5, 71: 6 })[n.midi]]).join('');
const FWD = '<barline location="left"><repeat direction="forward"/></barline>', BWD = '<barline location="right"><repeat direction="backward"/></barline>';
const E1S = '<barline location="left"><ending number="1" type="start"/></barline>', E1E = '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>', E2 = '<barline location="left"><ending number="2" type="start"/></barline>', E2E = '<barline location="right"><ending number="2" type="stop"/></barline>';

// A |: B C :| D  -> A B C B C D
let s = xml(meas(1, 'C') + meas(2, 'D', FWD + '|') + meas(3, 'E', '|' + BWD) + meas(4, 'F'));
ok(names(lib.parseMusicXml(s)) === 'CDEF', 'default: repeats are not expanded (old behaviour)');
let x = lib.parseMusicXml(s, { expandRepeats: true });
ok(names(x) === 'CDEDEF', 'plain repeat: C D E D E F');
ok(x.parts[0].bars.join() === '0,4,8,12,16,20' && x.parts[0].notes.map(n => n.bar).join() === '1,2,3,4,5,6', 'plain repeat: bars and bar numbers follow the played order');
ok(Math.abs(x.parts[0].notes[3].start - 3 * 2) < 1e-9, 'plain repeat: the repeated note starts at the right second (120 bpm)');

// |: A B 1.C :| 2.D  E  -> A B C A B D E
s = xml(meas(1, 'C', FWD + '|') + meas(2, 'D') + meas(3, 'E', E1S + '|' + E1E) + meas(4, 'F', E2 + '|' + E2E) + meas(5, 'G'));
x = lib.parseMusicXml(s, { expandRepeats: true });
ok(names(x) === 'CDECDFG', 'first and second ending: C D E C D F G');

ok(x.hasRepeats && x.expanded && lib.parseMusicXml(s, {}).hasRepeats && !lib.parseMusicXml(s, {}).expanded, 'hasRepeats is reported even when not expanded');
// a score with no repeats is untouched
s = xml(meas(1, 'C') + meas(2, 'D'));
ok(names(lib.parseMusicXml(s, { expandRepeats: true })) === 'CD', 'no repeats: unchanged');
process.exit(fail ? 1 : 0);
