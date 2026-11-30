// Scale Trainer rule (js/core/trainer.js): start slow, speed up only on steady clean playing, come down when it is too fast. node tests/trainer.js
const lib = require('./lib/load.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const run = (st, scores) => scores.map(p => { const r = lib.trainerStep(st, p); st = r.st; return r.action + ':' + st.bpm; });

let st = lib.trainerNew({ bpm: 60, goal: 72, step: 4 });
ok(st.bpm === 60 && st.goal === 72 && st.best === 0, 'a new scale starts where it is told');
ok(lib.trainerNew({}).bpm === lib.TRAIN.start, 'with no record it starts slow (' + lib.TRAIN.start + ')');
ok(run(st, [90, 90]).join() === 'stay:60,up:64', 'two clean passes in a row speed it up');
ok(run(st, [90, 70, 90]).join() === 'stay:60,stay:60,stay:60', 'a middling pass in between starts the clean count again');
ok(run(st, [90, 40, 90, 90]).join() === 'stay:60,stay:60,stay:60,up:64', 'a weak pass does not speed up, and two clean after it do');
ok(run(st, [40, 40]).join() === 'stay:60,down:56', 'two weak passes in a row slow it down one step');
ok(run(st, [40, 70, 40]).join() === 'stay:60,stay:60,stay:60', 'weak passes that are not in a row do not');
ok(run(lib.trainerNew({ bpm: 30, goal: 60 }), [10, 10, 10, 10]).every(x => x.endsWith(':30')), 'never below the minimum');
let s = lib.trainerNew({ bpm: 68, goal: 72, step: 4 }), seq = [];
for (let i = 0; i < 6; i++) { const r = lib.trainerStep(s, 95); s = r.st; seq.push(r.action + ':' + s.bpm); if (r.action === 'goal') break; }
ok(seq.join() === 'stay:68,up:72,stay:72,goal:72', 'goal reached after clean passes at the goal tempo: ' + seq.join());
ok(s.best === 72, 'best clean tempo is remembered');
ok(lib.trainerStep(lib.trainerNew({ bpm: 70, goal: 72, step: 4 }), 95).st.bpm === 70 && run(lib.trainerNew({ bpm: 70, goal: 72, step: 4 }), [95, 95])[1] === 'up:72', 'a step never goes past the goal');
ok(lib.trainerStep(st, NaN).action === 'stay', 'a missing score counts as a weak pass, not a crash');
ok(/goal 72/.test(lib.trainerSummary(st)), 'summary names the goal');

// spaced review
ok(lib.trainerBox(0, 'up') === 1 && lib.trainerBox(5, 'goal') === 5 && lib.trainerBox(3, 'down') === 0 && lib.trainerBox(2, 'stay') === 2, 'a scale moves up a box when sped up, back to 0 when slowed down, and stays on a plain pass');
const D = 86400000, now = 100 * D;
const due = lib.trainerDue({ a: { t: now - 3 * D, box: 1 }, b: { t: now - 3 * D, box: 3 }, c: { t: now - 10 * D, box: 2 }, d: { t: now - 1 * D, box: 2 }, e: null }, now);
ok(due.map(x => x.key).join() === 'c,a', 'only scales past their interval are due, the most overdue first: ' + due.map(x => x.key).join());
ok(lib.trainerDue({}, now).length === 0 && lib.trainerDue(null, now).length === 0, 'nothing practised yet means nothing due');
console.log(fail ? 'FAILED' : 'ALL PASS'); process.exit(fail ? 1 : 0);
