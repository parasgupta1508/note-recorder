// Scale drills sidebar (laptop width) in headless Edge: docked, the note grid and scale list drive the real selects, the settings button folds it,
// below 1100 px it is still the drop-down. Run: node tests/smoke-sidebar.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No Edge/Chrome found'); process.exit(0); }
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
srv.listen(0, async () => {
  const port = srv.address().port, dbg = 9333 + Math.floor(Math.random() * 500), prof = path.join(os.tmpdir(), 'edge_side_' + Date.now());
  const br = spawn(exe, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  const done = () => { try { br.kill(); } catch {} srv.close(); setTimeout(() => process.exit(bad ? 1 : 0), 300); };
  let tabs; for (let i = 0; i < 40 && !tabs; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${dbg}/json`)).json(); } catch { await new Promise(r => setTimeout(r, 500)); } }
  if (!tabs) { console.log('browser did not start'); bad++; return done(); }
  const ws = new WebSocket(tabs.find(x => x.type === 'page').webSocketDebuggerUrl); let id = 0; const pend = {};
  const send = (method, params = {}) => new Promise(r => { const n = ++id; pend[n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend[m.id]) pend[m.id](m.result); };
  await new Promise(r => ws.onopen = r); await send('Page.enable'); await send('Runtime.enable');
  const wait = ms => new Promise(r => setTimeout(r, ms)), ev = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result.value;
  const load = async (w, h) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    await send('Page.navigate', { url: `http://localhost:${port}/` }); await wait(1000);
    await send('Runtime.evaluate', { expression: `localStorage.setItem('tuner-players', JSON.stringify([{name:'Demo'}])); localStorage.setItem('tuner-profile','Demo'); localStorage.removeItem('tuner-scside')` });
    await send('Page.navigate', { url: `http://localhost:${port}/` }); await wait(2000); await ev("showTab('scale'); 0"); await wait(500);
  };
  await load(1366, 768);
  const box = sel => `(()=>{const e=document.querySelector('${sel}');if(!e)return null;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return (s.display==='none'||s.visibility==='hidden'||+s.opacity===0)?null:[Math.round(r.left),Math.round(r.width),Math.round(r.height)]})()`;
  const side = await ev(box('#scSetPop')), vis = await ev(box('#scVis'));
  ok(side && side[1] >= 280 && side[1] <= 330, 'laptop: the settings are docked as a left panel ' + JSON.stringify(side));
  ok(vis && vis[0] > side[0] + side[1] - 5, 'the display sits to the right of the panel');
  ok(await ev(`!!document.querySelector('#scSetPop .sd-roots .sd-opt') && document.querySelectorAll('#scSetPop .sd-roots .sd-opt').length===12`), 'a 12-note root grid is built');
  ok(await ev(`document.querySelectorAll('#scSetPop .sd-dd-panel .sd-opt').length === document.querySelectorAll('#scType option').length`), 'the scale drop-down has every scale of the select');
  ok(await ev(`document.querySelector('#scSetPop .sd-dd-panel').hidden`), 'it is closed until opened');
  const order = await ev(`(()=>{const q=s=>Math.round(document.querySelector(s).getBoundingClientRect().top);return [q('#scInst'),q('.sd-roots'),q('.sd-dd'),q('#scSpan'),q('#scBpm')]})()`);
  ok(order.every((v, i) => !i || v > order[i - 1]), 'top-down order: instrument, root, scale, span, tempo ' + order);
  const before = await ev(`$('scType').value`);
  const stage0 = await ev(`(()=>{const r=$('scVis').getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})()`);
  await ev(`document.querySelector('#scSetPop .sd-dd-btn').click()`);
  ok(await ev(`!document.querySelector('#scSetPop .sd-dd-panel').hidden`), 'the drop-down opens');
  ok(JSON.stringify(stage0) === JSON.stringify(await ev(`(()=>{const r=$('scVis').getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})()`)), 'opening it moves nothing on the page');
  await ev(`[...document.querySelectorAll('#scSetPop .sd-dd-panel .sd-opt')].find(b=>b.dataset.v!==$('scType').value).click()`); await wait(300);
  ok(await ev(`document.querySelector('#scSetPop .sd-dd-panel').hidden`), 'choosing closes it');
  ok(await ev(`$('scType').value`) !== before, 'clicking a scale changes the real select');
  ok(await ev(`document.querySelectorAll('#scSetPop .sd-dd-panel .sd-opt.on').length===1`), 'exactly one scale is marked');
  { const s1 = await ev(`(()=>{const r=$('scVis').getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]})()`); ok(JSON.stringify(s1) === JSON.stringify(stage0), 'a new scale does not resize the display ' + JSON.stringify(s1)); }
  await ev(`document.querySelector('#scSetPop .sd-bpmq .sd-opt[data-v="120"]').click()`); await wait(200);
  ok(await ev(`$('scBpm').value`) === '120' && /120/.test(await ev(`$('scSetBpm').textContent`)), 'the 120 quick pick sets the tempo');
  ok(await ev(`document.querySelector('#scSetPop .sd-bpmq .sd-opt.on').dataset.v`) === '120', 'and is marked');
  await ev(`$('bpmUp').click()`); await wait(200);
  ok(await ev(`$('scBpm').value`) === '122' && await ev(`document.querySelectorAll('#scSetPop .sd-bpmq .sd-opt.on').length`) === 0, '+ steps from it and no quick pick is marked');
  ok(await ev(`(()=>{const a=getComputedStyle(document.querySelector('#scMode .on')).backgroundColor,b=getComputedStyle(document.querySelector('#scView .on')).backgroundColor;return a===b&&a==='rgb(232, 160, 39)'})()`), 'selected buttons share the one amber');
  await ev(`document.querySelectorAll('#scSetPop .sd-roots .sd-opt')[2].click()`);
  ok(await ev(`$('scRoot').value`) === '2', 'clicking a note sets the root');
  await ev(`$('scRoot').value='7'; 0`); await wait(700);
  ok(await ev(`document.querySelector('#scSetPop .sd-roots .sd-opt.on').dataset.v`) === '7', 'a root set by code (Random, Trainer, saved settings) shows in the grid');
  ok(await ev(`/C|D|E|F|G|A|B/.test($('scVisTitle').textContent)`), 'the scale heading follows');
  await ev(`$('scStart').click(); 0`); await wait(400);
  ok(await ev(box('#scSetPop')) !== null, 'Start practice does not close the panel');
  await ev(`$('scStop').click(); 0`);
  await ev(`$('scSetBtn').click(); 0`); await wait(500);
  ok(await ev(box('#scSetPop')) === null, 'the settings button folds the panel');
  const vis2 = await ev(box('#scVis')); ok(vis2 && vis2[1] > vis[1] + 250, 'folded: the display is wider ' + vis[1] + ' -> ' + (vis2 && vis2[1]));
  await ev(`$('scSetBtn').click(); 0`); await wait(500);
  ok(await ev(box('#scSetPop')) !== null, 'and opens again');
  await load(900, 1000);
  ok(await ev(box('#scSetPop')) === null, 'tablet: the settings are still the drop-down (closed)');
  await ev(`$('scSetBtn').click(); 0`); await wait(200);
  const pp = await ev(`(()=>{const r=$('scSetPop').getBoundingClientRect();return getComputedStyle($('scSetPop')).position+' '+Math.round(r.width)})()`);
  ok(/^absolute/.test(pp), 'tablet: it opens over the display ' + pp);
  await load(390, 800);
  ok(await ev(box('#scSetPop')) === null, 'phone: still the drop-down (closed)');
  done();
});
