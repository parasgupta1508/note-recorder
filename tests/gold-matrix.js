// The evaluation matrix: every pitch detector against every condition, on the teacher-demo gold clips (git-ignored audio; made by tools/gold/inbox-to-gold.js).
//   node tests/gold-matrix.js [--conds=clean,lowcut,...] [--engines=yin,pyin,mpm] [--quick]      (about 1 minute per cell; --quick = clean + lowcut with yin only)
// Each cell runs tests/gold-drill.js (the real Scale-drill listening chain) and tests the same audio frame by frame the way the TUNER reads it.
//   Scale drill:  found % of the written notes, WRONG notes heard per 100 written notes (each costs the player marks), clips with nothing wrong, found % in the low (up to D4),
//                 middle and high (A5 and up) register.
//   Tuner:        share of in-note frames read right (within 50 cents, right octave), octave errors, other wrong, frames with no reading.
// Conditions: clean | lowcut (laptop or phone microphone, low notes lose their fundamental) | noise20 / noise10 (room noise 20 / 10 dB under the playing) | quiet (-30 dB) | reverb (a bare room).
// Not covered yet (the table says so): Piece practice (waits for the owner's pieces), real phone recordings of the owner, other players with a teacher mark.
// Not a ratchet: prints, and saves tests/audio/gold/_logs/matrix.json. Use it BEFORE changing the detector, and again after.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const args = process.argv.slice(2), arg = (k, d) => (args.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3) || d, quick = args.includes('--quick');
const conds = (quick ? 'clean,lowcut' : arg('conds', 'clean,lowcut,noise20,noise10,quiet,reverb')).split(','), engines = (quick ? 'yin' : arg('engines', 'yin,pyin,mpm')).split(',');
const rows = [], pc = (a, b) => b ? (100 * a / b).toFixed(1) : '-';
for (const cond of conds) for (const engine of engines) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'gold-drill.js'), '--summary', '--engine=' + engine, '--cond=' + cond], { encoding: 'utf8', maxBuffer: 1 << 26 }), m = (r.stdout || '').match(/SUMMARY (.*)/);
  if (!m) { console.log(cond, engine, 'FAILED', (r.stderr || '').slice(0, 200)); continue; }
  const S = JSON.parse(m[1]); rows.push(S);
  console.log(cond.padEnd(8), engine.padEnd(5), 'found', pc(S.found, S.notes).padStart(5) + '%', 'wrong/100', (100 * S.wrong / S.notes).toFixed(1).padStart(5), 'clean clips', (S.clean + '/' + S.clips).padStart(5),
    '| found low/mid/high', ['low', 'mid', 'high'].map(k => pc(S.reg[k][1], S.reg[k][0]).padStart(5)).join(' '),
    '| TUNER right', pc(S.tuner.ok, S.tuner.frames).padStart(5) + '%', 'octave', pc(S.tuner.oct, S.tuner.frames).padStart(4) + '%', 'other', pc(S.tuner.other, S.tuner.frames).padStart(4) + '%', 'none', pc(S.tuner.none, S.tuner.frames).padStart(5) + '%',
    '| right low/mid/high', ['low', 'mid', 'high'].map(k => pc(S.tuner.byReg[k][1], S.tuner.byReg[k][0]).padStart(5)).join(' '));
}
fs.mkdirSync(path.join(__dirname, 'audio', 'gold', '_logs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'audio', 'gold', '_logs', 'matrix.json'), JSON.stringify(rows, null, 1));
console.log('Not measured yet: Piece practice (needs the owner\'s pieces), real phone recordings, teacher-marked clips.');
