// Falling-notes ("Synthesia style") Piano roll, drawn as SVG once per scale or piece: coloured bars fall onto a piano keyboard at the bottom.
// Shared by the Scale drills (scale-visual.js) and Piece practice (piece-visual.js). It holds NO state of either screen: each one hands in its own
// timeline and ids, and moves the returned group itself (translate(0, playY + nowMs * ppm)), so the two screens stay independent.
// Layout: time runs top to bottom, the hit line is the top of the keyboard, a note's bottom edge reaches it exactly on its beat.
const FL_PPB = 64;                                   // pixels per beat, vertically
const flBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const flPcName = m => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((m % 12) + 12) % 12];

// o = { tl, bpm, W, pre (id prefix, 'sv' or 'pw'), onsetMs(i), beats (grid lines), name(i), sharp(str), tag, hands (bool: left/right hand colour by pitch) }
function fallBuild(o) {
  const tl = o.tl, W = o.W, pre = o.pre;
  let lo = Math.min(...tl.map(n => n.midi)) - 1, hi = Math.max(...tl.map(n => n.midi)) + 1;
  while (hi - lo < 23) { lo--; hi++; }               // at least two octaves, so a short scale does not get giant keys
  while (flBlack(lo)) lo--; while (flBlack(hi)) hi++;
  const wIdx = {}; let nw = 0;
  for (let m = lo; m <= hi; m++) { wIdx[m] = nw; if (!flBlack(m)) nw++; }
  const kw = W / nw, bw = kw * 0.62;
  const laneX = m => flBlack(m) ? wIdx[m] * kw - bw / 2 : wIdx[m] * kw, laneW = m => flBlack(m) ? bw : kw;
  const fallH = Math.max(300, Math.min(520, Math.round(W * 0.85))), kbH = Math.max(64, Math.min(120, Math.round(kw * 4.4))), H = fallH + kbH;
  const ppm = FL_PPB / (60000 / o.bpm), splitOk = o.hands && Math.min(...tl.map(n => n.midi)) < 60 && Math.max(...tl.map(n => n.midi)) >= 60;
  const defs = `<clipPath id="${pre}FlClip"><rect x="0" y="0" width="${W}" height="${fallH}"/></clipPath>` +
    `<linearGradient id="${pre}FlGloss" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity=".06"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>` +
    `<linearGradient id="${pre}FlBloom" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee" stop-opacity="0"/><stop offset="1" stop-color="#22d3ee" stop-opacity=".28"/></linearGradient>`;
  // lanes (one per key) and the beat lines
  let stat = '', dyn = '';
  for (let m = lo; m <= hi; m++) if (!flBlack(m)) stat += `<rect class="rr${m % 12 === 0 ? ' c' : ''}" x="${laneX(m).toFixed(1)}" y="0" width="${kw.toFixed(1)}" height="${fallH}"/>`;
  for (let m = lo; m <= hi; m++) if (flBlack(m)) stat += `<rect class="rr blk" x="${laneX(m).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${fallH}"/>`;
  for (let b = 0; b <= o.beats + Math.ceil(fallH / FL_PPB); b++) dyn += `<line class="bt${b % 4 === 0 ? ' bar' : ''}" x1="0" x2="${W}" y1="${-b * FL_PPB}" y2="${-b * FL_PPB}"/>`;
  // the falling bars: a coloured body, a gloss, and the note name near the bottom
  tl.forEach((nt, i) => {
    const m = nt.midi, lw = laneW(m) - (flBlack(m) ? 2 : 4), x = laneX(m) + (laneW(m) - lw) / 2, on = o.onsetMs(i);
    const h = Math.max(12, nt.durationMs * ppm - 3), y = -on * ppm - h, r = Math.min(7, lw / 2, h / 2);
    const nm = lw < 22 ? o.sharp(o.name(i)).replace(/-?\d+$/, '') : o.sharp(o.name(i)), fs = Math.max(8, Math.min(13, lw * 0.5));
    const hand = splitOk ? (m < 60 ? 'l' : 'r') : '';
    dyn += `<g class="hn" data-i="${i}"${hand ? ` data-h="${hand}"` : ''}><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${lw.toFixed(1)}" height="${h.toFixed(1)}" rx="${r}"/>` +
      `<path class="gl" fill="url(#${pre}FlGloss)" d="M${(x + 1).toFixed(1)} ${(y + r).toFixed(1)}h${(lw - 2).toFixed(1)}v${Math.max(0, h - 2 * r).toFixed(1)}h-${(lw - 2).toFixed(1)}z"/>` +
      (h >= 15 && lw >= 12 ? `<text x="${(x + lw / 2).toFixed(1)}" y="${(y + h - 5).toFixed(1)}" text-anchor="middle" font-size="${fs.toFixed(1)}">${nm}</text>` : '') + `</g>`;
  });
  // the keyboard
  let keys = '', blacks = '';
  for (let m = lo; m <= hi; m++) {
    if (flBlack(m)) blacks += `<rect class="gk blk" data-m="${m}" x="${laneX(m).toFixed(1)}" y="${fallH}" width="${bw.toFixed(1)}" height="${(kbH * 0.62).toFixed(1)}" rx="3"/>`;
    else keys += `<rect class="gk" data-m="${m}" x="${(laneX(m) + 0.5).toFixed(1)}" y="${fallH}" width="${(kw - 1).toFixed(1)}" height="${kbH}" rx="4"/>` +
      (kw >= 17 || m % 12 === 0 ? `<text class="kn" x="${(laneX(m) + kw / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="${Math.max(8, Math.min(12, kw * 0.5)).toFixed(1)}">${o.sharp(flPcName(m)) + (m % 12 === 0 ? Math.floor(m / 12) - 1 : '')}</text>` : '');
  }
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.tag}"><defs>${defs}</defs>${stat}<g clip-path="url(#${pre}FlClip)"><g id="${pre}Hw">${dyn}</g></g>` +
    `<rect class="bloom" x="0" y="${fallH - 26}" width="${W}" height="26" fill="url(#${pre}FlBloom)"/>${keys}${blacks}<line class="play" x1="0" x2="${W}" y1="${fallH}" y2="${fallH}"/></svg>`;
  return { svg, playY: fallH, ppm, H };
}
// Light the key of the note that is sounding now (midi = null: none). Only a class changes.
function fallLight(box, midi) {
  if (!box) return;
  box.querySelectorAll('.gk.on').forEach(k => k.classList.remove('on'));
  if (midi != null) { const k = box.querySelector(`.gk[data-m="${midi}"]`); if (k) k.classList.add('on'); }
}
