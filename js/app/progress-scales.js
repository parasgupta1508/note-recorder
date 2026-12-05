// Progress tab, "Scales" page: one screen for how scale practice is going. Filters at the top (instrument, scale, period, measure) drive
// everything below: summary figures, a smooth chart, every note of the instrument, each scale, the practice calendar and the recent runs.
// A tap on a note shows how that note drifted from run to run. The figures are computed in js/core/history.js; this file only draws them.
// The Piece scores page uses smoothChart() too (through runsChart below), so both charts look the same.

const instLabel = k => (PRACTICE_INSTRUMENTS.find(x => x[0] === k) || [k, k])[1];
const scaleShort = r => (r.label || '').split(' · ').slice(0, 2).join(' · ');
const RH = { inst: null, scale: 'all', range: 30, measure: 'total', note: null, noteInst: null };
const RH_RANGES = [[7, '7 days'], [30, '30 days'], [90, '90 days'], [0, 'All time']];
const RH_MEASURES = [['total', 'Score'], ['pitch', 'Pitch'], ['fluency', 'Fluency'], ['tone', 'Tone'], ['tempo', 'Tempo']];
const pgName = n => String(n).replace('#', '♯');
const pgSigned = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)}¢`;
const pgDelta = d => d == null ? '' : d === 0 ? '<span class="dl same">no change</span>' : `<span class="dl ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲ +' : '▼ −'}${Math.abs(d)}</span>`;

// Smooth curve through the points that never overshoots (monotone cubic), as an SVG path.
function pgCurve(P) {
  const n = P.length; if (n < 2) return '';
  const dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = P[i + 1][0] - P[i][0]; m[i] = (P[i + 1][1] - P[i][1]) / (dx[i] || 1); }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${P[0][0].toFixed(1)},${P[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) { const h = dx[i] / 3; d += ` C${(P[i][0] + h).toFixed(1)},${(P[i][1] + t[i] * h).toFixed(1)} ${(P[i + 1][0] - h).toFixed(1)},${(P[i + 1][1] - t[i + 1] * h).toFixed(1)} ${P[i + 1][0].toFixed(1)},${P[i + 1][1].toFixed(1)}`; }
  return d;
}

