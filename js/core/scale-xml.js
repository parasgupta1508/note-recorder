// A scale written out as MusicXML, so the engraved staff (Verovio, js/app/piece-engrave.js) can draw it like printed music, the same way it draws a piece.
// Pure logic, no DOM. One note per beat; a bar holds `beats` notes (2/2 uses half notes, 3/4 and 4/4 quarter notes).
//   scaleToMusicXml({ notes: [{ name: 'Db4', midi: 61 }, ...], fifths: -5, beats: 4, clef: 'G' | 'F', octaveDown: false, title })
// name is the spelled note ('C#4', 'Db4'); fifths is the key signature (negative = flats); octaveDown draws the treble clef an octave lower (guitar is written an octave above where it sounds).
function scaleToMusicXml(o) {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), beats = o.beats === 2 || o.beats === 3 ? o.beats : 4;
  const half = beats === 2, per = beats, type = half ? 'half' : 'quarter', dur = half ? 2 : 1;
  const note = n => {
    const m = /^([A-G])([#b]?)(-?\d+)$/.exec(n.name); if (!m) throw new Error('bad note name ' + n.name);
    return `<note><pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch><duration>${dur}</duration><type>${type}</type></note>`;
  };
  const clef = o.clef === 'F' ? '<clef><sign>F</sign><line>4</line></clef>' : `<clef><sign>G</sign><line>2</line>${o.octaveDown ? '<clef-octave-change>-1</clef-octave-change>' : ''}</clef>`;
  let bars = '';
  for (let i = 0, b = 1; i < o.notes.length; i += per, b++) {
    const head = b === 1 ? `<attributes><divisions>1</divisions><key><fifths>${o.fifths | 0}</fifths></key><time><beats>${beats}</beats><beat-type>${half ? 2 : 4}</beat-type></time>${clef}</attributes>` : '';
    bars += `<measure number="${b}">${head}${o.notes.slice(i, i + per).map(note).join('')}</measure>`;
  }
  return '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name print-object="no">' + esc(o.title || 'Scale') + '</part-name></score-part></part-list><part id="P1">' + bars + '</part></score-partwise>';
}
