// A MIDI file written out as MusicXML, so it goes through the same path as a score: Piece practice, the engraved staff (Verovio) and the grand staff.
// Pure logic, no DOM. Needs parseMidi (midi.js, loaded before this file).
//   midiToMusicXml(bytes | parsedMidi, { title })  ->  MusicXML text (score-partwise 3.1)
// One part per MIDI track and channel (drums are skipped by parseMidi). A part that reaches both above and below middle C becomes a grand staff
// (two staves, split at middle C, brace); every other part is one staff, treble or bass clef by its pitch. The key comes from the file, or is
// worked out from the notes. Rhythm is put on a sixteenth-note grid (or an eighth-note-triplet grid when the file is clearly in triplets), long
// notes are split at bar lines and tied, and runs of eighths and shorter are beamed.
// What it cannot do: a MIDI file holds no voices, so notes that overlap inside one staff are cut where the next one starts (a note held under
// a moving line is shortened), and a change of tempo or time signature after the start is not written.

const MX_GM = n => n <= 7 ? 'Piano' : n <= 15 ? 'Percussion' : n <= 23 ? 'Organ' : n <= 31 ? 'Guitar' : n <= 39 ? 'Bass' : n === 40 ? 'Violin' : n === 41 ? 'Viola' : n === 42 ? 'Cello' : n === 43 ? 'Double bass' : n <= 47 ? 'Strings' : n <= 55 ? 'Strings' : n <= 63 ? 'Brass' : n <= 71 ? 'Reed' : n <= 79 ? 'Flute' : 'Synth';
const MX_NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// duration values in divisions (12 to the quarter note): [length, type, dots, tuplet?]
const MX_VALUES = [[48, 'whole', 0], [36, 'half', 1], [24, 'half', 0], [18, 'quarter', 1], [12, 'quarter', 0], [9, 'eighth', 1], [6, 'eighth', 0], [3, '16th', 0], [16, 'half', 0, 1], [8, 'quarter', 0, 1], [4, 'eighth', 0, 1]];
const MX_SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

// the letters' own alteration in a key: +1 sharp, -1 flat
function mxKeyAlter(fifths) {
  const a = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  for (let i = 0; i < Math.abs(fifths); i++) a[fifths > 0 ? MX_SHARPS[i] : MX_SHARPS[6 - i]] += fifths > 0 ? 1 : -1;
  return a;
}
// the major key (-7..7 sharps) whose scale holds most of the sounding notes, when the file does not say
function mxGuessKey(notes) {
  let best = 0, bestScore = -1;
  for (const f of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7]) {
    const al = mxKeyAlter(f), inKey = new Set(Object.keys(al).map(l => (MX_NAT[l] + al[l] + 120) % 12));
    let s = 0; for (const n of notes) if (inKey.has(n.midi % 12)) s += Math.max(0.1, Math.min(4, n.dq || 1));
    if (s > bestScore + 1e-9) { bestScore = s; best = f; }
  }
  return best;
}
// midi number -> { step, alter, octave } spelled for the key
function mxSpell(midi, fifths, keyAlt) {
  const pc = ((midi % 12) + 12) % 12;
  let step = null, alter = 0;
  for (const l of Object.keys(MX_NAT)) if (((MX_NAT[l] + keyAlt[l]) % 12 + 12) % 12 === pc) { step = l; alter = keyAlt[l]; break; }
  if (!step) {
    const t = fifths >= 0 ? [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]]
      : [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
    [step, alter] = t[pc];
  }
  return { step, alter, octave: Math.round((midi - MX_NAT[step] - alter) / 12) - 1 };
}