// pts: [{ t, y, cls, tip, big }] oldest first. o: { kind: 'score' | 'cents', bands, label }
// 'score' is 0 to 100 with the grade lines; 'cents' is a signed distance from centre with the 10-cent zone shaded.
// The hover or tap card is plain CSS (.pg-hit:hover), so there is no script on the chart.
function smoothChart(pts, o = {}) {
  if (!pts.length) return '<p class="mut pg-empty">Nothing in this period.</p>';
  const W = Math.max(300, Math.min(2400, ($('anBody').clientWidth || 340) - 36)), H = W < 480 ? 200 : 250, L = 38, R = 14, T = 14, B = 28, cents = o.kind === 'cents';
  const ys = pts.map(p => p.y); let lo, hi;
  if (cents) { const r = Math.max(20, Math.ceil(Math.max(...ys.map(Math.abs)) / 10) * 10 + 5); lo = -r; hi = r; }
  else if (o.kind === 'bpm') { lo = Math.max(0, Math.floor((Math.min(...ys, o.goal || 1e9) - 10) / 10) * 10); hi = Math.ceil((Math.max(...ys, o.goal || 0) + 10) / 10) * 10; }
  else { lo = Math.max(0, Math.min(70, Math.floor((Math.min(...ys) - 8) / 10) * 10)); hi = Math.min(100, Math.max(lo + 30, Math.ceil((Math.max(...ys) + 6) / 10) * 10)); }
  const X = i => pts.length < 2 ? (L + W - R) / 2 : L + (W - L - R) * i / (pts.length - 1), Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  let g = '';
  const step = o.kind === 'bpm' ? Math.max(10, Math.ceil((hi - lo) / 5 / 10) * 10) : cents ? (hi - lo > 80 ? 20 : 10) : (hi - lo > 60 ? 20 : 10);
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += `<line class="pg-grid${cents && v === 0 ? ' zero' : ''}" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="pg-ax" x="${L - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
  if (cents) g = `<rect class="pg-zone" x="${L}" width="${W - L - R}" y="${Y(10).toFixed(1)}" height="${(Y(-10) - Y(10)).toFixed(1)}" rx="4"/>` + g;
  else if (o.bands) for (const [v, name] of [[87, 'Distinction'], [75, 'Merit'], [60, 'Pass']].filter(b => b[0] > lo && b[0] < hi)) g += `<line class="pg-band" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="pg-bt" x="${W - R - 4}" y="${(Y(v) - 4).toFixed(1)}" text-anchor="end">${name}</text>`;
  if (o.goal && o.goal > lo && o.goal < hi) g += `<line class="pg-goal" x1="${L}" x2="${W - R}" y1="${Y(o.goal).toFixed(1)}" y2="${Y(o.goal).toFixed(1)}"/><text class="pg-gt" x="${W - R - 4}" y="${(Y(o.goal) - 5).toFixed(1)}" text-anchor="end">Goal ${o.goal} BPM</text>`;
  // date labels where the day changes, at most six
  const marks = []; pts.forEach((p, i) => { if (i === 0 || dateOf(p.t) !== dateOf(pts[i - 1].t)) marks.push(i); });
  const every = Math.ceil(marks.length / (W < 480 ? 4 : 7));
  marks.filter((_, k) => k % every === 0).forEach(i => { g += `<text class="pg-ax" x="${X(i).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : 'middle'}">${dateOf(pts[i].t)}</text>`; });
  // the trend: a moving average of 5 runs, drawn as a smooth line over a soft fill
  const sm = histSmooth(ys, Math.min(5, Math.max(2, Math.round(pts.length / 4)))), P = sm.map((v, i) => [X(i), Y(v)]);
  const area = `<path class="pg-area" d="${pgCurve(P)} L${X(pts.length - 1).toFixed(1)},${(H - B).toFixed(1)} L${X(0).toFixed(1)},${(H - B).toFixed(1)} Z"/>`;
  if (pts.length > 2) g += `${cents ? '' : area}<path class="pg-line" d="${pgCurve(P)}"/>`;
  else if (pts.length === 2) g += `<path class="pg-line" d="${pgCurve(P)}"/>`;
  pts.forEach((p, i) => {
    const x = X(i), y = Y(p.y), left = x > W * 0.6, tw = Math.min(250, 8 * p.tip.length * 0.62 + 18), tx = left ? x - tw - 8 : x + 8, ty = Math.max(T, Math.min(H - B - 30, y - 34));
    g += `<g class="pg-hit">${p.mark ? `<line class="pg-mark" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}"/><path class="pg-mk" d="M${(x - 6).toFixed(1)},${H - B} L${(x + 6).toFixed(1)},${H - B} L${x.toFixed(1)},${H - B - 11} Z"/>` : ''}<rect class="pg-strip" x="${(x - Math.max(6, (W - L - R) / pts.length / 2)).toFixed(1)}" y="${T}" width="${Math.max(12, (W - L - R) / pts.length).toFixed(1)}" height="${H - T - B}"/>
      <line class="pg-guide" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${T}" y2="${H - B}"/><circle class="pg-dot ${p.cls || ''}${p.big ? ' big' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.big ? 6 : 4}"/>
      <g class="pg-tip"><rect x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" width="${tw.toFixed(0)}" height="26" rx="7"/><text x="${(tx + 9).toFixed(1)}" y="${(ty + 17).toFixed(1)}">${esc(p.tip)}</text></g></g>`;
  });
  return `<svg class="pg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Progress chart')}">${g}</svg>`;
}
// The old name, kept for the Piece scores page: the score of each run with the grade lines.
const runsChart = (runs, best) => smoothChart(runs.slice(-60).map(r => ({ t: r.t, y: r.total, cls: BAND_CLS[r.band], big: r === best, tip: `${dateOf(r.t)} · ${r.total} ${r.band}` })), { kind: 'score', bands: true, label: `Score for each run, ${Math.min(60, runs.length)} runs` });

const pgChips = (id, items, cur) => `<div class="pg-chips" id="${id}" role="group">${items.map(([v, l]) => `<button type="button" data-v="${esc(v)}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${esc(l)}</button>`).join('')}</div>`;

