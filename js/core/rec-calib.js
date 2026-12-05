// Free record calibration, pure logic (no DOM). The Recorder listens for 2 s of quiet and then 8 s of the player playing real music,
// and this turns what it heard into the input boost, the noise gate and the pitch range.
// quiet:  array of frame levels (rms) heard while the room was quiet.
// played: array of { rms, pk, f, c } frames while playing (f = Hz or null, c = pitch clarity 0..1).
// o:      { boost, a4 } the current input boost and A4.
// Unlike the Tuner's calibration (one steady note), music has soft and loud notes and many pitches, so:
//  - the gate must sit BELOW the softest notes the player really plays (or they are never recorded),
//  - the boost aims the loud notes at a healthy level without clipping,
//  - the pitch range follows the notes heard, so the detector is not searching octaves nobody plays.
function recCalibSolve(quiet, played, o = {}) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), db = x => 20 * Math.log10(Math.max(x, 1e-6));
  const q = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; };
  const boost = o.boost || 1, a4 = o.a4 || 440;
  if (quiet.length < 20) return { ok: false, why: 'The microphone gave no sound to measure. Check it is on, then try again.' };
  const noise = q(quiet, 0.95);
  const pitched = played.filter(p => p.f && p.c >= 0.88 && p.rms > noise * 2);
  if (pitched.length < 25) return { ok: false, why: 'Not enough clear notes heard. Play a few notes, soft and loud, closer to the microphone, then try again.', noise };
  const lv = pitched.map(p => p.rms), p10 = q(lv, 0.1), p90 = q(lv, 0.9);
  const clip = played.some(p => p.pk >= 0.98);
  const nb = clip ? Math.max(1, Math.round(boost * 0.6 * 2) / 2) : clamp(Math.round(boost * 0.1 / p90 * 2) / 2, 1, 8);   // loud notes at about -20 dB
  const k = nb / boost, nz = noise * k, soft = p10 * k;
  let gate = Math.min(Math.max(nz * 2.5, 0.002), soft * 0.5), tight = false;     // under the softest notes, over the room
  if (gate < nz * 1.3) { gate = nz * 1.3; tight = true; }                          // the room is nearly as loud as the soft notes
  gate = clamp(Math.round(gate * 1000) / 1000, 0.002, 0.1);
  const midis = pitched.map(p => 69 + 12 * Math.log2(p.f / a4)).sort((x, y) => x - y);
  const mLo = midis[Math.floor(midis.length * 0.03)], mHi = midis[Math.min(midis.length - 1, Math.floor(midis.length * 0.97))];
  const hz = m => a4 * Math.pow(2, (m - 69) / 12);
  // generous: a note above or below what was played during calibration must still be heard (a high note lost is worse than a little extra searching)
  const fmin = clamp(Math.round(hz(mLo - 5)), 55, 1000), fmax = clamp(Math.round(hz(mHi + 12)), 1000, 2500);
  const snr = db(p90) - db(noise), rating = snr >= 30 ? 'Excellent' : snr >= 20 ? 'Good' : snr >= 12 ? 'Fair' : 'Poor';
  const noisy = db(nz) > -40;
  const advice = clip ? 'Your sound was clipping, so the input was lowered. Move the microphone a little further away and run it again.'
    : tight || noisy ? 'The room is loud compared with your soft notes. Move somewhere quieter or closer to the instrument.'
    : snr < 20 ? 'Move the microphone closer to the instrument, or play a little louder.' : 'Calibrated. You are ready to record.';
  return { ok: true, boost: nb, gate, fmin, fmax, noiseDb: db(nz), playDb: db(p90 * k), softDb: db(soft), snr, rating, clip, tight, noisy, notes: pitched.length, advice };
}
