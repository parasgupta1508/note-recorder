// THE Piano roll: falling notes onto a piano keyboard, as SVG. One builder for every place the app shows a piano roll
// (Scale drills #scRoll, Piece practice #pzRoll, Free record's Falling view #fallBox), so a change here changes all of them.
// It holds no state of any screen: a screen hands in its notes, builds, mounts, and moves the notes with fallScroll().
//   vertical (default)   time runs top to bottom, the keyboard is at the bottom and the notes fall onto it
//   horizontal           the keyboard is at the left and the notes slide onto it from the right (low notes at the top, high at the bottom)
//   rec: true            for a live recording: the keyboard is at the start side (top / right) and the notes grow away from it
// The direction is one preference for the whole app (tuner-rolldir). Flipping it fires 'fall-orient'; each screen re-renders.
const FL_PPB = 84;                                   // pixels per beat in the drills
const FL_DIR_KEY = 'tuner-rolldir';
let FL_ORIENT = 'v'; try { if (localStorage.getItem(FL_DIR_KEY) === 'h') FL_ORIENT = 'h'; } catch {}
const fallOrient = () => FL_ORIENT;
function fallSetOrient(o) { FL_ORIENT = o === 'h' ? 'h' : 'v'; try { localStorage.setItem(FL_DIR_KEY, FL_ORIENT); } catch {} document.dispatchEvent(new Event('fall-orient')); }
const flBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const flPcName = m => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((m % 12) + 12) % 12];
const flClamp = (v, a, b) => Math.max(a, Math.min(b, v));

