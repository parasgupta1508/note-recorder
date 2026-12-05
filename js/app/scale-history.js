// Scale run history and the result card: evaluates every completed run (core/evaluation.js), keeps it on this device, shows the score with the teacher coach's
// feedback (core/coach.js), and draws the "Scale scores" view of the Progress tab.
// Part of the app. Scripts in js/app load in the order listed in index.html and share one scope.
//
// Storage: IndexedDB (database "tuner-runs"), because a run holds per-note figures and a long practice life would crowd the 5 MB of localStorage that the scorecards already use.
// All reads come from the in-memory list RUNS (loaded once at start-up), so the screens stay synchronous. If IndexedDB is not available the same list is kept in localStorage.

const RUNS_KEY = 'tuner-runs-v1';
let RUNS = [], RUNS_LS = false, runsDbP = null;

// ---- storage
function runsDb() {
  if (!runsDbP) runsDbP = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('IndexedDB is not available'));
    let q; try { q = indexedDB.open('tuner-runs', 1); } catch (e) { return rej(e); }
    q.onupgradeneeded = () => q.result.createObjectStore('runs', { keyPath: 'id', autoIncrement: true });
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); q.onblocked = () => rej(new Error('blocked'));
  });
  return runsDbP;
}
// Runs one transaction. fn(store) may return a request; its result is passed on once the transaction has committed.
async function runsTx(mode, fn) {
  const db = await runsDb();
  return new Promise((res, rej) => { const tx = db.transaction('runs', mode); let out; try { out = fn(tx.objectStore('runs')); } catch (e) { return rej(e); } tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined); tx.onerror = tx.onabort = () => rej(tx.error); });
}
async function runsLoad() {
  try {
    const got = await runsTx('readonly', st => st.getAll());
    const pending = RUNS.filter(r => r.id == null);   // runs finished before the load came back
    RUNS = histFilter(got, {}).concat(pending); RUNS_LS = false;
  } catch { RUNS_LS = true; RUNS = lsGet(RUNS_KEY, []).concat(RUNS.filter(r => !lsGet(RUNS_KEY, []).includes(r))); }
  if (typeof renderAnalysis === 'function') renderAnalysis();
}
function runsPersistFail() { RUNS_LS = true; lsSet(RUNS_KEY, RUNS); }
function runsAdd(rec) {
  if (window.stActive) return;   // the speaker test runs the real drill on a scratch player: its runs are not kept
  if (typeof driveRunSaved === 'function') driveRunSaved();   // Google Drive history sync (only when connected)
  const before = RUNS; RUNS = histAdd(RUNS, rec);
  if (RUNS_LS) { lsSet(RUNS_KEY, RUNS); return; }
  const dropped = before.filter(r => !RUNS.includes(r));
  runsTx('readwrite', st => { const r = st.add(rec); r.onsuccess = () => { rec.id = r.result; }; dropped.forEach(d => { if (d.id != null) st.delete(d.id); }); return r; }).catch(runsPersistFail);
}
const runsOf = player => histFilter(RUNS, { player });
function runsDeleteFor(player) {
  if (typeof driveWipe === 'function') driveWipe(player, false);   // a reset here is a reset in Google Drive too
  const gone = RUNS.filter(r => r.p === player); RUNS = RUNS.filter(r => r.p !== player);
  if (RUNS_LS) { lsSet(RUNS_KEY, RUNS); return; }
  runsTx('readwrite', st => { gone.forEach(r => { if (r.id != null) st.delete(r.id); }); }).catch(runsPersistFail);
}
// Backup and restore: a restored player's runs replace what this device has for that player.
function runsClean(a, player) {
  const num = (x, d = 0) => Number.isFinite(+x) ? +x : d, str = (x, n = 60) => String(x == null ? '' : x).slice(0, n), dir = o => ({ n: num(o && o.n), played: num(o && o.played), bias: o && o.bias == null ? null : num(o && o.bias), abs: o && o.abs == null ? null : num(o && o.abs), pitch: o && o.pitch == null ? null : num(o && o.pitch) });
  return (Array.isArray(a) ? a : []).slice(-HIST_MAX).filter(r => r && typeof r === 'object' && Number.isFinite(+r.t) && Number.isFinite(+r.total) && Array.isArray(r.notes) && SCALE_DEFS[r.type]).map(r => ({
    v: HIST_VERSION, t: num(r.t), p: player, inst: str(r.inst, 20), type: str(r.type, 20), root: num(r.root), span: num(r.span, 1), pos: str(r.pos, 12), bow: str(r.bow, 12), bpm: num(r.bpm, 80), mode: r.mode === 'wait' ? 'wait' : 'tempo', label: str(r.label), pass: num(r.pass, 1), eng: str(r.eng, 12), off: r.off == null ? null : num(r.off),
    total: num(r.total), band: evalBand(num(r.total)), pitch: num(r.pitch), fluency: num(r.fluency), tone: num(r.tone), pulse: r.pulse == null ? null : num(r.pulse), continuity: num(r.continuity), lag: r.lag == null ? null : num(r.lag), cov: r.cov == null ? null : num(r.cov),
    wrong: num(r.wrong), skipped: num(r.skipped), retries: num(r.retries), stalls: num(r.stalls), slots: num(r.slots), played: num(r.played), up: dir(r.up), down: dir(r.down),
    notes: r.notes.slice(0, 200).map(x => ({ n: str(x && x.n, 6), m: num(x && x.m), d: x && x.d === 'u' ? 'u' : 'd', k: x && x.k ? 1 : 0, c: x && x.c == null ? null : num(x && x.c), s: x && x.s == null ? null : num(x && x.s), e: x && x.e == null ? null : num(x && x.e) })),
  }));
}
function runsReplaceFor(player, runs) { runsDeleteFor(player); if (typeof driveRunSaved === 'function') driveRunSaved(); runs.forEach(r => { RUNS = histAdd(RUNS, r); }); if (RUNS_LS) lsSet(RUNS_KEY, RUNS); else runsTx('readwrite', st => { runs.forEach(r => { const q = st.add(r); q.onsuccess = () => { r.id = q.result; }; }); }).catch(runsPersistFail); }

