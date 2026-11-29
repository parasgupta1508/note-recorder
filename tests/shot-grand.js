// Screenshots of the staff in Piece practice for a grand-staff piece, to look at the drawing (sharpness, brace, clefs, bars).
// A MusicXML score (tests/samples/tutorial-chopin-prelude.musicxml) and a MIDI file written out as MusicXML are opened, once with the simple staff and once with the engraved staff.
// Run: node tests/shot-grand.js <outfolder> [dpr]      (default folder tests/_shots, dpr 2). Needs Edge or Chrome. Looks at the pictures; it asserts only that the staff was drawn.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(__dirname, '_shots')), dpr = +process.argv[3] || 2;
fs.mkdirSync(out, { recursive: true });
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No Edge/Chrome found - skipped'); process.exit(0); }
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith(path.sep)) f += 'index.html'; if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, dbg = 9500 + Math.floor(Math.random() * 300), prof = path.join(require('os').tmpdir(), 'shot-grand-' + dbg);
  const br = spawn(exe, ['--headless=new', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, '--no-first-run', '--hide-scrollbars', '--window-size=1100,900', 'about:blank'], { stdio: 'ignore' });
  let tg; for (let i = 0; i < 60 && !tg; i++) { await sleep(300); try { tg = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find(t => t.type === 'page'); } catch {} }
  const ws = new WebSocket(tg.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && wait.has(d.id)) { wait.get(d.id)(d); wait.delete(d.id); } };
  const cmd = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const r = await cmd('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result.result.value; };
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: dpr, mobile: false });
  const errors = [];
  let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
  const load = async eng => { await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?x=${Math.random()}` }); await sleep(2500); await ev(`try{localStorage.setItem('tuner-pzeng','${eng}')}catch(e){}`); await cmd('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?y=${Math.random()}` }); await sleep(2500); await ev(`(function(){var f=document.getElementById('frName');if(f&&!document.getElementById('firstRun').classList.contains('hide')){f.value='Tester';document.getElementById('frForm').dispatchEvent(new Event('submit',{cancelable:true}))}})()`); };
  const shot = async name => { const el = await ev(`(function(){var b=document.getElementById('pzEngBox').hidden?document.getElementById('pzStaff'):document.getElementById('pzEngBox');b.scrollIntoView({block:'center'});var r=b.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`); await sleep(300); const s = await cmd('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, el.x), y: Math.max(0, el.y), width: Math.min(1100, el.w), height: Math.min(520, el.h), scale: 1 } }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.result.data, 'base64')); console.log('saved ' + name + '.png'); };
  const chopin = fs.readFileSync(path.join(__dirname, 'samples', 'tutorial-chopin-prelude.musicxml'), 'utf8');
  // a small piano piece as a MIDI file: right hand tune over a left-hand bass, with an eighth-note run, a chord, a tie over the bar line
  const L = [[72, 0, 1], [74, 1, 0.5], [76, 1.5, 0.5], [77, 2, 1.5], [79, 3.5, 0.5], [81, 4, 1], [79, 5, 1], [76, 6, 2], [48, 0, 4], [55, 0, 4], [43, 4, 2], [50, 4, 2], [47, 6, 2], [55, 6, 2]];
  const midiJs = `(function(){var n=${JSON.stringify(L)}.map(function(a){return {midi:a[0],start:a[1]*0.5,dur:a[2]*500}});return Array.from(writeMidi(n,{name:'Piano'}))})()`;
  for (const eng of ['0', '1']) {
    await load(eng);
    for (const [name, open] of [['chopin', `ppOpenBytes(new TextEncoder().encode(${JSON.stringify(chopin)}),'chopin.musicxml','file')`], ['midi', `ppOpenBytes(new Uint8Array(${midiJs}),'little tune.mid','file')`]]) {
      const good = await ev(`showTab('piece'),${open}`); ok(good === true, `${name}: opened`);
      await ev(`PW.view='staff';PW.key='';pwRender()`); await sleep(eng === '1' ? 9000 : 1000);
      const info = await ev(`({eng:!!(document.querySelector('#pzEng svg')),simple:!!document.querySelector('#pzStaff svg'),msg:document.getElementById('pzEngMsg').textContent,staves:PP.parsed&&PP.parsed.parts[0].staves,title:PP.title})`);
      console.log(' ', JSON.stringify(info));
      ok(eng === '1' ? info.eng : info.simple, `${name}: ${eng === '1' ? 'engraved' : 'simple'} staff drawn`);
      await shot(`grand-${name}-${eng === '1' ? 'engraved' : 'simple'}`);
    }
  }
  try { ws.close(); br.kill(); srv.close(); } catch {}
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
