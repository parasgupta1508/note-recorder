// Scale Trainer (screen side). When it is on it takes over the Scale drills' tempo: it starts the scale slow, plays pass after pass, and moves the BPM up (or down) from how the
// passes were played (the rule is trainerStep in js/core/trainer.js). Progress is kept per scale (instrument, root, scale, span, bowing, position, beats) in localStorage.
// It replaces the old Loop switch: the hidden #scRepeat stays only as a plain "keep going" flag for the tests and the speaker test.

const TR_KEY = 'tuner-trainer-v1';
const TR = { on: false, st: null, cfg: { goal: TRAIN.goal, step: TRAIN.step }, rec: {} };

function trLoad() {
  try { const o = JSON.parse(localStorage.getItem(TR_KEY)); if (o) { if (o.cfg) Object.assign(TR.cfg, o.cfg); TR.rec = o.rec || {}; TR.on = !!o.on; } } catch {}
}
function trSave() { try { localStorage.setItem(TR_KEY, JSON.stringify({ on: TR.on, cfg: TR.cfg, rec: TR.rec })); } catch {} }
const trKey = () => ['scInst', 'scRoot', 'scType', 'scSpan', 'scBow', 'scPos', 'scSig'].map(id => $(id).value).join('|');

// Load the stored place of the scale now chosen (or start slow) and put its tempo in the BPM box.
function trSync() {
  if (!TR.on) return;
  const r = TR.rec[trKey()] || {};
  TR.st = trainerNew({ bpm: r.bpm, best: r.best, goal: TR.cfg.goal, step: TR.cfg.step });
  $('scBpm').value = TR.st.bpm; trRender();
}
function trRender() {
  const b = $('scTrBar'), on = TR.on;
  $('scTrainer').classList.toggle('on', on); $('scTrainer').setAttribute('aria-pressed', on ? 'true' : 'false');
  $('scTrBox').hidden = !on; b.hidden = !on;
  if (!on || !TR.st) return;
  $('scTrGoal').value = TR.cfg.goal; $('scTrStep').value = String(TR.cfg.step);
  b.textContent = '🎯 Trainer · ' + trainerSummary(Object.assign({}, TR.st, { bpm: +$('scBpm').value || TR.st.bpm }));
  if (typeof renderScale === 'function' && $('scSetBpm')) $('scSetBpm').textContent = $('scBpm').value + ' BPM';
}
function trSet(on, quiet) {
  if (on && sc.mode === 'wait') setMode('tempo', true);       // the trainer is about tempo: Wait has none
  else if (sc.running || demoIdx >= 0) stopScale();
  TR.on = !!on; if (on) trSync(); else clearTimeout(sc.trainTimer);
  trRender(); if (!quiet) trSave();
}
function trOff(quiet) { if (TR.on) { clearTimeout(sc.trainTimer); TR.on = false; trRender(); if (!quiet) trSave(); } }
function trInit() {
  trLoad(); if (sc.mode === 'wait') TR.on = false;
  if (TR.on) trSync(); else trRender();
}

// Called by endPass with the pass's score. null when the trainer is off. Otherwise { action, msg }: the new tempo is already in the BPM box.
function trainerPass(pct) {
  if (!TR.on || !TR.st) return null;
  TR.st.bpm = clampBpm($('scBpm').value);                      // the player may have changed the tempo by hand since the last pass
  const r = trainerStep(TR.st, pct, { min: 30, max: 240 }); TR.st = r.st;
  TR.rec[trKey()] = { bpm: TR.st.bpm, best: TR.st.best, t: Date.now() }; trSave();
  $('scBpm').value = TR.st.bpm; savePrefs(); trRender();
  return r;
}

$('scTrainer').onclick = () => trSet(!TR.on);
$('scTrGoal').onchange = () => { TR.cfg.goal = clampBpm($('scTrGoal').value); if (TR.st) TR.st.goal = TR.cfg.goal; trSave(); trRender(); };
$('scTrStep').onchange = () => { TR.cfg.step = +$('scTrStep').value || TRAIN.step; if (TR.st) TR.st.step = TR.cfg.step; trSave(); trRender(); };
['bpmDn', 'bpmUp'].forEach(id => $(id).addEventListener('click', () => trRender()));
$('scBpm').addEventListener('change', () => trRender());
