import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync('radio/offline-manager.js','utf8');
const sw=readFileSync('radio/sw.js','utf8');
const workerVersion=/const VERSION='([^']+)'/.exec(sw)?.[1];
const music=readFileSync('radio/ge-music-v5.js','utf8');
const html=readFileSync('radio/index.html','utf8');
const radioLayoutCSS=readFileSync('radio/radio-layout.css','utf8');
const BASE='https://example.test/radio/index.html';
const songs=[
 'ge-music/music/Grand Element - Aether/Aether_01-Frequency.mp3',
 'ge-music/music/Grand Element - Aether/Aether_04-Prana.mp3',
 'ge-music/music/Grand Element - Aether/Aether_05-Nexus.mp3'
];
const station='ge-music/clips/GE Station Identification - 1.m4a';
const files=[...songs,station];
function makeHarness({safari=false}={}){
 const values=new Map(),maps=new Map(),hits=new Map();
 let failPrana=true,authorized=true,allowed=null,verifyGranted=true,shellReady=true;
 const k=value=>new URL(typeof value==='string'?value:value.url,BASE).href;
 const cacheAPI={
  keys:async()=>[...maps.keys()],
  async open(name){
   if(!maps.has(name))maps.set(name,new Map());
   const map=maps.get(name);
   return {
    async match(url,{ignoreSearch=false}={}){
     const key=k(url);
     if(map.has(key))return map.get(key).clone();
     if(ignoreSearch)for(const [u,response] of map)
      if(new URL(u).pathname===new URL(key).pathname)return response.clone();
     return undefined;
    },
    async put(url,response){map.set(k(url),response.clone())},
    delete:async url=>map.delete(k(url)),
    keys:async()=>[...map.keys()].map(u=>new Request(u))
   };
  },
  async match(url,opts){
   for(const name of maps.keys()){
    const found=await (await this.open(name)).match(url,opts);
    if(found)return found;
   }
   return undefined;
  }
 };
 const localStorage={
  getItem:key=>values.get(key)||null,
  setItem:(key,value)=>values.set(key,String(value)),
  removeItem:key=>values.delete(key)
 };
 const worker={
  state:'activated',scriptURL:new URL('./sw.js',BASE).href,
  postMessage(data,ports){
   if(data.type==='GE_RADIO_SHELL_STATUS')ports[0].postMessage({
    type:data.type,ready:shellReady,missing:shellReady?[]:['Fixture missing startup artwork'],version:workerVersion
   });
   if(data.type==='GE_RADIO_SHELL_REPAIR')ports[0].postMessage({type:'GE_RADIO_SHELL_REPAIR_RESULT',ready:shellReady,missing:shellReady?[]:['Fixture missing startup artwork']});
  }
 };
 const registration={scope:new URL('./',BASE).href,active:worker,waiting:null,installing:null,update:async()=>{}};
 const rootWorker={state:'activated',scriptURL:new URL('../sw.js',BASE).href,
  postMessage(data,ports){if(data.type==='GE_RADIO_BOOKMARK_STATUS')ports[0].postMessage({
   type:data.type,ready:true,target:new URL('./',BASE).href
  })}};
 const rootRegistration={scope:new URL('../',BASE).href,active:rootWorker};
 class MessageChannel{
  constructor(){
   this.port1={onmessage:null,postMessage:data=>this.port2.onmessage?.({data}),close(){}};
   this.port2={onmessage:null,postMessage:data=>this.port1.onmessage?.({data}),close(){}};
  }
 }
 async function fetch(url){
  const target=new URL(url,BASE);
  const path=decodeURIComponent(target.pathname);
  if(target.searchParams.get('ge_offline_boot_check')==='1')
   return new Response('<div id="shipStage"></div><audio id="player"></audio>',{headers:{'X-GE-Offline-Boot':workerVersion}});
  hits.set(path,(hits.get(path)||0)+1);
  if(path==='/radio/manifest.json')
   return new Response(JSON.stringify({files}),{status:200,headers:{'content-type':'application/json'}});
  if(path.includes('Aether_04-Prana')&&failPrana)throw Error('Test network interruption');
  if(/\.(mp3|m4a)$/i.test(path)){
   const data=new Uint8Array(256);data.set([73,68,51]);
   return new Response(data,{status:200,headers:{'content-type':'audio/mpeg'}});
  }
  throw Error('Unexpected network path: '+path);
 }
 const window={GERadioOfflineBridge:{
   canDownload:()=>authorized,
   allowedPaths:()=>allowed,
   verify:async()=>verifyGranted,
   rescan:()=>{},
   promptCode:()=>{}
  },matchMedia:()=>({matches:!safari})};
 const navigator={
  onLine:true,userAgent:safari?'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile':'Desktop Chrome',platform:safari?'iPhone':'Linux',maxTouchPoints:safari?5:0,
  serviceWorker:{controller:worker,getRegistration:async path=>path===new URL('../radio',BASE).href?rootRegistration:registration,register:async path=>path==='../sw.js'?rootRegistration:registration}
 };
 const context={window,navigator,localStorage,caches:cacheAPI,fetch,MessageChannel,
  URL,Response,Request,Headers,AbortController,setTimeout,clearTimeout,console,Date,location:{href:BASE,origin:new URL(BASE).origin}};
 runInNewContext(source,context);
 return {
  engine:window.GEOfflineDownloads,
  succeedPrana:()=>{failPrana=false},
  revoke:()=>{authorized=false},
  setVerify:value=>{verifyGranted=value},
  setShellReady:value=>{shellReady=value},
  setAllowed:paths=>{allowed=paths},
  setOnline:value=>{navigator.onLine=value},
  has:async path=>!!(await cacheAPI.match(new URL('../'+path.split('/').map(encodeURIComponent).join('/'),BASE).href,{ignoreSearch:true})),
  count:path=>hits.get(decodeURIComponent(new URL('../'+path.split('/').map(encodeURIComponent).join('/'),BASE).pathname))||0,
  storage:values,
  primeCatalog:async()=>{
   const shell=await cacheAPI.open('ge-radio-shell-'+workerVersion);
   await shell.put(new URL('./manifest.json',BASE).href,
    new Response(JSON.stringify({files}),{status:200,headers:{'content-type':'application/json'}}));
  }
 };
}
test('real worker version is allowed to differ from the downloader build',async()=>{
 const managerVersion=/const VERSION='([^']+)'/.exec(source)?.[1];
 assert.ok(workerVersion&&managerVersion);
 assert.notEqual(workerVersion,managerVersion,'Versions must be managed independently to exercise the regression');
 const h=makeHarness({safari:true});
 h.succeedPrana();
 const result=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(result.error,undefined,'Different service-worker version must not reject a valid shell');
 assert.equal(result.ready,true);
});
test('download retains previous songs; partial failure repairs only missing media',async()=>{
 const h=makeHarness();
 const events=[];
 const first=await h.engine.save({mode:'all',onProgress:e=>events.push(e)});
 assert.equal(first.ready,false);
 assert.equal(first.saved,2);
 assert.equal(first.total,3);
 assert.equal(first.missing.length,1);
 assert.equal(h.engine.active(),true);
 assert.equal(await h.has(station),true);
 assert.equal(await h.has(songs[0]),true);
 assert.equal(await h.has(songs[2]),true);
 const n1=h.count(songs[0]),n3=h.count(songs[2]);
 h.succeedPrana();
 const fixed=await h.engine.repair();
 assert.equal(fixed.ready,true);
 assert.equal(fixed.saved,3);
 assert.equal(fixed.missing.length,0);
 assert.equal(h.count(songs[0]),n1);
 assert.equal(h.count(songs[2]),n3);
 assert.equal(await h.has(songs[1]),true);
 assert.equal(h.engine.plan().length,3);
 assert.ok(events.some(e=>e.phase==='audio'&&Number.isInteger(e.percent)));
 assert.ok(events.every(e=>!('current' in e)&&!('total' in e)&&!('completed' in e)));
});
test('revoked access blocks new downloads but retains existing saved music',async()=>{
 const h=makeHarness();
 h.succeedPrana();
 await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(h.engine.active(),true);
 h.revoke();
 const denied=await h.engine.save({mode:'all'});
 assert.equal(denied.error,'access');
 assert.equal(await h.has(songs[0]),true);
 assert.equal(h.engine.active(),true);
});
test('a new playlist never deletes older downloaded music or selections',async()=>{
 const h=makeHarness();
 h.succeedPrana();
 await h.engine.save({mode:'checked',paths:[songs[0]]});
 const next=await h.engine.save({mode:'playlist',paths:[songs[2]]});
 assert.equal(next.ready,true);
 assert.equal(next.saved,1);
 assert.equal(next.total,1);
 assert.equal(await h.has(songs[0]),true);
 assert.equal(await h.has(songs[2]),true);
 assert.deepEqual([...h.engine.plan()], [songs[2]],'Only the new playlist is in the active request');
});
test('restricted codes cannot fetch unassigned songs or remove prior files',async()=>{
 const h=makeHarness();
 h.succeedPrana();
 h.setAllowed([songs[0]]);
 await h.engine.save({mode:'all'});
 assert.equal(await h.has(songs[0]),true);
 assert.equal(await h.has(songs[1]),false);
 h.setAllowed([songs[2]]);
 const result=await h.engine.save({mode:'playlist',paths:[songs[2]]});
 assert.equal(await h.has(songs[0]),true);
 assert.equal(await h.has(songs[2]),true);
 assert.equal(result.ready,true);
});
test('new downloads require connectivity; cached downloads are never erased',async()=>{
 const h=makeHarness();
 h.succeedPrana();
 await h.engine.save({mode:'checked',paths:[songs[0]]});
 await h.primeCatalog();
 h.setOnline(false);
 assert.equal((await h.engine.inspect()).ready,true);
 assert.equal((await h.engine.save({mode:'all'})).error,'offline');
 assert.equal(await h.has(songs[0]),true);
});
test('iPhone Safari can download from its own browser tab and play offline',async()=>{
 const h=makeHarness({safari:true});
 h.succeedPrana();
 assert.equal(h.engine.installed(),false,'Safari tab is not a Home Screen application');
 const saved=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(saved.error,undefined,'Safari is not blocked by installation status');
 assert.equal(saved.ready,true,'Verified Safari download is ready');
 assert.equal(await h.has(songs[0]),true);
 await h.primeCatalog();h.setOnline(false);
 assert.equal((await h.engine.inspect()).ready,true,'Safari cached recording remains ready while offline');
});
test('unverified OFFLINE code never starts a download or changes saved selection',async()=>{
 const h=makeHarness({safari:true});
 h.succeedPrana();h.setVerify(false);
 const denied=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(denied.error,'access');
 assert.equal(await h.has(songs[0]),false);
 assert.deepEqual([...h.engine.plan()],[]);
 h.setVerify(true);
 const accepted=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(accepted.ready,true,'server-authorized code allows Safari download');
});
test('OFFLINE is a nonblocking MUSIC dock and main Radio has verified readiness colors',()=>{
 assert.match(music,/class="geOfflineDockToggle"/);
 assert.match(music,/class="geOfflineWorkspace"/);
 assert.match(music,/class="geOfflineProgress"/);
 assert.match(music,/class="geOfflineChoices"[^>]*hidden/);
 assert.doesNotMatch(music,/class="geOfflineStart"/);
 assert.doesNotMatch(music,/class="geOfflineBack"/);
 assert.doesNotMatch(music,/classList\.add\('geOfflineOpen'\)/);
 assert.match(html,/ge-radio-offline-live-status/);
 assert.match(html,/OFFLINE ✓/);
 assert.match(radioLayoutCSS,/data-ge-state="ready"/);
 assert.match(source,/GE_RADIO_OFFLINE_PENDING_V2/);
 assert.match(source,/GE_RADIO_OFFLINE_STATUS_V2/);
 assert.match(source,/ge-radio-offline-status/);
 assert.match(source,/async function resume\(\)/);
});
test('UPDATE MISSING reuses the previous plan rather than downloading everything',async()=>{
 const h=makeHarness({safari:true});h.succeedPrana();
 const first=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(first.ready,true);
 const later=await h.engine.repair();
 assert.equal(later.ready,true);
 assert.equal(later.saved,1,'UPDATE MISSING keeps the chosen plan');
 assert.equal(h.engine.plan().length,1);
});
test('MUSIC OFFLINE shows only percent, ETA, progress bar, not counts or filenames',()=>{
 const start=music.indexOf('async function offlineCheck(){');
 const end=music.indexOf("offlineToggle.addEventListener('click'",start);
 const ui=music.slice(start,end);
 assert.ok(start>=0&&end>start);
 assert.ok(music.includes('class="geOfflinePercent"'));
 assert.ok(music.includes('class="geOfflineEta"'));
 assert.ok(music.includes('class="geOfflineProgress"'));
 assert.doesNotMatch(ui,/result\.saved\s*\+|result\.total|result\.missing\.length|event\.current|event\.total|event\.completed/);
 assert.match(ui,/READY/);
 assert.match(ui,/PARTIAL/);
 assert.match(ui,/UPDATE MISSING/);
 assert.match(music,/document\.getElementById\('offlineLaunchBtn'\)\?\.addEventListener\('click',openOffline\)/);
});
test('one service worker caches essential art, startup code and catalog; not all backgrounds',()=>{
 assert.match(sw,/GE_RADIO_SHELL_STATUS/);
 assert.match(sw,/ge-radio-media-v4/);
 assert.match(sw,/ge-music-v5\.js/);
 assert.doesNotMatch(sw,/offline-spectrum\.js/);
 assert.match(sw,/sun-pulse-engine\.js/);
 assert.match(sw,/sun-eq-profile-share\.js/);
 assert.match(sw,/iam-private-studio\.js/);
 assert.match(sw,/playlists\/registry\.json/);
 assert.match(sw,/ge-images\/img\/31\.gif/);
 assert.match(sw,/const ARTWORK=/);
 assert.match(sw,/offlineArtwork\(cache\)/,'Install validates the offline background package');
 assert.match(sw,/offlineArtwork\(shell\)/,'READY verifies every required background');
 assert.match(sw,/\.\/offline-assets\.json/,'One background manifest is part of the startup shell');
 assert.match(radioLayoutCSS,/#offlineLaunchBtn\[data-ge-state="ready"\]/,'Live READY color must be defined in the maintained layout CSS');
 assert.doesNotMatch(sw,/backgrounds\.map|ge-radio-backgrounds-v1/);
 assert.match(html,/\.\/offline-manager\.js\?v=[^"']+/);
 assert.match(html,/\.\/ge-music-v5\.js\?v=[^"']+/, 'Keep the existing Music player loaded');
 assert.match(html,/serviceWorker\.register\('\.\/sw\.js',\{scope:'\.\/',updateViaCache:'none'\}\)/);
 assert.ok(workerVersion,'Service worker advertises a version');
 const managerVersion=/const VERSION='([^']+)'/.exec(source)?.[1];
 assert.ok(managerVersion&&sw.includes(managerVersion),'Worker and downloader compatibility contract');
});

test('Sun EQ starts and recovers on iPhone and never stays OFF during playback',()=>{
 const js=readFileSync('radio/live-spectrum.js','utf8');
 const values=new Map();
 function start(paused=false){
  const handlers={},button={attrs:{},setAttribute(k,v){this.attrs[k]=v}};
  const audio={paused,ended:false,currentSrc:'https://example.test/ge-music/music/test.mp3',getAttribute(){return this.currentSrc},addEventListener(k,v){handlers[k]=v}};
  let arms=0,state='suspended';
  const window={GEAudioGain:{arm(){arms++;state='running';return true},getStatus(){return {contextState:state,spectrumReady:true}},getSpectrumFrame(){return {bins:new Uint8Array(1024).fill(80),fftSize:2048,sampleRate:44100}}},addEventListener(k,v){handlers[k]=v}};
  const document={hidden:false,getElementById(id){return id==='player'?audio:id==='sunLabBtn'?button:null},addEventListener(k,v){handlers[k]=v}};
  runInNewContext(js,{window,document,navigator:{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:1},location:{search:'',href:BASE,origin:'https://example.test'},localStorage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},setInterval:fn=>{handlers.timer=fn},performance:{now:()=>1000},URL,URLSearchParams});
  return {eq:window.GELiveAudioEQ,button,handlers,audio,arms:()=>arms,interrupt:()=>{state='interrupted'}};
 }
 const first=start();
 assert.equal(first.eq.isEnabled(),true);
 assert.equal(first.button.attrs['aria-pressed'],'true');
 assert.equal(first.arms(),1);
 assert.equal(first.eq.read().length,256);
 first.interrupt();first.handlers.timer();assert.equal(first.arms(),2);
 first.eq.setEnabled(false);assert.equal(first.button.attrs['aria-pressed'],'true');first.interrupt();first.handlers.playing();
 assert.equal(first.arms(),3);assert.equal(first.eq.read().length,256);
 first.audio.paused=true;first.eq.setEnabled(false);assert.equal(first.eq.isEnabled(),false);
 const reopened=start(true);assert.equal(reopened.eq.isEnabled(),false);assert.equal(reopened.arms(),0);
 reopened.audio.paused=false;reopened.handlers.playing();
 assert.equal(reopened.eq.isEnabled(),true);assert.equal(reopened.arms(),1);assert.equal(reopened.eq.read().length,256);
});
test('Shared audio graph never attaches a suspended context; real playback and trusted tap recover one FFT',async()=>{
 const js=readFileSync('radio/ge-gate-audio.js','utf8');
 const mediaEvents={},docEvents={};let contexts=0,sources=0,permission=false;
 const main={paused:false,ended:false,currentSrc:'https://example.test/ge-music/music/test.mp3',dataset:{},currentTime:1,duration:60,getAttribute(){return this.currentSrc},addEventListener(k,v){mediaEvents[k]=v}};
 const gain=()=>({value:1,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){}});
 const node=()=>({gain:gain(),frequency:{value:0},connect(){}});
 class Context{
  constructor(){contexts++;this.state='suspended';this.currentTime=1;this.sampleRate=16;this.destination={}}
  resume(){if(!permission)return new Promise(()=>{});this.state='running';return Promise.resolve()}
  createGain(){return node()}
  createBiquadFilter(){return node()}
  createConvolver(){return node()}
  createBuffer(ch,length){return {getChannelData(){return new Float32Array(length)}}}
  createMediaElementSource(el){assert.equal(el,main);assert.equal(this.state,'running');sources++;return node()}
  createAnalyser(){return {...node(),frequencyBinCount:1024,getByteFrequencyData(a){a.fill(75)}}}
 }
 const navigator={userActivation:{isActive:false}};
 const window={AudioContext:Context};
 const document={hidden:false,getElementById(id){return id==='player'?main:null},addEventListener(k,v){docEvents[k]=v}};
 runInNewContext(js,{window,document,navigator,location:{href:BASE,origin:'https://example.test'},URL,Float32Array,Uint8Array});
 mediaEvents.playing();
 assert.equal(contexts,1);assert.equal(sources,0);assert.equal(window.GEAudioGain.getStatus().active,false);
 assert.equal(main.paused,false);
 permission=true;navigator.userActivation.isActive=true;
 docEvents.click({isTrusted:true,target:{closest(){return null}}});
 // The AudioContext promise crosses the VM boundary. Flush the complete
 // microtask queue before checking the source attachment, not just two turns.
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sources,1);assert.equal(contexts,1);assert.equal(window.GEAudioGain.getStatus().spectrumReady,true);
 assert.equal(window.GEAudioGain.getSpectrumFrame().bins[0],75);
 mediaEvents.playing();docEvents.touchend({isTrusted:true,target:{closest(){return null}}});
 assert.equal(sources,1);
});
test('Sun EQ release contains no old reconnect button and rays start inside the image radius',()=>{
 const js=readFileSync('radio/live-spectrum.js','utf8');
 const css=readFileSync('radio/radio-components.css','utf8');
 const marker=/const UI_MARKER='([^']+)'/.exec(sw)?.[1];
 assert.ok(marker&&html.includes(marker));
 assert.match(html,/id="sunEQAura"[^>]*style="inset:0!important"/);
 assert.match(css,/#sunEQAura\{inset:0!important\}/);
 assert.ok(Number(/const baseRadius=(\d+);/.exec(html)?.[1])<50);
 assert.ok(!js.includes('RECONNECT LIVE EQ')&&!html.includes('id="geSunEQEnable"')&&!html.includes('id="geSunEQToggle"'));
 assert.match(html,/eq\.setEnabled\(sunEnabledModes\.size>0\)/);
 assert.match(sw,/const MEDIA_CACHE='ge-radio-media-v4'/);
});

