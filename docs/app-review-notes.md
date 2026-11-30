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

### CREPE (MIT, neural pitch detector) - deep scan done
Read: README and the whole of `crepe/core.py` (the model and the decoding). Not seen: the weight files (they are not in the repository listing and the PyPI source package is only 16 KB), so **model download sizes are unverified**. The "2 MB tiny, 22 MB full" figures written earlier were from memory and should be treated as wrong until checked: the full model is about 22 million numbers, which is likely close to 90 MB unquantised.
- **How it works:** the sound is resampled to 16 kHz and cut into 1024-sample frames (64 ms) every 10 ms. Each frame is normalised (level-independent) and goes through six convolution layers and a final layer of 360 outputs, one per pitch step of 20 cents. Output: a probability for each of the 360 steps.
- **Range:** the 360 steps cover 7180 cents starting about 32 Hz, so the top is about 2 kHz (around B6). **A violin note above that (C7 and up) cannot be reported at all.** Guitar and ukulele are inside the range. This matters for high-position violin scales.
- **Decoding:** the pitch is not the winning step. It is a weighted average of the activations around the winning step (the "argmax-local weighted average"), which gives better than 20-cent accuracy. Confidence is the highest activation (0 to 1), used as a voicing measure.
- **Optional smoothing:** a Viterbi path with a transition prior that favours nearby steps (weights fall off over 12 steps), the same idea as pYIN's HMM (see Sonic Visualiser).
- **Five sizes:** tiny, small, medium, large, full (width multiplier 4 to 32 on the same six-layer design). Smaller is faster and slightly less accurate.
- **Training data:** voice and instruments (MIR-1K, Bach10, MedleyDB, NSynth and synthetic sets). No claim about bowed violin played in a room; we would have to test.
- **Its own caveats:** monophonic only; 16 kHz input.
- **What we could take:**
  1. As an *offline* second opinion for finished takes and file analysis (Detailed mode), as an `f0` engine in the registry. Needs the model converted for TensorFlow.js (we already ship TF.js for Basic Pitch) and hosted in `vendor/` behind the service worker cache.
  2. Only if it beats `yin` on `tests/strings.js` and `tests/bench.js` **above and below** the 2 kHz limit (we would fall back to `yin` for high notes).
  3. Even without CREPE: copy the *decoding ideas* into our own code: confidence as the peak activation, local weighted average around the peak, and a Viterbi pass that prefers nearby pitches.
- **Cost against our app:** a large first download, slower than `yin` on a phone, and not usable in the live tuner. Value is unproven, and our own tests already found the grader, not the pitch engine, limits scale drills (all engines within 0.4 cents). Treat as a low-priority experiment.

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

