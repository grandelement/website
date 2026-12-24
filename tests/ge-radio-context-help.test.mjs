import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync('radio/index.html','utf8');
const hud=html.slice(html.indexOf('(function createHUDController(){'),html.indexOf('// Smart bubble layout:'));
const touch=html.match(/<script id="ge-floating-sun-interaction-v2">([\s\S]*?)<\/script>/)[1];
function harness({touchPoints=5,skip=false}={}){
 const observers=[],timers=new Map(),elements=new Map(),store=new Map();
 let now=0,timerId=0,idle,flight,modal=false;
 const rect={left:20,top:20,width:80,height:80,right:100,bottom:100};
 function node(id){
   const classes=new Set(),attrs=new Map();
   const el=Object.assign(new EventTarget(),{
     id,hidden:false,open:false,dataset:{},style:{setProperty(){},left:'20px',top:'20px',width:'80px',height:'80px'},
     offsetWidth:80,offsetHeight:80,textContent:'Test',classList:{
       contains:c=>classes.has(c),add:(...cs)=>cs.forEach(c=>classes.add(c)),
       remove:(...cs)=>cs.forEach(c=>classes.delete(c))
     },getBoundingClientRect:()=>rect,getClientRects:()=>[rect],getAttribute:k=>attrs.get(k),
     setAttribute(k,v){attrs.set(k,v);if(k==='open')this.open=true;},removeAttribute(k){attrs.delete(k);if(k==='open')this.open=false;},
     showModal(){this.open=true;},close(){this.open=false;this.dispatchEvent(new Event('close'));},
     querySelector:()=>node(id+'-child'),animate(){flight={cancel(){},onfinish:null};return flight;}
   });
   return el;
 }
 function $(id){return elements.get(id)||null;}
 for(const id of ['hudCombined','hudAutoHide','shipHideControl','shipAutoHide','geFloatingSun','geFloatingSunImg','homeLink','geLogo','hudTap','geGate','geSunTouchControls','geSunTouchHelp','geSunTouchNotice','geSunTouchNoHelp','geSunTouchHelpClose','titleBtn','playBtn'])elements.set(id,node(id));
 $('geSunTouchControls').hidden=$('geSunTouchNotice').hidden=true;
 const body=node('body');body.classList.add('view-player');
 const doc=Object.assign(new EventTarget(),{body,hidden:false,getElementById:$,querySelector:()=>null,querySelectorAll:()=>modal?[node('modal')]:[]});
 const window=new EventTarget();
 if(skip)store.set('GE_SUN_TOUCH_HELP_DISMISSED_V1','1');
 const ctx={window,document:doc,$,CONFIG:{HUD_KEY:'hud',HUD_IDLE_MS:15000},location:{href:'https://example.test/radio/',search:''},URLSearchParams,URL,
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},Date:{now:()=>now},navigator:{maxTouchPoints:touchPoints},
  geSharedAlbumArrivalPending:false,geInlineMusicPanel:null,geInlineMusicActive:false,gePlaylistQuickDismiss(){},requestActiveMusicPause(){},
  MutationObserver:class{constructor(cb){this.cb=cb}observe(target){if(target===body)observers.push(this.cb)}},
  innerWidth:390,innerHeight:844,matchMedia:()=>({matches:false}),getComputedStyle:e=>({...e.style,visibility:'visible',opacity:'1'}),
  setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id),setInterval:fn=>{idle=fn;},
  requestAnimationFrame:()=>1,cancelAnimationFrame(){},Event,performance:{now:()=>now}};
 vm.runInNewContext(hud,ctx);vm.runInNewContext(touch,ctx);
 const event=()=>Object.assign(new Event('click'),{});
 function manual(){
   $('hudCombined').dispatchEvent(event());
   const t=[...timers.entries()].find(([,x])=>x.ms===120);assert.ok(t);
   timers.delete(t[0]);t[1].fn();
 }
 function notify(){for(const cb of observers)cb();}
 return {window,body,doc,$,manual,notify,finish(){flight?.onfinish?.();},idle(ms=16000){now+=ms;idle();},
  setModal(v){modal=v;},help:$('geSunTouchHelp'),hidden:()=>body.classList.contains('hud-hidden')};
}

let h=harness();
h.idle();assert.ok(h.hidden(),'idle still hides HUD');h.finish();assert.equal(h.help.open,false,'idle must never offer help');
h.window.GESunTouch.centered();assert.equal(h.help.open,true,'explicit help context still supports introduction');

h=harness();h.manual();h.finish();assert.equal(h.help.open,true,'intentional hide retains first-use help');
h.window.GEHUD.returnSun();assert.equal(h.help.open,false,'return immediately dismisses help');

for(const cls of ['ge-eq-open','ge-bg-options-open','arrival-mode','iam-studio-open','ge-music-v5-open']){
 h=harness();h.body.classList.add(cls);
 if(cls==='ge-music-v5-open')h.window.GEMusicV5={state:()=>({open:true})};
 h.idle();assert.equal(h.hidden(),false,'idle blocked: '+cls);
 h.manual();h.finish();assert.equal(h.help.open,false,'manual hide blocked: '+cls);
}

h=harness();h.manual();h.body.classList.add('ge-eq-open');h.notify();
h.body.classList.remove('ge-eq-open');h.notify();h.finish();assert.equal(h.help.open,false,'opening a foreground screen cancels pending guidance, even if it closes before flight completes');

h=harness();h.manual();h.setModal(true);h.finish();assert.equal(h.help.open,false,'native modal owns screen');
h=harness();h.manual();h.finish();assert.equal(h.help.open,true);
h.setModal(true);h.idle(1000);assert.equal(h.help.open,false,'foreground modal dismisses previously opened help');

h=harness();h.manual();h.body.classList.remove('view-player');h.body.classList.add('view-ship');h.notify();h.finish();assert.equal(h.help.open,false,'Ship view cannot receive Player help');
h=harness();h.manual();h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));h.doc.hidden=false;h.finish();assert.equal(h.help.open,false,'backgrounding cancels queued prompt');

h=harness();h.manual();h.window.GEHUD.claimGate();h.finish();assert.equal(h.help.open,false,'Gate cancels guidance');
h=harness({skip:true});h.manual();h.finish();assert.equal(h.help.open,false,'saved dismissal remains honored');
h=harness({touchPoints:0});h.manual();h.finish();assert.equal(h.help.open,false,'desktop never receives touch instructions');

assert.match(touch,/if\(name==='help'\)\{showHelp\(\);return;\}/,'explicit help remains wired');
assert.match(readFileSync('radio/sw.js','utf8'),/const VERSION='\d{4}\.\d{2}\.\d{2}-radio-[\w-]+'/);
console.log('PASS: idle vs intentional hide, overlay cancellation, screen and tab transitions, preserved gesture help and saved preference.');