test('saved inventory includes actual cached recordings; single delete and reload preserve other files',async()=>{
 const h=makeHarness();h.succeedPrana();
 await h.engine.save({mode:'checked',paths:[songs[0],songs[1]]});
 const inventory=await h.engine.listSaved();
 assert.equal(inventory.length,2);
 assert.ok(inventory.some(f=>f.path===songs[0]&&f.bytes===256));
 const removed=await h.engine.removeSaved([songs[0]]);
 assert.equal(removed.removed,1);
 assert.equal(await h.has(songs[0]),false);
 assert.equal(await h.has(songs[1]),true);
 const before=h.count(songs[1]);
 const reload=await h.engine.reloadSaved();
 assert.equal(reload.completed,1);
 assert.equal(h.count(songs[1]),before+1);
 assert.equal(await h.has(songs[0]),false);
 const cleared=await h.engine.removeSaved();
 assert.equal(cleared.remaining,0);
 assert.equal(h.engine.active(),false);
 assert.equal((await h.engine.listSaved()).length,0);
});

test('EQ preset publishing is owner-only, code scope is advanced editing only, and visitors retain local preferences',()=>{
 assert.match(html,/id="sunLabSave"[^>]*hidden[^>]*>SAVE TO GITHUB/);
 assert.ok(!html.includes('>SAVE ON DEVICE</button>'));
 assert.match(html,/function geRadioSunLabAllowed\(\)\{return true;\}/);
 assert.match(html,/if\(geSunOwnerVerified\)return true;/);
 assert.match(html,/receipt\.sunLab===true/);
 assert.match(html,/if\(!geRadioSunLabPrivateAllowed\(\)\)\{refresh\(\);return;\}/);
 assert.match(html,/if\(!geSunOwnerVerified\|\|!button\|\|button\.disabled\)return;/);
 assert.match(html,/changes:\{visual\},expected:\{visual:current\}/);
 assert.match(html,/proof\.settings\?\.visual\?\.sunEQ/);
 assert.match(html,/setPublishedSunEQ\(data\?\.visual\?\.sunEQ\)/);
 assert.match(html,/setItem\(SUN_MODE_SELECTED_KEY,mode\)/);
 assert.doesNotMatch(html,/localStorage\.setItem\(SUN_(?:LAB|MODE)_KEY,/);
 assert.doesNotMatch(html,/<script[^>]+src="\.\/sun-(?:lab-compact|eq-profile-share)\.js/);
 const css=readFileSync('radio/radio-components.css','utf8');
 assert.match(css,/#sunLabPanel\.ge-sunlab-public #sunLabGrid \.sunlab-row/);
 const backroom=readFileSync('backroom/index.html','utf8');
 assert.match(backroom,/id="brTuneEQ" href="\.\.\/radio\/\?eq_admin=1"/);
 assert.match(backroom,/ADVANCED EQ KNOBS · FOR THIS CODE ONLY/);
});

test('public ACCESS repair reuses healthy files and never fetches or deletes music',async()=>{
 const origin='https://example.test';
 const assets=new Map(),musicAssets=new Map([['saved.mp3','original recording']]);
 const fetches=[];
 const self={location:{href:origin+'/radio/sw.js'},navigator:{onLine:true},addEventListener(){}};
 const key=path=>new URL(typeof path==='string'?path:path.url,self.location.href).href;
 const cache={match:async path=>assets.get(key(path))?.clone(),
  put:async(path,res)=>assets.set(key(path),res.clone())};
 const caches={open:async name=>{assert.match(name,/^ge-radio-shell-/);return cache}};
 const payload=(path)=>new Response(
  path.endsWith('offline-assets.json')?JSON.stringify({backgrounds:['31.gif','47.gif']}):
  path.endsWith('index.html')?'<!doctype html><title>Grand Element Radio</title><div id="shipStage"></div><audio id="player"></audio>GE_RADIO_UI_BUILD_20261125_HUE_PREVIEW_V8':
  'geOfflineListBtn geRepairWebsite albumFullySelected Use the canonical same-origin recording for every album 20261125-eq-offline-v4 Published EQ editor: #sunEQAura{inset:0!important} .sun-hue-swatch 2026.11.25-offline-manager-v11-library',
  {headers:{'Content-Type':/\.json$/.test(path)?'application/json':/\.gif$/.test(path)?'image/gif':/\.jpg$/.test(path)?'image/jpeg':'text/plain'}});
 const ctx={self,caches,URL,Response,AbortController,setTimeout,clearTimeout,fetch:async path=>{fetches.push(String(path));return payload(String(path))}};
 const vm=await import('node:vm');
 const api=vm.runInNewContext(sw+'\n;({repairShell,REQUIRED})',ctx);
 for(const path of [...api.REQUIRED,'./index.html','./','../ge-images/img/47.gif'])assets.set(key(path),payload(key(path)));
 const healthy=await api.repairShell();
 assert.equal(healthy.ready,true);assert.equal(healthy.repaired,0);assert.equal(fetches.length,0);
 const missing=key('../ge-images/img/47.gif');assets.delete(missing);
 const restored=await api.repairShell();
 assert.equal(restored.ready,true);assert.equal(restored.repaired,1);assert.deepEqual(fetches,[missing]);
 assets.delete(missing);self.navigator.onLine=false;
 const offline=await api.repairShell();
 assert.equal(offline.ready,false);assert.equal(fetches.length,1);
 assert.equal(musicAssets.get('saved.mp3'),'original recording');
 assert.match(music,/class="geRepairWebsite"/);
 assert.match(music,/type:'GE_RADIO_SHELL_REPAIR'/);
});

test('Aether shares canonical source; Fire stays in the complete album selector; full selections illuminate',()=>{
 const preview=readFileSync('radio/preview-lab.html','utf8');
 const start=preview.indexOf('function geAudioSourceURL(t)'),end=preview.indexOf('async function startTrack(t)',start);
 const source=Function('URL','location','cleanMusicPath',preview.slice(start,end)+'return geAudioSourceURL;')(URL,{href:'https://example.test/radio/preview-lab.html',origin:'https://example.test'},path=>path);
 const path='ge-music/music/Grand Element - 2026 - Aether/Aether_04-Prana.mp3';
 assert.equal(source({path}), 'https://example.test/'+path.split('/').map(encodeURIComponent).join('/'));
 assert.match(music,/const albumNames=\[\.\.\.new Set\(catalogScope\.filter/);
 assert.match(music,/heading\.setAttribute\('aria-pressed',String\(complete\)\)/);
 assert.match(music,/albumBrowseHeading\[aria-pressed="true"\]/);
 const startSelection=music.indexOf('function albumFullySelected('),endSelection=music.indexOf('function toggleAlbumTracks(',startSelection);
 const state={selected:new Set(['fire1','fire2'])};
 const complete=Function('selectableAlbumTracks','state',music.slice(startSelection,endSelection)+'return albumFullySelected;')(album=>album==='Fire'?[{path:'fire1'},{path:'fire2'}]:[],state);
 assert.equal(complete('Fire'),true);state.selected.delete('fire2');assert.equal(complete('Fire'),false);assert.equal(complete('Empty'),false);
});
test('five public presets including Water and Rainbow remain and Glow follows measured audio',()=>{
 assert.deepEqual([...html.matchAll(/data-sun-mode="([^"]+)"/g)].map(m=>m[1]),['spectrum','aurora','glow','waterfall']);
 const a=html.indexOf('  let glowEnvelope=0;'),b=html.indexOf('  function updateSunEQ(live)',a);
 const inner={style:{}},outer={style:{}},bins=new Uint8Array(256);
 const aura={style:{},querySelector:s=>s.includes('inner')?inner:outer};
 const update=Function('sunEQAura','sunEQFog','eqData','sunNum','clamp','lerp','currentAudioEnergy',html.slice(a,b)+'return updateGlowSun;')(aura,{style:{}},bins,(k,v)=>v,(v,a,b)=>Math.max(a,Math.min(b,v)),(a,b,t)=>a+(b-a)*t,()=>.2);
 update(false,0);const quiet=outer.style.boxShadow;bins.fill(220,0,64);update(true,33);
 assert.notEqual(outer.style.boxShadow,quiet);const loud=outer.style.boxShadow;
 bins.fill(0);update(false,66);assert.notEqual(outer.style.boxShadow,loud);
});
test('Hide Text moves the live EQ nodes rather than replacing the effect',()=>{
 assert.match(html,/const effectLayers=\[\$\('sunEQFog'\),\$\('sunEQAura'\)\]/);
 assert.match(html,/target\.insertBefore\(layer,anchor\)/);
 assert.match(html,/syncHiddenSunEffects\(\)/);
 assert.match(readFileSync('radio/sun-lab-transparency.css','utf8'),/#geFloatingSunImg\{\s*opacity:var\(--ge-sun-art-opacity,1\)/);
});

test('EQ hue previews match all seven color sliders and relative Waterfall hues',()=>{
 const ids=['slHue','slAltHue','slLowHue','slMidHue','slHighHue','slInnerGlowHue','slOuterGlowHue'];
 for(const id of ids){
  assert.match(html,new RegExp('id="'+id+'Preview"'));
  assert.match(html,new RegExp('id="'+id+'" class="sun-hue-slider"'));
 }
 const start=html.indexOf('  function sunHuePreview('),end=html.indexOf('  function refreshSunHuePreviews()',start);
 const hue=Function(html.slice(start,end)+'return sunHuePreview;')();
 assert.equal(hue('slLowHue',256),256);
 assert.equal(hue('slMidHue',169),169);
 assert.equal(hue('slHighHue',197),197);
 assert.equal(hue('slHue',0),210);
 assert.equal(hue('slAltHue',68,0),278);
 assert.equal(hue('slAltHue',100,100),50);
 assert.match(html,/if\(SUN_HUE_CONTROLS.includes\(id\)\)refreshSunHuePreviews\(\)/);
});

test('Water profile remains exact and Rainbow has its own measured palette',()=>{
 assert.match(html,/data-sun-mode="spectrum"[^>]*>Water<\/button>/);
 assert.match(html,/id="sunSpectrumBlend"[^>]*type="range"/);
 assert.match(html,/spectrum:'spectrum',rainbow:'spectrum'/);
 const original=JSON.parse(/spectrum:(\{"waveType":"spectrum"[^\n]+\}),/.exec(html)[1]);
 const warm=JSON.parse(/rainbow:(\{"waveType":"spectrum"[^\n]+\}),/.exec(html)[1]);
 assert.deepEqual([original.lowHue,original.midHue,original.highHue,original.spectrumSpeed,original.spectrumGain],[255,220,171,6,76]);
 assert.deepEqual([warm.lowHue,warm.midHue,warm.highHue],[230,50,0]);
 assert.match(html,/rainbow\?rainbowRippleColor/);
});
test('website station shuffle uses only approved songs and inserts measured GEIDs',()=>{
 const start=html.indexOf('function buildStaticRadioRotation('),end=html.indexOf('async function fetchStaticRadioMaster()',start);
 assert.ok(start>=0&&end>start);
 const build=new Function('CONFIG','radio2ValidTrack','orderedSort',html.slice(start,end)+'return buildStaticRadioRotation;')({STATION_ID_MIN_SONGS:4,STATION_ID_MAX_SONGS:6},()=>true,(a,b)=>a.localeCompare(b));
 const songs=Array.from({length:36},(_,i)=>({url:String(i).padStart(2,'0'),kind:'song'}));
 const ids=[{url:'id',kind:'station_id'}];
 const shuffle=build(songs,ids,'shuffle',5);
 assert.deepEqual(shuffle,build(songs,ids,'shuffle',5));
 assert.notDeepEqual(shuffle.filter(t=>t.kind==='song'),songs);
 assert.deepEqual(shuffle.filter(t=>t.kind==='song').map(t=>t.url).sort(),songs.map(t=>t.url));
 let n=0;for(const t of shuffle){if(t.kind==='station_id'){assert.ok(n>=4&&n<=6);n=0;}else n++;}
 assert.deepEqual(build(songs.slice().reverse(),ids,'album',5),songs);
});

test('Rainbow maps measured energy through blue, green, yellow, orange and red without clipping band gain',()=>{
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
 const start=html.indexOf('  const RAINBOW_STOPS='),end=html.indexOf('  function rippleRadialProfile(',start);
 const color=new Function('clamp','lerp',html.slice(start,end)+'return {rainbowHeat,rainbowRippleColor};')(clamp,lerp);
 assert.deepEqual(color.rainbowRippleColor([.1,0,0],1,.12,.58).rgb,[12,36,145]);
 assert.deepEqual(color.rainbowRippleColor([0,.58,0],1,.12,.58).rgb,[255,20,12]);
 assert.equal(color.rainbowRippleColor([0,0,0],1,.12,.58).alpha,0);
 const sampleStart=html.indexOf('  function measuredSpectrumBands('),sampleEnd=html.indexOf('  function auroraBandLevels(',sampleStart);
 const sample=new Function('clamp','lerp',html.slice(sampleStart,sampleEnd)+'return measuredSpectrumBands;')(clamp,lerp);
 const bins=new Uint8Array(64).fill(110);
 const band=g=>sample(bins,'unknown',44100,[g,g,g],0,true).mid;
 assert.ok(band(1)<band(3)&&band(3)<band(10)&&band(10)<1);
 assert.ok(sample(bins,'unknown',44100,[1,1,1],1,true).mid>band(1));
 assert.doesNotMatch(html,/id="sunSpectrumOptions"/);
 assert.doesNotMatch(html,/function sliderDragValue|enableSunLabTouchScroll/);
});

test('personal effect zero is the approved midpoint and never rewrites owner presets',()=>{
 const start=html.indexOf('  function sunOffsetValue('),end=html.indexOf('  const SUN_PUBLIC_PREF_KEY=',start);
 assert.ok(start>=0&&end>start);
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const mapper=new Function('clamp',html.slice(start,end)+'return {sunOffsetValue,sunValueOffset};')(clamp);
 for(const [base,cap] of [[64,120],[1000,1500],[43,95],[78,125]]){
  assert.equal(mapper.sunOffsetValue(0,base,cap),base);assert.equal(mapper.sunOffsetValue(-100,base,cap),0);assert.equal(mapper.sunOffsetValue(100,base,cap),cap);assert.equal(mapper.sunValueOffset(base,base,cap),0);
 }
 const rainbow=JSON.parse(/rainbow:(\{"waveType":"spectrum"[^\n]+\}),/.exec(html)[1]);
 assert.deepEqual([rainbow.bass,rainbow.mid,rainbow.treble,rainbow.compression,rainbow.spectrumGain],[64,64,1000,0,78]);
 assert.match(html,/function savePersonalSun\(/);assert.match(html,/function resetPersonalSun\(/);assert.match(html,/if\(before.personal\)/);
 assert.match(html,/data-sun-enable="spectrum"/);assert.match(html,/input.min=centered\?'-100'/);
});

test('scheduled Radio uses one native play request and reports permission rather than a false connection',()=>{
 const start=html.indexOf('function requestRadio2NativePlay('),end=html.indexOf('\n}',start)+2;
 assert.ok(start>=0&&end>start);
 assert.match(html.slice(start,end),/play=audio\.play\(\)/);
 assert.doesNotMatch(html.slice(start,end),/audio\.load\(|audio\.src\s*=/);
 assert.match(html.slice(start,end),/!userGesture&&\(radio2PlayPending\|\|liveState\.autoplayBlocked\)/);
 assert.match(html.slice(start,end),/error\?\.name==='NotAllowedError'/);
 assert.match(html.slice(start,end),/setLiveStatus\('TAP RADIO TO PLAY'\)/);
 assert.match(html,/if\(!deferPlay\)radio2PlayCurrent\(\{userGesture\}\)/);
 assert.match(html,/const connected=radioTransportConfirmed\(\)/);
 assert.match(html,/setPressed\(button,connected\)/);
 assert.match(html,/function confirmRadio2ForwardTime\(t\)/);
 assert.match(html,/if\(!offlinePlaybackMode\(\)&&!explicitMusic&&!state.userStarted/);
 const boot=html.slice(html.indexOf('(async function boot(){'));
 assert.ok(boot.indexOf('void requestRadioStart()')<boot.indexOf('registerServiceWorker()'));
 const qr=readFileSync('qr/radio/index.html','utf8');
 assert.doesNotMatch(qr,/player\.play\(|p\.play\(/);
 assert.match(qr,/if\(siteReady\)\{hideHint\(\);startAlbumAudio\(userGesture\)/);
});


test('effect activation and editor selection are independent; every primary effect is directly accessible',()=>{
 for(const mode of ['spectrum','aurora','glow','waterfall']){
  assert.ok(html.includes('data-sun-enable="'+mode+'"'));
  assert.ok(html.includes('data-sun-mode="'+mode+'"'));
 }
 const start=html.indexOf("modeBar.addEventListener('change'"),end=html.indexOf("const controlPages=",start);
 const handlers=html.slice(start,end);
 assert.match(handlers,/changeSunEnabled\(box.dataset.sunEnable,box.checked\)/);
 assert.match(handlers,/chooseSunMode\(btn.dataset.sunMode\)/);
 assert.doesNotMatch(handlers,/pointerdown|pointerup|held/);
 assert.doesNotMatch(html,/sunSpectrumDisclosure|sunLabPersonalToggle|geSunLabScrollRail/);
 assert.match(html,/id="sunLabControlPages"/);
});


test('Spectrum blend preserves both endpoints and a continuous mix',()=>{
 const line=/function sunSpectrumWeight\(mode,blend\)\{[^\n]+\}/.exec(html)[0];
 const weight=new Function(line+';return sunSpectrumWeight')();
 assert.deepEqual([weight('spectrum',0),weight('rainbow',0)],[1,0]);
 assert.deepEqual([weight('spectrum',100),weight('rainbow',100)],[0,1]);
 assert.deepEqual([weight('spectrum',50),weight('rainbow',50)],[.5,.5]);
 assert.equal(weight('aurora',50),1);
 assert.doesNotMatch(html,/data-sun-enable="rainbow"/);
 assert.match(html,/setPanelVisible\(!sunLabPanel.classList.contains\('show'\)\)/);
});


test('authorized publishing occupies its own row and standby signal is visible',()=>{
 const dock=html.slice(html.indexOf('<div id="geUtilityRow"'),html.indexOf('<section id="sunLabPanel"'));
 assert.doesNotMatch(dock,/id="sunLabSave"|id="sunLabCopy"/);
 assert.match(html,/id="sunLabOwnerActions"[^>]*hidden[^>]*>[\s\S]*?id="sunLabCopy"[\s\S]*?id="sunLabSave"/);
 assert.match(html,/ownerActions.hidden=!\(editor\|\|pending\)/);
 assert.match(html,/\.62\+wave.energy\*\.38/);
 assert.match(html,/ctx.lineWidth=1.8\+wave.energy\*1.6/);
 assert.match(html,/const visual=target\?\.closest\?\.\('#sunLabBtn/);
 assert.match(html,/else if\(audio.paused&&liveState.wantedPlayback\)requestRadio2NativePlay\(\)/);
 assert.match(html,/window.addEventListener\('touchend',recoverRadioGesture/);
});


test('original Radio utility buttons stay in their native grid; EQ has its own actions',()=>{
 const strip=html.slice(html.indexOf('<div id="geDesktopUtilityStrip"'),html.indexOf('<!-- geDesktopUtilityStrip; display:contents on mobile -->'));
 assert.match(strip,/<div id="geUtilityRow"[^>]*>\s*<button id="offlineLaunchBtn"/);
 assert.match(strip,/<a class="bc-btn"[^>]*>[\s\S]*?<\/a>\s*<button id="sunLabBtn"/);
 assert.doesNotMatch(strip,/ge-eq-slot|ge-normal-slot|sunLabLocalSave|sunLabUndo/);
 assert.match(html,/id="sunLabEditActions"[^>]*>[\s\S]*?id="sunLabLocalSave"[\s\S]*?id="sunLabUndo"[\s\S]*?id="sunLabLocalReset"/);
 assert.doesNotMatch(readFileSync('radio/radio-components.css','utf8'),/#geUtilityRow\{position:fixed/);
 assert.match(html,/function syncSunDockAnchor\(/);
});


test('shuffle exhausts the eligible cycle and station IDs have one-second edge envelopes',()=>{
 const gate=readFileSync('radio/ge-gate-audio.js','utf8');
 const a=gate.indexOf('  function stationEnvelope('),b=gate.indexOf('  function syncStationEnvelope(',a);
 const env=new Function(gate.slice(a,b)+'return stationEnvelope')();
 assert.deepEqual([env(0,10),env(.5,10),env(1,10),env(9,10),env(9.5,10),env(10,10)],[0,.5,1,1,.5,0]);
 const start=html.indexOf('function pickWeightedShuffle('),end=html.indexOf('function normalizationUpcomingURLs(',start);
 const q=['a','b','c','d'],state={shuffle:true,shufflePlayed:new Set(['a','b','c']),upNext:[],currentURL:'c',recent:[]};
 const f=new Function('state','allowedCatalog','canonicalSongPath','isCore','isLegacy','songLoves','CONFIG','loveNormalize','parseTrack',html.slice(start,end)+'return {pickWeightedShuffle,fillShuffleLookahead}')(state,()=>q,x=>x,()=>true,()=>false,new Set(),{},x=>x,x=>({song:x}));
 assert.equal(f.pickWeightedShuffle(),'d');f.fillShuffleLookahead(5);assert.deepEqual(state.upNext,['d']);
 state.shufflePlayed.add('d');f.fillShuffleLookahead(5);assert.deepEqual(state.upNext,[]);assert.equal(f.pickWeightedShuffle(),'');
});


test('public artwork opacity and effect origin support the original midpoint and center point',()=>{
 const row=html.match(/<div class="sunlab-row sunlab-public-control" id="geSunArtTransparencyRow">[^\n]+/)[0];
 assert.match(row,/id="geAlphaSun"[^>]*min="0" max="100"/);
 const a=html.indexOf('  function sunOriginBounds('),b=html.indexOf('  function personalSunBounds(',a);
 const f=new Function('clamp',html.slice(a,b)+'return {sunOriginBounds,sunOriginValue,sunOriginOffset}')((v,lo,hi)=>Math.max(lo,Math.min(hi,v)));
 for(const [mode,base] of [['spectrum',-2],['rainbow',-2],['aurora',-10],['waterfall',0],['glow',0]]){
  const limits=f.sunOriginBounds(mode);
  assert.equal(f.sunOriginValue(-100,base,...limits),limits[0]);
  assert.equal(f.sunOriginValue(0,base,...limits),base);
  assert.equal(f.sunOriginValue(100,base,...limits),limits[1]);
  assert.equal(f.sunOriginOffset(base,base,...limits),0);
 }
 assert.match(html,/inner=Math.max\(0,innerScale\*sunWidth\/2\)/);
});


test('Continuous artwork is full-width and begins at the current song album',()=>{
 const script=html.slice(html.indexOf('<script id="ge-shuffle-album-rainbow">'),html.indexOf('<script id="ge-music-button-album-flight-v1">'));
 const a=script.indexOf(' function albumStripSong('),b=script.indexOf(' function paint(',a);
 const helpers=new Function('albums','COVER_SECONDS',script.slice(a,b)+'return {albumStripSong,advanceAlbumStrip,albumStripOffset}')(['Fundamental Groove','Trio','Live'],10);
 assert.deepEqual(helpers.albumStripSong('Trio • 02 • Song'),{index:1,key:'trio • song'});
 assert.deepEqual(helpers.albumStripSong('Trio • Song'),{index:1,key:'trio • song'});
 assert.equal(helpers.albumStripSong('GE Station Identification'),null);
 assert.equal(helpers.advanceAlbumStrip(1,5,3),1.5);
 assert.equal(helpers.advanceAlbumStrip(2.5,5,3),0);
 assert.equal(helpers.albumStripOffset(0,3,200,200),-60);
 assert.equal(helpers.albumStripOffset(1,3,200,200),-40);
 for(const [width,height] of [[120,44],[200,72],[320,80],[250,250]]){
   const offset=helpers.albumStripOffset(1,3,width,height);
   const top=-offset/100*5*width;
   assert.ok(Math.abs(top+height-3*width)<.00001,'Bottom edge aligns with the button');
   assert.ok(helpers.albumStripOffset(1.5,3,width,height)>offset,'Artwork moves downward');
   assert.ok(Math.abs(helpers.albumStripOffset(3,3,width,height)-helpers.albumStripOffset(0,3,width,height)-60)<.00001,'Loop remains periodic');
 }
 assert.match(script,/albumStripOffset\(position,albums.length,row.clientWidth,row.clientHeight\)/);
 assert.match(script,/strip.replaceChildren\(dots\[0\]\.cloneNode\(true\),\.\.\.\[\.\.\.dots\]\.reverse\(\),dots\[dots.length-1\]\.cloneNode\(true\)\)/);
 assert.match(radioLayoutCSS,/\.ge-album-strip\{\s*position:absolute;top:0;left:0;width:100%/);
 assert.match(radioLayoutCSS,/\.ge-album-rainbow:not\(\.ge-planets-orbit\) \.ge-album-rainbow-planet\{[\s\S]*?border-radius:0/);
});

 test('Radio title uses the existing heading with accessible, bounded independent animations',()=>{
 const titleScript=html.slice(html.indexOf('<script id="ge-radio-wordmark-animation">'),html.indexOf('<script id="ge-music-button-album-flight-v1">'));
 assert.match(html,/<h1><span class="ge-radio-wordmark"><span class="ge-radio-wordmark-text">Grand Element Radio<\/span><\/span><\/h1>/);
 assert.match(titleScript,/33000\+Math.floor\(Math.random\(\)\*38001\)/);
 assert.match(titleScript,/document.hidden\|\|motion.matches/);
 assert.match(titleScript,/geRadioTitleShine/);
});

test('An individual album keeps ALBUMS active without changing its detail layout',()=>{
 const start=music.indexOf('function activeCategory(){');
 const end=music.indexOf('function card(',start);
 const category=new Function('state',music.slice(start,end)+'return activeCategory()');
 for(const view of ['albums','album:Aether','album:Intergy','album:Singles'])assert.equal(category({view}),'albums');
 for(const view of ['browse-songs','all','checked','test-purchases'])assert.equal(category({view}),'songs');
 for(const view of ['playlist-display','user-playlists','ge-playlists','playlist-order','vault:1','local:1'])assert.equal(category({view}),'playlists');
 assert.ok(music.includes("const activeNav=cat==='albums'?'.albumDetailBack':cat==='playlists'?'.albumDetailPlaylist':'.albumDetailSongs';"));
 assert.ok(music.includes("el(nav).setAttribute('aria-pressed',String(selected));"));
 assert.ok(music.includes("el(nav).classList.toggle('geNavActive',selected);"));
 assert.ok(music.includes("el('.scroll').classList.toggle('geAlbumUniverse',albumUniverseActive);"));
 assert.ok(!music.includes('.window:has(.browse [data-tab="albums"][aria-pressed="true"])'));
});

test('The original OFFLINE and SHARE controls flank the Blue Sun in one footer group',()=>{
 const footer=music.slice(music.indexOf('<div class="geFooterCenter"'),music.indexOf('<div class="selectionActions">',music.indexOf('<div class="geFooterCenter"')));
 assert.ok(footer.includes('class="geOfflineDockToggle"'));
 assert.ok(footer.indexOf('class="geOfflineDockToggle"')<footer.indexOf('class="gePlayerSunReturn"'));
 assert.equal((music.match(/<button class="geOfflineDockToggle"/g)||[]).length,1);
 assert.ok(music.includes("el('.geFooterCenter').append(shareSelectedButton);"));
 assert.ok(music.includes("offlineToggle.addEventListener('click',()=>showOfflineChoices(offlineChoices.hidden));"));
 assert.ok(music.includes("void window.GEShareMusicSelection?.(selected);"));
 assert.ok(music.includes('grid-template-areas:"select center actions"'));
 assert.ok(!music.includes('grid-template-areas:"select actions" "center center"'));
 assert.ok(music.includes('grid-template-columns:minmax(0,2fr) minmax(0,3fr) minmax(0,2fr)!important'));
 assert.ok(music.includes("el('.selectionBar').insertBefore(selectionTools,el('.geFooterCenter'));"));
 // Three nested groups each fit their allocated width at common phone sizes.
 for(const viewport of [320,375,390,430,768,1280]){
  const available=viewport-10-6;
  const outer=available*2/7,center=available*3/7;
  assert.ok((outer-3)/2>=40);
  assert.ok((center-6)/3>=40);
  assert.ok(Math.abs(outer+3+center/2+5-viewport/2)<.00001);
 }
 assert.ok(music.includes('.geFooterCenter > .shareSelected{grid-column:3;grid-row:1}'));
 assert.ok(music.includes('.geFooterCenter > .geOfflineDockToggle{grid-column:1;grid-row:1}'));
 assert.ok(music.includes('.geFooterCenter > .gePlayerSunReturn{grid-column:2;grid-row:1'));
});


test('The original two MUSIC top rows are compact and footer icons retain existing actions',()=>{
 assert.ok(music.includes('<div class="albumDetailNav" aria-label="Album navigation">'));
 assert.ok(music.includes('<div class="geBrowseTools" role="search"'));
 assert.ok(!music.includes('geMusicTopBar'));
 assert.ok(music.includes('.albumDetailNav{order:1!important;display:flex!important;flex-wrap:nowrap!important}'));
 assert.ok(music.includes('.geBrowseTools{order:2!important;display:grid!important;grid-template-columns:minmax(0,1fr) auto auto auto!important'));
 assert.ok(music.includes('height:36px!important;min-height:36px!important'));
 assert.ok(music.includes('min-height:40px;padding:6px 12px'));
 assert.ok(music.includes('grid-template-areas:"select center actions"'));
 assert.ok(music.includes('aria-label="Offline downloads"'));
 assert.ok(music.includes("shareSelectedButton.title='Share';"));
 assert.ok(music.includes("shareSelectedButton.setAttribute('aria-label','Share selected songs or current playlist');"));
 assert.equal((music.match(/class="geFooterIcon"/g)||[]).length,2);
 assert.ok(music.includes("offlineToggle.addEventListener('click',()=>showOfflineChoices(offlineChoices.hidden));"));
 assert.ok(music.includes("void window.GEShareMusicSelection?.(selected);"));
});

test('Blue Sun overlaps two-second HUD fades with six-second travel and preserves the six-second hold',()=>{
 const start=html.indexOf('(function createHUDController(){'),end=html.indexOf('// Smart bubble layout:',start);
 const source=html.slice(start,end);
 const classes=new Set(['view-player']);let classWrites=0,observeBody=null;
 const classList={contains:x=>classes.has(x),add:(...x)=>{classWrites++;x.forEach(v=>classes.add(v))},remove:(...x)=>{classWrites++;x.forEach(v=>classes.delete(v))}};
 const style={},dataset={},attrs={},events={},storage={},bodyStyles={};let motion=null,timers=[],rectOverride=null,stops=0,reduced=false;
 const frames=new Map();let frameId=0;
 const raf=f=>{frames.set(++frameId,f);return frameId};
 const caf=id=>frames.delete(id);
 const tick=ms=>{motion.currentTime=ms;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(f=>f());};
 const floating={style,dataset,dispatchEvent(){stops++},getBoundingClientRect:()=>rectOverride||{left:parseFloat(style.left),top:parseFloat(style.top),width:parseFloat(style.width),height:parseFloat(style.height)},animate:(frames,options)=>{motion={frames,options,currentTime:0,cancel(){this.cancelled=true}};return motion}};
 const normal={getBoundingClientRect:()=>({left:10,top:20,right:110,bottom:120,width:100,height:100})};
 const elements={geFloatingSun:floating,homeLink:normal,sunLabAutoHide:{setAttribute:(k,v)=>attrs[k]=v,addEventListener:(k,v)=>events[k]=v},hudTap:{addEventListener:(k,v)=>events[k]=v}};
 const doc={body:{classList,style:{setProperty:(k,v)=>bodyStyles[k]=v}},querySelector:()=>null};
 const window={GEMusicV5:{state:()=>({open:false})}};
 const localStorage={getItem:k=>storage[k]??null,setItem:(k,v)=>storage[k]=v};
 const delay=(f,ms)=>{const entry={f,ms};timers.push(entry);return entry};
 const cancel=t=>timers=timers.filter(v=>v!==t);
 const Observer=class{constructor(callback){observeBody=callback}observe(){}};
 new Function('$','window','document','localStorage','CONFIG','location','URLSearchParams','MutationObserver','innerWidth','innerHeight','matchMedia','getComputedStyle','setTimeout','clearTimeout','setInterval','Event','geSharedAlbumArrivalPending','requestAnimationFrame','cancelAnimationFrame',source)(id=>elements[id],window,doc,localStorage,{HUD_KEY:'hud',HUD_IDLE_MS:1000},{search:''},URLSearchParams,Observer,400,800,()=>({matches:reduced}),()=>style,delay,cancel,()=>{},class{},false,raf,caf);
 const hud=window.GEHUD,tap=()=>events.pointerdown({preventDefault(){}});
 assert.equal(hud.getSunAutoHide(),false);assert.equal(attrs['aria-pressed'],'false');
 // DOMTokenList.remove may emit a class mutation even for an absent token.
 const beforeObserver=classWrites;observeBody();observeBody();assert.equal(classWrites,beforeObserver);
 hud.hide();assert.equal(motion.options.duration,6000);assert.equal(motion.frames[1].left,'150px');assert.equal(motion.frames[1].top,'350px');
 assert.equal(bodyStyles['--ge-hud-fade-duration'],'2000ms');assert.equal(classes.has('hud-revealing'),false);
 motion.onfinish();assert.equal(style.left,'150px');assert.equal(timers.length,0);assert.equal(classes.has('sun-faded'),false);
 tap();assert.equal(dataset.returning,'1');assert.equal(motion.options.duration,6000);
 assert.equal(motion.frames[0].left,'150px');assert.equal(motion.frames[1].left,'10px');
 assert.equal(motion.frames[1].top,'20px');assert.equal(classes.has('hud-hidden'),true);
 const returning=motion;tap();assert.equal(motion,returning);assert.equal(stops,1);
 assert.equal(classes.has('hud-revealing'),true);assert.equal(bodyStyles['--ge-hud-fade-duration'],'0ms');
 tick(3999);assert.equal(classes.has('hud-revealing'),true);tick(4000);assert.equal(classes.has('hud-revealing'),true);assert.equal(classes.has('hud-hidden'),true);assert.equal(dataset.returning,'1');
 motion.onfinish();assert.equal(classes.has('hud-hidden'),false);assert.equal(classes.has('hud-revealing'),false);assert.equal(dataset.returning,undefined);assert.equal(frames.size,0);
 const afterReturn=classWrites;observeBody();observeBody();assert.equal(classWrites,afterReturn);
 hud.setSunAutoHide(true);assert.equal(storage.GE_SUN_AUTO_HIDE_V1,'1');assert.equal(attrs['aria-pressed'],'true');
 hud.hide();assert.equal(timers.length,0);motion.onfinish();assert.equal(timers.length,1);assert.equal(timers[0].ms,6000);
 const fade=timers.shift();fade.f();assert.equal(classes.has('sun-faded'),true);
 tap();assert.equal(classes.has('sun-faded'),false);assert.equal(classes.has('hud-hidden'),true);
 motion.onfinish();assert.equal(classes.has('hud-hidden'),false);
 hud.hide();const outward=motion;rectOverride={left:80,top:185,width:100,height:100};tap();rectOverride=null;
 assert.equal(outward.cancelled,true);assert.equal(motion.options.duration,3000);assert.equal(motion.frames[0].left,'80px');assert.equal(motion.frames[1].left,'10px');assert.equal(timers.length,0);
 tick(999);assert.equal(classes.has('hud-revealing'),false);tick(1000);assert.equal(classes.has('hud-revealing'),true);
 motion.onfinish();assert.equal(classes.has('hud-hidden'),false);
 hud.hide();motion.onfinish();rectOverride={left:200,top:300,width:160,height:160};tap();rectOverride=null;
 assert.equal(motion.frames[0].width,'160px');assert.equal(motion.frames[1].width,'100px');assert.equal(style.transform,'translate3d(0px,0px,0) scale(1)');
 motion.onfinish();assert.equal(classes.has('hud-hidden'),false);
 hud.hide();const canceled=motion;hud.show();assert.equal(canceled.cancelled,true);assert.equal(canceled.onfinish,null);assert.equal(timers.length,0);
 hud.setSunAutoHide(false);assert.equal(storage.GE_SUN_AUTO_HIDE_V1,'0');
 reduced=true;hud.hide();assert.equal(style.left,'150px');tap();assert.equal(classes.has('hud-hidden'),false);assert.equal(dataset.returning,undefined);assert.equal(frames.size,0);
 reduced=false;hud.hide();motion.onfinish();tap();tick(4000);assert.equal(classes.has('hud-revealing'),true);hud.resetForView();assert.equal(classes.has('hud-revealing'),false);assert.equal(frames.size,0);
});


test('Radio playback evidence is independent of visuals and rejects silent or stale states',()=>{
 const a=html.indexOf('function radioTransportConfirmed(){'),b=html.indexOf('\nfunction syncMainTransport()',a);
 const state={live:true,livePreparing:false},liveState={wantedPlayback:true};
 const audio={paused:false,muted:false,ended:false,error:null,seeking:false,volume:1,readyState:4,currentSrc:'https://example.test/track.mp3'};
 const radio2={active:true,url:audio.currentSrc};
 let graph={active:false},bins=null;
 const window={GEAudioGain:{getStatus:()=>graph,getSpectrumFrame:()=>bins?{bins}:null}};
 const run=new Function('state','liveState','audio','radio2','window','Date','observedRadio2Progress','lastRadio2Progress','observedRadio1Progress','lastRadio1Progress',html.slice(a,b)+';return radioTransportConfirmed();');
 const check=(progress=false,age=0)=>run(state,liveState,audio,radio2,window,{now:()=>10000},progress,10000-age,false,0);
 assert.equal(check(),false);assert.equal(check(true),true);assert.equal(check(true,7000),false);
 bins=new Uint8Array([0,24]);graph={active:true,contextState:'running'};assert.equal(check(),true);
 audio.muted=true;assert.equal(check(true),false);audio.muted=false;
 audio.paused=true;assert.equal(check(true),false);audio.paused=false;
 audio.seeking=true;assert.equal(check(true),false);audio.seeking=false;
 graph.contextState='suspended';assert.equal(check(true),false);graph.contextState='running';
 audio.currentSrc='old-track';assert.equal(check(true),false);audio.currentSrc=radio2.url;
 liveState.wantedPlayback=false;assert.equal(check(true),false);
});
test('HUD fades only text and controls during the first and final two seconds of Sun travel',()=>{
 const base=readFileSync('radio/radio-base.css','utf8');
 assert.match(base,/body\.view-player :is\([^\n]+\)\{transition:opacity var\(--ge-hud-fade-duration,2s\) ease\}/);
 assert.match(base,/hud-hidden:not\(\.hud-revealing\)/);
 for(const line of base.split('\n').filter(line=>line.includes('body.view-player')&&line.includes('var(--ge-hud-fade-duration')||line.includes('body.view-player.hud-hidden')&&line.includes('hudCombined')||line.includes('transition-duration:0s')&&line.includes('hudCombined'))){
  assert.ok(line.includes('#geDesktopUtilityStrip :is(button,a.bc-btn,#hudCombined,.section-label)'),'fade actual utility controls even when wrappers are display:contents');
 }
 assert.doesNotMatch(base,/\.wrap > #geDesktopUtilityStrip > \*/);
 assert.doesNotMatch(base,/hud-hidden[^\n]*transition-duration:\.25s/);
 assert.match(base,/body\.view-player\.hud-hidden #homeLink\{visibility:hidden/);
 assert.match(base,/body\.hud-hidden:not\(\.view-player\) \.wrap/);
 assert.match(html,/moveSun\(sunBox\(home.left,home.top,home.width,home.height\),duration,revealHUD,true\)/);
 assert.match(html,/HUD_FADE_MS=2000/);
 assert.match(html,/const revealAt=duration-fadeDuration/);
});

test('LITE uses the existing activated offline library with no recording network requests',async()=>{
 const h=makeHarness();h.succeedPrana();
 assert.equal(await h.engine.openSavedSong(songs[0]),null);
 await h.engine.save({mode:'checked',paths:[songs[0]]});
 const before=h.count(songs[0]);h.setOnline(false);
 const blob=await h.engine.openSavedSong(songs[0]);
 assert.ok(blob&&blob.size===256);
 assert.equal(h.count(songs[0]),before);
 assert.equal(await h.engine.openSavedSong(songs[1]),null);
 assert.equal(await h.engine.openSavedSong(station),null);
 assert.equal((await h.engine.listSaved()).length,1);
 const lite=readFileSync('radio/offline-lite.html','utf8');
 assert.match(lite,/data-ge-playback-only/);
 assert.match(lite,/engine\.openSavedSong/);
 assert.doesNotMatch(lite,/live-spectrum|ge-gate-audio|\.save\(/);
 assert.match(lite,/website-live\.js/);
 assert.match(lite,/id="play" type="button" aria-pressed="true">RADIO/);
 assert.match(lite,/id="litePlay" type="button">PLAY/);
 assert.match(lite,/if\(navigator\.onLine===false\)void saved\(\)/);
 assert.match(lite,/engine\.openSavedSong/);
 assert.match(lite,/ge-home-gate-stop\.js/);
 assert.match(sw,/'\.\/offline-lite\.html'/);
 assert.match(music,/class="geOfflineFullPlayer" aria-pressed="true">FULL PLAYER<\/button>[\s\S]*class="geOfflineLitePlayer" aria-pressed="false">LITE PLAYER/);
});

test('offline player preference is exclusive, persistent and independent of playback navigation',async()=>{
 const h=makeHarness();h.succeedPrana();
 assert.equal(h.engine.playerMode(),'full');
 assert.equal(h.engine.setPlayerMode('lite'),true);
 assert.equal(h.engine.playerMode(),'lite');
 assert.equal(h.engine.setPlayerMode('invalid'),false);
 assert.equal(h.engine.playerMode(),'lite');
 await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(h.engine.playerMode(),'lite');
 assert.ok(await h.engine.openSavedSong(songs[0]));
 assert.equal(h.engine.setPlayerMode('full'),true);
 assert.equal(h.engine.playerMode(),'full');
 assert.ok(await h.engine.openSavedSong(songs[0]));
 const lite=readFileSync('radio/offline-lite.html','utf8');
 assert.match(lite,/id="fullPlayer" type="button"/);
 assert.match(lite,/searchParams\.set\('ge_player','full'\)/);
 assert.match(music,/class="geLiteShortcut"/);
});

test('verified recordings save even if startup is incomplete; READY stays false until repaired',async()=>{
 const h=makeHarness();h.succeedPrana();h.setShellReady(false);
 const result=await h.engine.save({mode:'checked',paths:[songs[0]]});
 assert.equal(result.error,undefined);assert.equal(result.ready,false);
 assert.equal(result.saved,1);assert.equal(await h.has(songs[0]),true);
 assert.match(result.message,/Fixture missing startup artwork/);
 const hits=h.count(songs[0]);h.setShellReady(true);
 const repaired=await h.engine.repair();
 assert.equal(repaired.ready,true);assert.equal(h.count(songs[0]),hits);
});
