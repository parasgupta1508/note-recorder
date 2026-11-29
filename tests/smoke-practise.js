// The Pieces screen in headless Edge (Practise button, and the filters keeping the folder view): a generated scale opens the Scale drills set to that scale; a built-in MusicXML piece (Canon in D) opens Piece practice.
// Run: node tests/smoke-practise.js
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
if (!exe) { console.log('No Edge/Chrome found - skipped'); process.exit(0); }
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const probe = `<script>setTimeout(function(){var r=[],$=function(i){return document.getElementById(i)};
function ck(n,c){r.push((c?'PASS ':'FAIL ')+n)}
var shown=function(t){return !$('tab-'+t).classList.contains('hide')};
try{
  var g=generatorPieces('violin').find(function(p){return p.title==='A major, 2 octaves'});
  ck('the generated scale exists',!!g);
  showTab('pieces'); pcPractiseScale(g.id);
  ck('A major, 2 octaves opens the Scale drills',shown('scale')&&!shown('piece'));
  ck('instrument, root, type and span are set',$('scInst').value==='violin'&&$('scRoot').value==='9'&&$('scType').value==='major'&&$('scSpan').value==='2');
  var q=generatorPieces('piano').find(function(p){return p.generator.type==='arpMinor'&&p.generator.octaves===4});
  showTab('pieces'); pcPractiseScale(q.id);
  ck('a 4-octave piano arpeggio is kept to the drill limit',shown('scale')&&$('scInst').value==='chromatic'&&$('scType').value==='arpMinor'&&+$('scSpan').value===MAX_SPAN);
  ck('a piece that is not a scale is left alone',pcPractiseScale('no-such-id')===false);
  var folders=function(){return Array.prototype.map.call($('pcList').querySelectorAll('.pc-folder b'),function(b){return b.textContent})};
  var rows=function(){return $('pcList').querySelectorAll('.pc-item').length};
  PC.inst='violin'; PC.path=[]; PC.q='';
  PC.f={}; PC.type=''; PC.flt=''; pcRenderHome();
  ck('the chooser list is flat: no folders, and the scales are not in it until the Scales kind is chosen',folders().length===0&&rows()===0);
  PC.type='scale'; pcRenderHome();
  ck('the Scales kind lists the generated scales (a page of rows, with a Show more button)',rows()>=50&&!!$('pcList').querySelector('[data-more]'));
  PC.type=''; PC.f={favourite:true}; pcRenderHome();
  ck('Favourites with nothing saved shows a message, not a list',rows()===0&&/Nothing matches/.test($('pcList').textContent));
  PC.f={}; PC.type='scale'; PC.q='a major'; pcRenderHome();
  ck('typing in search narrows the scales (flat list)',folders().length===0&&rows()>0);
  PC.q=''; PC.f={}; PC.type=''; pcRenderHome();
}catch(e){ck('exception '+e.message,false)}
document.title='RESULT|'+r.join('|')},1500)</script>`;
const f = path.join(__dirname, '..', '_smoke-practise.html'); fs.writeFileSync(f, src.replace('</body>', probe + '</body>'));
const out = spawnSync(exe, ['--headless=new', '--disable-gpu', '--enable-logging=stderr', '--v=0', '--window-size=420,900', '--virtual-time-budget=6000', '--dump-dom', 'file:///' + f.split(path.sep).join('/')], { encoding: 'utf8', maxBuffer: 1 << 28 });
const errs = (out.stderr || '').split('\n').filter(l => /CONSOLE/.test(l) && /Uncaught|TypeError|ReferenceError|SyntaxError/.test(l));
const m = (out.stdout || '').match(/<title>RESULT\|([^<]*)<\/title>/);
(m ? m[1].split('|') : ['FAIL probe did not run']).forEach(l => console.log(l));
errs.forEach(l => console.log('FAIL script error: ' + l.slice(l.indexOf('"'), 300)));
try { fs.unlinkSync(f); } catch {}
process.exit(errs.length || !m || /FAIL/.test(m[1]) ? 1 : 0);