// ---- a run is finished: evaluate, save, show
// endPass() queues the run. The last note is still being held at that moment, so the run is evaluated once that note has been scored (finalizeHold), or after a moment.
function queueRun() {
  sc.runPass = sc.pass; clearTimeout(sc.runTimer);
  if (!hold) flushRun(); else sc.runTimer = setTimeout(() => { finalizeHold(); flushRun(); }, 1500);
}
function flushRun() {
  clearTimeout(sc.runTimer); const pass = sc.runPass; sc.runPass = 0; if (!pass || !sc.plan) return;
  const slots = sc.slots.filter(s => s.pass === pass); if (!slots.length) return;
  const p = sc.plan, ev = scoreRun(slots, { beatMs: 60000 / sc.bpm, mode: sc.mode, wobbleCap: ruleFor(p.inst).wobble });
  const rec = histRecord(ev, { t: Date.now(), player: profile, inst: p.inst, type: p.type, root: p.pc, span: p.span, pos: p.pos, bow: p.bow, bpm: sc.bpm, mode: sc.mode, label: scaleLabel(), pass });
  const prior = runsOf(profile), sameScale = prior.filter(r => r.inst === rec.inst && histScaleKey(r) === histScaleKey(rec)), best = histIsBest(sameScale, rec);
  const coach = coachReview(rec, prior, { best });
  runsAdd(rec);
  const mine = runsOf(profile);
  sc.lastRun = { rec, coach, best, streak: histDayStreak(mine), cmp: histCompare(prior, rec), spots: histSpots(rec), habits: histHabits(mine, rec) };
  renderResult();
}

