import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const sw=readFileSync('radio/sw.js','utf8');
const radio=readFileSync('radio/index.html','utf8');
const manager=readFileSync('radio/offline-manager.js','utf8');
const music=readFileSync('radio/ge-music-v5.js','utf8');
const spectrum=readFileSync('radio/offline-spectrum.js','utf8');
const launcher=readFileSync('radio/offline-home.html','utf8');
const webmanifest=JSON.parse(readFileSync('radio/manifest.webmanifest','utf8'));

test('one worker verifies the startup shell and never deletes music',()=>{
 assert.match(sw,/const MEDIA_CACHE='ge-radio-media-v4'/);
 assert.match(sw,/const REQUIRED=\[/);
 assert.match(sw,/Promise\.all\(REQUIRED\.map/);
 assert.match(sw,/await self\.skipWaiting\(\)/);
 assert.ok(sw.indexOf('await Promise.all(REQUIRED.map')<sw.indexOf('await self.skipWaiting()'));
 assert.match(sw,/async function savedIndex/);
 assert.match(sw,/return new Response\(document,\{status:200,headers:/,'Saved navigation must not reuse network redirect metadata');
 const navigation=sw.slice(sw.indexOf('async function navigation('),sw.indexOf('async function media('));
 assert.match(navigation,/if\(path\.endsWith\('\/radio\/offline-home\.html'\)\|\|self\.navigator\?\.onLine===false\)return savedIndex\(\)/);
 assert.match(navigation,/const fresh=await timeoutFetch\(request,\{cache:'no-store'\}\)/,'Online Radio links must request current HTML');
 assert.match(navigation,/if\(await validIndex\(fresh\)\)/,'Only verified Radio HTML replaces the saved shell');
 assert.match(navigation,/return savedIndex\(\);\s*\}/,'Network failure must fall back to verified saved Radio');
 assert.match(radio,/serviceWorker\.register\('\.\/sw\.js',\{scope:'\.\/',updateViaCache:'none'\}\)/,
   'Radio must update its stable worker URL without HTTP cache');
 assert.match(manager,/serviceWorker\.register\('\.\/sw\.js',\{scope:'\.\/',updateViaCache:'none'\}\)/,
   'MUSIC must register the exact same worker and update policy');
 const workerMarker=/const UI_MARKER='([^']+)'/.exec(sw)?.[1];
 const managerVersion=/const VERSION='([^']+)'/.exec(manager)?.[1];
 assert.ok(workerMarker&&radio.includes(workerMarker),'Startup HTML must match the worker release');
 assert.ok(managerVersion&&sw.includes(managerVersion),'Worker must accept the actual offline manager release');
 assert.match(sw,/'.\/offline-home\.html'/);
 assert.doesNotMatch(sw,/'.\/offline-control\.js'/);
 assert.match(sw,/'.\/offline-manager\.js'/);
 assert.doesNotMatch(sw,/'.\/offline-spectrum\.js'/,'saved song-frequency maps are no longer part of the required shell');
 assert.match(sw,/'.\/sun-pulse-engine\.js'/);
 assert.match(sw,/'.\/sun-eq-profile-share\.js'/);
 assert.match(sw,/GE_RADIO_SHELL_STATUS/);
 assert.match(sw,/ge-images\/img\/31\.gif/);
 assert.match(sw,/ARTWORK\.map/);
 assert.doesNotMatch(sw,/ge-radio-backgrounds-v1/);
});
test('current EQ module satisfies the worker startup and repair contract',async()=>{
 const live=readFileSync('radio/live-spectrum.js','utf8');
 const managerSource=readFileSync('radio/offline-manager.js','utf8');
 const self={location:{href:'https://example.test/radio/sw.js'},addEventListener(){}};
 const validate=vm.runInNewContext(sw+'\n;validRepairAsset',{self,URL,Response});
 const asset=source=>new Response(source,{headers:{'content-type':'application/javascript'}});
 assert.equal(await validate('./live-spectrum.js',asset(live)),true,'Current EQ script must be accepted before deployment');
 assert.equal(await validate('./offline-manager.js',asset(managerSource)),true,'Current download engine must be accepted before deployment');
 assert.equal(await validate('./live-spectrum.js',asset('/* obsolete empty script */')),false);
 assert.doesNotMatch(sw,/20261125-eq-offline-v4/,'Obsolete EQ build cannot block installation');
});
test('network recovery is bounded when Safari reports online incorrectly',()=>{
 assert.match(sw,/async function timeoutFetch\(/);
 assert.match(sw,/await timeoutFetch\(update\.href,\{cache:'no-store'\},25000\)/);
 for(const path of ['navigation','media','staticFile']){
  const start=sw.indexOf('async function '+path+'(');
  assert.ok(start>=0);
  const segment=sw.slice(start,start+2600);
  assert.match(segment,/timeoutFetch\(/);
 }
 assert.match(sw,/new Response\('Media unavailable',\{status:503\}\)/);
});
test('radio cold start checks stored identity with no Vault request',()=>{
 assert.match(radio,/window\.GEVault\?\.anonId\|\|localStorage\.getItem\('ge_vault_anon_id'\)/);
 assert.match(radio,/discoverOfflineMediaFromCaches\(\)/);
 assert.match(radio,/Number\(receipt\?\.until\|\|grant\?\.until\|\|0\)/);
 assert.match(radio,/geRadioUtilityAllowed\('offline'\)/);
});
test('single MUSIC offline engine is scoped to verified Radio grants',()=>{
 assert.match(sw,/'.\/offline-manager\.js'/);
 assert.match(radio,/window\.GERadioOfflineBridge=\{/);
 assert.match(radio,/canDownload:\(\)=>navigator\.onLine!==false&&/);
 assert.match(radio,/geRadioUtilityAllowed\('offline'\)\|\|!!geMusicOfflineCode\(\)/);
 assert.match(radio,/allowedPaths:\(\)=>\{/);
 assert.match(radio,/const allowed=geOfflineSongAllowance\(\)/);
 assert.match(radio,/require_offline:true/,'Music code OFFLINE scope must be confirmed by Vault');
 assert.match(manager,/const AUDIO='ge-radio-media-v4'/);
 assert.match(manager,/bridge\(\)\.canDownload\?\.\(\)/);
 assert.match(manager,/cache\.put\(url,new Response\(blob,\{status:200,headers\}\)\)/);
 assert.doesNotMatch(manager,/window\.confirm\('Delete downloaded AUDIO/,'No destructive action in the single OFFLINE download screen');
 assert.doesNotMatch(manager,/geOfflineSurface|surface\.innerHTML/,'MUSIC owns the sole UI');
 assert.doesNotMatch(sw,/offline-player\.html/);
});
test('MUSIC owns offline actions and local playback activation survives access expiry',()=>{
 assert.equal(webmanifest.start_url,'./index.html?ge_home=1','New Home Screen apps must open Radio directly');
 assert.match(launcher,/index\.html\?ge_home=1/);
 assert.match(manager,/GE_RADIO_OFFLINE_ACTIVATED_V1/);
 assert.match(manager,/window\.GEOfflineDownloads=\{/,'Exposes one MUSIC downloader API');
 assert.match(manager,/GE Station Identification/,'Station IDs must be saved for true offline Radio');
 assert.match(manager,/stationSaved===stations\.length/,'Ready status requires station clips');
 assert.match(music,/PARTIAL ·/,'MUSIC must clearly report partial downloads');
 assert.match(manager,/missing,/,'Engine returns missing recording paths');
 assert.match(manager,/X-GE-Offline-Download/,'Downloads must bypass service-worker duplicate caching');
 assert.match(sw,/X-GE-Offline-Download/,'Streaming worker must preserve a single cached download');
 assert.match(manager,/attempt<3/,'Transient mobile download failures need bounded retries');
 assert.match(music,/data-ge-offline="all"/,'MUSIC owns the default one-tap full download');
 assert.match(music,/data-ge-offline="checked"/,'MUSIC has checked songs');
 assert.match(music,/data-ge-offline="playlist"/,'MUSIC has playlists');
 assert.match(music,/data-ge-offline="update"/,'MUSIC has missing song update');
 assert.match(music,/class="geOfflineDockToggle"/,'One inline OFFLINE button in MUSIC');
 assert.match(music,/class="geOfflineChoices"/,'Four OFFLINE choices are in the dock');
 assert.doesNotMatch(music,/class="geOfflineStart"/,'No second giant DOWNLOAD button');
 assert.match(radio,/offlinePlaybackMode\(\)&&window\.GEOffline\?\.isActive\?\.\(\)/);
 assert.match(radio,/const publicOnly=!geRadioSunLabPrivateAllowed\(\)/,'Public listeners must not receive private EQ variables');
 assert.match(radio,/const baseControls=mode&&!publicOnly\?\(SUN_MODE_CONTROLS\[mode\]\|\|\[\]\):\[\]/,'Advanced EQ controls require editor access');
 assert.match(radio,/geRadioSunLabPrivateAllowed/);
 assert.match(spectrum,/decodeAudioData/);
 assert.match(spectrum,/getChannelData/);
 assert.match(spectrum,/GEOfflineSpectrum/);
});
test('OFFLINE membership permits approved Radio recordings without a separate MUSIC code',()=>{
 const start=radio.indexOf('function geOfflineSongAllowance(){');
 const end=radio.indexOf('function geRadioUtilityAllowed(',start);
 assert.ok(start>=0&&end>start);
 const access=JSON.stringify({verifiedFor:'radio',until:Date.now()+120000,scopes:['radio','offline']});
 const sessions={'GE_VAULT_SCOPED_ACCESS_V1':access};
 const authorized=['ge-music/music/Grand Element - Aether/approved.mp3'];
 const privateTrack='ge-music/music/Grand Element - Aether/private.mp3';
 const get=Function('geRadioLocalTestAccess','publicPlayerProfile','sessionStorage','approvedAutoPaths',
  'offlinePlaybackMode','geOfflineDeviceGrantValid','canonicalSongPath','localStorage','GE_OFFLINE_LOCAL_ENTITLEMENT',
  radio.slice(start,end)+'return geOfflineSongAllowance;')(
    ()=>false,{scopes:[]},{getItem:k=>sessions[k]||null},new Set(authorized),
    ()=>false,()=>false,p=>p,{getItem:()=>null},'unused');
 const granted=get();
 assert.ok(granted instanceof Set);
 assert.ok(granted.has(authorized[0]));
 assert.ok(!granted.has(privateTrack),'OFFLINE code must never grant private or non-master files');
 sessions['GE_MUSIC_CODE_SESSION_V1']=JSON.stringify({
    token:'test',until:Date.now()+120000,restricted:true,allowed:[privateTrack]
 });
 const restricted=get();
 assert.deepEqual([...restricted],[privateTrack],
  'An explicit restricted MUSIC grant controls its own allowed catalog');
});
test('airplane-mode worker serves cached navigation and ranged audio with no network',async()=>{
 const handlers=new Map();
 const cacheData=new Map();
 const origin='https://example.test';
 const song=origin+'/ge-music/music/Aether/01_song.mp3';
 const html='<!doctype html><html><head><title>Grand Element Radio</title></head><body><div id="shipStage"></div><audio id="player"></audio></body></html>';
 const workerVersion=/const VERSION='([^']+)'/.exec(sw)?.[1];
 assert.ok(workerVersion);
 const shell='ge-radio-shell-'+workerVersion;
 cacheData.set(shell,new Map([
  [origin+'/radio/index.html',new Response(html,{status:200,headers:{'Content-Type':'text/html'}})],
  [origin+'/radio/',new Response(html,{status:200,headers:{'Content-Type':'text/html'}})],
  [origin+'/radio/offline-home.html',new Response(launcher,{status:200,headers:{'Content-Type':'text/html'}})]
 ]));
 cacheData.set('ge-radio-media-v4',new Map([
  [song,new Response(new Uint8Array([1,2,3,4,5,6,7,8]),{status:200,headers:{'Content-Type':'audio/mpeg'}})]
 ]));
 function keyOf(v){return typeof v==='string'?new URL(v,origin+'/radio/').href:new URL(v.url,origin+'/radio/').href}
 function lookup(map,req,options){const key=keyOf(req);if(map.has(key))return map.get(key).clone();if(options?.ignoreSearch){for(const [k,v] of map){if(new URL(k).pathname===new URL(key).pathname)return v.clone()}}return undefined}
 const caches={
  async keys(){return [...cacheData.keys()]},
  async open(name){if(!cacheData.has(name))cacheData.set(name,new Map());const map=cacheData.get(name);return {
   match:async(req,opts)=>lookup(map,req,opts),
   put:async(req,res)=>map.set(keyOf(req),res.clone()),
   keys:async()=>[...map.keys()].map(url=>new Request(url))
  }},
  async match(req,opts){for(const map of cacheData.values()){const hit=lookup(map,req,opts);if(hit)return hit}return undefined},
  async delete(name){return cacheData.delete(name)}
 };
 let networkCalls=0;
 const self={
  location:{href:origin+'/radio/sw.js',origin},
  navigator:{onLine:false},
  addEventListener(name,callback){handlers.set(name,callback)},
  skipWaiting:async()=>{},
  clients:{claim:async()=>{}}
 };
 vm.runInNewContext(sw,{self,caches,fetch:async()=>{networkCalls++;throw Error('OFFLINE')},URL,Response,Request,Headers,AbortController,setTimeout,clearTimeout,Date,Promise,console});
 const respond=async req=>{
  let pending;handlers.get('fetch')({request:req,respondWith(p){pending=p}});
  assert.ok(pending,'Service worker must intercept request');
  return await pending;
 };
 const page=await respond({method:'GET',mode:'navigate',url:origin+'/radio/',headers:new Headers()});
 assert.equal(page.status,200);const offlineHTML=await page.text();
 assert.match(offlineHTML,/id="shipStage"/);assert.match(offlineHTML,/data-ge-offline-boot="1"/);
 const entry=await respond({method:'GET',mode:'navigate',url:origin+'/radio/offline-home.html',headers:new Headers()});
 assert.equal(entry.status,200);assert.match(await entry.text(),/id="shipStage"/,'Existing Home Screen icons must launch Radio directly');
 const media=await respond({method:'GET',mode:'cors',destination:'audio',url:song,headers:new Headers({'Range':'bytes=2-5'})});
 assert.equal(media.status,206);assert.equal(media.headers.get('Content-Range'),'bytes 2-5/8');
 assert.deepEqual([...new Uint8Array(await media.arrayBuffer())],[3,4,5,6]);
 // Safari sometimes continues reporting online after Airplane Mode. Both the
 // installed launcher and tagged saved music must still be 100% cache-first.
 self.navigator.onLine=true;
 const tagged=await respond({method:'GET',mode:'cors',destination:'audio',url:song+'?ge_offline=1',headers:new Headers()});
 assert.equal(tagged.status,200);
 const untagged=await respond({method:'GET',mode:'cors',destination:'audio',url:song,
  headers:new Headers({'Range':'bytes=0-2'})});
 assert.equal(untagged.status,206,'Saved audio must stay cache-first when Safari falsely says online');
 assert.deepEqual([...new Uint8Array(await untagged.arrayBuffer())],[1,2,3]);
 const homeAgain=await respond({method:'GET',mode:'navigate',url:origin+'/radio/offline-home.html',headers:new Headers()});
 assert.equal(homeAgain.status,200);
 assert.match(await homeAgain.text(),/id="shipStage"/);
 self.navigator.onLine=false;
 for(const entry of ['/radio/','/radio/index.html?ge_home=1','/radio/offline-home.html']){
  const reopened=await respond({method:'GET',mode:'navigate',url:origin+entry,headers:new Headers()});
  assert.equal(reopened.status,200);assert.match(await reopened.text(),/id="player"/);
 }
 for(const entry of ['/radio/','/radio/index.html','/radio/offline-home.html']){
  const proof=await respond({method:'GET',mode:'cors',url:origin+entry+'?ge_offline_boot_check=1',headers:new Headers()});
  assert.equal(proof.headers.get('X-GE-Offline-Boot'),workerVersion);
  assert.match(await proof.text(),/id="player"/);
 }
 assert.equal(networkCalls,0,'Installed offline launch and saved music must not retry the network');
});

test('offline PLAYER routes before the online preview, and MUSIC uses verified cached songs',()=>{
 const player=radio.slice(radio.indexOf("playBtn?.addEventListener('click',()=>{"),radio.indexOf("playerSeek?.addEventListener('input'"));
 assert.ok(player.indexOf('if(offlinePlaybackMode()){startSavedPlayer();return;}')<player.indexOf('if(geInlineMusicActive)'));
 assert.match(radio,/window\.GESavedMusic=\{scan:\(\)=>discoverOfflineMediaFromCaches\(\)/);
 assert.match(radio,/response\.status!==200/);
 assert.match(music,/const saved=await window\.GESavedMusic\?\.scan\?\.\(\)/);
 assert.match(music,/PLAYLIST SAVED ON THIS DEVICE/);
});

test('READY requires active controlling Radio worker and cache-only launch proofs',()=>{
 assert.match(manager,/navigator\.serviceWorker\.controller===reg\.active/);
 assert.match(manager,/reg\.active\?\.state==='activated'/);
 assert.doesNotMatch(manager,/reg\.active\|\|navigator\.serviceWorker\.controller\|\|reg\.waiting/);
 assert.match(manager,/X-GE-Offline-Boot/);
});

test('ordinary sequential playback uses the native recording directly, without transition buffers or labels',()=>{
 const preview=readFileSync('radio/preview-lab.html','utf8');
 const css=readFileSync('radio/radio-components.css','utf8');
 const eq=readFileSync('radio/live-spectrum.js','utf8');
 for(const source of [radio,preview,sw,eq])assert.doesNotMatch(source,/ordered-audio\.js|GEOrderedAudio|GEOrderedNativeSource|geOrderedNative|geOrderedPreview|geUpdateNextTrackIndicator/);
 assert.match(radio,/audio\.src=requested;/);
 assert.match(preview,/audio\.src=requestedURL;/);
 assert.doesNotMatch(css,/data-ge-next-track-state|NEXT READY/);
});

test('enabled Sun effects keep their measured wavefronts after music stops',()=>{
 const start=radio.indexOf('  function updateMeasuredTravelingSpectrum(');
 const end=radio.indexOf('  // Light is cast across the measured radial waveform',start);
 assert.ok(start>=0&&end>start);
 const harness=new Function(`let sunSpectrumSampleAt=0,sunSpectrumPhase=0,sunSpectrumBandHistory=[];
 const SUN_RIPPLE_HISTORY_LIMIT=1200;
 const sunNum=(name,fallback)=>fallback;
  const centerRadiusFactor=()=>1; // Default center geometry; production reads GEHUD.
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const sunEQAura={offsetWidth:140};
 const audio={paused:false,ended:false};
 const geInlineMusicActive=false,geInlineMusicPaused=false;
 const frames=[];
 const drawTravelingSpectrum=(canvas,head)=>frames.push({distance:head.distance,levels:head.levels.slice(),history:sunSpectrumBandHistory.map(x=>({...x}))});
 ${radio.slice(start,end)}
 return {audio,frames,update:updateMeasuredTravelingSpectrum};`)();
 const canvas={getContext(){throw Error('Playback end must not clear the canvas')}};
 harness.update(canvas,{low:.8,mid:.4,high:.2},true,100);
 harness.update(canvas,{low:.4,mid:.2,high:.1},true,133);
 harness.audio.paused=true;harness.audio.ended=true;
 harness.update(canvas,{low:0,mid:0,high:0},false,166);
 harness.update(canvas,{low:0,mid:0,high:0},false,199);
 assert.equal(harness.frames.length,4);
 assert.ok(harness.frames[3].distance>harness.frames[2].distance);
 assert.deepEqual(harness.frames[3].levels,[0,0,0]);
 assert.ok(harness.frames[3].history.some(frame=>frame.levels[0]===.8));
 assert.match(radio,/const on=sunEnabledModes\.size>0;/);
 assert.match(radio,/if\(!on&&!sunEnabledModes\.has\(mode\)\)for\(const key of mode==='spectrum'\?\['spectrum','rainbow'\]:\[mode\]\)\{const layer=sunRenderLayers.get\(key\);if\(layer\)\{layer\.aura\.remove\(\);layer\.fog\.remove\(\);sunRenderLayers\.delete\(key\);\}\}/);
});

test('ordinary online listening prefers downloaded recordings; explicit reload replaces only the selected canonical file',()=>{
 const media=sw.slice(sw.indexOf('async function media(request)'),sw.indexOf('async function staticFile(request)'));
 const preview=readFileSync('radio/preview-lab.html','utf8');
 assert.match(media,/AUDIO\.test\(url\.pathname\)&&!url\.searchParams\.has\('ge_online'\)/);
 assert.ok(media.indexOf('const saved=await cached(request,{media:true})')<media.indexOf('const network=await timeoutFetch(request'));
 assert.doesNotMatch(radio,/onlineRequest\.searchParams\.set\('ge_online'/);
 assert.doesNotMatch(preview,/searchParams\.set\('ge_online'/);
 assert.match(preview,/if\(offline\)request\.searchParams\.set\('ge_offline','1'\)/);
 assert.match(manager,/fresh\.searchParams\.set\('ge_recording_update'/);
 assert.match(manager,/await cache\.put\(url,new Response\(blob/);
});

test('manual OFFLINE lock persists across worker restarts and never fetches missing or external resources',async()=>{
 const maps=new Map();let network=0;
 const canonical=(key,ignoreSearch=false)=>{const u=new URL(typeof key==='string'?key:key.url,'https://example.test/radio/');if(ignoreSearch)u.search='';return u.href;};
 const cacheAPI={async open(name){if(!maps.has(name))maps.set(name,new Map());const rows=maps.get(name);return {async match(key,{ignoreSearch=false}={}){const target=canonical(key,ignoreSearch);for(const [url,r] of rows)if(canonical(url,ignoreSearch)===target)return r.clone();},async put(key,r){rows.set(canonical(key),r.clone());},async delete(key){return rows.delete(canonical(key));}};},async match(key,opts){for(const name of maps.keys()){const result=await (await this.open(name)).match(key,opts);if(result)return result;}},async keys(){return [...maps.keys()];}};
 const context=()=>{const handlers={};const self={location:{href:'https://example.test/radio/sw.js',origin:'https://example.test'},navigator:{onLine:true},addEventListener:(type,fn)=>handlers[type]=fn};const api=vm.runInNewContext(sw+'\n;({setForcedOffline,forcedOffline,timeoutFetch,offlineResponse})',{self,URL,Response,Headers,caches:cacheAPI,fetch:async()=>{network++;return new Response('network');},AbortController,setTimeout,clearTimeout});return {...api,handlers};};
 let worker=context();
 assert.equal(await worker.forcedOffline(),false);
 await worker.setForcedOffline(true);
 worker=context();
 assert.equal(await worker.forcedOffline(),true,'Saved lock survives service worker restart');
 const request=(url,options={})=>new Request(url,options);
 const route=async req=>{let response;worker.handlers.fetch({request:req,respondWith:p=>response=p});assert.ok(response,'Locked worker must intercept request');return await response;};
 assert.equal((await route(request('https://outside.test/telemetry'))).type,'error');
 assert.equal((await route(request('https://example.test/radio/api',{method:'POST'}))).type,'error');
 assert.equal((await route(request('https://example.test/radio/manifest.json'))).status,503);
 assert.equal((await route(request('https://example.test/radio/release-version.json?ge_release_check=1'))).type,'error');
 const audio='https://example.test/ge-music/music/Test.mp3';
 await (await cacheAPI.open('ge-radio-media-v4')).put(audio,new Response(new Uint8Array(256).fill(42),{headers:{'content-type':'audio/mpeg'}}));
 const response=await route(request(audio,{headers:{Range:'bytes=0-63'}}));
 assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,64);
 await assert.rejects(worker.timeoutFetch('https://example.test/radio/index.html'),/network disabled/);
 assert.equal(network,0);
 await worker.setForcedOffline(false);worker=context();
 assert.equal(await worker.forcedOffline(),false);
 assert.equal((await worker.timeoutFetch('https://example.test/radio/index.html')).status,200);
 assert.equal(network,1);
});
