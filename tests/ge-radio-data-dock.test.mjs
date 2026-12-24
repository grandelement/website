import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const policy=readFileSync('radio/ge-radio-data.js','utf8');
const index=readFileSync('radio/index.html','utf8');
const css=readFileSync('radio/radio-layout.css','utf8');
const music=readFileSync('radio/ge-music-v5.js','utf8');
const manager=readFileSync('radio/offline-manager.js','utf8');
const worker=readFileSync('radio/sw.js','utf8');
const dock=index.match(/<div id="bottomActions"[\s\S]*?<div id="geRadioDataBar"/)?.[0];
assert.ok(dock);
assert.match(dock,/id="accessLaunchBtn"[\s\S]*id="contactLaunchBtn"[\s\S]*class="bc-btn"[\s\S]*id="shareBtn"/);
assert.doesNotMatch(dock,/id="(?:sunLabBtn|offlineLaunchBtn)"/);
assert.equal((index.match(/id="offlineLaunchBtn"/g)||[]).length,1);
assert.match(index,/<div id="geRadioDataBar"[\s\S]*id="geRadioNetworkBtn"[\s\S]*id="offlineLaunchBtn"[\s\S]*id="geRadioDataTotal"/);
assert.match(index,/<section class="group" id="bgGroup"[\s\S]*id="sunLabBtn"/);
assert.match(css,/grid-template-columns:minmax\(0,1fr\) auto minmax\(0,1fr\)/);
assert.match(css,/#bottomActions[^\n]*> :is\(button,a\.bc-btn\)[\s\S]*?flex:1 1 0!important/);
assert.match(music,/document\.getElementById\('offlineLaunchBtn'\)\?\.addEventListener\('click',openOffline\)/);
assert.match(music,/window\.GERadioData\?\.snapshot\(\)/);
assert.match(manager,/window\.GERadioData\?\.blocked\(\)/);
assert.match(index,/state\.playToken\+\+;requestUserPause\(\);audio\.removeAttribute\('src'\);audio\.load\(\)/);
assert.match(index,/if\(wasPlaying&&window\.GEOffline\?\.isActive\?\.\(\)\)/);
assert.match(worker,/const MEDIA_CACHE='ge-radio-media-v4'/);
assert.match(worker,/\.\/ge-radio-data\.js/);

function harness(type,{online=true,manual=false,consent=null}={}){
 const window=new EventTarget(),connection=Object.assign(new EventTarget(),{type,effectiveType:'4g'});
 const data=new Map(),elements=new Map(),posts=[],signals=[];
 const el=id=>{if(!elements.has(id)){const e=Object.assign(new EventTarget(),{id,dataset:{},open:false,hidden:false,textContent:'',paused:true,
   setAttribute(){},removeAttribute(){},showModal(){this.open=true},close(){this.open=false}});elements.set(id,e)}return elements.get(id)};
 if(consent)data.set('GE_RADIO_DATA_CONSENT_V1:'+type,consent);
 window.GEForcedOffline=()=>manual;
 const serviceWorker=Object.assign(new EventTarget(),{controller:{postMessage:v=>posts.push(v)}});
 const navigator={onLine:online,connection,serviceWorker};
 const document=Object.assign(new EventTarget(),{readyState:'loading',hidden:false,getElementById:el});
 window.addEventListener('ge-radio-data-policy',e=>signals.push(e.detail));
 let clock=0,tick,observer;
 const sandbox={window,navigator,document,sessionStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},
  performance:{now:()=>clock,getEntriesByType:()=>[]},
  PerformanceObserver:class{constructor(cb){observer=cb}observe(){}},
  CustomEvent,console,Math,Number,String,setInterval:fn=>{tick=fn}};
 vm.runInNewContext(policy,sandbox);
 document.dispatchEvent(new Event('DOMContentLoaded'));
 const p=window.GERadioData;
 return {p,el,signals,posts,navigator,connection,window,
   switchTo:t=>{connection.type=t;connection.dispatchEvent(new Event('change'))},
   click:id=>el(id).dispatchEvent(new Event('click')),
   sample:n=>{observer({getEntries:()=>[{name:'resource',transferSize:n}]});clock+=1000;tick()}};
}
const wifi=harness('wifi');
assert.equal(wifi.p.blocked(),false);assert.equal(wifi.el('geRadioNetworkDialog').open,false);
wifi.sample(16000);assert.equal(wifi.p.snapshot().rate,128);
assert.equal(wifi.p.snapshot().totalBytes,16000);
wifi.switchTo('cellular');assert.equal(wifi.p.blocked(),true);assert.equal(wifi.p.snapshot().networkBytes,0);
assert.equal(wifi.el('geRadioNetworkDialog').open,true);assert.equal(wifi.posts.at(-1).blocked,true);
wifi.click('geRadioNetworkAllow');assert.equal(wifi.p.blocked(),false);assert.equal(wifi.signals.at(-1).userGesture,true);
wifi.switchTo('wifi');wifi.switchTo('cellular');assert.equal(wifi.p.blocked(),true,'consent may not survive a reported handoff');
wifi.click('geRadioNetworkSaved');assert.equal(wifi.p.blocked(),true);
wifi.switchTo('wifi');assert.equal(wifi.p.blocked(),false,'temporary saved choice releases on Wi-Fi return');
const unknown=harness(undefined);
assert.equal(unknown.p.snapshot().kind,'unknown');assert.equal(unknown.p.blocked(),true,'4g speed is not proof of cellular or Wi-Fi');
assert.match(unknown.el('geRadioNetworkMessage').textContent,/cannot tell Wi-Fi from cellular/);
unknown.p.open({radio:true});unknown.click('geRadioNetworkAllow');assert.equal(unknown.signals.at(-1).radioRequested,true);
assert.equal(unknown.p.blocked(),false);
const manual=harness('wifi',{manual:true});assert.equal(manual.p.blocked(),true);
manual.switchTo('cellular');manual.switchTo('wifi');assert.equal(manual.p.blocked(),true,'manual mode must not be overridden');
const offline=harness('wifi',{online:false});assert.equal(offline.p.blocked(),true);assert.equal(offline.p.snapshot().kind,'disconnected');
offline.navigator.onLine=true;offline.window.dispatchEvent(new Event('online'));assert.equal(offline.p.blocked(),false);

