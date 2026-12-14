// GE Studios sharing regression: portable album, Radio, personal and GE lists.
// This runs without Vault, GitHub API, browser storage or Cloudflare credentials.
'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync('radio/index.html','utf8');
const music=fs.readFileSync('radio/ge-music-v5.js','utf8');
const a=html.indexOf('// GE music shares: portable');
const b=html.indexOf('function shareURL(){',a);
assert(a>0&&b>a,'Portable share helper must be present');
const source=html.slice(a,b);
const musicPaths=[
 'ge-music/music/Grand Element - 2026 - Aether/Aether_01_Gravity.mp3',
 'ge-music/music/Grand Element - 2026 - Aether/Aether_02_Drift.mp3',
 'ge-music/music/Grand Element - 2024 - Fire/Fire_06_Smoke.mp3'
];
const sandbox={
 URL,URLSearchParams,Math,Date,Set,Map,
 location:{href:'https://grandelement.com/radio/'},
 state:{catalog:musicPaths.slice()},
 configuredPlayerSongs:new Set(musicPaths),
 window:{},
 navigator:{clipboard:{writeText:async()=>{}}},
 prompt:()=>{},setStatus:()=>{},
 canonicalSongPath:(v)=>String(v||'').replace(/^https?:\/\/[^/]+\//,'').replace(/^\//,''),
 fileName:v=>String(v).split('/').pop(),
 appendShareState:url=>{url.searchParams.set('bg','47.gif');url.searchParams.set('bgper','1');return url;},
 matchingStartSong:()=>{
  const name=new URL(sandbox.location.href).searchParams.get('song');
  return musicPaths.find(x=>x.split('/').pop()===name)||'';
 }
};
Object.defineProperty(sandbox.location,'search',{get(){return new URL(this.href).search;}});
vm.runInNewContext(fs.readFileSync('config/music-routing.js','utf8'),sandbox);
const api=vm.runInNewContext(source+';({share:geShareURLForSelection,read:geReadSharedSelection});',sandbox);
for(const selection of [
 {kind:'playlist',name:'Bangers',paths:[musicPaths[2],musicPaths[0],musicPaths[1]],id:'bangers_main',startPath:musicPaths[0]},
 {kind:'user',name:'Listener mix',paths:[musicPaths[1],musicPaths[2]],startPath:musicPaths[1]},
 {kind:'selection',name:'My chosen songs',paths:[musicPaths[0]]}
]){
 const url=api.share(selection),parsedURL=new URL(url);
 sandbox.location.href=url;
 const received=api.read();
 assert.deepEqual(Array.from(received.paths),selection.paths,selection.kind+' order preserved');
 assert.equal(received.startPath,selection.startPath||selection.paths[0]);
 assert.equal(parsedURL.searchParams.get('bg'),'47.gif');
 assert.equal(parsedURL.searchParams.get('bgper'),'1');
 assert(!/token=|secret=|code=|authorization=/i.test(url),'No private credential in link');
 assert(url.length<5000,'Portable share link within URL limit');
}
sandbox.location.href='https://grandelement.com/radio/?mix=not-valid';
assert.match(api.read().error,/Invalid shared playlist/);
sandbox.location.href='https://grandelement.com/radio/?song=Aether_02_Drift.mp3';
assert.deepEqual(Array.from(api.read().paths),[musicPaths[1]]);
assert.match(html,/const selected=geActiveShareSelection\(\)/);
assert.match(html,/geIncomingShare=geReadSharedSelection\(\)/);
assert.match(html,/frame\.GEPlayLibraryQueue\(songs,start,title\)/);
assert.match(html,/sharedFirstBackgroundPending/);
assert.match(music,/window\.GEMusicV5=\{open,close,[^}]*preload:preloadCatalog,shareSelection/);
assert.match(music,/SHARE ALBUM/);
assert.match(music,/Share selected songs or current playlist/);
// Main Radio SHARE must use the active PLAYER queue and never a bare homepage.
const shareFnStart=html.indexOf('function geActiveShareSelection(){');
const shareFnEnd=html.indexOf("$('shareBtn').addEventListener('click'",shareFnStart);
assert(shareFnStart>0&&shareFnEnd>shareFnStart,'Main SHARE selection function present');
const activeShareVM={
 ...sandbox,window:{GEMusicV5:{shareSelection:()=>({name:'Stale browser selection',paths:[musicPaths[2]],kind:'selection'})}},
 gePlaylistQuickQueue:[musicPaths[1],musicPaths[0]],
 gePlaylistQuickName:'Active playlist',gePlaylistQuickShareKind:'user',
 gePlaylistQuickIdentity:{id:'fan-example',source:'fan'},
 geInlineMusicCurrentPath:musicPaths[1],gePlaylistQuickPath:musicPaths[1],
 geInlineMusicTitle:'Song',state:{currentURL:''},
 isStationID:()=>false,parseTrack:()=>({song:'Song'})
};
const chooseActive=vm.runInNewContext(html.slice(shareFnStart,shareFnEnd)+';geActiveShareSelection',activeShareVM);
let active=chooseActive();
assert.deepEqual(Array.from(active.paths),[musicPaths[1],musicPaths[0]],'Active playlist takes priority');
assert.equal(active.kind,'user');
assert.equal(active.id,'fan-example');
activeShareVM.gePlaylistQuickQueue=[];
active=chooseActive();
assert.equal(active.name,'Stale browser selection','MUSIC selection only used when no active queue');
assert(!html.slice(shareFnEnd,html.indexOf("$('homeLink').addEventListener",shareFnEnd)).includes('resolvedShareURL()'),
 'Main SHARE never replaces music with the generic homepage link');
for(const [name,content] of [['ge-music-v5',music]]){
 new vm.Script(content,{filename:name+'.js'});
}
for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
 if(/\bsrc\s*=|application\/json|importmap|ld\+json/i.test(script[1]))continue;
 if(script[2].trim())new vm.Script(script[2],{filename:'radio inline'});
}
console.log('PASS: GE music shares preserve song order, background, album and user playlists; no access credentials copied.');

