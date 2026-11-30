# App review notes (ideas to build later)

The owner gives other apps one at a time. Each is scanned and the best ideas are listed here. **Nothing below is built unless it says Done.** When the reviews are finished, pick from the combined list at the bottom and build. Licences: use ideas only, never copy code from GPL or MPL projects.

## Reviewed so far

### Orfeo (orfeo.cc, GPL-3.0, MIDI piano learning)
- Slow-down playback: already covered (Hear scale plays at the BPM set).
- Step Through (note by note or bar by bar with arrow keys) for Piece practice.
- Count-in of 1 to 4 bars (we have 1).
- Solfège and Central European (H, B) note names.
- Spaced practice was not in Orfeo, see LenMus.
- Skip: chord tools, mixer, soundfonts, MIDI keyboard settings.

### LenMus Phonascus (GPL-3.0, ear training and theory)
- Spaced repetition (Leitner boxes). **Done:** Scale Trainer review (box per scale, "Next scale due" button), cache v147.
- Ear-training drill: name intervals, then chords, scales, cadences, using the real instrument recordings.
- Auto-made short singable reading exercises in a chosen key and range (extend `generatorPieces`).
- Key-signature and interval theory quizzes drawn on the staff.
- Note: the lenmus.org site had a broken certificate, so this came from a search summary only.

### CREPE (MIT, neural pitch detector)
- Try as an optional `f0` engine (registry in `js/app/engines/`) for Detailed and file analysis only. Must pass `tests/engine-contract.js` and the benchmarks. Auto must stay yin, classic, basicpitch until the owner approves.
- Model is 2 MB (tiny) to 22 MB (full); too slow for the live tuner.

### Sonic Visualiser (GPL-2.0, desktop analysis tool) - deep scan done
Read: README, the layer list of `svgui`, and the whole pYIN plugin (`c4dm/pyin`, GPL-2.0): `YinUtil`, `MonoPitchHMM`, `PYinVamp`, `SparseHMM`. Ideas only, no code copied.
- **What the program is:** loads audio, draws waveform and spectrogram layers, lets you annotate (time points, notes, curves), runs analysis plugins (beat tracker, pitch tracker), plays the audio back with the annotations, slows down and loops (even non-contiguous areas), exports.
- **pYIN, in plain words:** our `yin()` takes the first dip under one fixed threshold (0.15) in each frame, decides alone, and the next frame knows nothing about it. pYIN instead keeps several pitch candidates per frame, each with a probability, then picks the best path through the whole recording, so one bad frame (an octave jump, a noise dip) is overruled by its neighbours.
  - Candidates: instead of one threshold it tries 100 thresholds (0.01 to 1.00) with a prior over them (default a beta-shaped one that favours low thresholds); every dip a threshold finds gets that threshold's weight. Result: a list of (pitch, probability) per frame.
  - Parabolic refinement of each dip (we already do the equivalent).
  - A hidden Markov model over pitch bins (5 bins per semitone, 69 semitones from 61.7 Hz) with a voiced and an unvoiced copy of each. Moving to a nearby pitch is likely (triangular weights over about 5 bins), staying put is 0.99, switching voiced/unvoiced is 0.01. Viterbi finds the best path. The output is never an average: every value is a genuine candidate from some threshold.
  - Low-amplitude suppression (frames under a level are damped) and a note stage: a second HMM turns the track into notes; onset sensitivity 0.7 (a level jump) and a minimum note length of 0.1 s prune short blips.
  - Its own README lists where it fails: reverb or echo, several instruments, and a string that keeps ringing while the melody moves. Those are the same cases our `tests/strings.js` covers (ringing, reverb).
- **What we could take (needs benchmarks first):**
  1. Offline smoothing for finished takes: keep 2 or 3 candidates per frame from `yin` (the first dip and the next lower dip or the octave check result) and choose the path with a small Viterbi in a new core file; use it only in the recorded analysis and the result card, not in the live tuner. Check with `tests/bench.js`, `tests/strings.js`, `tests/pitch-sweep.js`; it must not make anything worse.
  2. A level-jump onset rule with a minimum note length (we have `markAttacks` and `AttemptDetector`; compare thresholds).
  3. Low-level damping before deciding a pitch (check against our clarity gate).
- **What we could take as app features:** a spectrogram or pitch-curve picture of a finished take on the result card (shows vibrato, scoops and drift in one look); seamless loop of several separate bar ranges; playback of the detected notes over the player's own recording to hear what the app heard.
- **As a tool for us (not in the app):** open `tests/_mic/` recordings in Sonic Visualiser with the pYIN plugin and compare with `yin()` to find the frames where our detector is wrong.
- **Skip:** OSC remote control, the Qt desktop parts, the plugin host (Vamp/Piper).

### OpenSheetMusicDisplay (BSD)
- Skip: Verovio already draws the staff.

### Tone.js (MIT, Web Audio framework)
- Worker-based timer for the note scheduler and click. **Done:** `workerInterval` in `js/app/base.js`, used by `refPlay` and the metronome, cache v148.
- Tone.js's clock handles a restart by delivering pending ticks first: confirms the `fixedRate` fix was the right kind.
- Skip: GrainPlayer (pitch-independent slowing sounds rough on violin), swing, effects.

### alphaTab (MPL-2.0, notation and tab library with a synth)
- Drive the playback cursor from the audio clock (`AudioContext.currentTime` minus output delay, read every frame) instead of one `setTimeout` per note in `refPlay`. Small and low risk; `tests/sync.js` already measures it.
- Guitar Pro import (.gp, .gpx, .gp5) with our own reader: most guitar and ukulele tabs online are Guitar Pro. Biggest value, biggest job (.gp is a zip with XML; .gp3 to .gp5 are binary).
- Click or drag on the staff to choose the loop range (engraved staff).
- Speed as a percentage of the written tempo for pieces.
- Per-part mute, solo and volume on the part chips.
- Numbered notation view (pairs with solfège names).
- Skip: SoundFont synth, page layouts, score editing and export, video sync (too close to the Lab).

## Combined shortlist (update after each review)
| Idea | From | Size | Value |
|---|---|---|---|
| Cursor from the audio clock | alphaTab | small | medium |
| Solfège / H-B note names | Orfeo, alphaTab | small | medium |
| Speed as % of written tempo | alphaTab | small | small |
| Step Through in Piece practice | Orfeo | medium | medium |
| Per-part mute / solo / volume | alphaTab | small | medium |
| Click-drag loop range on the staff | alphaTab | medium | medium |
| Offline Viterbi smoothing over 2-3 yin candidates (finished takes only) | Sonic Visualiser (pYIN) | medium | likely good for octave jumps, benchmark first |
| Spectrogram / pitch-curve picture on the result card | Sonic Visualiser | medium | medium |
| Loop several separate bar ranges | Sonic Visualiser | small | small |
| CREPE as an optional engine | CREPE | medium | unknown, benchmark first |
| Ear-training drill | LenMus | large | high (new feature) |
| Guitar Pro import | alphaTab | large | high for guitar and ukulele |