### abcjs (MIT, ABC notation to sheet music and sound in the browser) - deep scan done
Read: README, licence, folder map, and these source files: `abc_timing_callbacks`, `synth-controller`, `create-synth`, `abc_tablatures`, `selection`, plus the docs folder names. Licence is MIT, so even its code could be used with the copyright notice; we would still write our own small reader to keep `js/core` pure.
- **What it is:** ABC is a plain-text way to write a tune (`X:1 T:Name K:G |: GABc d2 :|`). abcjs parses it, draws the staff (and tab), plays it with a built-in sampler, and moves a cursor in time with the sound. Also: chord grid view, transposition, tune books (many tunes in one file), drag-to-edit, MIDI and WAV export.
- **ABC is the format of folk and fiddle music.** Thousands of free violin, fiddle and Irish tunes exist as ABC text (for example thesession.org). That is a large, free, legal source of violin repertoire we cannot use today (we read MusicXML, MIDI and Guitar Pro is only an idea).
- **Tablature:** it draws tab for violin, fiddle, mandolin (tuning G D A E), guitar (E A D G B E) and a five-string. We already have a Tab view and a Fingerboard, so nothing new here.
- **Cursor and callbacks:** a beat callback, a note callback and a line-end callback, driven by `requestAnimationFrame` from the time since start (not from the audio clock; alphaTab's audio-clock method is the better one). Useful detail: if the tab was hidden, it keeps calling until every missed beat callback has been delivered, so the client never has to catch up.
- **Playback:** the whole tune is rendered once into one audio buffer, and identical notes (same pitch, length, volume, tempo) are made once and placed many times. Changing tempo ("warp", in percent) re-renders it. Soundfonts (FluidR3, MusyngKite) are fetched note by note from a web server; a 200 ms fade at the end. Notes can carry a `cents` offset (our sampler already has this and does it better).
- **Click to pick a note:** a direct hit wins; otherwise it takes the nearest note on the same vertical or horizontal line. Good for small touch targets, and the same idea as picking a bar to loop.
- **What we could take:**
  1. **Open ABC files** (and multi-tune files with a tune list) as pieces: a small ABC reader in `js/core` (notes, accidentals, lengths, key, meter, repeats, chords in quotes optional) that produces the MusicXML our Piece practice already reads, the same route as `midi-xml.js`. Also lets the owner type a short phrase or scale as text. Test with `tests/piece-import.js` style fixtures. Medium size, high value for violin.
  2. Nearest-note picking when tapping the staff.
  3. Optional: export what "Hear piece" plays as a WAV or MIDI file.
- **Skip:** its soundfont playback (our recordings are better), drag-to-edit, chord grid, the renderer (Verovio already draws our staff).

### Howler.js (MIT, general audio playback library) - deep scan done
Read: README and the core file `howler.core.js` (2,177 lines: unlock, suspend and resume, codecs, play locks, fades). It is a playback helper (play, pause, volume, fade, sprites, 3D sound) that uses Web Audio and falls back to HTML5 audio. We already have our own sampler, scheduler and mixing, so there is little to take. Ideas only; no need to add the library.
- **Interrupted audio on iPhone and iPad (a real gap in our app):** Howler treats the context state `interrupted` (a phone call, Siri, another app taking the audio) as something to resume, not only `suspended`. Our `getCtx()` in `js/app/base.js` resumes only when the state is `suspended`, so after an interruption on iOS the click, Hear scale and the tuner beep can stay silent until the page is reloaded. Fix idea: in `getCtx()` and the other `resume()` spots, resume when the state is `suspended` or `interrupted`, and also resume on `visibilitychange` back to visible and on the context's `statechange`. Small and safe. Cannot be tested in Node or headless Edge; needs an iPhone check by the owner.
- **Suspend the audio engine when idle** (Howler: after 30 seconds with nothing playing it calls `ctx.suspend()`, and resumes on the next play). Saves battery on phones. Careful for us: do it only when the microphone is off and nothing is playing, and remember a suspended context stops `currentTime`, which our schedulers and the timing check rely on. Low priority.
- **Unlock on first touch:** it plays one silent buffer inside the first tap so audio is allowed (needed on iOS and some Android). We call `resume()` inside button handlers, which covers the normal flow; a one-time silent-buffer unlock on the first touch anywhere would also cover playing before any audio button was used.
- **Sample-rate surprise:** on iOS Safari the context sometimes opens at 48000 instead of 44100 after tabs are opened and closed, and Howler rebuilds the context. Our code reads `ctx.sampleRate` everywhere (the detector and `audioInfo`), so we are already safe; nothing to do.
- **Fades:** gain ramps with `linearRampToValueAtTime`; we already fade note ends in the sampler.
- **Skip:** HTML5 audio fallback and its pool of unlocked `Audio` objects (no browser we support needs it), the codec table (our recordings are mp3, which every current browser plays), sound sprites (our sampler does the same job by pitch), 3D and stereo panning.

### spessasynth_lib (Apache-2.0, SoundFont/DLS synthesizer and MIDI player for browsers) - deep scan done
Read: README, folder map, the sequencer wrapper (`sequencer.ts` and its README), the audio worklet entry (`worklet_processor.ts`), the WAV and resample helpers, and the feature list of its core library `spessasynth_core` (also Apache-2.0). Not read: the synthesis internals (voices, modulators, effects). Apache-2.0 is permissive, so using the library would be allowed with its notice.
- **What it is:** loads SoundFont files (SF2, compressed SF3) or DLS banks and plays MIDI through them, with full SoundFont modulators and generators, stacked banks, reverb, chorus and Yamaha XG effects. Reads and writes MIDI and SF2/SF3. Can render a MIDI file to a WAV through an `OfflineAudioContext`.
- **Its timing design (the interesting part):** the synthesizer *and the sequencer* run inside an AudioWorklet. The sequencer advances once per audio block (128 samples, about 3 ms) inside `process()`, so note timing is sample-exact and **keeps playing even if the main thread is frozen**. The page only sends commands (play, pause, seek, rate) and receives events (song change, position). It also preloads the samples a song needs before it starts, and has an option to skip the silence before the first note. Playback rate, loop count and playlist control are built in.
  - How we compare: our `refPlay` schedules each note 0.35 s ahead from a worker-driven timer (done, v148). Once scheduled, a note plays sample-exact, so we only fail if the page is blocked for over 0.35 s. Their design removes even that, at the cost of moving the whole sequencer into a worklet. Not worth it for us now.
- **What could be worth taking:**
  1. **Other instruments for the accompaniment and ghost parts** (cello, flute, voice and so on): today any part we have no recordings for plays as piano. A small compressed GM bank (SF3) played through this library would give them a proper sound. Cost: an extra library and a bank download whose size I did not verify (SF3 banks run from a few MB to tens of MB). Only worth it if the owner wants those parts to sound right. The recordings for violin, guitar, ukulele and piano stay as they are.
  2. **Export a performance to a WAV file** (render through an `OfflineAudioContext` and write the samples with a small WAV writer; their `buffer_to_wav` does exactly this). Same idea as the abcjs export row; our own sampler can be rendered offline with no new library.
  3. **Start at the first note** (skip leading silence) and **loop count** options for Hear piece: small.
  4. A Web MIDI keyboard as an input: it can send notes into the app (Web MIDI, which their `external_midi` folder wraps). Not our focus (violin, guitar, ukulele), so only if the owner ever wants it.
- **Skip:** SoundFont editing, DLS conversion, tracker modules (MOD, XM), XG effects, split per-channel rendering.

### AudioWorklet (a browser feature, not an app) - deep scan done
Read: MDN's AudioWorklet page and Chrome's "Audio worklet design patterns" article, and our own microphone code (`js/app/audio.js`, `js/app/profiles.js`). The MDN page covered only the basics; the quantum, parameter and global-scope points below are general knowledge I did not verify there.
- **What it is:** a small script that runs on the browser's audio thread. The browser calls its `process()` once per block of **128 samples** (about 3 ms at 44.1 kHz). Set up with `await ctx.audioWorklet.addModule('file.js')`, then `new AudioWorkletNode(ctx, 'name')`. Talks to the page through `node.port` messages. Needs a secure page (https or localhost), supported by every current browser since 2021. It replaces `ScriptProcessorNode`, which runs on the page's own thread and is deprecated.
- **Design rules from Chrome's article:** blocks are always 128, so anything wanting bigger blocks (a 512 or 4096 window) collects blocks in a ring buffer first. `process()` must finish in the 3 ms budget and should not create garbage. Heavy work belongs in a normal Web Worker, fed by a `SharedArrayBuffer` and `Atomics`. Messages work but allocate.
  - **Catch for us:** `SharedArrayBuffer` needs cross-origin isolation (special server headers), and GitHub Pages cannot send them. So we would use `postMessage` with transferred `Float32Array` chunks instead (about 90 messages a second of 512 samples; fine).
- **What our app does now:**
  - Microphone path: mic, high-pass, boost, two low-pass filters, an `AnalyserNode` (4096 samples) that the main loop reads with `getFloatTimeDomainData` on every `requestAnimationFrame` (`profiles.js`).
  - Recording tap: a `ScriptProcessorNode` (4096 samples, `audio.js` line 30), which is the deprecated one. Also one in `speaker-test.js`.
- **What AudioWorklet would fix, in order of value:**
  1. **Recording without gaps (small, self-contained).** A `ScriptProcessorNode` shares the page's thread, so a busy moment (drawing the engraved staff, Verovio loading, garbage collection) can drop a block and leave a gap in the recording that the analysis then reads as silence or a pitch jump. A worklet recorder posts its blocks from the audio thread and is not delayed by the page. Replace the tap in `audio.js` (and the copy in `speaker-test.js`), with the old node as the fallback if `addModule` fails (for example from a `file://` page). Add the new file to `index.html`? No: a worklet file is loaded by URL, so list it in `FILES` in `sw.js` (offline) and check `tests/structure.js`.
  2. **Frames stamped with the audio clock (medium).** Today a detection frame happens when the screen happens to redraw (about 40 to 60 a second, uneven, paused when the tab is hidden), and we had to build `pracTickT`, `fixedRate`, `pracDt` and `systemLagMs` to cope with that. A worklet can hand the page a fixed-size block (for example every 512 samples) with its exact sample position, so every frame has a true time and a steady rate, whatever the screen does. That would simplify the timing code and make the timing check and "ahead or behind the click" more exact. It is also the base for running `yin` in a Web Worker so detection never blocks drawing.
  3. **Level meter, peak and clipping in the worklet (small),** so they are measured on every sample instead of one frame in several.
- **Risks and honesty:**
  - Changing how frames arrive touches the detector loop, the drills' frame gate, the attempt logic and many tests (`bench`, `strings`, `sync`, the speaker tests). Do step 1 alone first; step 2 only with the full ratchet and the real-sound tests run before and after.
  - Our tests that feed fake audio in headless Edge must still work (they use Chrome's fake microphone flags; a worklet reads that stream the same way).
  - A worklet cannot start without a user tap on some phones (same as `resume()`); our flow already starts from a button.
  - Added latency: none if blocks are 128; a 512-sample hop adds about 12 ms at 44.1 kHz, which our timing check already measures and removes.

### Fretfall Player (github.com/fretfall/player, MIT) - deep scan done
A browser player that shows Guitar Pro and MusicXML tabs as falling notes on a 3D fretboard, plus tablature, notation and piano views, plays along with a synth or the band's recording, with loops, speed trainer and metronome. Plain ES modules, no framework, about 70 kB. Tabs are read and played by alphaTab. Read: the whole README (including its public control API), `sync.js`, `fingering.js`, and a search of `player.js` for the trainer, count-in and phrase code. Not read: the 3D drawing (`highway.js`, 170 KB), themes, performance profiler, the rest of `player.js`. Ideas only; MIT would allow copying with the notice, but we write our own.
- **Line a recording up with a score (`sync.js`) - the most useful part.** It finds `audio time = offset + ratio x chart time`: it turns the recording into an "onset envelope" (how sharply the sound changes at each step: spectral flux on log magnitudes, minus the local 0.8 s average), then slides the chart's note onsets over it. Coarse search by FFT cross-correlation for every offset at once and every tempo ratio from 0.9 to 1.1; fine search around the best; a **confidence** figure (best fit against the envelope's average; under about 2 means the recording probably is not this piece). `snapOffset` then puts the first note on its attack.
  - For us: lets Piece practice score a take played **without the click** (free tempo), by first finding the player's own offset and tempo against the score, then grading pitch and evenness inside that. Today scoring needs Tempo or Wait mode. Also useful for the Lab (line a reference recording up with a score) and as a second way to measure our timing delay. Medium to large; needs benchmarks on real takes (rubato, repeated notes, wrong notes).
- **Hand positions by dynamic programming (`fingering.js`).** Groups notes played together, gives each group a few possible hand positions (index finger on the position fret, one finger per fret, a span of four), then picks positions over the whole song with the lowest cost: a shift costs 1 + 0.3 per fret, half price if there is a rest of 0.4 s or more, and a small pull to keep the index finger on the lowest note. Open strings do not pin the hand.
  - For us: a better "automatic position" for the Tab and Fingerboard views of guitar and ukulele scores that give no fingering. A violin version needs its own rules (finger patterns, half positions, string crossings, 1st to 5th positions) rather than a four-fret span. We should first look at how `ppPlan` chooses positions today.
- **Phrase bars and a speed trainer on a loop.** The song is cut into named sections or phrases, drawn as bars (coloured by difficulty), click to jump, drag across bars to loop whole phrases (snaps to phrase edges, shift for free choice), drag the loop's edges. Their trainer: while looping at 90% speed or slower, each time round is 10% faster, and it stops itself at 100%.
  - For us: **a trainer for pieces.** Our Scale Trainer rule (`js/core/trainer.js`) is pure and could drive a bar-range or phrase in Piece practice, speeding up only on clean passes (ours is score-based, theirs is just repeats, so ours is better). Phrase bars with difficulty colour from our own per-bar results would also show which bars need work.
- **Count-in rule:** beats clicked before play starts, twice as many once the tempo is 120 BPM or faster, so a count-in at a fast tempo is not over in a blink. Tiny change for our count-in.
- **Control API as one object and one event:** `fretfall.controls` holds every control state and one `fretfall:controls` event fires on any change. A neat pattern for our screens, no action needed.
- **Offsets:** a nudge in ms on top of the automatic fit and the device's audio delay, plus `snap()`. We already measure the delay (timing check); a manual nudge in Settings is an option.
- **Skip:** the 3D highway (we have one falling roll, kept in one place on purpose), band windows, themes, embedding API, the piano view of guitar parts.
- Reinforces: Guitar Pro import (they rely on alphaTab for it).

### Strudel (codeberg.org/uzu/strudel, AGPL-3.0; the GitHub copy is archived) - deep scan done
A browser live-coding music environment: you type short patterns of text and it plays them (a JavaScript port of TidalCycles). Mostly a different kind of tool from ours (pattern language, code editor, effects, MIDI/OSC/Hydra visuals), so most of it is not for us. **Licence matters:** AGPL-3.0 is the strongest copyleft; our app is served to the public, so copying any Strudel code would force the whole app under AGPL. **Ideas only, no code.** Read: the clock (`zyklus.mjs`, `clockworker.js`), `clockbridge.mjs`, `audioContext.mjs`, headers of `sampler.mjs`, `nodePools.mjs`, `ola-processor.js`, `pitchwheel.mjs`, and the package list. Not read: the pattern language, the mini-notation, `superdough.mjs`, synths and effects.
- **ClockBridge (the best find): translating between the audio clock and the screen clock.** Our screen code times things with `performance.now()` or `requestAnimationFrame` stamps and the audio with `AudioContext.currentTime`. Strudel keeps a smoothed offset between them using `audioContext.getOutputTimestamp()`, which returns the audio time that is *actually leaving the speakers right now* together with the matching `performance.now()` value (so it includes the real output delay). It smooths the offset with an exponential decay and snaps straight to a new value when it jumps by more than 20 ms (after the computer sleeps, the two clocks get out of step).
  - For us: `refPlay` times each cursor flash with `setTimeout` and `c.outputLatency` (a guess, ignored if over 0.5 s). `getOutputTimestamp()` is a measured figure, so the cursor and beat dots could land on the sound more exactly, and the same bridge could replace the output-latency part of `systemLagMs`. Small to medium; `tests/sync.js` already measures cursor lag, so it can prove the gain. Not available in every browser (check for a zero result and fall back to today's estimate).
- **Scheduler (`zyklus`):** a timer every 0.1 s; each tick schedules everything in the window `now + interval + overlap` (0.2 s) in slices, with a 10 ms minimum latency, and the callback must skip anything already past. Same design as ours after the worker change (we poll at 50 ms and look 0.35 s ahead). They also run the clock in a service worker shared by several tabs; not needed here. Nothing to change.
- **Overlap-add worklet (`ola-processor.js`, taken from the MIT project "phaze"):** an audio worklet that changes speed without changing pitch (and the reverse) by overlap-add. Idea for us: **play a recorded take or a reference clip slowly with the pitch kept** (Replay in the Recorder, Lab clips). Quality on a bowed violin is only fair with simple overlap-add (phasiness); fine for slow listening, not for judging tone. Our written parts already slow down by changing BPM, so this only matters for real recordings. The phaze project is MIT, so it could be used with its notice; a decent size job, low priority.
- **Pitch wheel (`pitchwheel.mjs`):** draws one octave as a circle; a note's angle is `0.5 - (log2(freq / root) mod 1)`, with dots for scale degrees and a dot per sounding note. Idea: a circular **tuner and scale-degree display** that shows the played pitch class and how far it is from each scale note, good for seeing intonation drift across a whole scale at once, and for the future ear-training drill. Tiny maths, easy to draw in SVG.
- **Node pool:** reuses audio nodes instead of making new ones (worklets get a grace period of 0.5 s before release). We make one `AudioBufferSourceNode` per note, which is cheap; not needed.
- **Sample maps:** a JSON file that names notes and their sound files, with the nearest sample re-pitched (same as our sampler). Nothing new.
- **Skip:** pattern language and mini-notation, live code editor, synth and effects engine, MIDI/OSC/serial/gamepad/Hydra bridges, desktop app, embed.

### Live Music Coder (github.com/arnoldwender/wm-prototyp-live-music-coder, mixed licence) - deep scan done
A browser and macOS live-coding music editor built on Strudel, Tone.js and plain Web Audio: code editor, node-graph view of the code, seven visualisers, MIDI keyboard input, sessions and examples, recording. **Mostly a wrapper around other people's engines (Strudel, Tone.js), which we already reviewed**, so little of it is new. Licence: the whole app is AGPL-3.0 (because it uses Strudel); some files the author wrote are separately MIT (audio context, analyser, recorder, sample import, orchestrator, MIDI utilities, i18n, persistence). Piano roll, pitch wheel and the Strudel adapter are AGPL. Ideas only. Read: README, `LICENSING.md`, the file tree, `analyzer.ts`, the top of `recorder.ts`, `compose-mode.ts`, `pianoroll.ts` and `colors.ts` comments. Not read: the editor, node graph, orchestrator, MIDI learn, MIDI keys, sessions.
- **Its audio code is thin.** "Beat detection" is just RMS above 0.3; "dominant frequency" is the loudest FFT bin; the recorder is `MediaRecorder` to WebM (WAV only in the desktop app). All weaker than what we have; nothing to take there.
- **Piano roll details worth copying as ideas (not code):**
  - a **velocity lane** under the roll (for us: a lane showing how far each note was from pitch in cents, or its loudness; the grade colours already show it, a lane would show the number);
  - **beat grid that gets finer as you zoom** (bar, half, quarter, eighth, sixteenth, each tier dimmer);
  - **click a note to hear it** (audition) in the roll;
  - piano key sidebar with real black-key shapes; notes get a glow while they sound. We already light keys and name notes; the zoom grid and click-to-hear are new for `js/app/falling-roll.js`.
- **Pitch wheel, spiral, punchcard** visualisers: same pitch-wheel idea already noted from Strudel; the spiral (time as angle, age as radius) is a pretty picture of a long scale or practice session but low value.
- **MIDI compose mode:** play a keyboard and notes are written into the editor, chords grouped by a 20 ms window, new line every N notes, with undo. Same idea for us in another form: **play a short phrase on the violin and have the app write it into a piece** (the Recorder already makes a Sheet from a take; "Save this take as a piece" into the library or Drive would close the loop). Medium size, depends on Recorder note quality (already benchmarked).
- **Colour-blind safe palette (real gap in our app).** It uses an Okabe-Ito palette so engine colours stay distinguishable for colour-blind users. Our grade colours are green `#34d399`, amber `#fbbf24`, red `#f87171` (`css/app.css`), and I found no colour-blind option or `prefers-contrast` support. About 1 player in 12 men cannot tell red from green, and our in-tune / out-of-tune notes, level bar and result bands rely on exactly that. Fix idea: a Settings switch for a colour-blind-safe set (blue / orange / vermillion, Okabe-Ito) used by every grade colour, plus a shape or label cue (a tick or an arrow for sharp and flat). Small to medium; mostly CSS variables and a few places that hard-code colours; check with a colour-blindness simulator.
- **Crash recovery for work in progress.** It autosaves the session to IndexedDB and restores it after a crash. Our Recorder keeps a take only in memory (`capPush` in `recorder.js`; I found no IndexedDB use there), so a reload, a phone killing the tab, or a crash loses a long take. Idea: write the take to IndexedDB in chunks as it is recorded and offer "Restore last recording" at the next start. Small to medium; worth doing for long practice sessions.
- **Share by link with no server:** the whole code is compressed into the URL (lz-string) with a confirmation before running someone else's code. For us: **a link that carries a run result or a practice setup** (instrument, scale, BPM, score, notes to fix) so a student can send it to a teacher with no account and no upload; fits the planned teacher report. Keep the data small and say plainly what is in the link.
- **Other:** solo and mute of layers by editing the code (already noted as part mute/solo); two tabs kept in time by leader election over `BroadcastChannel` (no use for us); German, English and Spanish with lazy-loaded languages (we are English only; a future option); four editor themes (we have light/dark).
- **Skip:** code editor, node graph, engines, sessions library, Gist saving (we have Drive), the macOS shell.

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
| CREPE as an optional offline engine (high notes fall back to yin) | CREPE | medium-large | low until a benchmark shows a gain; check model download size first |
| Peak-confidence, local weighted average and Viterbi decoding ideas in our own code | CREPE, pYIN | medium | same idea as the smoothing row |
| Open ABC tunes (own reader, ABC to MusicXML) | abcjs | medium | high for violin: free fiddle and folk repertoire |
| Nearest-note picking when tapping the staff | abcjs | small | small |
| Export Hear piece as WAV or MIDI (offline render, own sampler) | abcjs, spessasynth | small | small |
| Proper sound for other instruments (cello, flute...) via a small SF3 bank | spessasynth_lib | medium | small to medium; download size unverified |
| Start at first note, loop count in Hear piece | spessasynth_lib | small | small |
| Resume audio after an iOS interruption (state `interrupted`, tab visible again) | Howler.js | small | medium on iPhone, needs a phone check |
| Suspend audio when idle (battery) | Howler.js | small | small, careful with timing |
| Replace the recording tap (`ScriptProcessorNode`) with an AudioWorklet recorder, old node as fallback | AudioWorklet | small | medium: no gaps in recordings, removes a deprecated API |
| Frames stamped with the audio clock from a worklet (and `yin` in a Web Worker) | AudioWorklet | large, risky | high for timing accuracy; simplifies pracDt/fixedRate; needs full ratchet + real-sound tests |
| Level meter and clipping measured in the worklet | AudioWorklet | small | small |
| Line a free-tempo take up with the score (onset envelope + FFT cross-correlation, offset + tempo ratio + confidence) | Fretfall sync.js | medium-large | high: scoring without the click; also Lab and timing check |
| Trainer for pieces: loop a bar range or phrase, speed up on clean passes (reuse core/trainer.js) | Fretfall, our Scale Trainer | medium | high |
| Phrase bars with difficulty colour from our own bar results; drag to loop phrases | Fretfall | medium | medium |
| Automatic hand position by dynamic programming (guitar and ukulele first; violin needs its own rules) | Fretfall fingering.js | medium | medium |
| Count-in twice as long at 120 BPM and above | Fretfall | small | small |
| Clock bridge: use `getOutputTimestamp()` (measured output position) instead of the `outputLatency` guess for cursor and beat dots and for `systemLagMs` | Strudel | small-medium | medium: more exact sync; provable with tests/sync.js |
| Circular pitch-wheel display of intonation across a scale | Strudel | small-medium | medium, also for ear training |
| Slow a recorded take or clip without changing pitch (overlap-add worklet, MIT "phaze") | Strudel | medium | small-medium, fair quality on violin |
| Colour-blind safe grade colours (Okabe-Ito) plus a shape or label cue, as a Settings switch | Live Music Coder | small-medium | high for accessibility: our in/out-of-tune colours are red and green |
| Crash recovery: save an in-progress recording to IndexedDB in chunks, offer Restore at next start | Live Music Coder | small-medium | medium-high for long takes |
| Share a run result or practice setup as a compressed link (no server) | Live Music Coder | medium | medium; fits the teacher report |
| Piano roll: finer grid on zoom, click a note to hear it, cents-or-loudness lane | Live Music Coder | small-medium | small-medium |
| Save a played take as a piece (Recorder to library or Drive) | Live Music Coder | medium | medium |
| Ear-training drill | LenMus | large | high (new feature) |
| Guitar Pro import | alphaTab | large | high for guitar and ukulele |