// one staff's notes -> [{ on, end, pitches: [midi...] }] with no overlap, in units of 1/12 quarter note
function mxEvents(notes, g) {
  const q = x => Math.round(x * 12 / g) * g, byOn = new Map();
  for (const n of notes) {
    const on = q(n.q), end = Math.max(on + g, q(n.q + n.dq));
    if (!byOn.has(on)) byOn.set(on, []);
    byOn.get(on).push({ midi: n.midi, end });
  }
  const ons = [...byOn.keys()].sort((a, b) => a - b), out = [];
  ons.forEach((on, i) => {
    const grp = byOn.get(on), next = i + 1 < ons.length ? ons[i + 1] : Infinity;
    let end = Math.max(...grp.map(x => x.end));
    if (end > next) end = next;                                       // a note held past the next onset is cut there
    else if (next !== Infinity && next - end <= 0.25 * (end - on)) end = next;   // a tiny gap is just the player lifting: write it legato
    out.push({ on, end, pitches: [...new Set(grp.map(x => x.midi))].sort((a, b) => a - b) });
  });
  return out;
}
// a length that starts `off` units into a bar -> the written values, largest first, each starting where it can be read
function mxSplit(off, len, vals) {
  const out = [];
  while (len > 0) {
    let v = vals.find(x => x[0] <= len && off % (x[2] ? x[0] * 2 / 3 : x[0]) === 0) || vals[vals.length - 1];
    out.push(v); off += v[0]; len -= v[0];
  }
  return out;
}
// events -> measures: [[items]] where an item is { off, v, pitches | null, tieIn, tieOut }
function mxMeasures(events, measure, vals, total) {
  const nM = Math.max(1, Math.ceil(total / measure)), ms = Array.from({ length: nM }, () => []);
  const put = (start, len, pitches) => {
    let s = start, left = len; const first = [];
    while (left > 0) {
      const m = Math.floor(s / measure), take = Math.min(left, (m + 1) * measure - s);
      let off = s - m * measure;
      for (const v of mxSplit(off, take, vals)) { const it = { off, v, pitches, tieIn: false, tieOut: false }; ms[m].push(it); first.push(it); off += v[0]; }
      s += take; left -= take;
    }
    if (pitches) first.forEach((it, i) => { it.tieIn = i > 0; it.tieOut = i < first.length - 1; });
  };
  let cur = 0;
  for (const e of events) { if (e.on > cur) put(cur, e.on - cur, null); put(e.on, e.end - e.on, e.pitches); cur = e.end; }
  if (cur < nM * measure) put(cur, nM * measure - cur, null);
  return ms;
}

