// Scale Trainer: the rule that moves the tempo of a scale from slow to fast as the player plays it cleanly. Pure logic (no DOM, no storage); the screen side is js/app/trainer.js.
// A "pass" is one go up and down the scale; its score is the share of notes played in tune (the number endPass already has). node tests/trainer.js

const TRAIN = { start: 60, goal: 120, step: 4, min: 30, max: 240, clean: 85, needClean: 2, weak: 55, needWeak: 2 };

const trClamp = (v, o = TRAIN) => Math.max(o.min, Math.min(o.max, Math.round(+v || o.start)));

// A fresh state for one scale. bpm: where this scale stands now. best: the fastest tempo it was ever cleared at (0 = never).
function trainerNew(o = {}) {
  const goal = trClamp(o.goal || TRAIN.goal);
  return { bpm: trClamp(o.bpm || TRAIN.start), goal, step: Math.max(1, Math.round(+o.step || TRAIN.step)), best: Math.max(0, Math.round(+o.best || 0)), clean: 0, weak: 0, passes: 0 };
}

// What to do after a pass that scored `pct` (0-100). Returns { st, action, msg }:
//   action 'up'    the tempo goes up by one step (after `needClean` clean passes in a row at this tempo)
//   action 'goal'  the clean passes were at the goal tempo: the scale is done
//   action 'down'  the tempo comes down one step (after `needWeak` weak passes in a row)
//   action 'stay'  play it again at the same tempo
// A pass in between (not clean, not weak) keeps the tempo and starts the count of clean passes again, so speed only goes up on steady playing.
function trainerStep(st, pct, o = {}) {
  const T = Object.assign({}, TRAIN, o), s = Object.assign({}, st), p = isFinite(pct) ? pct : 0;
  s.passes++;
  if (p >= T.clean) {
    s.weak = 0; s.clean++;
    if (s.clean >= T.needClean) {
      s.best = Math.max(s.best, s.bpm); s.clean = 0;
      if (s.bpm >= s.goal) return { st: s, action: 'goal', msg: `Goal reached: ${s.bpm} BPM played clean ${T.needClean} times. Raise the goal to keep going.` };
      const was = s.bpm; s.bpm = Math.min(s.goal, trClamp(s.bpm + s.step, T));
      return { st: s, action: 'up', msg: `Clean at ${was} BPM (${Math.round(p)}%). Now ${s.bpm} BPM.` };
    }
    return { st: s, action: 'stay', msg: `Clean pass (${Math.round(p)}%). ${T.needClean - s.clean} more at ${s.bpm} BPM to speed up.` };
  }
  s.clean = 0;
  if (p < T.weak) {
    s.weak++;
    if (s.weak >= T.needWeak && s.bpm > T.min) {
      const was = s.bpm; s.bpm = Math.max(T.min, s.bpm - s.step); s.weak = 0;
      return { st: s, action: 'down', msg: `${Math.round(p)}% at ${was} BPM is too fast for now. Back to ${s.bpm} BPM.` };
    }
    return { st: s, action: 'stay', msg: `${Math.round(p)}% in tune. Slow and steady: once more at ${s.bpm} BPM.` };
  }
  s.weak = 0;
  return { st: s, action: 'stay', msg: `${Math.round(p)}% in tune. Need ${T.clean}% for a clean pass: again at ${s.bpm} BPM.` };
}

// Where a scale stands, for the line above the display.
function trainerSummary(st) {
  return `${st.bpm} BPM → goal ${st.goal}` + (st.best ? ` · best clean ${st.best}` : '') + ` · ${st.clean}/${TRAIN.needClean} clean`;
}

// ----- Spaced review (the idea of the Leitner box from flashcard trainers): which scale to come back to, and when -----
// Each scale's record has a box 0..5. A scale that was sped up or finished moves one box up, a scale that was slowed down goes back to box 0. The higher the box, the longer until it is due.
const TR_DAYS = [0.5, 1, 2, 4, 8, 16], TR_DAY_MS = 86400000;
const trainerBox = (box, action) => { const b = Math.max(0, Math.min(5, Math.round(+box) || 0)); return action === 'down' ? 0 : (action === 'up' || action === 'goal') ? Math.min(5, b + 1) : b; };
// recs: { key: { t (time last practised), box, best, bpm } }. Returns the scales that are due, the most overdue first: [{ key, overdueDays }].
function trainerDue(recs, now) {
  const out = [];
  Object.keys(recs || {}).forEach(k => {
    const r = recs[k]; if (!r || !isFinite(r.t)) return;
    const due = r.t + TR_DAYS[Math.max(0, Math.min(5, Math.round(+r.box) || 0))] * TR_DAY_MS;
    if (now >= due) out.push({ key: k, overdueDays: (now - due) / TR_DAY_MS });
  });
  return out.sort((a, b) => b.overdueDays - a.overdueDays);
}
