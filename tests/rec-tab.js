// Free record's Tab view: where a recorded note is placed on the strings (tabPlace in js/app/chart.js, run here against the real core files) and what the shared tab builder draws.
// node tests/rec-tab.js        The drawing itself and the buttons are checked by looking at it in a browser.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ctx = vm.createContext({ console, Math, performance: { now: () => Date.now() }, setTimeout, clearTimeout, TextDecoder, window: { innerHeight: 800 } });
for (const f of [...html.matchAll(/src="(js\/core\/[^"]+)"/g)].map(m => m[1])) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
const chart = fs.readFileSync(path.join(root, 'js/app/chart.js'), 'utf8'), chrome = fs.readFileSync(path.join(root, 'js/app/player-chrome.js'), 'utf8');
const grab = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to));
vm.runInContext(grab(chart, 'function tabPlace', 'function drawTab') + '\n' + grab(chrome, 'function tabBuild', 'const tabScroll'), ctx);
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const run = (k, midis) => { ctx.prof = { k }; ctx.__m = midis; return vm.runInContext(`(() => { const st = (PRESETS[prof.k].strings).map(nameToMidi), b = ruleFor(prof.k).fingering === 'bowed'; return __m.map(m => ({ m, p: tabPlace(m, st, b) })); })()`, ctx); };

const vn = run('violin', [55, 57, 62, 69, 76, 84]);   // G3 (open G), A3 (1st finger on G), D4 (open D), A4 (open A), E5 (open E), C6 (high)
ok(vn.every(x => x.p && x.p.row >= 0 && x.p.row <= 3), 'violin: every note from G3 to C6 gets one of the four strings');
ok(vn[0].p.row === 3 && vn[0].p.label === '0', 'violin: G3 is the open G string (lowest row, label 0)');
ok(vn[2].p.row === 2 && vn[2].p.label === '0' && vn[3].p.row === 1 && vn[4].p.row === 0, 'violin: open D, A and E are on their own rows');
ok(/^[0-4·]$/.test(vn[1].p.label), 'violin: a fingered note shows a finger number (' + vn[1].p.label + ')');
const gt = run('guitar', [40, 45, 52, 64, 76]);
ok(gt.every(x => x.p && x.p.row >= 0 && x.p.row <= 5 && /^\d+$/.test(x.p.label)), 'guitar: notes get a string and a fret number');
ok(gt[0].p.row === 5 && gt[0].p.label === '0', 'guitar: low E is the open lowest string');
const uk = run('ukulele', [60, 64, 67, 69, 72]);
ok(uk.every(x => x.p && x.p.row >= 0 && x.p.row <= 3), 'ukulele: notes get one of four strings');
ok(run('violin', [20])[0].p === null || run('violin', [20])[0].p.row >= 0, 'violin: a note below the instrument does not crash');

ctx.__o = { pre: 'rc', W: 600, ppb: 90, vertical: false, n: 2, rows: 4, beatOf: i => i * 0.5, dq: () => 0.4, rowOf: i => i, label: i => String(i), name: () => 'A4', rowName: r => 'GDAE'[r], beats: 5, per: 100000, firstBar: 0, tag: 'x' };
const h = vm.runInContext('tabBuild(__o)', ctx), v = vm.runInContext('tabBuild(Object.assign({}, __o, { vertical: true }))', ctx);
ok(/id="rcHw"/.test(h.svg) && (h.svg.match(/class="hn"/g) || []).length === 2 && !h.vertical, 'horizontal tab: two notes, scroll group #rcHw');
ok(/id="rcHw"/.test(v.svg) && v.vertical && (v.svg.match(/class="hn"/g) || []).length === 2, 'vertical tab: two notes, scroll group #rcHw');
ok(/id="vwTab"/.test(html) && /id="rcTab"/.test(html), 'index.html has the Tab button and its box');
process.exit(fail ? 1 : 0);