// How a note is doing: its colour is the share of its heard times that were in tune (not-heard notes are left out).
const pgShareLvl = v => { if (v == null) return 'none'; v = Math.round(v * 100) / 100; return v >= HIST_GOOD ? 'ok' : v >= HIST_WEAK ? 'warn' : 'bad'; };   // judged on the rounded figure the player reads
const pgLevel = s => pgShareLvl(s.share);   // the same yardstick as the strings, the fingers and the weak spot
const pgTitle = s => `${pgName(s.name)}: ${s.played ? `${Math.round(s.share * 100)}% of the ${s.played} times heard in tune${s.missed ? ` (${s.missed} more not heard: left out, it may be the microphone)` : ''}; averaged ${Math.round(s.abs)}¢ off (${Math.abs(s.bias) < 5 ? 'no lean' : 'leans ' + pgSigned(s.bias) + (s.bias > 0 ? ' sharp' : ' flat')}).` : 'Not heard in ' + s.tries + ' tries: not judged.'} Tap to follow it.`;
const PG_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const pgBare = n => pgName(n).replace(/-?\d+$/, '');
// One small cell: the note, a ▲ (sharp) or ▼ (flat) when it leans 5 cents or more, and the share of times it was in tune.
function pgCell(s, sel, inst) {
  const arrow = s.played && s.bias >= 5 ? '▲' : s.played && s.bias <= -5 ? '▼' : '';
  return `<button type="button" class="pn ${pgLevel(s)}${sel ? ' sel' : ''}" data-m="${s.m}" data-i="${esc(inst)}" aria-pressed="${sel}" title="${esc(pgTitle(s))}"><b>${esc(pgBare(s.name))}<i class="ar">${arrow}</i></b><span>${s.share == null ? '–' : Math.round(s.share * 100) + '%'}</span></button>`;
}
// One row per octave, the twelve notes of the octave in columns (C to B), so a weak note is found by its place. Twelve columns at any width.
function pgOctaves(stats, inst) {
  if (!stats.length) return '';
  const byM = new Map(stats.map(s => [s.m, s])), o0 = Math.floor(stats[0].m / 12), o1 = Math.floor(stats[stats.length - 1].m / 12);
  let h = `<div class="pg-oct"><div class="pg-orow pg-ohead"><span></span>${PG_NAMES.map(n => `<i>${n}</i>`).join('')}</div>`;
  for (let o = o0; o <= o1; o++) {
    h += `<div class="pg-orow"><span class="pg-olab">Oct ${o - 1}</span>`;
    for (let pc = 0; pc < 12; pc++) { const st = byM.get(o * 12 + pc); h += st ? pgCell(st, st.m === RH.note && inst === RH.noteInst, inst) : `<em class="pc-none${PG_NAMES[pc].length > 1 ? ' sh' : ''}"></em>`; }
    h += '</div>';
  }
  return h + '</div>';
}
// The fingerboard (violin, guitar, ukulele): every note you have played sits where it is played, coloured like its cell. Strings run low to high from left to right.
function pgBoard(inst, B, strings) {
  const n = strings.length, fretted = ruleFor(inst).fingering === 'fretted', W = 300, padL = 40, padR = 16, y0 = 50, H = 470, maxOff = Math.max(...B.dots.map(d => d.offset));
  const total = fretted ? Math.max(5, maxOff + 1) : Math.min(26, Math.max(14, maxOff + 2)), span = H - y0 - 14;
  const yAt = off => y0 + visFretX(off, total) * span, yOf = d => d.open ? y0 - 22 : yAt(d.offset - (fretted ? 0.5 : 0));
  const x = row => padL + (W - padL - padR) * ((n - 1 - row) + 0.5) / n;
  const line = y => `<line class="bd-fret" x1="${padL - 4}" x2="${W - padR + 4}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
  let g = '';
  if (fretted) { for (let k = 1; k <= total; k++) g += line(yAt(k)) + ([1, 3, 5, 7, 9, 12, 15].includes(k) ? `<text class="bd-lab" x="${padL - 9}" y="${(yAt(k) - 4).toFixed(1)}" text-anchor="end">${k}</text>` : ''); }
  else for (const [p, def] of Object.entries(VIOLIN_POSITIONS)) g += line(yAt(def[1].f1)) + `<text class="bd-lab" x="${padL - 9}" y="${(yAt(def[1].f1) + 4).toFixed(1)}" text-anchor="end">${p}${['', 'st', 'nd', 'rd'][p] || 'th'}</text>`;
  g += `<line class="bd-nut" x1="${padL - 4}" x2="${W - padR + 4}" y1="${y0}" y2="${y0}"/>`;
  for (let r = 0; r < n; r++) g += `<line class="bd-str" x1="${x(r).toFixed(1)}" x2="${x(r).toFixed(1)}" y1="${y0 - 30}" y2="${H - 8}"/><text class="bd-sn" x="${x(r).toFixed(1)}" y="14" text-anchor="middle">${PC_LETTER[strings[n - 1 - r] % 12].replace('#', '♯')}</text>`;
  for (const d of B.dots) { const sel = d.m === RH.note && inst === RH.noteInst, cx = x(d.row).toFixed(1), cy = yOf(d); g += `<g class="bd-dot ${pgLevel(d.stat)}${sel ? ' sel' : ''}" data-m="${d.m}" data-i="${esc(inst)}"><title>${esc(pgTitle(d.stat))}</title><circle cx="${cx}" cy="${cy.toFixed(1)}" r="14"/><text x="${cx}" y="${(cy + 4.5).toFixed(1)}" text-anchor="middle">${esc(pgBare(d.name))}</text></g>`; }
  return `<svg class="pg-fb" viewBox="0 0 ${W} ${H}" role="img" aria-label="${fretted ? 'Fretboard' : 'Violin fingerboard'} with each note coloured by how often it is in tune">${g}</svg>`;
}
// A labelled meter: how often the notes on this string or finger were in tune (a miss counts against it).
const pgMeter = o => { const v = o.share == null ? 0 : Math.round(o.share * 100); return `<div class="pg-m ${pgShareLvl(o.share)}" title="${o.played} notes heard"><span>${esc(o.label)}</span><i><u style="width:${v}%"></u></i><b>${o.share == null ? '–' : v + '%'}</b></div>`; };
function pgFingers(B, fretted) {
  return `${B.weak ? `<div class="pg-weakbox"><small>Weak spot</small><b>${esc(B.weak.label)}</b><span>${Math.round(B.weak.share * 100)}% in tune</span></div>` : ''}
    <h5>Strings</h5>${B.byString.map(pgMeter).join('')}<h5>${fretted ? 'Where on the neck' : 'Fingers and positions'}</h5>${B.byFinger.map(pgMeter).join('')}`;
}

// "85+ at 70 BPM of 100" with a bar toward the Trainer's goal tempo.
function pgTempoBar(t, goal) {
  if (!t) return '';
  const v = t.bestClean, pct = goal && v ? Math.min(100, Math.round(v / goal * 100)) : 0;
  return `<small class="pg-bpm">${v ? `${HIST_CLEAN}+ at ${v} BPM${goal ? ` of ${goal}` : ''}` : `not ${HIST_CLEAN}+ yet · latest ${t.latest} BPM`}${goal ? `<i><u style="width:${pct}%"></u></i>` : ''}</small>`;
}
function renderRunHistory() {
  const body = $('anBody'), mine = runsOf(profile);
  if (!mine.length) { body.innerHTML = `<div class="card2"><h3>${esc(profile || 'Scale progress')}</h3><p class="mut pg-empty">No scored runs yet. Finish a scale in Scale drills (one pass up and down) and it is scored out of 100 and saved here, with every note.</p></div>`; return; }
  const played = new Set(mine.map(r => r.inst)), insts = ['violin', 'guitar', 'ukulele', ...[...played].filter(i => !['violin', 'guitar', 'ukulele'].includes(i))];
  if (RH.inst == null || (RH.inst !== 'all' && !insts.includes(RH.inst))) RH.inst = mine[mine.length - 1].inst;   // open on what was played last
  const ofInst = RH.inst === 'all' ? mine : mine.filter(r => r.inst === RH.inst), scales = histScaleStats(ofInst);
  if (RH.scale !== 'all' && !scales.some(s => s.key === RH.scale)) RH.scale = 'all';
  const ofScale = RH.scale === 'all' ? ofInst : ofInst.filter(r => histScaleKey(r) === RH.scale), runs = histInRange(ofScale, RH.range);
  const setupCh = histSetupChanges(mine);   // every run of the player, so the run before is always known
  const runInsts = [...new Set(runs.map(r => r.inst))], noteSets = runInsts.map(i => { const rs = runs.filter(r => r.inst === i); return { inst: i, runs: rs, stats: histNoteStats(rs) }; });
  const sel = RH.note != null ? ((noteSets.find(n => n.inst === RH.noteInst) || { stats: [] }).stats.find(s => s.m === RH.note) || null) : null; if (RH.note != null && !sel) RH.note = null;
  const ctxt = [RH.inst === 'all' ? 'All instruments' : instLabel(RH.inst), RH.scale === 'all' ? 'all scales' : (scales.find(s => s.key === RH.scale) || {}).label].join(' · ');
  const mName = (RH_MEASURES.find(x => x[0] === RH.measure) || RH_MEASURES[0])[1];

  const filters = `<div class="pg-filters">
    <div class="pg-f"><span>Instrument</span>${pgChips('pgInst', [...insts.map(i => [i, instLabel(i)]), ['all', 'All']], RH.inst)}</div>
    <div class="pg-f"><span>Scale</span><select id="pgScale" aria-label="Scale"><option value="all">All scales</option>${scales.map(s => `<option value="${esc(s.key)}"${s.key === RH.scale ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select></div>
    <div class="pg-f"><span>Period</span>${pgChips('pgRange', RH_RANGES, RH.range)}</div>
    <div class="pg-f"><span>Measure</span>${pgChips('pgMeasure', RH_MEASURES, RH.measure)}</div></div>`;
  if (!runs.length) { body.innerHTML = `<div class="card2 pg-card">${filters}<p class="mut pg-empty">No runs for ${esc(ctxt)} in this period. Try All time.</p></div>`; return pgBind(); }

  // figures
  const best = histBest(runs), last = runs[runs.length - 1], avg = Math.round(runs.reduce((s, r) => s + r.total, 0) / runs.length), chg = histPeriodChange(ofScale, RH.range);
  const tile = (v, l, x = '') => `<div class="pg-t"><b>${v}</b><span>${l}</span>${x}</div>`;
  const tiles = `<div class="pg-tiles">${tile(runs.length, runs.length === 1 ? 'run' : 'runs', `<small>${new Set(runs.map(r => new Date(r.t).toDateString())).size} practice days</small>`)}${tile(avg, 'average score', chg == null ? '' : `<small>${pgDelta(chg)} on the period before</small>`)}
    ${tile(best.total, 'best', `<small><span class="band ${BAND_CLS[best.band]}">${best.band}</span> ${dateOf(best.t)}</small>`)}${tile(last.total, 'latest', `<small><span class="band ${BAND_CLS[last.band]}">${last.band}</span> ${dateOf(last.t)}</small>`)}</div>`;

  // chart: the chosen measure per run, or one note's lean per run
  let chart, ctitle, legend;
  if (sel) {
    ctitle = `${pgName(sel.name)} <small>distance from centre on each run (${pgName(ctxt)})</small>`;
    chart = smoothChart(sel.series.map(p => ({ t: p.t, y: p.c, cls: Math.abs(p.c) <= HIST_INTUNE ? 'merit' : Math.abs(p.c) <= HIST_NEAR ? 'pass' : 'below', tip: `${dateOf(p.t)} · ${pgSigned(p.c)} ${Math.abs(p.c) < 5 ? 'centred' : p.c > 0 ? 'sharp' : 'flat'}` })), { kind: 'cents', label: `${sel.name} distance from centre per run` });
    legend = `Above the line: sharp. Below: flat. The shaded band is within ${HIST_INTUNE}¢. Measured as the drill marks it: on a violin, anywhere between the equal, just and Pythagorean pitch counts as centred, and up to 12¢ of a steady overall offset is already taken out.`;
  } else {
    const goal = typeof TR !== 'undefined' && TR.cfg ? TR.cfg.goal : 0;
    if (RH.measure === 'tempo') {
      ctitle = `Tempo <small>fastest BPM scored ${HIST_CLEAN}+ so far (${pgName(ctxt)})</small>`;
      chart = smoothChart(histTempoClimb(runs.slice(-120), HIST_CLEAN).map(p => ({ t: p.t, y: p.y, cls: BAND_CLS[p.run.band], tip: `${dateOf(p.t)} · ${p.y} BPM · ${scaleShort(p.run)}` })), { kind: 'bpm', goal, label: 'Fastest tempo played well, over time' });
      legend = `The line only climbs: it is the fastest tempo at which a run scored ${HIST_CLEAN} or more out of 100 (the same mark as "${HIST_CLEAN}+ at N BPM" in the scales list). The dashed line is your Trainer goal.`;
    } else {
      ctitle = `${mName} <small>each run (${pgName(ctxt)})</small>`;
      chart = smoothChart(runs.slice(-80).map(r => { const ch = setupCh.get(r); return { t: r.t, y: r[RH.measure], cls: BAND_CLS[r.band], big: r === best, mark: !!ch, tip: `${dateOf(r.t)} · ${r[RH.measure]}${RH.measure === 'total' ? ' ' + r.band : ''} · ${scaleShort(r)} · ${r.bpm} BPM${ch ? ' · new ' + ch.join(' + ') : ''}` }; }), { kind: 'score', bands: RH.measure === 'total', label: `${mName} for each run` });
      legend = 'Dots are single runs, the line is the average of your last few. A ▲ at the bottom marks a run where you changed bowing, position or the grading mode (Strict or Practical): a dip there is the harder setting or the stricter marking, not a decline.';
    }
  }
  const chartCard = `<section class="pg-card pg-chartcard"><h3>${ctitle}${sel ? ' <button type="button" class="pg-x" id="pgNoteX">Show all runs ✕</button>' : ''}</h3>${chart}<p class="mut pg-legend">${legend}</p></section>`;

  // notes, one block per instrument: fingerboard on the left, strings and fingers in the middle, a row per octave on the right
  const notesCard = `<section class="pg-card"><h3>Notes <small>tap a note, a cell or a dot to follow it · ▲ sharp ▼ flat · % in tune (heard notes only)</small></h3>${noteSets.map(({ inst, runs: iruns, stats }) => {
    const weak = histWeakNotes(stats), strings = typeof stringsOf === 'function' ? stringsOf(inst) : [], B0 = histBoardRuns(iruns, inst, strings), B = B0 && B0.dots.length ? B0 : null, fretted = ruleFor(inst).fingering === 'fretted';
    const off = histOffset(iruns), offTxt = off && Math.abs(off.median) >= 5 ? ` Overall your scales sit ${Math.round(Math.abs(off.median))}¢ ${off.median > 0 ? 'sharp' : 'flat'} (middle of ${off.n} runs). The drill takes up to 12¢ of a steady offset out before marking, so the notes here show what is left. If it is always the same, check your tuning or your first note.` : '';
    const wtxt = (weak.length ? 'Needs work: ' + weak.map(w => `<b>${esc(pgName(w.name))}</b> ${Math.abs(w.bias) >= 5 ? `${pgSigned(w.bias)} ${w.bias > 0 ? 'sharp' : 'flat'}` : `${Math.round(w.share * 100)}% in tune, unsteady`}`).join(' · ') + '.' : 'No note is consistently out.') + offTxt;
    return `<div class="pg-ninst">${noteSets.length > 1 ? `<h4 class="pg-ih">${esc(instLabel(inst))}</h4>` : ''}<div class="pg-nbody${B ? '' : ' nob'}">
      ${B ? `<div class="pg-sec pg-sec-fb"><h5>${fretted ? 'Fretboard' : 'Fingerboard'}</h5>${pgBoard(inst, B, strings)}</div><div class="pg-sec pg-sec-fi">${pgFingers(B, fretted)}</div>` : ''}
      <div class="pg-sec pg-sec-oct"><h5>Notes by octave</h5><p class="pg-weak">${wtxt}</p>${pgOctaves(stats, inst)}</div></div></div>`;
  }).join('')}
    <div class="nm-key"><span class="ok">${Math.round(HIST_GOOD * 100)}% or more in tune</span><span class="warn">${Math.round(HIST_WEAK * 100)} to ${Math.round(HIST_GOOD * 100)}%</span><span class="bad">under ${Math.round(HIST_WEAK * 100)}%</span><span class="mut">notes that were not heard are left out · in tune = within ${HIST_INTUNE}¢</span></div></section>`;

  // scales
  const tempo = histTempo(ofInst), goalBpm = typeof TR !== 'undefined' && TR.cfg ? TR.cfg.goal : 0;
  const scRows = histScaleStats(ofInst.filter(r => histInRange([r], RH.range).length)).slice(0, 8).map(s => `<button type="button" class="pg-sr${s.key === RH.scale ? ' on' : ''}" data-k="${esc(s.key)}"><span>${esc(s.label)}${pgTempoBar(tempo.get(s.key), goalBpm)}</span><em>${s.runs}</em><b>${s.latest}</b><i>${s.change == null ? '' : pgDelta(s.change)}</i></button>`).join('');
  const scalesCard = `<section class="pg-card"><h3>Scales <small>most recent 8 · runs · latest · change</small></h3><div class="pg-scales">${scRows}</div></section>`;

  // recent runs
  const recent = runs.slice(-8).reverse().map((r, i, a) => { const prev = a[i + 1]; return `<details class="pg-run"><summary><span class="d">${dateOf(r.t)}</span><span class="s">${esc(scaleShort(r))}${RH.inst === 'all' ? ' · ' + esc(instLabel(r.inst)) : ''}</span><span class="m">${r.bpm} BPM${r.bow && r.bow !== 'separate' ? ' · ' + esc(r.bow) : ''}</span><b>${r.total}</b><span class="band ${BAND_CLS[r.band]}">${r.band}</span>${r === best ? '<span class="pbadge">★</span>' : '<span></span>'}${prev ? pgDelta(r.total - prev.total) : '<span></span>'}</summary>
    <div class="pg-rd"><div class="mut">Pitch ${r.pitch} · Fluency ${r.fluency} · Tone ${r.tone} · ${r.wrong} wrong · ${r.skipped} not played${r.mode === 'wait' ? ' · wait for note' : ''}</div>${resMap(r)}</div></details>`; }).join('');
  const recentCard = `<section class="pg-card"><h3>Recent runs <small>last 8 · tap one to see its notes</small></h3>${recent}</section>`;

  const foot = `<div class="pg-foot"><button type="button" id="rhCsv" class="sec">Export CSV</button><button type="button" id="rhClear" class="sec">Clear history</button>
    <span class="mut">Score = 50% pitch, 30% fluency and pulse, 20% tone. Distinction 87+, Merit 75+, Pass 60+. Kept on this device and in the backup file.</span></div>`;
  body.innerHTML = `<div class="pg-page"><div class="card2 pg-card pg-top"><h3 style="color:${PCOLOR[profile] || 'inherit'}">${esc(profile || 'Scale progress')}</h3>${filters}${tiles}</div>
    ${chartCard}${notesCard}<div class="pg-cols">${recentCard}${scalesCard}</div>${foot}</div>`;
  pgBind();
}

function pgBind() {
  const b = $('anBody'), chips = (id, fn) => { const el = $(id); if (el) el.onclick = e => { const x = e.target.closest('button'); if (x) { fn(x.dataset.v); renderRunHistory(); } }; };
  chips('pgInst', v => { RH.inst = v; RH.scale = 'all'; RH.note = null; RH.noteInst = null; });
  chips('pgRange', v => { RH.range = +v; });
  chips('pgMeasure', v => { RH.measure = v; RH.note = null; });
  const s = $('pgScale'); if (s) s.onchange = () => { RH.scale = s.value; renderRunHistory(); };
  b.querySelectorAll('.pn, .bd-dot').forEach(n => n.onclick = () => { const m = +n.dataset.m, i = n.dataset.i, same = RH.note === m && RH.noteInst === i; RH.note = same ? null : m; RH.noteInst = same ? null : i; renderRunHistory(); });
  b.querySelectorAll('.pg-sr').forEach(n => n.onclick = () => { RH.scale = RH.scale === n.dataset.k ? 'all' : n.dataset.k; renderRunHistory(); });
  const x = $('pgNoteX'); if (x) x.onclick = () => { RH.note = null; renderRunHistory(); };
  const c = $('rhCsv'); if (c) c.onclick = () => download(`scale-scores-${stamp()}.csv`, ['date,instrument,scale,bpm,mode,total,band,pitch,fluency,tone,pulse,lag_ms,up_bias_c,down_bias_c,wrong,skipped',
    ...runsOf(profile).map(r => [new Date(r.t).toISOString(), r.inst, `"${scaleShort(r)}"`, r.bpm, r.mode, r.total, r.band, r.pitch, r.fluency, r.tone, r.pulse == null ? '' : r.pulse, r.lag == null ? '' : r.lag, r.up.bias == null ? '' : r.up.bias, r.down.bias == null ? '' : r.down.bias, r.wrong, r.skipped].join(','))].join('\n'), 'text/csv');
  const k = $('rhClear'); if (k) k.onclick = () => { if (confirm(`Delete all scored runs for ${profile}? This cannot be undone (a backup file can bring them back).`)) { runsDeleteFor(profile); renderRunHistory(); } };
}