// ---- the result card
const BAND_CLS = { Distinction: 'dist', Merit: 'merit', Pass: 'pass', 'Below Pass': 'below' };
const resDelta = d => d == null ? '' : d === 0 ? '<span class="dl same">same</span>' : `<span class="dl ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲ +' : '▼ −'}${Math.abs(d)}</span>`;
const resBar = (label, w, v, d) => `<div class="rb"><span>${label}<small> ${w}%</small></span><div class="rb-t"><i style="width:${Math.max(2, Math.min(100, v)).toFixed(0)}%"></i></div><b>${v.toFixed(0)}</b>${resDelta(d) || '<span></span>'}</div>`;
const resCell = x => {
  const cls = !x.k || typeof x.c !== 'number' ? 'miss' : Math.abs(x.c) <= HIST_INTUNE ? 'ok' : Math.abs(x.c) <= HIST_NEAR ? 'warn' : 'bad';
  const v = !x.k ? 'missed' : typeof x.c !== 'number' ? '–' : `${x.c > 0 ? '+' : x.c < 0 ? '−' : ''}${Math.abs(x.c).toFixed(0)}¢`;
  return `<div class="nc ${cls}" title="${esc(x.n)}: ${x.k ? v : 'not played'}"><b>${esc(String(x.n).replace('#', '♯'))}</b><span>${v}</span></div>`;
};
const resMap = r => ['u', 'd'].map(d => { const ns = (r.notes || []).filter(x => x.d === d); return ns.length ? `<div class="nm-row"><em>${d === 'u' ? 'Up' : 'Down'}</em><div class="nm">${ns.map(resCell).join('')}</div></div>` : ''; }).join('');
const resDir = (name, d) => d.n ? `${name} ${d.bias == null ? 'not played' : `${d.bias >= 0 ? '+' : '−'}${Math.abs(d.bias).toFixed(0)}¢ ${Math.abs(d.bias) < 5 ? '(centred)' : d.bias > 0 ? '(sharp)' : '(flat)'}`}` : '';
// The result stays until the next session starts, so it has a Result button like the Scorecard: shown when a run ends, hidden or shown again on demand.
let resOpen = true;
function syncResBtn() { const b = $('scResBtn'), el = $('scResult'); if (!b || !el) return; const has = !!sc.lastRun; b.disabled = !has; el.hidden = !has || !resOpen; b.setAttribute('aria-expanded', String(has && resOpen)); }
function clearResult() { sc.lastRun = null; const el = $('scResult'); if (el) el.innerHTML = ''; resOpen = true; syncResBtn(); }
function renderResult() {
  const el = $('scResult'), L = sc.lastRun; if (!el) return;
  if (!L) { el.innerHTML = ''; syncResBtn(); return; }
  const r = L.rec, c = L.cmp || {}, H = L.habits || { stats: {}, tips: [] }, list = a => `<ul>${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const vs = c.prev ? `${resDelta(c.dPrev)} vs your last run (${c.prev.total})` : 'First run of this scale. It becomes your baseline.';
  const spark = c.series && c.series.length > 1 ? `<div class="res-spark" title="Your last runs of this scale">${c.series.map((v, i) => `<i class="${i === c.series.length - 1 ? 'now' : ''}" style="height:${Math.max(8, v)}%" title="${v}"></i>`).join('')}</div>` : '';
  const spots = L.spots && L.spots.length ? `<ul class="spots">${L.spots.map(x => `<li><b>${esc(String(x.name).replace('#', '♯'))}</b> ${x.miss ? `was not played (${x.dir})` : `${Math.abs(x.c).toFixed(0)}¢ ${x.c > 0 ? 'sharp' : 'flat'} (${x.dir}): ${esc(histFixWord(r.inst, x.c > 0))}`}</li>`).join('')}</ul>` : '<p class="mut">No note was more than 10¢ out. Clean.</p>';
  const hs = H.stats || {}, hint = histSetupHint(r);
  el.innerHTML = `<div class="res-grid">
  <section class="res-a">
    <div class="res-head"><div class="res-score"><b>${r.total}</b><small>/100</small></div>
    <div><span class="band ${BAND_CLS[r.band]}">${r.band}</span>${L.best ? ' <span class="pbadge">★ Personal best</span>' : ''}
    <div class="res-vs">${vs}</div></div>${spark}</div>
    <div class="mut res-sub">${esc(r.label.split(' · ').slice(0, 2).join(' · '))} · ${r.bpm} BPM · ${r.mode === 'wait' ? 'Wait for note' : 'Tempo-locked'} · pass ${r.pass}${r.eng ? ' · ' + (r.eng === 'strict' ? 'Strict' : 'Practical') + ' grading' : ''}</div>
    ${r.cov != null && r.cov < 0.6 ? `<div class="warn-t res-sub">The microphone heard only ${Math.round(r.cov * 100)}% of each note. Move it closer, quiet the room, or raise the input level: this score may be lower than your playing deserves.</div>` : ''}
    ${r.off != null && Math.abs(r.off) >= 8 ? `<div class="mut res-sub">Your whole scale sat ${Math.abs(r.off).toFixed(0)}¢ ${r.off > 0 ? 'sharp' : 'flat'}. Up to 12¢ of that is forgiven in the score${Math.abs(r.off) > 12 ? ' and the rest counts against you' : ''}, so check your tuning or your first note.</div>` : ''}
    <div class="res-bars">${resBar('Pitch &amp; intonation', 50, r.pitch, c.dPitch)}${resBar('Fluency &amp; pulse', 30, r.fluency, c.dFluency)}${resBar('Tone &amp; steadiness', 20, r.tone, c.dTone)}</div>
    ${c.n ? `<div class="mut res-sub">Changes are against the average of your last ${Math.min(5, c.n)} runs of this scale${c.mixed ? `. You changed the ${c.changed.join(' and ') || 'settings'} since then, so this is not a like-for-like comparison` : ' with the same bowing and position'}.</div>` : ''}
    <div class="mut res-dir">${[resDir('Going up', r.up), resDir('Coming down', r.down)].filter(Boolean).join(' · ')}</div>
  </section>
  <section class="res-b">
    <h4>Note by note <small>cents from the centre of each note</small></h4>${resMap(r)}
    <div class="nm-key"><span class="ok">within 10¢</span><span class="warn">10 to 20¢</span><span class="bad">over 20¢</span><span class="miss">missed</span></div>
    <h4 class="h-fix">Where to improve</h4>${spots}${hint ? `<p class="res-hint">${esc(hint)}</p>` : ''}
  </section>
  <section class="res-c"><h4 class="h-ok">What you're doing well</h4>${list(L.coach.strengths)}</section>
  <section class="res-c"><h4 class="h-fix">What to work on next</h4>${list(L.coach.focus)}</section>
  <section class="res-h"><h4 class="h-hab">Your practice habits</h4>
    <div class="hab-tiles"><div><b>${hs.todayRuns || 1}</b><span>runs today</span></div><div><b>${hs.weekDays || 1}<small>/7</small></b><span>days this week</span></div><div><b>${L.streak || 1}</b><span>day streak</span></div><div><b>${hs.sessionRuns || 1}</b><span>runs this session${hs.sessionMin ? ` · ${hs.sessionMin} min` : ''}</span></div></div>
    ${H.tips.length ? list(H.tips) : '<p class="mut">Keep practising: habit tips appear once there are a few days of runs.</p>'}</section>
  </div>`;
  resOpen = true; syncResBtn();   // a fresh result opens by itself
}
if ($('scResBtn')) $('scResBtn').onclick = () => { resOpen = !resOpen; syncResBtn(); if (resOpen) $('scResult').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };

// The Progress tab's Scales page is in js/app/progress-scales.js.
runsLoad();
