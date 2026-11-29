// Naming clean-up for pieces added to the library / Google Drive (tidyTitle, keyName, pieceTags, pieceWarnings in js/core/piece.js).
const L = require('./lib/load.js'); let bad = 0;
const eq = (got, want, what) => { const ok = got === want; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)); };
const T = [
  ['01 - canon_in_d.mid', 'Canon in D'], ['canon-in-d-violin.musicxml', 'Canon in D'], ['Canon in D (1).mxl', 'Canon in D'],
  ['02. Minuet in G - Sheet Music.mid', 'Minuet in G'], ['Ode to Joy [MuseScore].xml', 'Ode to Joy'], ['Fur Elise - violin', 'Fur Elise'],
  ['SONG_NAME_FINAL_copy.mid', 'Song Name'], ['Bach Prelude BWV 846 (www.freescores.com).mid', 'Bach Prelude BWV 846'],
  ['Sonata (Op. 12) - Piano', 'Sonata (Op. 12)'], ['IMSLP12345 - Gigue.mxl', 'Gigue'], ['  __ ', 'Untitled'], ['Symphony No. 5 in C minor', 'Symphony No. 5 in C Minor'],
];
for (const [a, b] of T) eq(L.tidyTitle(a), b, 'tidyTitle ' + JSON.stringify(a));
eq(L.keyName({ fifths: 2, minor: false }), 'D major', 'keyName D major'); eq(L.keyName({ fifths: -3, minor: true }), 'C minor', 'keyName C minor'); eq(L.keyName(null), '', 'keyName none');
const p = { source: 'musicxml', instrument: 'violin', title: 'Canon In D', bpm: 72.4, timeSig: [4, 4], key: { fifths: 2, minor: false }, part: 0, parts: [{ notes: [{ midi: 62, start: 0, dur: 500 }, { midi: 74, start: 0.5, dur: 500 }] }] };
const g = L.pieceTags(p, { original: 'x.mxl' });
eq(g.kind + g.time + g.bpm + g.key + g.lo + g.hi + g.notes, 'score4/472D major62742', 'pieceTags');
for (const [k, v] of Object.entries(g)) if (Buffer.byteLength(k + v) > 124) { bad++; console.log('FAIL tag too long ' + k); }
eq(L.pieceWarnings(Object.assign({}, p, { bpm: 900 })).length, 1, 'pieceWarnings flags a silly tempo'); eq(L.pieceWarnings(p).length, 0, 'pieceWarnings quiet for a good piece');
process.exit(bad ? 1 : 0);
