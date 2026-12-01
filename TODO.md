# To do (later)

- [ ] **Engines screen: rename "Test" to "Self-check" and add a short explanation.** The button (in `js/app/engines/ui.js`, `data-test`) runs `engineContract()`: a quick software check on made-up sound (A4 then C5, plus silence). It checks silence gives no notes, output format, same result twice, pitches inside the range, A4/C5 within 20 cents, and speed. It does not use the microphone and does not say which algorithm is better. Suggested line under the buttons: "Self-check: a quick test on a made-up sound to confirm the algorithm works. It does not use your microphone." The passed/failed messages (also in `ui.js`) should use the same word.
- [ ] Tuner: make the in-tune beep re-arm when the target note changes (today it only re-arms after about 1 s of silence).
- [ ] Optional: time-to-settle measurement in `tests/mic-loopback.js` for comparing against other tuner apps.
- [ ] Try MPM on real noisy-room recordings before suggesting it as a default.
- [ ] Engines screen: consider the label "Tuner & live pitch algorithm", because that choice also drives Practice and the Recorder's pitch.
- [ ] SwiftF0 (neural pitch): code exists but is switched off. Needs an ONNX runtime and the model file vendored under `vendor/`, then enabling `caps.live`/`caps.offline`.
- [ ] CREPE: not built (needs a model download). Only worth it if noisy rooms stay a problem.
- [ ] Compare the Tuner against SoundCorset (Android) on the same notes: settle time and steadiness.

## RESUME HERE (set 2026-12-01): accuracy first, then quality and new features
**When the owner says "resume", start with this section.** Full reasoning, numbers and every app review are in `docs/app-review-notes.md` (sections "Accuracy first" and "Recommended build order"). Priority from the owner: (1) accuracy, (2) efficiency and quality, (3) new features. Ideas only from other apps, never copy GPL, MPL or AGPL code. Back up to GitHub at the end of each set of changes.

**Measured on 2026-12-01 (what the plan rests on)**
- Synthetic ratchets are at their ceiling: `bench` 1.00, `strings` mean F1 0.988, `pitch-sweep` max error 2.5 cents (violin), `scale-scorers` pass. They cannot show gains any more; real sound is needed.
- `node tests/gold.js` (real speaker-to-microphone clips in `tests/audio/gold/`): frame pitch is fine (80 s violin clips: 95 to 99.8% within 50 cents). pyin and mpm are already in the registry and are no better than yin, so smoothing and CREPE experiments are low value.
- The weak spot is **finding the notes in long real violin performances**: note F1 0.35 to 0.59 (50 ms tolerance), 0.41 to 0.76 after removing the constant speaker-path delay of 0.13 to 0.18 s, 0.57 to 0.91 at 100 ms. Short 20 s clips read 0.82 to 0.94 once the delay is removed.
- **False alarms in silence** are 4 to 30% of silent frames on violin clips (room tail, noise).
- Compute is cheap (`yin` about 2.4 s per minute of audio); efficiency is not the bottleneck.

