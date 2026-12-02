// Screenshots of every main screen at phone / tablet / laptop / wide sizes (headless Edge). Look at them after any layout or theme change.
// Run: node tests/shot-shell.js <outDir> [tab,tab] [WxH,WxH]
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), out = process.argv[2] || os.tmpdir();
const TABS = (process.argv[3] || 'scale,piece,pieces,rec,tuner,analysis,settings').split(',');
const SIZES = (process.argv[4] || '390x800,820x1100,1366x768,1920x1080').split(',').map(s => s.split('x').map(Number));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json', '.svg': 'image/svg+xml' };
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No Edge/Chrome found'); process.exit(0); }
fs.mkdirSync(out, { recursive: true });
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
srv.listen(0, async () => {
  const port = srv.address().port, dbg = 9333 + Math.floor(Math.random() * 500), prof = path.join(os.tmpdir(), 'edge_shell_' + Date.now());
  const br = spawn(exe, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + dbg, '--user-data-dir=' + prof, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
  const done = code => { try { br.kill(); } catch {} srv.close(); setTimeout(() => process.exit(code), 300); };
  let tabs; for (let i = 0; i < 40 && !tabs; i++) { try { tabs = await (await fetch(`http://127.0.0.1:${dbg}/json`)).json(); } catch { await new Promise(r => setTimeout(r, 500)); } }
  if (!tabs) { console.log('browser did not start'); return done(1); }
  const ws = new WebSocket(tabs.find(x => x.type === 'page').webSocketDebuggerUrl); let id = 0; const pend = {};
  const send = (method, params = {}) => new Promise(r => { const n = ++id; pend[n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && pend[m.id]) pend[m.id](m.result); };
  await new Promise(r => ws.onopen = r); await send('Page.enable'); await send('Runtime.enable');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (const [w, h] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 });
    await send('Page.navigate', { url: `http://localhost:${port}/` }); await wait(1200);
    await send('Runtime.evaluate', { expression: `localStorage.setItem('tuner-players', JSON.stringify([{name:'Demo'}])); localStorage.setItem('tuner-profile','Demo')` });
    await send('Page.navigate', { url: `http://localhost:${port}/` }); await wait(2200);
    for (const t of TABS) {
      await send('Runtime.evaluate', { expression: `showTab('${t}')` }); await wait(500);
      if (process.env.VIEW) { await send('Runtime.evaluate', { expression: `(document.querySelector('#scView button[data-v=${process.env.VIEW}]')||{click(){}}).click()` }); await wait(600); }
      if (process.env.PROBE) { const v = await send('Runtime.evaluate', { expression: process.env.PROBE, returnByValue: true }); console.log(process.env.VIEW || '', JSON.stringify(v.result.value)); }
      const r = await send('Page.captureScreenshot', { format: 'png' }); const f = path.join(out, `${t}${process.env.VIEW ? '-' + process.env.VIEW : ''}-${w}x${h}.png`);
      fs.writeFileSync(f, Buffer.from(r.data, 'base64')); console.log('saved', f);
    }
  }
  done(0);
});