function midiToMusicXml(input, opts = {}) {
  const mid = input && input.notes ? input : parseMidi(input), esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const all = mid.notes.filter(n => n.midi >= 0 && n.midi <= 127 && n.dq > 0 && isFinite(n.q));
  if (!all.length) throw new Error('This MIDI file has no notes.');
  const ts = mid.timeSig && mid.timeSig[0] > 0 && mid.timeSig[1] > 0 ? mid.timeSig : [4, 4], measure = Math.round(ts[0] * 48 / ts[1]);
  const fifths = mid.keySig ? (mid.keySig.minor ? mid.keySig.fifths + 3 : mid.keySig.fifths) : mxGuessKey(all), keyAlt = mxKeyAlter(Math.max(-7, Math.min(7, fifths)));
  // sixteenth grid, unless the onsets fit a triplet grid clearly better
  const err = g => all.reduce((s, n) => s + Math.abs(n.q * 12 - Math.round(n.q * 12 / g) * g), 0), g = err(4) < err(3) * 0.6 ? 4 : 3;
  const vals = MX_VALUES.filter(v => v[3] ? g === 4 : (g === 3 || v[0] % 4 === 0)).sort((a, b) => b[0] - a[0]);
  const groups = new Map();
  for (const n of all) { const k = n.trk + ':' + n.ch; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
  const keys = [...groups.keys()].sort((a, b) => { const [t1, c1] = a.split(':').map(Number), [t2, c2] = b.split(':').map(Number); return t1 - t2 || c1 - c2; });
  const total = Math.max(...all.map(n => Math.round((n.q + n.dq) * 12)));
  const beatLen = ts[1] >= 8 && ts[0] > 3 && ts[0] % 3 === 0 ? 18 : Math.round(48 / ts[1]);   // 6/8 is felt in two dotted quarters
  const partNames = [], parts = keys.map((k, pi) => {
    const ns = groups.get(k), [trk] = k.split(':').map(Number), prog = mid.progs && mid.progs[k], lo = Math.min(...ns.map(n => n.midi)), hi = Math.max(...ns.map(n => n.midi));
    const below = ns.filter(n => n.midi < 60).length, above = ns.length - below, grand = lo < 60 && hi >= 60 && Math.min(below, above) >= Math.max(2, ns.length * 0.08);
    const name = (mid.names && mid.names[trk]) || (prog !== undefined ? MX_GM(prog) : '') || 'Part ' + (pi + 1);
    partNames.push({ name, prog });
    const staves = grand ? [ns.filter(n => n.midi >= 60), ns.filter(n => n.midi < 60)] : [ns];
    const clefs = grand ? ['G', 'F'] : [ns.reduce((s, n) => s + n.midi, 0) / ns.length < 52 ? 'F' : 'G'];
    return { staves: staves.map(s => mxMeasures(mxEvents(s, g), measure, vals, total)), clefs };
  });
  const nM = Math.max(...parts.map(p => p.staves[0].length));
  const note = (it, st, nStaves, acc) => {   // the <note> elements of one item (a chord is several); element order follows the MusicXML schema
    const dur = `<duration>${it.v[0]}</duration>`, voice = `<voice>${nStaves > 1 ? st + 1 : 1}</voice>`, staff = nStaves > 1 ? `<staff>${st + 1}</staff>` : '';
    const ty = `<type>${it.v[1]}</type>${'<dot/>'.repeat(it.v[2])}`, tm = it.v[3] ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '';
    if (!it.pitches) return `<note><rest/>${dur}${voice}${ty}${tm}${staff}</note>`;
    return it.pitches.map((m, i) => {
      const sp = mxSpell(m, fifths, keyAlt), id = sp.step + sp.octave, cur = acc.has(id) ? acc.get(id) : keyAlt[sp.step];
      let ac = ''; if (!it.tieIn && sp.alter !== cur) ac = `<accidental>${{ '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' }[sp.alter]}</accidental>`;
      acc.set(id, sp.alter);
      const ties = (it.tieIn ? '<tie type="stop"/>' : '') + (it.tieOut ? '<tie type="start"/>' : ''), tn = (it.tieIn ? '<tied type="stop"/>' : '') + (it.tieOut ? '<tied type="start"/>' : '') + (i === 0 ? it.tup || '' : '');
      return `<note>${i ? '<chord/>' : ''}<pitch><step>${sp.step}</step>${sp.alter ? `<alter>${sp.alter}</alter>` : ''}<octave>${sp.octave}</octave></pitch>${dur}${ties}${voice}${ty}${ac}${tm}${staff}${it.beam || ''}${tn ? `<notations>${tn}</notations>` : ''}</note>`;
    }).join('');
  };
  // beams (eighths and shorter, one beat at a time) and tuplet brackets
  const decorate = items => {
    let run = [], trip = 0, tripTotal = 0;
    const flush = () => { if (run.length > 1) run.forEach((it, i) => { it.beam = `<beam number="1">${i === 0 ? 'begin' : i === run.length - 1 ? 'end' : 'continue'}</beam>`; }); run = []; };
    for (const it of items) {
      if (it.v[3]) { if (!trip) { it.tup = '<tuplet type="start"/>'; tripTotal = it.v[0] === 4 ? 12 : it.v[0] === 8 ? 24 : 48; } trip += it.v[0]; if (trip >= tripTotal) { it.tup = (it.tup || '') + '<tuplet type="stop"/>'; trip = 0; } }
      const beamable = !!it.pitches && (it.v[3] ? it.v[1] === 'eighth' : it.v[0] <= 6);
      if (!beamable || (run.length && Math.floor(run[0].off / beatLen) !== Math.floor(it.off / beatLen))) flush();
      if (beamable) run.push(it);
    }
    flush();
  };
  let pl = '', body = '';
  parts.forEach((p, pi) => {
    const id = 'P' + (pi + 1), nm = partNames[pi], nS = p.staves.length;
    pl += `<score-part id="${id}"><part-name>${esc(nm.name)}</part-name>${nm.prog !== undefined ? `<score-instrument id="${id}-I1"><instrument-name>${esc(nm.name)}</instrument-name></score-instrument><midi-instrument id="${id}-I1"><midi-channel>${pi + 1 > 16 ? 16 : pi + 1}</midi-channel><midi-program>${nm.prog + 1}</midi-program></midi-instrument>` : ''}</score-part>`;
    p.staves.forEach(ms => ms.forEach(decorate));
    body += `<part id="${id}">`;
    for (let m = 0; m < nM; m++) {
      let x = `<measure number="${m + 1}">`;
      if (m === 0) {
        x += `<attributes><divisions>12</divisions><key><fifths>${Math.max(-7, Math.min(7, fifths))}</fifths><mode>major</mode></key><time><beats>${ts[0]}</beats><beat-type>${ts[1]}</beat-type></time>${nS > 1 ? `<staves>${nS}</staves><part-symbol>brace</part-symbol>` : ''}`;
        x += p.clefs.map((c, i) => `<clef${nS > 1 ? ` number="${i + 1}"` : ''}><sign>${c}</sign><line>${c === 'F' ? 4 : 2}</line></clef>`).join('') + '</attributes>';
        if (pi === 0) x += `<direction placement="above"><direction-type><metronome print-object="no"><beat-unit>quarter</beat-unit><per-minute>${Math.round(mid.bpm || 120)}</per-minute></metronome></direction-type><sound tempo="${Math.round(mid.bpm || 120)}"/></direction>`;
      }
      p.staves.forEach((ms, st) => {
        if (st > 0) x += `<backup><duration>${measure}</duration></backup>`;
        const acc = new Map(); for (const it of ms[m] || []) x += note(it, st, nS, acc);
      });
      body += x + '</measure>';
    }
    body += '</part>';
  });
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>${esc(opts.title || 'MIDI file')}</work-title></work><part-list>${pl}</part-list>${body}</score-partwise>`;
}