**Accuracy steps, in order** (run the ratchet in CLAUDE.md before and after any detection or grading change)
- [ ] 1. Put `tests/gold.js` under a ratchet: a saved baseline per clip (note F1 at 100 ms, f1s, false-alarm rate, frame accuracy) that only goes up, in `tests/baselines/`. Small. Do this first so later gains are provable.
  - **New real gold clip added 2026-12-01 (owner's YouTube link): `tests/audio/gold/ellie-violin-cmajor-1oct.wav` + `.truth.json`** (source https://www.youtube.com/watch?v=Gmg3sxJThVU, "C Major Scale - 1 Octave | Violin | Level 1", ElliePlaysViolin; untrimmed original and a 44.1 kHz copy are in `tests/audio/yt_Gmg3sxJThVU/`; all git-ignored, never commit). A real violin, close microphone, 43 s: C4 to C5 and back, twice (30 notes, slow pass about 1.1 s a note, faster pass about 0.8 s). The app finds all 30, each as the written note.
  - Measured: the player reads **about 7 cents flat overall** (median -7.1, p10 -15); **F4 averages about 14 cents flat in both passes** and **C5 about 22 flat** (-34 in the second pass); the rest are within about 10 cents. Good habit-feedback check: the coach should name F4 and C5 as flat and not call the whole scale wrong.
  - `gold.js` on it: yin 100% of frames within 50 cents, 96.5% within 20 (the player's own flatness, since the truth gives no cents), false alarms 4.1%; pyin 1.0% false alarms and note F1 1.00 (better than yin here); **mpm is worse on this clean real clip (18.8% false alarms, F1 0.40)**, so do not make MPM a default.
  - **Only 9 of the 30 note starts have a level rise** (the rest are smooth bow changes or slurs): a real test of slur onsets from pitch change (step 2).
  - Caveat: note starts and lengths in the truth file come from the app's own segmenter (normal mode) after checking pitch = written note for all 30; they were not checked by ear, so scoring the segmenter against them is partly circular. The frame pitch and false-alarm numbers are the trustworthy ones.
  - **Speaker version still to do (owner offered):** play the video through the PC speaker while the app records with the real microphone (`node tests/mic-loopback.js --mode listen --sec 60`, speaker volume up), save it as a second gold clip with the same notes shifted by the measured delay (about 0.13 to 0.18 s), and compare with the close-mic version to see what room and speaker cost.
  - **Second real gold clip added 2026-12-01 (owner's second link): `tests/audio/gold/abrsm-g2-violin-cmajor-scale-arpeggio.wav` + `.truth.json`** (source https://www.youtube.com/watch?v=VUhe3mebDps, "ABRSM Grade 2 | C Major - 1 Octave | Scale & Arpeggio | Violin Exam", Pui Vietrio; original in `tests/audio/yt_VUhe3mebDps/`; git-ignored). 52 s, 37 written notes: scale up and down (slow, about 1.5 s a note), the scale again (faster, about 0.7 s), then the arpeggio C E G C G E C.
  - **The pitch is unusually exact:** nearly every note within 1 cent of equal temperament, no vibrato at all, only 1 to 5 cents of jitter in the tracks. It may be a digital or pitch-corrected rendering, so use it as a clean reference and **not as a sample of human intonation** (unverified).
  - `gold.js`: pitch is near perfect (yin 99.9% within 20 cents, 99.0% within 10; false alarms 1.0%; pyin 0.0% and note F1 1.00; mpm again worse, 14.9% false alarms).
  - **A real note-finding miss, and a harness question to settle first thing:**
    - The app's segmenter in **normal** mode finds 38 notes but matches only **33 of the 37** written notes: **the top C5 of both scales is merged into the B4 after it** (one "B4" of 3.4 s and 1.5 s), because B4 to C5 is a smooth one-semitone step with no break in the sound; the descending B4 is lost with it. Extra short fragments appear too (G4 167 ms, C4 133 ms, a split A4). **Strict** misses the top C5 of the second scale as well. **Fast and auto (the Recorder's default) find all three C5 notes** (40 notes), so the default path is fine here; the other modes are not.
    - But `gold.js` runs the segmenter in fast mode and scores it **F1 0.11 at 50 ms, 0.25 at 100 ms, median shift -0.11 s** on this clip, while the notes look right in `realclip`. Likely causes, to separate before trusting any note-level number: (a) note starts on smooth legato pitch changes arrive 0.1 s or more late and unevenly (a real weakness, matters for the Recorder and any timing); (b) the truth starts here come from f0 windows that begin at the sample time (about 45 ms early); (c) harness settings differ from the app's. **This also means the earlier gold finding "note F1 0.35 to 0.59 on long violin clips" may be partly a harness or truth-timing effect: verify with a hand-checked clip (listen, mark starts by ear) before building on it.**
  - Both new clips have 30 and 37 notes of simple scales; they are the first real **human and demonstration** violin references we have, but they are not teacher-marked, so they cannot set grader constants (step 5 still needs the owner's marked clips).
  - **Playlist added 2026-12-01 (owner's third link, the ABRSM Grade 1 series by the same channel, https://www.youtube.com/playlist?list=PLULBdNgMMXnDQd3OI13utvzBfxv4A8ngB): 5 videos.** Downloaded and made into gold clips: **D major 1 octave** (`abrsm-g1-violin-dmajor-1oct`, 44 notes) and **A major 1 octave** (`abrsm-g1-violin-amajor-1oct`, 44 notes). The C major clip was rebuilt the same way (37 notes, starts +46 ms). **Not downloaded: E natural minor 1 octave (id 80IXNv9bR0M) and G major 2 octaves (id JNCcRIq_96Y): YouTube asked for a sign-in** (I did not pass the owner's browser cookies; ask first if wanted, or the owner plays them aloud / sends files). The first video (oN4fMEBnrYA, 6 s) is only an intro.
  - **Every exam clip has the same shape:** scale up and down slowly (15 notes, about 1.5 s each), the scale again faster (about 0.6 s each), the arpeggio up and down slowly (7 notes), then faster (7 notes); 44 notes for a scale-plus-two-arpeggios video, 37 for the Grade 2 clip with one arpeggio. The titles give the key and octaves, which is enough to build the truth automatically. **All three read machine-exact** (median 0 cents on nearly every note, no vibrato): treat them as clean references, not human intonation.
  - **Owner downloads clips himself (agreed 2026-12-01): drop them in `tests/audio/inbox/` (git-ignored, folder exists).** Any format works (WAV or FLAC best, MP3 or M4A at 128 kbps or more is fine, original WebM or MP4 also fine); do not re-encode. Name each file with the key, octaves and level, for example `g1-d-major-1oct.mp3`, `g2-g-major-2oct.mp3`, so the expected notes can be read from the name. For anything that is not a plain scale add a text file with the same name (what was played, level, any teacher comment). One scale per file, or give timestamps. Most useful: the owner's own phone recordings and other real players with a teacher's comment, because all three exam demonstrations so far are machine-exact.
  - **Tool to build more: `node tools/gold/make-scale-truth.js <videoId> <name> <rootMidi> <pattern S/A/m> "<title>" "<player>"`** (header explains it). It refuses and writes nothing if the found sequence is not exactly the written notes. To use it: download with `tools/lab/.venv/Scripts/python.exe -I -m yt_dlp --no-playlist --js-runtimes node -f bestaudio -o "tests/audio/yt_<id>/src.%(ext)s" <url>`, make `clip.f32` with ffmpeg (`-ac 1 -ar 44100 -f f32le`), then run the tool. Minor patterns need a check of its `m` and `a` letters.
  - **`gold.js` on the three exam clips (pitch near perfect: 99.9 to 100% within 20 cents, 98.6 to 99.4% within 10):**
    - **pyin has fewer false alarms in silence than yin on every violin clip so far (12 of 12, speaker clips included):** D major 0.0% vs 12.5%, A major 5.9% vs 9.3%, C major 0.0% vs 1.9%, Ellie 1.0% vs 4.1%, and 8 to 28% vs 10 to 30% on the long speaker clips, with the same pitch accuracy and a similar run time. Note F1 from the pitch track is also higher (pyin 0.96 to 1.00, yin 0.87 to 0.97). It is already in the registry (`f0/pyin`). **Candidate for the Recorder and file analysis on violin; the default stays yin until the owner approves a change** (CLAUDE.md). It is worse on piano and ukulele, so only violin. mpm is worse on every clean clip (15 to 45% false alarms).
    - **The classic segmenter (fast mode, as `gold.js` runs it) starts notes 0.13 to 0.19 s late on these smooth legato clips and scores F1 0.06 to 0.42 (0.22 to 0.44 after the shift is removed).** The truth starts are now corrected by +46 ms and the lateness got larger, so it is **not a truth-timing error: it is real** for smooth, long, slurred notes (the earlier doubt (b) is closed; (c) harness settings still to check against the app's real Recorder path, which uses auto mode). Matters for the Recorder's note starts and any timing taken from them; the drills use a different path (AttemptDetector), to be checked.
    - **yin octave slip at the top of the A major arpeggio:** a short A3 (about 120 to 200 ms, a x4 sub-octave error) appears twice right after A5 in the A major clip; the app's own auto mode lists it as a real A3 note (51 notes found for 44 written). A5 is 880 Hz, a normal violin note. Check the sub-octave guard in `yin()` (it handles f/2 and f/3; x4 may be missing) with `tests/pitch-sweep.js` and the gold clips.
- [ ] 2. **Detection report** on the real violin clips (no code changes): which notes are lost and why (fast notes, slurs, repeated notes, bow changes). Show the owner before changing anything. Then improve note finding using ideas from Violin Toolkit `assess.js`: onset from a level jump of 1.8x within the last 130 ms; onset from a pitch change for slurred notes (three frames agreeing within 30 cents); an order-preserving alignment of detected notes to the written notes with a lag-change cost. Judge by gold F1 and `--pieces`.
- [ ] 3. Cut false alarms in silence (gate and clarity rule on the gold clips) without raising missed notes.
- [ ] 4. **Real-piece check. Silent software run done 2026-12-01: 10 of 12 takes FAILED its own checks.** Command: `node tests/mic-loopback.js --mode speaker --direct --pieces` (about 10 minutes; re-run to regenerate the log). The summary below comes from a helper's notes on the log, not a full read. What failed across the takes:
  - **Notes found under the 85% needed:** 172 of 206, 136 of 162, 33 of 57 and 28 of 57 in four takes.
  - **Score far from the score the playing deserved:** 77 vs 90, 71 vs 92, 52 vs 91 (one take scored 52 Below Pass where 91 was deserved); another scored 92 where 86 was deserved.
  - **Median pitch error too high** in two takes: 12.9 and 6.1 cents against 6 needed.
  - **"Spots to fix" named none of the three really-worst notes** in most takes (needs at least one in three).
  - **In-tune notes wrongly accused:** up to 6 (at most 1 allowed).
  - The best takes (41 of 41 and 95 of 95 found, median 0.4 to 0.9 cents) scored 92 Distinction. The violin partita (BWV 1004, VSCO recordings) also failed. Viola, cello and bass parts are skipped by design.
  - Then repeat with the speaker and the owner at the PC. Known earlier: Mozart K. 155 84% vs 85% needed; Joplin 3 octave errors and 18 of 195 missed; notes under 100 ms apart found about 40%.
- [ ] 5. **The owner supplies real violin clips with a teacher's marks** (TODO "current main objective" items 1 to 5). Measure each clip's own pitch offset first, check clean playing gets Merit or Distinction, never tune to one clip. This replaces the synthetic-only grader constants (6 cents full marks, tone wobble, 0.08 beat grace).
- [ ] 6. Free-tempo scoring (a piece played with no click): order-preserving alignment of onsets to score notes, local time warp, a confidence figure (Violin Toolkit `assess.js`, Fretfall `sync.js`). After steps 2 and 5.
- [ ] 7. Smaller accuracy items: octave errors on piano (Joplin); just/Pythagorean zone following modulations (one tonic today); Wait mode clarity and listening share; headphone delay unknown; AudioWorklet recording tap (no dropped blocks) and frame times from the audio clock.

**Quality and efficiency, after accuracy** (small first)
- [ ] Coach text with hand cues and finger numbers ("a semitone high, 2nd finger"; sharp: finger back toward the scroll, flat: forward toward the bridge), covered by `psFeedbackCheck`.
- [ ] Colour-blind safe grade colours (Okabe-Ito) plus a shape or label cue, as a Settings switch.
- [ ] Resume audio after an iOS interruption (`interrupted` state) in `getCtx()`; needs a phone check.
- [ ] Recording crash recovery (save chunks to IndexedDB) and an AudioWorklet recording tap with the old node as fallback.
- [ ] Cursor and beat dots timed from `getOutputTimestamp()`; prove with `tests/sync.js`.

**New features, after that** (order and details in the notes file): Pitch Check disc per string on the Fingerboard; piece stage, goal tempo and a Trainer for pieces; "Today's plan" card; violin fingering planner; silent bars in the click and single-string drills; automatic practice minutes and syncing history to Drive; ABC and Guitar Pro readers and offline score scanning (Audiveris); ear-training drill and solfege names. Owner decisions pending: the AI photo reader (cost, key, privacy), the camera posture check (about 17 MB), optional AI-written feedback, extra instrument sounds, which built-in tunes may be added.

**Already done from the reviews:** Scale Trainer spaced review (v147), worker-driven scheduler and click (v148).


## CURRENT MAIN OBJECTIVE: violin scale detection, evaluation and habit feedback (set 2026-11-30)

**Read this first.** The owner's goal: detect a violin player's scale accurately, grade it well, and tell the player which *habits* to fix. **Violin only for now** (guitar and ukulele stay as they are, do not break them). Everything is still tested on synthesised or speaker-played sound; real violin playing is the missing check.

**What the owner has:** a list of YouTube links of real players playing **Trinity standard scales** (to be pasted in a later message; ask for them if they are not in the repo). The owner sees them as **references** (good playing, not graded marks).

**Ground rules**
- Clips are copyrighted: keep them in `tests/audio/` only (git-ignored), never commit them or put them in `data/`. Do not paste links or audio into committed files; keep a local-only list in `tests/audio/links.txt`.
- Fetching: the Lab helper (`tools/lab/`, setup `node tools/lab/setup.js`) uses yt-dlp (`python -m yt_dlp` from `tools/lab/.venv`) and ffmpeg. Decode to mono float32 at 44100 Hz: `ffmpeg -i x.mp3 -ac 1 -ar 44100 -f f32le x.f32`, then `node tests/realclip.js x.f32` (Live detector). `tests/gold.js` runs every clip that has a `.truth.json` through each f0 and segmenter engine.
- Real recordings may not be at A440 and a video may be sped up: **measure the clip's reference pitch (median offset in cents against equal temperament) before judging any note.**
- A Trinity-standard clip is "should score well", not "must score 90". Do not tune the grader to hit a number from one clip.
- Never make detection worse: run the ratchet (`node tests/bench.js`, `node tests/strings.js`, `node tests/scale-scorers.js`) for any change to `yin`, `Segmenter`, the grader or the coach. Details are in CLAUDE.md "Never make detection worse".
- Code map: detector `js/core/pitch.js` (`yin`), notes `js/core/segmenter.js`, scale grade `js/core/evaluation.js` and `js/core/engines/scorer-practical.js` (Auto = Practical), violin allowances `js/core/instruments.js`, feedback `js/core/coach.js` and `summariseRun` / `coachReview` (`js/app/scale-history.js`, `js/core/scoring.js`), per-note timing habit for pieces `ppHabits` (`js/app/piece-engine.js`).

**Tasks (pick from here; do them in this order)**
- [ ] 1. **Collect the references.** Get the links and, for each, the scale, key, octaves, bowing (slurred or separate), tempo or grade, and whether the video is a clean solo. Fetch with the Lab helper, trim to the scale, decode to f32 in `tests/audio/`. Note a clip's reference pitch.
- [ ] 2. **Detection report on the real clips (no code changes).** Per clip: notes found against the notes the scale should have (count, order, octave errors, split or merged notes), onset times against the expected rhythm, pitch spread in cents per note. Compare `yin`, `classic` and Basic Pitch. List where detection fails (shifts, string crossings, slurs, vibrato, harmonic confusion). Show the report to the owner before changing anything.
- [ ] 3. **Does the grader reward good playing?** Feed each reference clip through the real Scale drill path (the speaker test has a `--direct` silent mode; a file path may need a small adapter) and record the three marks and the total. A clean violin scale should land in Merit or Distinction. If not, find which pillar costs the marks (pitch, fluency, tone) and whether the rule is too strict for violin (12-cent allowance, just/Pythagorean allowance, vibrato wobble, hold time).
- [ ] 4. **Measure real-player norms** from the references: cents spread of a good violinist per scale degree (sharp leading note, high notes), vibrato rate and width, note-to-note evenness. Use them to check or adjust the Practical grader and `instruments.js` violin constants (the constants are the app's model, not an official mark scheme).
- [ ] 5. **Flawed clips for the low end.** References only cover the top. Make flawed versions from a reference (one note flat or sharp by 20 to 40 cents, one rushed or late note, a wrong note, uneven tempo) or ask the owner or a teacher for deliberately flawed takes with their own notes on what is wrong. Check that scores drop and that the feedback names the planted fault in the right direction.
- [ ] 6. **Habit feedback from patterns across notes and runs.** `coach.js` already uses earlier runs. Add habits the data can support: a degree or string that is always sharp or flat, rushing on the way up and dragging on the way down, slowing before a shift, uneven string crossings, drifting tempo. Each habit needs a threshold, a plain sentence and one concrete thing to practise, ordered by the points it costs. Add tests with planted habits (as `psFeedbackCheck` does) so a habit is only named when it is really there.
- [ ] 7. **Real speaker and microphone check** with the owner's violin (see "Where things stand" below).

**Ideas taken from other apps (decided not to do): a MIDI import options panel (QuickStave). Possible later: Web MIDI keyboard input; a stored latency per audio or MIDI device (Flat does this for MIDI output).**

## Scale evaluation follow-ups

- [ ] Check the rubric against real microphone recordings (violin, guitar, ukulele, piano) and tune the constants in `js/core/evaluation.js` (6 cents full marks, tone wobble allowance, the 0.08 beat grace on pulse). Synthetic frames only so far.
- [ ] Coach: add rules for string crossings and position shifts once the position model knows which notes are shifts.
- [ ] Notation: a bass clef for low piano scales, and a grand staff view; guitar is written an octave above where it sounds.
- [ ] The Recorder's new fingerboard model (`js/core/fingerboard.js`, other session) overlaps `visPlace` in `js/core/visual.js`: merge them when that work lands.
- [ ] Progress per instrument and the three measures (below) should read the new scored runs as the "Full scale" measure.

## Progress screen (before building, ask the owner to confirm the details)

- [ ] **Progress per instrument.** A player can track progress separately for each instrument (violin, guitar, ukulele, piano/chromatic, voice). Add an instrument selector on the Progress screen.
- [ ] **Three measures per instrument:** **Note**, **Full scale**, **Piece**. The Progress screen needs a selector for these three.
- [ ] **Compare compares like with like:** the same measure on both sides (a note against a note, a scale against a scale, a piece against a piece).
- [ ] **Progress over time on three graphs:** one for Note, one for Scale, one for Piece.
- [ ] Ask the owner for the changes they want in Progress as the work goes (what to plot, which score, date range, what "same metric" means for a piece), instead of guessing.

## Settings clean-up

- [ ] **Instruments:** remove the extra instruments. Keep only violin, guitar, ukulele, piano/chromatic and voice.
- [ ] **Consolidate Microphone, Accuracy check and Detection.** They overlap and are confusing now. Merge them into one clearer structure (suggestion to confirm with the owner: one "Listening" group with the mic and calibration, an "Accuracy" check, and the detection presets in one place).

## Scales: two places today

- [ ] **Scales can be learned and practised in two places** (partly settled: Practise on a generated scale in Pieces now opens the Scale drills set to that scale, so Pieces no longer has its own scale player; progress counting towards one "Full scale" measure is still open): the built-in scale pieces in the Practice menu (the library packs, for example for violin) and the separate Scale drill. Decide with the owner whether to merge them, or keep both with clear roles. Questions to ask: which one is the main way to practise a scale; should progress from both count towards the same "Full scale" measure in Progress; should the Practice menu's scales open the Scale drill instead of a second player.

## Piece practice follow-ups

- [ ] Try it on a real violin, guitar and piano piece with the microphone (so far only synthetic frames and the structure of real GitHub files were checked). Check the staff, the fingerings and how Tempo-locked feels on a piece with fast notes.
- [x] Repeats and 1st/2nd endings are unfolded by `parseMusicXml(text, { expandRepeats: true })` (`repeatOrder`, `node tests/repeats.js`) and Piece practice uses it (bar numbers are the played order). The engraved staff is off for such scores (it cuts by printed bar numbers; `pwEng()`); making it work on unfolded bars is still to do. Canon in D goes from 265 to 529 notes (27 to 51 bars), so it opens on the first 400 notes; consider a "Follow repeats" switch.
- [ ] D.C. / D.S. / coda jumps and grace notes: the parser still skips them (`js/core/musicxml.js`).
- [x] Restart recovery in Piece practice (Tempo mode): two wrong notes that repeat an earlier stretch are taken as a restart (`ppFindRestart`, `peRestart`); the place and the clock move there, the restart costs one retry on its first note and the result says how many. Pieces only. Not run yet against `--pieces` (real recordings): do that before relying on it. Wait mode needs nothing.
- [ ] Follower extras: a restart in the middle of a repeat is matched to the nearest earlier copy only; D.C. / D.S. jumps are not followed.
- [ ] Staff: beams, ties and slurs, a bass clef and a grand staff for piano, and spacing in proportion to note length (today every note gets the same width).
- [ ] Violin hand position: `ppPositions` picks the lowest position that reaches each note and stays while it can; use the score's own fingering marks (`<fingering>`) when they exist.
- [ ] Wait mode with accompaniment (today the other parts play in Tempo mode and "Hear piece" only).
- [ ] Let a piece open from the Pieces tab with a "Practise with scoring" button, so the two screens share one list.
- [ ] The Staff, Tab, Fingerboard and Piano roll exist twice now (`scale-visual.js` and `piece-visual.js`), as do the two engines. When the owner agrees, share the drawing code (a parameterised view) instead of keeping two copies in step.
- [ ] Per-piece progress in the Progress tab and in the backup file: piece runs are in `localStorage` (`tuner-piece-runs-v1`) only. Needs a decision with the owner, because the Progress tab and the backup belong to the Scale drills history.
- [ ] The local checkout of `main` was 18 commits behind GitHub and holds an unfinished experiment (Recorder views Staff/Tab/Fingerboard/Roll: `js/core/fingerboard.js`, `instrument-views.js` missing). The Scale drills now have these displays, so decide whether that experiment is still wanted before it is merged or deleted.
- [ ] Grand staff: beams between the two staves, notes that cross between staves keep the split at middle C.
- [ ] Add the piece favourites, tags and tag names (`tuner-piece-meta-v1`, `tuner-piece-tags-v1`) to the backup / restore file.

## Evaluation audit follow-ups (deferred on purpose)

- [ ] **Progress charts must not mix graders.** `histRecord` stores which grader scored a run (`eng`), but `histTrend` ignores it, so switching between Strict and Practical makes a chart jump by up to 20 points. Plot or filter by grader.
- [ ] **Web MIDI input** for keyboards (`navigator.requestMIDIAccess`; not on iOS Safari). It could feed `onAttempt({ t, midi, cents, hz })` for single notes; polyphonic chords need new matching, and the pitch pillar means nothing for a keyboard, so the weights need rethinking.
- [ ] **Latency-calibrated onsets, elastic tempo for pieces, AudioWorklet / Worker for the pitch loop.** The measured speaker-to-microphone lag is about 60 ms in software and about 220 ms through a laptop speaker and microphone; the scorer forgives a constant lag but the skip rule does not.
- [ ] **Teacher-marked calibration set.** Record real scales and pieces and have a teacher mark them, then tune the grader thresholds against those marks (the speaker test gives known-truth sound, not teacher opinion).
- [ ] **Speaker test on a quiet room with the volume raised.** The real-speaker run stops at "TOO QUIET" when the microphone barely hears the speaker; run `node tests/mic-loopback.js --mode speaker --gold` once the volume is up to collect the 20-30 clips.

## Evaluation audit: what was done, and what is still open

Done (see `CLAUDE.md`, "Grader rules"): fault penalty and weakest-link caps, bounded offset forgiveness, evenness-based pulse, the zone and free margin no longer stack, one fixed frame rate for the drills, clarity / held length / listening share stored per note, deep-dip detection of repeated notes in pieces, per-note history for pieces (newest 12 runs), the coach keys piece notes by place, the speaker test and the performance synthesiser.

- [ ] **Run the real speaker test with the volume up** and collect the 20-30 clips: `node tests/mic-loopback.js --mode speaker --gold` (it stops at "TOO QUIET" when the microphone barely hears the speaker). A small laptop speaker cannot play below about 230 Hz, so low guitar and violin notes are left out of its figures.
- [ ] **Wait for note does not store clarity or listening share** (`waitFrame` keeps no per-frame clarity), so the cleanliness part of tone and the "microphone heard only X%" notice only work in Tempo-locked mode.
- [ ] **Note length is only judged for bowed instruments in Tempo-locked mode** (plucked and struck notes decay by themselves).
- [ ] **Pieces: the just / Pythagorean zone uses one tonic** for the whole piece (`peCtx`), so it is wrong after a modulation. Needs the key signature per bar from `js/core/musicxml.js`. Pieces are also still reduced to the top line, and tempo is the constant one you choose.
- [ ] **Tone has no vibrato model**: wobble is the standard deviation of the smoothed frames. Vibrato rate and depth need a shorter window than 93 ms (a 6 Hz vibrato has a period of about 167 ms).
- [ ] **Measured and left alone:** the 93 ms analysis window finds 29 of 29 notes at 240 BPM on the synthesised violin, so no shorter window was added. Re-check on real clips.
- [ ] **Teacher-marked calibration** is still needed to tune the grader's numbers (the speaker test has a known truth, not a teacher's opinion).
- [ ] **Slurred repeats in scales and the Recorder** use the old rule (a pause of 3 frames); the level-dip rule is only on in pieces where the next written note repeats the pitch.

## Instrument sounds

- [ ] **Viola, cello, mandolin and bass** have no recordings of their own: viola and cello use the violin, mandolin and bass the guitar (`smpKey` in `js/app/sampler.js`). Add banks (VSCO 2 CE has a cello and viola) if those instruments are offered.
- [ ] **Steel-string guitar** (FreePats `FSS-SteelStringGuitar`, CC0) and a **violin pizzicato / spiccato** layer (VSCO 2 CE has them) would let a scale or piece use the articulation it is marked with.
- [ ] **The recorder's own playback** (`js/app/recorder.js`, `chart.js` note taps and the Tuner string buttons) still use the plain tone. They could use the recordings too.
- [ ] **Piano pedal and chords:** the piano bank has one velocity layer and no pedal, and a piece's accompaniment plays every note for its written length.

## Real pieces through the speaker test (silent mode, real recordings)

First run on 10 public-domain scores found that **quick notes are lost**: notes with under 150 ms to the next were found 10% of the time. The listening now adapts to the shortest written gap (`listenFor`): Maple Leaf Rag went from 38% to 72% of notes found, Mozart K. 155 from 57% to 82%. Full set after the fix (silent, real recordings), notes found: Corelli 93%, Haydn 91%, Beethoven 91%, Mozart 84%, Handel 84%, Bach 81%, Joplin 79%, Schumann 79%, Aloha Oe 98%, Foster 99%; 5 of 10 pass. Through the real speaker and microphone Corelli found 62 of 70 notes (median 2.4 cents, onset lag 267 ms against 100 ms silent). Still open:
- [x] About 10% of notes were missed even with 250 ms or more to the next note: they were repeats on a ringing piano (fixed with the re-strike rule) and notes needing 6 frames at 40 frames a second (fixed: the need is a length of time). Piano pieces: Schumann 100%, Bach 99%, Joplin 94%.
- [ ] **Mozart K. 155 (violin) is at 83% of its notes of 100 ms or more**: what is left are bowed repeats that the level dip does not show (the sampled violin's new note starts with a slow attack and no pitch for 50 to 100 ms) and very fast 16ths. Try the re-strike rule with a higher threshold on bowed notes, or an onset detector.
- [x] Notes under 120 ms that were not played back are left out of a piece's score, and the result says so (scales never have such notes).
- [ ] **Scale drills and the Recorder** do not apply that rule (scale notes are never that short); if a piece-like drill is ever added to the Scale drills it needs it too.

- [ ] **Notes under about 100 ms apart are still found only about 40% of the time**, and 100-150 ms about 70%. Ideas: onset detection from the level (not only from a steady pitch), a pitch track that keeps the previous note's pitch until the next is confirmed, and trying MPM (`f0-alt.js`) on these takes (it was best in noise).
- [ ] **Run the full 10-piece set after every change** to the detector or the attempt logic, and add a number to a baseline once it is stable (the speaker test is not a ratchet yet).
- [ ] **Piece practice still shows the test piece afterwards** (the screen is not put back as it was).

### Real-piece results after the fixes (silent mode, real recordings): 8 of 10 pass

Notes found: Foster 100%, Bach 100%, Schumann 100%, Aloha Oe 100%, Beethoven 93%, Corelli 93%, Haydn 90%, Handel 88%, Joplin 91%, Mozart 84% (of notes of 100 ms or more). Failing: Mozart K. 155 (84%, needs 85%) and Joplin (score 84 against 100: 3 good notes called wrong notes, and 18 of 195 notes missed). Through the real speaker and microphone: Corelli, Schumann (51/57, score 90) and Aloha Oe (38/41) pass; the others have not been run that way yet.

- [ ] **Run the real-speaker version of all 10 pieces and the 8 scale scenarios** (about 30 minutes of sound, quiet room, volume up): `node tests/mic-loopback.js --mode speaker --pieces --gold` and `--mode speaker --gold`. The gold clips so far (`tests/audio/gold/`, 15) are from the silent runs.
- [ ] **Joplin**: 3 to 5 good notes are called wrong notes (octave errors on low piano notes in quick passages); look at them with the frame trace (`trace` in the take file, `$TEMP`-style script in the git history of this TODO).

### Hand-added scores (Air on the G String, Can't Help Falling in Love, Canon in D, Bach Partita No. 2), silent, real recordings
Air on the G String violin 60/62 and piano 216/216; Can't Help Falling in Love piano 79/81, violin I 54/57, violin II 54/57, viola 63/63 (cello and bass skipped); Partita 279/293. Canon in D passes at 60, 80, 100 and 120 BPM after the short-note rule.
- [ ] **Cello and bass** need recordings (VSCO 2 CE has a cello section and a solo cello, CC0) and a speaker that can play below 230 Hz before they can be tested.
- [ ] **The whole Partita** is 22 minutes: only its first 75 seconds are run. Run later sections (the Chaconne is bars 1-257 of the last movement) with `--piece partita` and a bar range.

## Where things stand (evaluation and feedback, focus: violin, guitar, ukulele)

- Silent runs with the real recordings and the Practical grader: the 10 scale scenarios pass (9 of 10 before the last threshold change; the tenth was a pitch limit), including three planted faults. Feedback names the worst notes, in the right direction, and says so when the whole scale sits sharp or flat or the player is ahead of / behind the click.
- [ ] **Grand piano for playback.** The app plays an *upright* piano (FreePats Upright Piano KW, CC0). The YDP Grand Piano (Yamaha Disklavier Pro, Zenph Studios, CC BY 3.0, 36 MB SF2) is downloaded and `tools/samples/sf2.js` plus the `ydp/` option in `tools/samples/build.js` are written, but the bank is **not built or switched on yet**. When it is: run `node tools/samples/build.js <folder> piano`, update `data/samples/README.txt` and add a visible credit line in the app (CC BY needs attribution), then `node tests/sampler.js`.
- [ ] **Real speaker and microphone run of the scales and the violin / guitar / ukulele pieces** (about 30 minutes, quiet room, volume up): `node tests/mic-loopback.js --mode speaker --gold` and `--mode speaker --pieces --gold`. Not done yet with the new feedback checks.
- [x] Timing through real hardware read about 120 to 270 ms too high. Now measured at the start of every Tempo-locked run with four real notes through the speaker (timing-calib.js): on this laptop 156 to 167 ms, and a good player's lag then reads within about 30 ms of the truth.
- [ ] **Timing check with headphones** is skipped (nothing is heard) and the app falls back to the browser's output latency; a Bluetooth headset's delay is then not known. A "tap with the click" step could cover that case.
- [ ] **The timing check cannot be switched off** in Settings (about 4 seconds before the count-in, once every 10 minutes).
- [ ] **Feedback for pieces is not yet checked as closely as for scales** (bars named, the coach's piece lines).
- [ ] `docs/audits/LATEST_AUDIT.md` was written at c24463a: say "give me full report" to refresh it.


- Merge `js/app/scale-visual.js` and `js/app/piece-visual.js` into one renderer (neck, tab, roll, readout, highway are near-identical; the staff differs: grand staff, note lengths, hand positions). The command bar and display chrome are already shared (`player-chrome.js`). Guard it with `smoke-piece.js` and a screenshot of both screens.
- [x] Piece practice result: octave slips named, notes cut short or held too long (bowed notes), "not played" caveat, and a per-note timing habit (`ppHabits`). Pieces only: the shared coach and the Scale drills are unchanged. Still to do for the Scale drills if wanted.

## Google Drive (js/app/drive.js)
- Built: optional Drive storage for pieces (Pieces dropdown) and per-player history.json. Needs the owner to create a Google OAuth Web client ID and paste it in Settings > Google Drive; not yet tested against real Drive.
- To do: piece runs are not keyed by player (all synced under the current player); Drive pieces are not cached offline; settings (tags, favourites) are not synced.
- Google sign-in: put the owner client ID in DRV_CLIENT_ID (js/app/drive.js); then players only tap Sign in with Google.
- Drive v124: uploads are renamed and filed as Pieces/<Instrument>/<Title>.<ext> with an owner tag; player folders made on add; reset/remove clears Drive history; list refreshes on return. Untested against real Drive. Ideas: piece runs keyed by player, Drive recordings, piece-score graphs.
- Progress > Piece scores view added (js/app/piece-progress.js). Piece runs were already keyed by player (p). Not yet checked in a browser with real piece runs.
- Later: Free record "Save to Drive" (recordings into Players/<name>/Recordings/, manual save because files are large); weekly backup file in Drive (also covers favourites and tags).
- Later (maybe): use a paired MIDI as the sound for Hear piece in Piece practice (today Hear piece always plays the score notes; the MIDI is used only by the Drive Listen button).
- Pieces screen v126: two tabs (Practise / Add pieces); sources On this device | Google Drive; Save to this device or Google Drive; Drive uploads are checked first (parse, 4+ notes, valid pitches, 1 s+, SHA-256 duplicate). YouTube link and Record audio stay visible, marked coming soon. Not looked at on a phone yet.
- Later: Free record Save to Drive; weekly backup file in Drive. (Dropped: paired MIDI for Hear piece, not worth the timing risk.)
- Menu v127: Scale drills, Piece practice, Add pieces first. Chooser pop-up with Score/MIDI/Scale filters (Audio chip disabled until audio import exists). Not looked at by eye yet.
- Chooser is Google Drive + This device only (v135). Dormant: the browser library list, generated scales, favourites and tags (Settings > Piece tags is now unused); remove or revive later. Maybe: save generated scales and arpeggios to Google Drive as MusicXML (js/core/scale-xml.js) if wanted.

- [ ] Scale Trainer: keep its per-scale progress (tuner-trainer-v1) in the backup file, and show the best clean tempo per scale in Progress.
- [x] MIDI opens in Piece practice (MIDI to MusicXML, `js/core/midi-xml.js`); engraved grand staff is the default and sharper (v146).
- [ ] MIDI to MusicXML: write tempo and time-signature changes, split overlapping notes into voices (today they are cut at the next onset), tuplets other than eighth-note triplets, grace and ornament detection. Add MIDI imported through Pieces (`pieceFromMidi`) to Practise as well (only Drive and Open file do today).
- [ ] Engraved staff: a repeat-expanded piece still falls back to the simple staff; the simple staff draws no ties, slurs or beams.

- Scale Trainer spaced review (done): each scale has a box, "Next scale due" jumps to the most overdue one. Ideas not done yet from Orfeo/LenMus: solfege note names, Step Through for Piece practice, ear-training drill, pYIN-style smoothing in yin, CREPE as an optional f0 engine.
- Ideas from reviewed apps (Orfeo, LenMus, CREPE, Sonic Visualiser, OSMD, Tone.js, alphaTab) are kept in docs/app-review-notes.md, to be built after all reviews.
- Build order from the app reviews (Stage 1 to 4) is at the end of docs/app-review-notes.md. Waiting for the owner to pick what to start.

## Inbox clips (teacher scales, 2026-12-01)
- `node tools/gold/inbox-to-gold.js [substring] [--write]` turns plain scale / arpeggio / chromatic mp3s from `tests/audio/inbox/` into gold clips (truth = notes written in the title, times from yin, refuses a clip that does not line up). `tools/gold/probe-inbox.js` prints the notes found. 40 clips written (ABRSM grades 2-5, Trinity grades 1-3, 6): all 40 run with `tests/gold.js`.
- First result over the 40: pitch is fine (rpa20 about 97.7 for yin, pyin, mpm). **Note finding is the weak part:** F1 yin 0.83, pyin 0.91, mpm 0.63, classic segmenter 0.20; false alarms yin 24%, pyin 16%, mpm 46%. Worst clips: the four Trinity grade 1 clips (F1 0.51-0.61, 11-17 extra short notes found), ABRSM G4 A minor melodic (0.54), Trinity G2 D minor arpeggio (0.71). yin octave slips: 0.07% overall, worst on the 2-octave clips (A minor melodic 0.7, Bb chromatic 0.6).
- Left for later, one kind at a time: double stops (thirds, sixths), bowing exercises, one-string / open-string exercises, partial scales, dominant and diminished 7th, the three long "Daily Practice" files (need cutting), Eb melodic minor G6 (refused: second pass has wrong notes), ABRSM G2 C major (already a gold clip).
- **`node tests/gold-grade.js [substring]`** grades the teacher clips (owner says they are 90%+ performances) with the Practical and Strict graders. Result: Practical gives 90-99 to all 40 (ABRSM 96-99), so the graders are not too harsh on good playing. Held notes (long tonic, held top note) must count as 2 beats in the timing fit, otherwise fluency reads 62-79: the harness did that wrong first. Lowest pitch pillars: Trinity G5 Eb major 2 oct (84), ABRSM G5 G minor harmonic 3 oct (89), Bb chromatic (92): look at the per-note cents there (player or detector?). The app's own Scale drill timeline has one beat per note, so a long tonic played as in an exam would count as late: decide whether the drill should allow a held first / last note.
- **Detection changes from the teacher clips (v149).** (1) `yin()` octave guard: also accepts the f/2 line at 3% of the reading's line when it stands 40x over the quiet bins (weak fundamental of low violin notes on a laptop or phone mic; `tools/gold/octave-study.js`: 128 of 223 octave-high frames fixed, 0 of 42,000 right frames broken; the old 10% rule fixed 1 and broke 6). (2) `AttemptDetector.fold` (Scale drill only, `practice.js`): up to 12 frames of an octave flip with no pause are the same note. New cases in `tests/attempt-detector.js`. Measured with `node tests/gold-drill.js` (the real drill listening on the 42 clips; `--nofold` compares): wrong notes 103 -> 80, clean clips 15 -> 18, written notes found 2767 -> 2764 of 2770. bench.js and strings.js: nothing got worse.
- **Still wrong in the clean clips (80):** short stray attempts at the edges of notes ("othergap" 29), neighbour notes 14, stray sounds 18 (some are the teacher's piano or a tuning A), octave 11. Next: look at the othergap cases (string crossing, bow release) and the lowest notes (B3 read two octaves up). Piece practice keeps `fold` off (octave leaps are written there); turn it on only when the piece has no octave leap.
- `tests/gold-drill.js` and `tests/gold-grade.js` need the git-ignored clips (`tools/gold/inbox-to-gold.js`); `tools/gold/inbox-to-gold.js` now merges the pieces of one note that yin splits and prefers a sustained run over a blip.
- **Engine comparison in the real Scale drill listening** (`node tests/gold-drill.js --engine=yin|pyin|mpm`, 42 clean teacher clips, 2,770 written notes, octave fold on): yin found 2764, wrong 80, repeated 20, clean clips 18; pyin 2761 / 86 / 15 / 13; mpm 2762 / 86 / 8 / 16. Frame by frame (as the live loop works) pyin has no edge over yin: its advantage (Viterbi smoothing across frames) only exists offline, and the drill reads one frame at a time. Offline note finding is where pyin was better (F1 0.91 against 0.83 in `tests/gold.js`). Rule stays: "auto" = yin until the owner approves a change.
- **Evaluation matrix** (`node tests/gold-matrix.js`, about 20 min; saves `tests/audio/gold/_logs/matrix.json`): 3 detectors x 6 conditions on the 42 teacher clips (2,770 notes). Clean, laptop-mic (`lowcut`), room noise 20 dB, reverb: all three detectors found 99.2-99.8% and the tuner read 97.8-99.7% of frames right: no detector wins, yin stays. Weak spots (same for all three): (1) wrong notes heard by the drill, 2.9 per 100 notes clean, 4.6-6.2 with a laptop mic; (2) heavy room noise (10 dB): drill found 92.5% (yin) / 94.8% (pyin) / 97.5% (mpm), tuner gives no reading for 31% of frames (clarity under 0.85), 0 of 42 clips clean; (3) quiet playing (-30 dB): drill found 95.6% (mid register 94.5%: the fixed gate 0.004; the tuner column ignores the gate in this harness, so its 99.7% there is too optimistic); (4) low register (up to D4) with a laptop mic: 98.4% found, 98.8% tuner. Not measured: Piece practice, real phone recordings, teacher-marked clips.
