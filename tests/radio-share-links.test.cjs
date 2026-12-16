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
 configuredPublicAlbums:{aether:{publicListening:true,songs:musicPaths.slice(0,2)},fire:{publicListening:true,songs:[musicPaths[2]]}},
 offlinePlaybackMode:()=>false,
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
assert.match(html,/const active=geActiveShareSelection\(\)/);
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
assert.equal(active.snapshot,true);
assert.equal(active.id,undefined,'Private playlist identity is not exported');
activeShareVM.gePlaylistQuickQueue=[];
active=chooseActive();
assert.equal(active.name,'Song','No stale MUSIC selection replaces PLAYER');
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
sandbox.configuredPublicAlbums=JSON.parse(fs.readFileSync('config/site-live.json','utf8')).albums.publicPlaylists;
registry.setCueManifest(JSON.parse(fs.readFileSync('radio/manifest.json','utf8')));
for(const [slug,name] of Object.entries(registry.albumLinks)){
 const album=registry.albumLink(slug),page=fs.readFileSync(slug+'/index.html','utf8'),tracks=sandbox.configuredPublicAlbums[slug].songs;
 assert(registry.publicAlbumSelection(slug,sandbox.configuredPublicAlbums,catalog));
 assert.ok(tracks.length>0,slug+' catalog');
 assert.equal(registry.albumSlug(name),slug);
 assert.ok(page.includes('content="https://grandelement.com'+album.cover+'"'));
 assert.ok(page.includes('href="../qr/radio/?album='+slug+'"'));
 sandbox.state.catalog=catalog.slice();sandbox.location.href='https://grandelement.com/radio/?album='+encodeURIComponent(name)+'&kind=album';
 assert.deepEqual(Array.from(api.read().paths),tracks);
 assert.equal(api.read().publicAlbumSlug,slug);
 assert.equal(api.share({kind:'album',name,paths:tracks}),'https://grandelement.com'+album.path);
 const snapshot=api.share({kind:'album',name,paths:tracks.slice().reverse(),snapshot:true,startPath:tracks.at(-1)});
 sandbox.location.href=snapshot;assert.deepEqual(Array.from(api.read().paths),tracks.slice().reverse());assert.equal(api.read().publicAlbumSlug,'');
}
sandbox.location.href='https://grandelement.com/radio/?album=Aether';
const official=Array.from(api.read().paths);
assert.equal(official.length,10);
assert(official.some(p=>p.endsWith('Aether_01-The Journey.mp3')));
assert(!official.some(p=>/The Journey (I|II|III)\.mp3$/.test(p)));
sandbox.location.href=api.share({kind:'playlist',name:'mix',paths:[official[0]]});
assert.equal(api.read().publicAlbumSlug,'','Arbitrary mixes never gain album public listening');
sandbox.location.href='https://grandelement.com/radio/?album_id=aether&album=Fire';
assert.match(api.read().error,/Unknown album address/);
sandbox.location.href='https://grandelement.com/radio/?album=Aether';
sandbox.configuredPublicAlbums=null;
assert.match(api.read().error,/Album selection unavailable/);
assert.equal(registry.albumLink('ether'),null);
assert.equal(registry.albumLink('live'),null);
assert.equal(registry.albumLink('__proto__'),null);
// Public QR and album links now enter the real top-level Radio document.
const arrival=fs.readFileSync('radio/arrival-scene.js','utf8');
assert.doesNotMatch(qr,/<iframe\b/i,'No wrapper Radio iframe');
assert.match(qr,/new URL\('\.\.\/\.\.\/radio\/',location.href\)/);
assert.match(qr,/target.searchParams.set\('intro','1'\)/);
assert.match(qr,/location.replace\(target.href\)/);
assert.match(html,/src="\.\/arrival-scene\.js\?v=/);
assert.match(arrival,/picture.src=album\?album.cover/);
assert.match(arrival,/target\.searchParams\.set\('album_id',album\.slug\)/);
assert.match(arrival,/root.history.replaceState\([^;]+target.href\)/);
assert.match(arrival,/GEStartSharedAlbum\?\.\(\{userGesture:true\}\)/);
assert.match(arrival,/if\(!event.isTrusted\|\|!ready\|\|phase!=='intro'\)return/);
assert.match(arrival,/function syncReady\(\)[\s\S]*?play.disabled=!ready\|\|phase!=='intro'/);
assert.match(arrival,/b.onfinish=showIntroduction/);
assert.match(arrival,/fade.onfinish=finish/);
assert.doesNotMatch(arrival,/<(?:iframe|audio)\b/i,'Arrival owns visuals, not another player');
const preview=fs.readFileSync('radio/preview-lab.html','utf8');
assert.match(preview,/window.GEPrepareLibraryQueue=function/);
assert.match(preview,/if\(!prepared&&!sameCueMaster\)\{[\s\S]*?audio.src=requestedURL/);
assert.match(preview,/window.GEStartLibraryQueue=function/);
assert.match(preview,/const scope=publishedAlbumQueue\(albumSlug,paths\)/);
assert.match(preview,/function isAuthorized\(track=currentTrack\)\{return publicAlbumTrack\(track\)\|\|ownerPreview\(\)\|\|!!musicSession\(\)\}/);
assert.match(preview,/window.GEPlayLibraryQueue=function[^\n]*\{\s*publicAlbumPaths=null/);
assert.match(arrival,/then\(ok=>\{if\(ok\)enter\(true\);else retry\(\);\}\)/);
const motion=vm.runInNewContext(arrival+';window.GEArrivalMotion',{window:{}});
for(const [w,h] of [[390,844],[768,1024],[1280,800],[844,390]]){
 const g=motion.geometry(w,h);
 let prior=motion.sunAt(g,motion.STARS);
 for(let t=motion.STARS+1;t<=motion.SUN_END;t++){
  const next=motion.sunAt(g,t);
  assert(next.scale>prior.scale,'Sun never holds its scale during approach: '+w+'x'+h+' at '+t);
  if(t>motion.STARS+1100&&next.opacity<1)assert(next.x+g.sunBase*next.scale/2<=-w/2,'Solid Sun must clear the viewport before fading');
  prior=next;
 }
 assert.equal(prior.opacity,0,'Sun disappears at the end of its movement');
 prior=motion.planetAt(g,motion.PLANET_START,true);
 for(let t=motion.PLANET_START+1;t<=motion.APPROACH_END;t++){
  const next=motion.planetAt(g,t,true);
  assert(next.scale>prior.scale,'Album planet never holds scale before introduction');
  prior=next;
 }
 assert(g.planetBase*g.introGoal<=Math.min(w,h)*.86+.01,'Album fits inside viewport');
 assert(g.enterGoal>g.introGoal,'Final entrance always enlarges planet');
}
console.log('PASS: top-level Radio entry, gesture-bound album play, no duplicate transport, continuous Sun and planet motion at four viewport sizes.');