// Test actual worker entry-point: a protected tab cannot fetch an
// uncached recording or another-origin request, but another tab is unaffected.
const handlers={},cached=new Map(),network=[];
const cache={
 match:async key=>cached.get(typeof key==='string'?new URL(key,'https://ge.test/radio/').href:key.url)?.clone()||null,
 put:async()=>{},keys:async()=>[]
};
const scope='https://ge.test/radio/';
const ctx={self:{location:new URL(scope+'sw.js'),navigator:{onLine:true},registration:{scope},addEventListener:(event,fn)=>handlers[event]=fn},
 caches:{open:async()=>cache,keys:async()=>[],match:async req=>cache.match(req)},
 Response,Request,Headers,URL,AbortController,Uint8Array,console,setTimeout,clearTimeout,
 fetch:async req=>{network.push(typeof req==='string'?req:req.url);return new Response('network',{status:200})}};
vm.runInNewContext(worker,ctx);
const request=url=>new Request(url);
async function dispatch(clientId,url){let response;
 handlers.fetch({clientId,request:request(url),respondWith:p=>response=Promise.resolve(p)});
 return response?await response:ctx.fetch(request(url));
}
const savedURL='https://ge.test/ge-music/music/saved.mp3';
cached.set(savedURL,new Response(new Uint8Array(512),{headers:{'Content-Type':'audio/mpeg'}}));
handlers.message({data:{type:'GE_RADIO_DATA_POLICY',blocked:true},source:{id:'protected'}});
assert.equal((await dispatch('protected',savedURL)).status,200);
assert.equal((await dispatch('protected','https://ge.test/ge-music/music/missing.mp3')).status,503);
assert.equal((await dispatch('protected','https://blitz.example/stream')).type,'error');
assert.equal(network.length,0);
await dispatch('other','https://blitz.example/stream');assert.equal(network.length,1);
handlers.message({data:{type:'GE_RADIO_DATA_POLICY',blocked:false},source:{id:'protected'}});
await dispatch('protected','https://blitz.example/stream');assert.equal(network.length,2);
console.log('PASS: compact dock contract; network consent, handoff, manual OFFLINE priority, observed transfer meter, worker per-client cache-only behavior');