const registry=sandbox.window.GEMusicRouting;
const catalog=JSON.parse(fs.readFileSync('radio/manifest.json','utf8')).files.filter(p=>p.startsWith('ge-music/music/'));
const qr=fs.readFileSync('qr/radio/index.html','utf8');
const approved=JSON.parse(fs.readFileSync('config/site-live.json','utf8')).music.catalogRouting.playerSongPaths;
sandbox.configuredPlayerSongs=new Set(approved);
for(const [slug,name] of Object.entries(registry.albumLinks)){
 const album=registry.albumLink(slug),page=fs.readFileSync(slug+'/index.html','utf8'),tracks=catalog.filter(p=>registry.albumOf(p)===name&&sandbox.configuredPlayerSongs.has(p));
 assert.ok(tracks.length>0,slug+' catalog');
 assert.equal(registry.albumSlug(name),slug);
 assert.ok(page.includes('content="https://grandelement.com'+album.cover+'"'));
 assert.ok(page.includes('href="../qr/radio/?album='+slug+'"'));
 sandbox.state.catalog=catalog.slice();sandbox.location.href='https://grandelement.com/radio/?album='+encodeURIComponent(name)+'&kind=album';
 assert.deepEqual(Array.from(api.read().paths),tracks);
 assert.equal(api.share({kind:'album',name,paths:tracks}),'https://grandelement.com'+album.path);
}
sandbox.location.href='https://grandelement.com/radio/?album=Aether';
const official=Array.from(api.read().paths);
assert.equal(official.length,10);
assert(official.some(p=>p.endsWith('Aether_01-The Journey.mp3')));
assert(!official.some(p=>/The Journey (I|II|III)\.mp3$/.test(p)));
sandbox.configuredPlayerSongs=null;
assert.match(api.read().error,/Album selection unavailable/);
assert.equal(registry.albumLink('ether'),null);
assert.equal(registry.albumLink('live'),null);
assert.equal(registry.albumLink('__proto__'),null);
assert.match(qr,/planet.src=new URL/);
assert.match(qr,/if\(sharedAlbum\)setTimeout\(loadRadio,STARS_ONLY\)/);

assert.match(qr,/if\(siteReady\)\{hideHint\(\);startAlbumAudio\(userGesture\);\}/);
assert.match(qr,/if\(!sharedAlbum\|\|!finished\|\|!siteReady\|\|albumAttempted\)return;/);
assert.match(qr,/albumAttempted=true;[\s\S]*?hideHint\(\);/);
assert.match(qr,/Promise.resolve\(w.GEStartSharedAlbum\(\{userGesture\}\)\)/);
assert.doesNotMatch(qr,/showHint\('PLAY '\+sharedAlbum.name.toUpperCase\(\),'play'\)/);
assert.match(qr,/if\(!w\?\.GEStartSharedAlbum\)\{location.replace\(directRadioURL\(\)\);return;\}/);
assert.match(html,/setStatus\('Tap PLAYER to listen to '\+shared.name\+'\.'\)/);
assert.match(html,/if\(geIncomingShare\?\.kind==='album'&&geIncomingShare.paths\?\.length\)geFinishSharedAlbumPreparation\(\)/);
const preview=fs.readFileSync('radio/preview-lab.html','utf8');
assert.match(preview,/window.GEPrepareLibraryQueue=function/);
assert.match(preview,/if\(!prepared&&!sameCueMaster\)\{[\s\S]*?audio.src=requestedURL/);
assert.match(preview,/window.GEStartLibraryQueue=function/);

// Delayed album readiness must not freeze the final animation frame.
const arrivalSource=qr.slice(qr.indexOf('let albumAttempted=false;'),qr.indexOf('let moonMotion=null'));
const late=Function(`
let siteReady=false,finished=false,fadeStarted=false,meterRAF=0,meter=null,attempts=0,animation=null;
const sharedAlbum={name:'Aether',slug:'aether'},FADE_TIME=1350,cleanArrivalURL='/aether/';
const hideHint=()=>{},showHint=()=>{},setTimeout=()=>{},directRadioURL=()=>'/radio/?album=Aether';
const gate={style:{},classList:{add(){}},addEventListener(){},animate(){animation={};return animation;}};
const site={classList:{add(){}},contentWindow:{GEStartSharedAlbum(){attempts++;return Promise.resolve(true)}}};
`+arrivalSource+`;return {fadeToRadio,complete:()=>animation.onfinish(),ready:()=>{siteReady=true;startAlbumAudio();},snapshot:()=>({finished,attempts,animated:!!animation})}`)();
late.fadeToRadio();assert.equal(late.snapshot().animated,true,'album flight fades even if catalog is late');
late.complete();assert.equal(late.snapshot().finished,true);assert.equal(late.snapshot().attempts,0);
late.ready();late.ready();assert.equal(late.snapshot().attempts,1,'late readiness starts the album exactly once');
