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

### Sonic Visualiser (GPL, desktop analysis tool)
- Use as a checking tool: load recordings from `tests/_mic/` and compare its pitch track with `yin()`.
- pYIN idea (several pitch candidates per frame plus smoothing over time, Mauch and Dixon 2014): try inside `yin` against `tests/bench.js`. Implement from the paper, not from the GPL code.
- A spectrogram or pitch-curve view on the Recorder and result card.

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
| pYIN-style smoothing in yin | Sonic Visualiser | medium | unknown, benchmark first |
| CREPE as an optional engine | CREPE | medium | unknown, benchmark first |
| Ear-training drill | LenMus | large | high (new feature) |
| Guitar Pro import | alphaTab | large | high for guitar and ukulele |