// o = { tl: [{midi, durationMs, vib?}], onsetMs(i), ppm (pixels per ms), grid: {stepMs, count}, W (pixels), H? (total height when the screen fixes it),
//       pre (id prefix), name(i), sharp(str), tag, orient, rec, hands (left/right hand colour by pitch), color?(i), cls?(i) }
function fallBuild(o) {
  const tl = o.tl, W = o.W, pre = o.pre, horiz = (o.orient || FL_ORIENT) === 'h', rec = !!o.rec, ppm = o.ppm;
  let lo = Math.min(...tl.map(n => n.midi)) - 1, hi = Math.max(...tl.map(n => n.midi)) + 1;
  // A = size across (the pitch axis), Kk = keyboard thickness, Lt = length of the falling area, along the time axis
  const A = horiz ? (o.H || flClamp(Math.round(W * 0.55), 240, Math.max(260, Math.min(460, Math.round((window.innerHeight || 800) * 0.55))))) : W;
  // the keyboard fills the width: keys about as wide as a real tutorial's (46 px, 30 px sideways), so the range grows round the notes, up to the 88 keys of a piano, and starts on a C and ends on a B
  const want = Math.min(52, Math.max(14, Math.ceil(A / (horiz ? 30 : 46))));
  const whites = () => { let n = 0; for (let m = lo; m <= hi; m++) if (!flBlack(m)) n++; return n; };
  for (let up = false; whites() < want && (lo > 21 || hi < 108); up = !up) { if (up && hi < 108) hi++; else if (lo > 21) lo--; else hi++; }
  while (lo % 12 !== 0 && lo > 21) lo--; while (hi % 12 !== 11 && hi < 108) hi++;
  while (flBlack(lo)) lo--; while (flBlack(hi)) hi++;
  const wIdx = {}; let nw = 0;
  for (let m = lo; m <= hi; m++) { wIdx[m] = nw; if (!flBlack(m)) nw++; }
  const kw = A / nw, bw = kw * 0.62;
  const Kk = horiz ? flClamp(Math.round(W * 0.14), 56, 100) : flClamp(Math.round(kw * 3.8), 72, 170);
  const Lt = horiz ? W - Kk : (o.H ? o.H - Kk : flClamp(Math.round(W * 0.85), 220, Math.max(240, Math.min(760, Math.round((window.innerHeight || 800) - Kk - 190)))));
  const H = horiz ? A : Lt + Kk;
  const kbStart = horiz ? (rec ? Lt : 0) : (rec ? 0 : Lt);           // where the keyboard begins along the time axis
  const hit = horiz ? (rec ? Lt : Kk) : (rec ? Kk : Lt), areaStart = horiz ? (rec ? 0 : Kk) : (rec ? Kk : 0);
  const hitAtStart = horiz ? rec : !rec;                              // is the hit line at the start edge of the keyboard?
  const lane0 = m => flBlack(m) ? wIdx[m] * kw - bw / 2 : wIdx[m] * kw, laneS = m => flBlack(m) ? bw : kw;   // across: start and size
  const abs = (b, bs, a0, al) => horiz ? { x: a0, y: b, w: al, h: bs } : { x: b, y: a0, w: bs, h: al };   // a rectangle in page coordinates
  const grp = (b, bs, d0, d1) => horiz ? { x: d0, y: b, w: d1 - d0, h: bs } : { x: b, y: -d1, w: bs, h: d1 - d0 };   // in the moving group (origin = hit line)
  const R = (r, c, extra) => `<rect${c ? ` class="${c}"` : ''}${extra || ''} x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}"`;
  const splitOk = o.hands && Math.min(...tl.map(n => n.midi)) < 60 && Math.max(...tl.map(n => n.midi)) >= 60;
  const gl = horiz ? 'x1="0" y1="0" x2="0" y2="1"' : 'x1="0" y1="0" x2="1" y2="0"';
  const bl = horiz ? (rec ? 'x1="0" y1="0" x2="1" y2="0"' : 'x1="1" y1="0" x2="0" y2="0"') : (rec ? 'x1="0" y1="1" x2="0" y2="0"' : 'x1="0" y1="0" x2="0" y2="1"');
  const clip = abs(0, A, areaStart, Lt);
  const ax = hitAtStart ? (horiz ? 'x1="0" y1="0" x2="1" y2="0"' : 'x1="0" y1="0" x2="0" y2="1"') : (horiz ? 'x1="1" y1="0" x2="0" y2="0"' : 'x1="0" y1="1" x2="0" y2="0"');   // along a key, from the hit side to the free end
  const defs = `<clipPath id="${pre}FlClip">${R(clip)}/></clipPath><clipPath id="${pre}FlKb">${R(abs(0, A, kbStart, Kk))}/></clipPath>` +
    `<linearGradient id="${pre}FlWk" ${ax}><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#f4f2ec"/><stop offset="1" stop-color="#d9d5ca"/></linearGradient>` +
    `<linearGradient id="${pre}FlBk" ${ax}><stop offset="0" stop-color="#2d3038"/><stop offset=".78" stop-color="#0e0f13"/><stop offset=".8" stop-color="#262a31"/><stop offset="1" stop-color="#3d424b"/></linearGradient>` +
    `<linearGradient id="${pre}FlGloss" ${gl}><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>` +
    `<linearGradient id="${pre}FlBloom" ${bl}><stop offset="0" stop-color="#22d3ee" stop-opacity="0"/><stop offset="1" stop-color="#22d3ee" stop-opacity=".28"/></linearGradient>`;
  // lanes (one per key) and the time grid
  let stat = '', dyn = '';
  for (let m = lo; m <= hi; m++) if (!flBlack(m)) stat += R(abs(lane0(m), kw, areaStart, Lt), 'rr' + (m % 12 === 0 ? ' c' : '')) + '/>';
  for (let m = lo; m <= hi; m++) if (flBlack(m)) stat += R(abs(lane0(m), bw, areaStart, Lt), 'rr blk') + '/>';
  for (let m = lo + 1; m <= hi; m++) if (!flBlack(m) && (m % 12 === 0 || m % 12 === 5)) { const q = lane0(m).toFixed(1); stat += horiz ? `<line class="oct" x1="${areaStart}" x2="${areaStart + Lt}" y1="${q}" y2="${q}"/>` : `<line class="oct" x1="${q}" x2="${q}" y1="${areaStart}" y2="${areaStart + Lt}"/>`; }
  const g = o.grid, gn = g.count + Math.ceil(Lt / Math.max(8, g.stepMs * ppm)) + 1;
  for (let b = 0; b <= gn; b++) { const d = b * g.stepMs * ppm, c = 'bt' + (b % 4 === 0 ? ' bar' : ''); dyn += horiz ? `<line class="${c}" x1="${d.toFixed(1)}" x2="${d.toFixed(1)}" y1="0" y2="${A}"/>` : `<line class="${c}" x1="0" x2="${A}" y1="${(-d).toFixed(1)}" y2="${(-d).toFixed(1)}"/>`; }
  // the bars: a coloured body, a gloss, the note name at the end that meets the keys, and a wave for vibrato
  tl.forEach((nt, i) => {
    const m = nt.midi, bs = Math.max(8, laneS(m) - (flBlack(m) ? 3 : 5)), b = lane0(m) + (laneS(m) - bs) / 2, d0 = o.onsetMs(i) * ppm, len = Math.max(Math.min(36, Math.max(16, bs * 0.85)), nt.durationMs * ppm - 4);   // as wide as its key (a black key's note is narrower); a fast note is still a small chip you can read
    const r = grp(b, bs, d0, d0 + len), rx = Math.min(bs * 0.2 + 2, 11, len / 2), hand = splitOk ? (m < 60 ? 'l' : 'r') : '';
    const nm = bs < 30 && !horiz ? o.sharp(o.name(i)).replace(/-?\d+$/, '') : o.sharp(o.name(i)), fs = Math.max(9, Math.min(22, bs * 0.52, len - 6));
    const cv = o.color ? o.color(i) : '', col = cv ? ` style="fill:${cv}"` : '', ex = o.cls ? o.cls(i) : '';
    let s = `<g class="hn${ex ? ' ' + ex : ''}" data-i="${i}"${hand ? ` data-h="${hand}"` : ''}>` + R(r, '', col + ` rx="${rx}"`) + '/>' + R(r, 'gl', ` style="fill:url(#${pre}FlGloss)" rx="${rx}"`) + '/>';
    if (nt.vib && len > 22) {
      const amp = Math.min(bs * 0.28, 2 + nt.vib.width / 7), per = Math.max(7, ppm * 1000 / nt.vib.rate), c = b + bs / 2; let d = '';
      for (let t = 3; t <= len - 3; t += 2) { const a = Math.sin(t / per * 6.2832) * amp, p = horiz ? [d0 + t, c + a] : [c + a, -(d0 + t)]; d += (d ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
      s += `<path class="vb" d="${d}"/>`;
    }
    if (len >= 18 && bs >= 13) s += horiz ? `<text x="${(r.x + 6).toFixed(1)}" y="${(r.y + r.h / 2 + fs * 0.35).toFixed(1)}" font-size="${fs.toFixed(1)}">${nm}</text>` : `<text x="${(r.x + r.w / 2).toFixed(1)}" y="${(r.y + r.h - 5).toFixed(1)}" text-anchor="middle" font-size="${fs.toFixed(1)}">${nm}</text>`;
    dyn += s + '</g>';
  });
  // the keyboard: pale keys with a soft shade towards the player, glossy black keys, a dark felt strip where the notes arrive.
  // Every key is a rounded rectangle that starts a little before the keyboard (on the hit side) and is clipped there, so only the free end is rounded.
  let keys = '', blacks = ''; const bl2 = Kk * 0.62, ext = 12, rr = Math.min(7, kw * 0.18 + 2);
  const kA = r => hitAtStart ? [kbStart - ext, r + ext] : [kbStart, r + ext];             // along the keys: start and length, with the hidden bit on the hit side
  for (let m = lo; m <= hi; m++) {
    if (flBlack(m)) { const a0 = hitAtStart ? kbStart - ext : kbStart + Kk - bl2; blacks += R(abs(lane0(m), bw, a0, bl2 + ext), 'gk blk', ` data-m="${m}" rx="${Math.min(4, bw * 0.25).toFixed(1)}" fill="url(#${pre}FlBk)"`) + '/>'; }
    else {
      const [a0, al] = kA(Kk);
      keys += R(abs(lane0(m) + 0.5, kw - 1, a0, al), 'gk', ` data-m="${m}" rx="${rr.toFixed(1)}" fill="url(#${pre}FlWk)"`) + '/>';
      if (kw >= 15 || m % 12 === 0) {
        const t = o.sharp(flPcName(m)) + (m % 12 === 0 ? Math.floor(m / 12) - 1 : ''), fs = Math.max(9, Math.min(20, kw * 0.36)).toFixed(1);
        keys += horiz ? `<text class="kn" x="${(hitAtStart ? kbStart + Kk - 8 : kbStart + 8).toFixed(1)}" y="${(lane0(m) + kw / 2 + 4).toFixed(1)}" text-anchor="${hitAtStart ? 'end' : 'start'}" font-size="${fs}">${t}</text>`
          : `<text class="kn" x="${(lane0(m) + kw / 2).toFixed(1)}" y="${(hitAtStart ? kbStart + Kk - 9 : kbStart + 16).toFixed(1)}" text-anchor="middle" font-size="${fs}">${t}</text>`;
      }
    }
  }
  const felt = abs(0, A, hitAtStart ? kbStart : kbStart + Kk - 5, 5);
  keys = `<g clip-path="url(#${pre}FlKb)">${keys}${blacks}</g>${R(felt, 'felt')}/>`; blacks = '';
  const bloom = horiz ? abs(0, A, rec ? hit - 26 : hit, 26) : abs(0, A, rec ? hit : hit - 26, 26);
  const line = horiz ? `<line class="play" x1="${hit}" x2="${hit}" y1="0" y2="${A}"/>` : `<line class="play" x1="0" x2="${A}" y1="${hit}" y2="${hit}"/>`;
  const svg = `<svg viewBox="0 0 ${horiz ? W : A} ${H}" role="img" aria-label="${o.tag}"><defs>${defs}</defs>${stat}<g clip-path="url(#${pre}FlClip)"><g id="${pre}Hw" data-hw="1">${dyn}</g></g>` +
    `${R(bloom, 'bloom', ` fill="url(#${pre}FlBloom)"`)}/>${keys}${blacks}${line}</svg>`;
  return { svg, hit, ppm, H, W: horiz ? W : A, orient: horiz ? 'h' : 'v' };
}
// Put the built SVG into its box (with the flip button) and return the handle fallScroll / fallLight use.
function fallMount(box, b) {
  box.classList.add('rollbox');
  const h = b.orient === 'h';
  box.innerHTML = b.svg + `<button type="button" class="flip" title="${h ? 'Flip to vertical (notes fall)' : 'Flip to horizontal (notes slide in from the right)'}" aria-label="${h ? 'Flip the piano roll to vertical' : 'Flip the piano roll to horizontal'}">${h ? '⇅' : '⇄'}</button>`;
  return { hw: box.querySelector('g[data-hw]'), hit: b.hit, ppm: b.ppm, orient: b.orient, box };
}
// Where time is (ms from the first note) -> move every note. The only thing that changes per frame.
function fallScroll(h, nowMs) {
  if (!h || !h.hw) return;
  h.hw.setAttribute('transform', h.orient === 'h' ? `translate(${(h.hit - nowMs * h.ppm).toFixed(1)} 0)` : `translate(0 ${(h.hit + nowMs * h.ppm).toFixed(1)})`);
}
// Light the key(s) of the note(s) sounding now (midi: a number, a list or null). Only a class changes.
function fallLight(box, midi) {
  if (!box) return;
  box.querySelectorAll('.gk.on').forEach(k => k.classList.remove('on'));
  for (const m of midi == null ? [] : [].concat(midi)) { const k = box.querySelector(`.gk[data-m="${m}"]`); if (k) k.classList.add('on'); }
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.rollbox .flip')) fallSetOrient(FL_ORIENT === 'h' ? 'v' : 'h'); });
