// Piece practice end to end in headless Edge: its own main-menu screen, a MusicXML score opened through the real screen, the instrument scan (one instrument: locked badge; several: a part
// list), the four displays, Tempo-locked and Wait modes with synthetic pitch frames (no microphone), the result and its history, the bar range, and the proof that the Scale drills are untouched.
// Run: node tests/smoke-piece.js
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), F = require('./lib/fixtures.js');
const browsers = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'];
const exe = browsers.find(fs.existsSync); if (!exe) { console.log('No Edge/Chrome found - skipped'); process.exit(0); }
const src = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const multi = JSON.stringify(F.etudeXml()), solo = JSON.stringify(F.etudeXml({ solo: true }));
const probe = `<script>setTimeout(function(){var r=[],$=function(i){return document.getElementById(i)};
function ck(n,c){r.push((c?'PASS ':'FAIL ')+n)}
function pick(id,v){$(id).value=v;$(id).dispatchEvent(new Event('change'))}
function fq(m,c){return noteToFreq(m,440)*Math.pow(2,(c||0)/1200)}
// feed one note: n frames at pitch f from time t (60 frames a second); the microphone loop hands each frame to pieceFrame
function play(t,m,c,n){for(var k=0;k<n;k++){pieceFrame(fq(m,c),t+k/60)}return t+n/60}
function quiet(t,n){for(var k=0;k<n;k++){pieceFrame(0,t+k/60)}return t+n/60}
var open=function(x,name){ppOpenBytes(new TextEncoder().encode(x),name||'etude.musicxml','file')};
try{
var defaultEng=PW.eng; PW.eng=false;   // the engraved staff is the default now; these checks are about the simple staff (and need Verovio over http), so it starts off here
// ---- the Scale drills, before anything: their state, to compare at the end
showTab('scale'); var scaleRuns=RUNS.length, scalePlan=JSON.stringify(sc.tl.map(function(n){return n.midi})), scaleHtml=$('tab-scale').innerHTML.length;
setGradeMode('strict', true);

// ---- the new main-menu item
var nav=$('nav-piece'); ck('main menu: Scale drills, Piece practice, Add pieces, Free record, Tuner, Progress, Settings, in that order; no Practice item',[].map.call(document.querySelectorAll('nav.tabs button'),function(b){return b.dataset.tab}).join()==='scale,piece,pieces,rec,tuner,analysis,settings'&&!$('nav-home')&&!$('tab-home')&&/Free record/.test($('nav-rec').textContent));
ck('the Scale drills is the first screen (nothing else is showing), and Tuner, Free record and Pieces are menu items, not cards on a Practice screen',!$('tab-scale').classList.contains('hide')===(tab==='scale')&&!document.querySelector('[data-go]'));
$('nav-scale').click(); ck('the Scale drills menu item opens the Scale drills and lights itself',tab==='scale'&&!$('tab-scale').classList.contains('hide')&&$('nav-scale').classList.contains('on'));
$('nav-rec').click(); ck('the Free record menu item opens the recorder and lights itself',tab==='rec'&&!$('tab-rec').classList.contains('hide')&&$('nav-rec').classList.contains('on')); showTab('scale');
showTab('piece');
ck('Piece practice shows its own screen, hides the Scale drills, and lights its own menu item',tab==='piece'&&!$('tab-piece').classList.contains('hide')&&$('tab-scale').classList.contains('hide')&&nav.classList.contains('on'));
$('ppChange').click(); ck('"☰ Pieces" in Piece practice opens the chooser pop-up',tab==='piece'&&!$('pcPop').classList.contains('hide')&&!$('pcHome').classList.contains('hide')&&!!$('pcTypes')); pcPop(false);
ck('it is not inside the Scale drills screen',!$('tab-scale').contains($('tab-piece'))&&!$('tab-piece').contains($('tab-scale')));
ck('before a piece is chosen: the player is already there (like the Scale drills) with Select piece and a search bar, and no helper text; Start is off; no GitHub or library listing anywhere',!$('pzPlayer').hidden&&!!$('ppChange')&&!!$('pzQuick')&&!$('pzEmpty')&&$('pzStart').disabled&&!$('pzLibSearch')&&!$('ppUrl')&&!$('plRepos')&&!document.querySelector('.set-group[data-g=piecelibs]')&&typeof ghParseUrl==='undefined');
$('ppChange').click(); ck('"Select piece" opens the chooser with three sources: Google Drive, Favourites and This device',tab==='piece'&&!$('pcPop').classList.contains('hide')&&[].map.call(document.querySelectorAll('#pcSrc button'),function(b){return b.dataset.s}).join()==='drive,fav,device'); pcPop(false);
ck('the chooser has "This device" (it opens the file picker), and the picker takes .musicxml, .xml and .mxl',!!document.querySelector('#pcSrc [data-s=device]')&&$('tab-piece').contains($('ppFile'))&&/\.musicxml/.test($('ppFile').accept)&&/\.xml/.test($('ppFile').accept)&&/\.mxl/.test($('ppFile').accept));
ck('the instrument list is the drills\\' four',[].map.call($('pzInst').options,function(o){return o.value}).join()==='violin,guitar,chromatic,ukulele');

// ---- Case B: several instruments
open(${multi});
var only=function(i){PP.hear=new Set([i+':1']);ppSelChanged()};
ck('several parts: every instrument is a chip, all ticked, the first part is shown at once',PP.sum.length===5&&ppActive()&&PP.idx===0&&!$('ppParts').hidden&&$('ppParts').querySelectorAll('button').length>=5&&$('ppParts').querySelectorAll('button.on').length===$('ppParts').querySelectorAll('button').length&&PP.hear===null);
ck('the chips name the instruments they found',/Violin/.test($('ppParts').textContent)&&/Guitar/.test($('ppParts').textContent)&&/Cello/.test($('ppParts').textContent));
ck('Start and Hear are available at once',!$('pzStart').disabled&&!$('pzDemo').disabled);
ck('with every part ticked the other parts are drawn: more staves in the Staff, more bars in the Piano roll',ppGhosts().length>=1&&$('pzStaff').querySelectorAll('.clef').length>1);
var tk=$('ppParts').querySelector('button[data-k="1:1"]'); tk.click();
ck('a chip can be switched off before practice, and the parts left stay ticked',PP.hear instanceof Set&&!PP.hear.has('1:1')&&PP.hear.has('0:1')&&$('ppParts').querySelectorAll('button.on').length===$('ppParts').querySelectorAll('button').length-1);
ppBeforeStart();
ck('Start practice leaves exactly one chip (the first ticked part)',PP.hear.size===1&&PP.hear.has('0:1')&&PP.selSaved instanceof Set&&ppGhosts().length===0);
ppAfterRun();
ck('the ticks come back when the run ends',PP.selSaved===undefined&&PP.hear instanceof Set&&PP.hear.size>1);
only(0);
ck('choosing the violin part loads it: instrument, badge, notes',ppActive()&&$('pzInst').value==='violin'&&!$('pzInst').disabled&&/Violin/.test($('ppBadge').textContent)&&PE.tl.length===8&&!$('pzPlayer').classList.contains('pp-pick')&&!$('pzStart').disabled);
ck('tempo and beats come from the score',+$('pzBpm').value===100&&$('pzSig').value==='4'&&PE.bpm===100);
ck('violin controls: bowing and position',!$('pzBowWrap').hidden&&!$('pzPosWrap').hidden&&$('pzBow').options.length===4&&$('pzPos').options.length===5);
ck('default display is the Staff with the instrument under it',PW.view==='staff'&&PW.showNeck&&!$('pzStaff').hidden&&!$('pzNeck').hidden);
ck('the staff has the key signature (2 sharps), bar lines from the score, an accidental only for the Bb (the F# is in the key)',$('pzStaff').querySelectorAll('.ks').length===2&&$('pzStaff').querySelectorAll('line.bar').length===3&&$('pzStaff').querySelectorAll('.acc').length===1);
ck('half and whole notes are open heads (3 of 8: A half, G whole, D whole)',$('pzStaff').querySelectorAll('.nh .hole').length===3&&$('pzStaff').querySelectorAll('.nh').length===8);
ck('the title shows the piece',$('pzVisTitle').textContent==='Etude'&&$('pzDemo').textContent==='▶ Hear piece');
document.querySelector('#pzView button[data-v=tab]').click(); ck('Tab view: one box per note',!$('pzTab').hidden&&$('pzTab').querySelectorAll('g.hn').length===8);
var hw1=$('pzTab').querySelector('#pwHw g.hn[data-i="4"] rect'); ck('Tab places notes by beat, not by number: the 5th note (after a rest) is 5 beats in',hw1&&Math.abs(+hw1.getAttribute('x')-5*PW.ppb)<1&&+hw1.getAttribute('width')>20);
document.querySelector('#pzView button[data-v=roll]').click(); ck('Piano roll: note heights follow the lengths (half note is twice a quarter), falling onto a keyboard',$('pzRoll').querySelectorAll('g.hn').length===8&&$('pzRoll').querySelectorAll('.gk').length>=24&&(function(){var w=function(i){return +$('pzRoll').querySelector('g.hn[data-i="'+i+'"] rect').getAttribute('height')};return w(5)>1.8*w(4)})());
document.querySelector('#pzView button[data-v=board]').click(); ck('Fingerboard view',!$('pzNeck').hidden&&$('pzNeck').querySelectorAll('circle.dot').length>0&&!!$('pwRead'));
document.querySelector('#pzView button[data-v=staff]').click();
ck('no element id is shared with another screen (the Scale drills elements and SVG ids are not reused)',(function(){var mine={},bad=0;[].forEach.call($('tab-piece').querySelectorAll('[id]'),function(e){mine[e.id]=1});[].forEach.call(document.querySelectorAll('[id]'),function(e){if(mine[e.id]&&!$('tab-piece').contains(e))bad++});return bad===0})());
ck('violin hand position per note',Array.isArray(PE.plan.posList)&&PE.plan.posList.length===8);

// ---- pieces saved in the Pieces library join the Open a piece list; a score can be saved into it
ck('save: a button to keep the opened score, shown for a score that came from a file or GitHub',!$('ppSave').hidden&&!$('ppSave').disabled&&/^Save$/.test($('ppSave').textContent));
var bp=ppBuildPiece(); ck('save: the library piece has the title, instrument, category, chosen part and the score text',!!bp&&bp.title==='Etude'&&bp.instrument==='violin'&&bp.categoryPath.join()==='My imports'&&bp.part===0&&bp.source==='musicxml'&&bp.parts.length===5&&/<score-partwise/.test(bp.xml)&&bp.verified===true&&!bp.builtin);
ck('save: folders become the category (composer, work), without the generic "scores" folder',JSON.stringify(ppFolders('scores/Haydn,_Joseph/String_Quartet_No.1/sq1.mxl'))==='["Haydn, Joseph","String Quartet No.1"]'&&ppFolders('a.mxl').length===0);
var lp=pieceFromMusicXml(${multi},{title:'Saved Etude',instrument:'violin'}); lp.title='Saved Etude'; lp.id='t-etude'; lp.categoryPath=['Composer']; PC.lib=[lp];
ck('Pieces screen: a MusicXML piece can be practised here (the Practise button opens it with scoring)',plUsable(lp)&&ppOpenLibPiece('t-etude')===true&&tab==='piece'&&PP.src==='mine'&&PP.title==='Saved Etude'&&PP.sum.length===5&&$('ppSave').hidden&&!$('pzPlayer').hidden);
PC.lib=[{id:'m1',source:'midi',parts:[{notes:[{midi:60,start:0,dur:500}]}]},{id:'g1',generator:{},parts:[]}]; ck('Pieces screen: MIDI pieces and generated scales are not taken (they have no bars to score)',ppOpenLibPiece('m1')===false&&ppOpenLibPiece('g1')===false&&ppOpenLibPiece('nope')===false); PC.lib=[];
ppChoosePart(0);

// ---- Pieces screen: filters (Built-in, Scales, Pieces, Favourites, tags), heart and tag buttons, Settings > Piece tags
showTab('piece'); pcView('home'); PC.src='device'; PC.flt=''; PC.type=''; PC.lib=[{id:'u1',title:'Etude A',instrument:'violin',categoryPath:['Books'],builtin:false,favourite:false,verified:true,exact:true,source:'musicxml',parts:[]},{id:'b1',title:'Canon built-in',instrument:'violin',categoryPath:['Pachelbel'],builtin:true,favourite:false,verified:true,exact:true,source:'musicxml',parts:[]}]; PC.inst='violin'; PC.path=[]; PC.q=''; PC.f={}; PCTAGS=[]; PCMETA={}; pcRenderHome();
var chips=[].map.call($('pcFilters').querySelectorAll('button'),function(b){return b.textContent}).join('|');
ck('Pieces: the extra filters are Favourites (and the tags), no Built-in / Scales / Pieces chips',chips==='♥ Favourites');
ck('Pieces: one flat list sorted by title: both pieces, no folders',$('pcList').querySelectorAll('.pc-item').length===2&&$('pcList').querySelectorAll('.pc-folder').length===0&&$('pcList').querySelector('.pc-item b').textContent==='Canon built-in');
$('pcTypes').querySelector('[data-k=scale]').click(); ck('Pieces: the Scales kind lists only generated scales',!/Etude A|Canon built-in/.test($('pcList').textContent)&&$('pcList').querySelectorAll('.pc-item').length>=50); $('pcTypes').querySelector('[data-k=""]').click();
$('pcLibInst').querySelector('[data-i=guitar]').click(); ck('Pieces: the Guitar chip hides the violin pieces',$('pcList').querySelectorAll('.pc-item').length===0); $('pcLibInst').querySelector('[data-i=""]').click(); ck('Pieces: All instruments lists them again',$('pcList').querySelectorAll('.pc-item').length===2);
/* the folder and Built-in / Pieces filter checks were removed: the chooser has no folders */
$('pcSearch').value='canon'; $('pcSearch').dispatchEvent(new Event('input')); var heart=$('pcList').querySelector('[data-fav=b1]'); ck('Pieces: each row has a heart, a tag button and Practise (a built-in piece too)',!!heart&&!!$('pcList').querySelector('[data-tag=b1]')&&!!$('pcList').querySelector('[data-practise=b1]'));
heart.click(); ck('Pieces: the heart marks a built-in piece as a favourite and the Favourites filter finds it',/♥/.test($('pcList').querySelector('[data-fav=b1]').textContent)&&(function(){$('pcSearch').value='';$('pcSearch').dispatchEvent(new Event('input'));$('pcFilters').querySelector('[data-f=favourite]').click();var r=$('pcList').querySelectorAll('.pc-item').length===1&&/Canon built-in/.test($('pcList').textContent);$('pcFilters').querySelector('[data-f=favourite]').click();return r})());
$('pcSearch').value='canon'; $('pcSearch').dispatchEvent(new Event('input')); $('pcList').querySelector('[data-tag=b1]').click(); ck('Pieces: the tag button opens a menu; with no tags it points to Settings',!!$('pcList').querySelector('.pc-tagmenu')&&/Add tags in Settings/.test($('pcList').textContent));
$('ptName').value='Exam'; $('ptForm').dispatchEvent(new Event('submit',{cancelable:true})); $('ptName').value='Slow'; $('ptForm').dispatchEvent(new Event('submit',{cancelable:true})); $('ptName').value='exam'; $('ptForm').dispatchEvent(new Event('submit',{cancelable:true}));
ck('Settings > Piece tags: tags are added (a repeat is refused) and listed, and the group is in the Settings menu',PCTAGS.join()==='Exam,Slow'&&/already exists/.test($('ptMsg').textContent)&&!!document.querySelector('.set-group[data-g=piecetags]')&&/Piece tags/.test($('setMenu').textContent)&&$('ptList').querySelectorAll('.pt-row').length===2);
ck('Pieces: every tag becomes a filter chip',/#Exam/.test($('pcFilters').textContent)&&/#Slow/.test($('pcFilters').textContent));
var cb=$('pcList').querySelector('input[data-tag=Exam]');   /* the menu opened above stays open while tags are added */ ck('Pieces: the tag menu lists the tags',!!cb&&!!$('pcList').querySelector('input[data-tag=Slow]')); cb.click();
ck('Pieces: ticking a tag puts it on the piece, shown on the row, and the tag chip finds it',/#Exam/.test($('pcList').textContent)&&(function(){$('pcSearch').value='';$('pcSearch').dispatchEvent(new Event('input'));$('pcFilters').querySelector('[data-t=Exam]').click();var r=$('pcList').querySelectorAll('.pc-item').length===1&&/Canon built-in/.test($('pcList').textContent);$('pcFilters').querySelector('[data-t=Exam]').click();return r})());
ck('Pieces: favourites and tags are kept by piece id on this device',JSON.parse(localStorage.getItem('tuner-piece-meta-v1')).b1.f===1&&JSON.parse(localStorage.getItem('tuner-piece-meta-v1')).b1.t.join()==='Exam'&&JSON.parse(localStorage.getItem('tuner-piece-tags-v1')).join()==='Exam,Slow');
$('ptList').querySelector('[data-rmtag=Exam]').click(); ck('Settings: removing a tag takes it off the pieces and the filters',PCTAGS.join()==='Slow'&&!/#Exam/.test($('pcFilters').textContent)&&pcTagsOf({id:'b1'}).length===0);
PC.lib=[]; PC.q=''; PC.f={}; $('pcSearch').value=''; PCMETA={}; PCTAGS=[]; pcSaveMeta(); showTab('piece');

// ---- the engraved staff (Verovio loads as a module, which a file:// page cannot do: here it must fail politely and the simple staff must come back)
PP.xml=${multi}; /* this saved piece kept no score text (a reopened old save); the engraved staff needs it, so the same score is given back for these checks */
ck('engraved: a button next to the instrument button, and the engraved staff is the default',!!$('pzEngBtn')&&defaultEng===true&&!PW.eng&&$('pzEngBox').hidden);
$('pzEngBtn').click(); ck('engraved: switching it on shows the engraved box and hides the simple staff',PW.eng&&!$('pzEngBox').hidden&&$('pzStaff').hidden&&$('pzEngBtn').getAttribute('aria-pressed')==='true');
$('pzEngBtn').click(); ck('engraved: switching it off brings the simple staff back with its notes',!PW.eng&&$('pzEngBox').hidden&&!$('pzStaff').hidden&&$('pzStaff').querySelectorAll('.nh').length===8);
PP.xml='';

// ---- Wait mode through the engine: a pause between notes, the repeated A needs it
peSetMode('wait'); pick('pzBpm',100); $('pzRepeat').checked=false; peReset(); PE.running=true; var t=0,i;
for(i=0;i<8;i++){ t=play(t,PE.seq[i],i%2?3:-2,20); ck('wait: note '+(i+1)+' ('+PE.tl[i].noteName+') advanced',PE.pos===i+1||(i===7&&!PE.running)); t=quiet(t,12) }
t=quiet(t,120);
ck('wait: the run finished with every note played',!PE.running&&PE.slots.length===8&&PE.slots.every(function(s){return s.k==='h'}));
peReset(); PE.running=true; t=play(0,PE.seq[0],0,20); t=quiet(t,12); t=play(t,PE.seq[1],0,20); t=quiet(t,12); t=play(t,PE.seq[2],0,20); ck('wait: the first A5 advanced',PE.pos===3); t=play(t,PE.seq[2],0,40); ck('wait: the same A5 held on does NOT pass the next A5',PE.pos===3&&PE.needGap===true); t=quiet(t,12); t=play(t,PE.seq[3],0,20); ck('wait: after a pause the second A5 counts',PE.pos===4);
peStop();

// ---- Tempo-locked: 100 BPM; the Bb (note 5) is skipped, G (note 7) is 150 ms late
peSetMode('tempo'); peReset(); PE.running=true; PE.clock=0; $('pzRepeat').checked=false; t=0;
for(i=0;i<8;i++){ var due=PE.tl[i].startMs/1000+(i===6?0.15:0); if(due>t) t=quiet(t,Math.round((due-t)*60)); if(i===4) continue; t=play(t,PE.seq[i],i===1?25:2,18) }
t=quiet(t,60);
ck('tempo: run finished',!PE.running&&PE.slots.length>=8);
var s=PE.slots.filter(function(x){return x.pass===1});
ck('tempo: 8 positions scored, the Bb skipped',s.length===8&&s[4].k==='s'&&s.filter(function(x){return x.k==='h'}).length===7);
ck('tempo: the sharp F# reads about +25 cents',s[1].k==='h'&&Math.abs(s[1].c-25)<5);
ck('tempo: the late G reads about 150 ms late, the others are on time',typeof s[6].e==='number'&&Math.abs(s[6].e-150)<60&&Math.abs(s[0].e)<80);
ck('tempo: skipping the Bb and playing the next A is the 6th note, not a retry of the 3rd (A B A)',s[5].k==='h'&&s[3].k==='h'&&s[3].e!==null);

// ---- Tempo-locked restart: notes 1-4 on time, then the player goes back to note 1 and plays the whole piece again (1.5 s later than the click)
peSetMode('tempo'); peReset(); PE.running=true; PE.clock=0; $('pzRepeat').checked=false; t=0;
for(i=0;i<4;i++){ var d1=PE.tl[i].startMs/1000; if(d1>t) t=quiet(t,Math.round((d1-t)*60)); t=play(t,PE.seq[i],2,18) }
t=quiet(t,Math.round(1.5*60));
var t1=t; for(i=0;i<8;i++){ var d2=t1+PE.tl[i].startMs/1000; if(d2>t) t=quiet(t,Math.round((d2-t)*60)); t=play(t,PE.seq[i],2,18) }
t=quiet(t,60);
var rs=PE.slots.filter(function(x){return x.pass===1});
ck('restart: it was seen once, with no wrong notes left on the record',PE.restarts[1]===1&&PE.wrong===0);
ck('restart: all 8 notes are scored as played, on time against the player, and the first costs one retry',rs.length===8&&rs.every(function(x){return x.k==='h'&&Math.abs(x.e)<90})&&rs[0].rt===1);

// ---- the words of "Notes to work on": octave slips, notes cut short or held too long, a note that was not heard
peSetMode('tempo'); peReset();
var fk=function(i,o){return Object.assign({index:i,name:'N'+i,k:'h',c:0,m:0,wrong:0,rt:0,r:1},o)};
var ws=peWeakSpots([fk(0,{k:'s',oct:1}),fk(1,{wrong:1,oct:1}),fk(2,{r:0.4}),fk(3,{r:1.5}),fk(4,{k:'s'}),fk(5)]);
var wt=function(i){var x=ws.filter(function(w){return w.name==='N'+i});return x.length?x[0].text:''};
ck('weak spots: an octave slip is named',/wrong octave/.test(wt(0))&&/wrong octave/.test(wt(1)));
ck('weak spots: a note cut short and a note held too long are named',/too short/.test(wt(2))&&/too long/.test(wt(3)));
ck('weak spots: a note that was not heard says so, and a good note is not listed',wt(4)==='not played'&&ws.some(function(w){return w.np})&&ws.length===5);

// ---- the result is a Trinity-style report, kept per piece
PE.lastRun=null; peSetMode('wait'); peReset(); PE.running=true; t=0; for(i=0;i<8;i++){ t=play(t,PE.seq[i],1,20); t=quiet(t,12) } t=quiet(t,120);
setTimeout(function(){ try{
var run=PE.lastRun; ck('result: a run record for this piece',!!run&&run.rec.type==='piece'&&/Etude · Violin/.test(run.rec.label)&&run.rec.total>=80&&/^pc/.test(run.rec.sid));
ck('result: the card has the score, the band, the three marks and the coach',!$('pzResult').hidden&&/Distinction|Merit/.test($('pzResult').textContent)&&$('pzResult').querySelectorAll('.rb').length===3&&/What to improve/.test($('pzResult').textContent));
ck('result: the Result button is on',!$('pzResBtn').disabled);
ck('history: the run is kept on this device under its own key, with a compact per-note list (name, pitch, played, cents, bar)',(function(){var a=peRuns(),r=a[a.length-1];return a.length>=1&&r.sid===run.rec.sid&&r.notes.length>0&&r.notes.every(function(x){return typeof x.m==='number'&&('b' in x)&&!('s' in x)&&!('e' in x)})})());

// ---- a range of bars
peSetMode('tempo'); peReset(); $('ppFrom').value=3; $('ppTo').value=4; $('ppFrom').dispatchEvent(new Event('change'));
ck('bars 3-4: 2 notes, the first at 0 ms, the second 4 beats later, loop length 8 beats',PE.tl.length===2&&PE.tl[0].startMs===0&&Math.abs(PE.tl[1].startMs-2400)<1&&PE.plan.beats===8&&/bars 3–4/.test(PE.plan.label));
pick('ppOct','12'); ck('octave: up an octave moves the notes and keeps the spelling',PE.tl[0].midi===91&&PE.tl[0].noteName==='G6');
pick('ppOct','auto'); $('ppFrom').value=1; $('ppTo').value=4; $('ppFrom').dispatchEvent(new Event('change'));
$('pzBpmDn').click(); ck('tempo buttons: 5 BPM slower re-times the notes',+$('pzBpm').value===95&&Math.abs(PE.tl[1].startMs-60000/95)<1); pick('pzBpm',100);

// ---- the accompaniment (the other parts)
ck('accompaniment: offered when there are other parts, off by default',!$('ppBackW').hidden&&!PP.backing);
PP.backing=true; var ev=ppBackingEvents(); ck('accompaniment: the other four parts become '+ev.length+' timed notes',ev.length===8&&ev[0].startMs===0); PP.backing=false;

// ---- piano: a grand staff (treble and bass)
ppChoosePart(2); only(2); ck('piano part: instrument and chords note',$('pzInst').value==='chromatic'&&PE.tl.length===4&&!$('ppLineW').hidden);
ck('piano: a grand staff has two clefs, two key signatures, and the G3 is on the bass staff below the treble notes',$('pzStaff').querySelectorAll('.clef').length===2&&$('pzStaff').querySelectorAll('.stk line.sl').length>=11&&(function(){var n=$('pzStaff').querySelectorAll('g.nh .head');var y=function(i){return +n[i].getAttribute('cy')};return n.length===4&&y(3)>y(0)+40})());
ppChoosePart(0); only(0); ck('violin: still one treble staff',$('pzStaff').querySelectorAll('.clef').length===1);

// ---- a file with one instrument: locked badge, loaded at once
open(${solo},'solo.musicxml');
ck('one instrument: loaded at once, instrument set and locked, badge says so',ppActive()&&PP.sum.length===1&&$('pzInst').value==='violin'&&$('pzInst').disabled&&/Violin solo/.test($('ppBadge').textContent)&&/Detected instrument/.test($('ppBadge').title)&&$('ppParts').hidden);
ck('one instrument: the violin scoring applies (vibrato allowance and bowed fingering)',ruleFor($('pzInst').value).wobble===40&&ruleFor($('pzInst').value).fingering==='bowed');
ck('one instrument: no accompaniment to offer',$('ppBackW').hidden);

// ---- not MusicXML
ppOpenBytes(new TextEncoder().encode('<html></html>'),'x.xml','file').then(function(ok){
  ck('a file that is not MusicXML is refused with a reason',ok===false&&/not a MusicXML/.test($('ppMsg').textContent));
  ppOpenBytes(new Uint8Array([0x4d,0x54,0x68,0x64,0,0,0,6]),'x.mid','file').then(function(){
    ck('a MIDI file is refused with a reason',/MIDI/.test($('ppMsg').textContent));
    // ---- leaving: the run stops; the Scale drills are exactly as they were
    peSetMode('wait'); peStart(); ck('a run is on',PE.running);
    showTab('scale'); ck('opening another screen stops the piece run',!PE.running&&PE.demo<0);
    ck('Scale drills: no run, nothing scored, no history added, same notes, same page',sc.running===false&&sc.slots.length===0&&RUNS.length===scaleRuns&&JSON.stringify(sc.tl.map(function(n){return n.midi}))===scalePlan&&!$('tab-scale').querySelector('[id^=pz],[id^=pp],[id^=pw]'));
    pick('scRoot',7); pick('scType','major'); pick('scInst','violin'); pick('scSpan',1); ck('a scale still builds as before',sc.tl.length===15&&sc.tl[0].noteName==='G3');
    ck('the Scale drills have no Piece option and no mode switch',!$('scType').querySelector('option[value=piece]')&&!document.querySelector('#tab-scale #ppMode'));
    document.title='RESULT|'+r.join('|');
  });
});
}catch(e){ck('exception '+e.message+' '+(e.stack||'').split('\\n')[1],false);document.title='RESULT|'+r.join('|')}
},2500);
}catch(e){ck('exception '+e.message+' '+(e.stack||'').split('\\n')[1],false);document.title='RESULT|'+r.join('|')}
},1500)</script>`;
const f = path.join(__dirname, '..', '_smoke-piece.html'); fs.writeFileSync(f, src.replace('</body>', probe + '</body>'));
const out = spawnSync(exe, ['--headless=new', '--disable-gpu', '--enable-logging=stderr', '--v=0', '--window-size=420,900', '--virtual-time-budget=12000', '--autoplay-policy=no-user-gesture-required', '--dump-dom', 'file:///' + f.split('\\').join('/')], { encoding: 'utf8', maxBuffer: 1 << 28 });
const errs = (out.stderr || '').split('\n').filter(l => /CONSOLE/.test(l) && /Uncaught|TypeError|ReferenceError|SyntaxError/.test(l));
const m = (out.stdout || '').match(/<title>RESULT\|([^<]*)<\/title>/);
(m ? m[1].split('|') : ['FAIL probe did not run']).forEach(l => console.log(l));
errs.forEach(l => console.log('FAIL script error: ' + l.slice(l.indexOf('"'), 300)));
try { fs.unlinkSync(f); } catch {}
process.exit(errs.length || !m || /FAIL/.test(m[1]) ? 1 : 0);
