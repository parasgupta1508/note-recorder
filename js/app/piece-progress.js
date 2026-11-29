// The "Piece scores" view of the Progress tab: the scored runs of Piece practice, for the player now selected, with the same chart and bands as the Scale scores.
// Runs come from peRuns() (piece-engine.js; they sync through Google Drive when it is connected). Nothing here changes the Scale drills' history.
// Part of the app. Scripts in js/app load in the order listed in index.html and share one scope.

const PH = { sid: 'all' };
const phRuns = () => peRuns().filter(r => !r.p || r.p === profile).sort((a, b) => a.t - b.t);
function renderPieceHistory() {
  const mine = phRuns(), pieces = [...new Map(mine.map(r => [r.sid, (r.label || '').split(' · ')[0] || 'Piece'])).entries()];
  if (PH.sid !== 'all' && !pieces.some(p => p[0] === PH.sid)) PH.sid = 'all';
  const runs = PH.sid === 'all' ? mine : mine.filter(r => r.sid === PH.sid), best = histBest(runs), last = runs[runs.length - 1], streak = histDayStreak(mine);
  const head = `<div class="card2"><h3 style="color:${PCOLOR[profile] || 'inherit'}">${esc(profile || 'Piece scores')}</h3>
    <div class="rh-filters"><label class="field"><span>Piece</span><select id="phSel"><option value="all">All pieces</option>${pieces.map(([k, n]) => `<option value="${esc(k)}"${k === PH.sid ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label></div>`;
  if (!runs.length) { $('anBody').innerHTML = head + `<p class="mut" style="margin-top:12px">No scored piece runs yet. Practise a piece (Pieces, then Practise) and finish a run: it is scored out of 100 and saved here.</p></div>`; phBind(); return; }
  const tile = (v, l) => `<div><b>${v}</b>${l}</div>`;
  const tiles = `<div class="sum-big four">${tile(runs.length, 'Runs')}${tile(`${best.total}<small class="band ${BAND_CLS[best.band]}">${best.band}</small>`, `Personal best · ${dateOf(best.t)}`)}${tile(last.total, 'Latest · ' + last.band)}${tile(streak, streak === 1 ? 'day streak' : 'days streak')}</div>`;
  const spark = k => { const v = runs.slice(-10).map(r => r[k]); const lo = Math.min(...v), hi = Math.max(...v); return v.map(y => SPARK[hi === lo ? 3 : Math.round((y - lo) / (hi - lo) * 7)]).join(''); };
  const subs = `<div class="rh-subs">${[['pitch', 'Pitch'], ['fluency', 'Fluency'], ['tone', 'Tone']].map(([k, n]) => `<div><span>${n}</span><b>${last[k]}</b><i>${spark(k)}</i></div>`).join('')}</div>`;
  // bars that go wrong again and again: from the per-note lists the newest runs keep (a note not played, or 25 cents or more out)
  const bars = new Map(); for (const r of runs.slice(-12)) for (const n of r.notes || []) if (n.b) { const b = bars.get(n.b) || { n: 0, bad: 0 }; b.n++; if (!n.k || (typeof n.c === 'number' && Math.abs(n.c) >= 25)) b.bad++; bars.set(n.b, b); }
  const hard = [...bars].filter(([, b]) => b.n >= 3 && b.bad / b.n >= 0.4).sort((a, b) => b[1].bad / b[1].n - a[1].bad / a[1].n).slice(0, 4).map(([bar]) => 'bar ' + bar);
  const rows = runs.slice(-10).reverse().map(r => `<details class="rh-run"><summary><span>${dateOf(r.t)}</span><span class="rh-n">${esc((r.label || 'Piece').split(' · ')[0])} · ${esc(instLabel(r.inst))}</span><b>${r.total}</b><span class="band ${BAND_CLS[r.band]}">${r.band}</span>${r === best ? ' <span class="pbadge">★</span>' : ''}</summary>
      <div class="mut rh-d">Pitch ${r.pitch} · Fluency ${r.fluency} · Tone ${r.tone} · ${r.bpm} BPM ${r.mode === 'wait' ? '(wait for note)' : ''}<br>${r.wrong} wrong · ${r.skipped} skipped</div></details>`).join('');
  $('anBody').innerHTML = head + `${tiles}${runsChart(runs, best)}${subs}${hard.length ? `<p class="mut" style="margin-top:8px">Keeps going wrong: <b>${hard.join(', ')}</b></p>` : ''}<h4 style="margin:12px 0 4px">Recent runs</h4>${rows}
    <div class="mut" style="font-size:13px;margin-top:6px">Score = 50% pitch &amp; intonation, 30% fluency &amp; pulse, 20% tone &amp; steadiness. Kept on this device, and in Google Drive when it is connected.</div></div>`;
  phBind();
}
function phBind() { const s = $('phSel'); if (s) s.onchange = () => { PH.sid = s.value; renderPieceHistory(); }; }
