/* Grand Element Radio · One offline service worker.
 * Atomic verified shell + existing media cache. No listener media/cache deletion.
 * MUSIC is the only download interface; the worker only serves startup and files.
 */
'use strict';
const VERSION='2026.12.13-cue-master-v59';
const UI_MARKER='GE_RADIO53_CONSOLIDATED_V1';
const SHELL_CACHE='ge-radio-shell-'+VERSION;
const PROFILE_CACHE='ge-radio-offline-profile-v1';
const LITE_ASSETS=['./lite.html','./offline-playback-core.js','./ge-touch-pause.js','../config/music-routing.js','./manifest.json','../ge-images/img/31.gif','../ge-images/img/47.gif'];
const MEDIA_CACHE='ge-radio-media-v4'; // Preserve all existing saved music.
const ARTWORK=['Aether','Fire','Spirit','Soul','Love','Intergy',
 'Sessions II','Sessions I','Live','Trio','Fundamental Groove','Singles'];
const REQUIRED=[
 './radio-base.css','./radio-components.css','./radio-layout.css',
  './ship-control-repair.css','./player-button-effects.css','./player-mobile-fit.css',
  './sun-lab-transparency.css','./sun-lab-transparency.js',
 './offline-home.html','./preview-lab.html','./website-update.js','./offline-playback-core.js','./ge-touch-pause.js',
 './ge-music-v5.js','./offline-manager.js','./live-spectrum.js',
 './sun-lab-compact.css','./sun-lab-compact.js','./sun-pulse-engine.js','./sun-eq-profile-share.js',
 './ge-purchase-demo.js','./iam-private-studio.js',
 './ge-gate-audio.js','./ge-gate-settings.js',
 '../ge-vault-client.js','../ge-device-view.js','../ge-accessibility.js','../ge-accessibility.css',
 './manifest.json','./track-durations.json','./loudness.json','./offline-assets.json',
 '../playlists/registry.json','../config/site-live.json','../config/album-colors.js','../config/music-routing.js',
 './manifest.webmanifest',
 '../ge-images/images/ge-logo-2.jpg','../ge-images/img/31.gif',
 ...ARTWORK.map(name=>'../ge-images/images/Grand Element - '+encodeURIComponent(name)+'.jpg')
];
const OPTIONAL=['./favicon.ico',
 './icons/favicon-16.png','./icons/favicon-32.png',
 './icons/apple-touch-icon.png','./icons/icon-192.png','./icons/icon-512.png',
 './icons/icon-maskable-512.png','./cockpit-landscape.png',
 '../ge-images/img/manifest.json'];
const IMAGE=/\.(?:gif|png|jpe?g|webp)$/i;
const AUDIO=/\.(?:mp3|m4a|ogg|wav)$/i;
const STATIC_JSON=/\.json$/i;
function isAlbumCover(path){return /\/ge-images\/images\/Grand(?:%20| )Element(?:%20| )-(?:%20| ).+\.jpg$/i.test(path);}
async function validAlbumCover(response){
 if(!response?.ok||response.status!==200||!/^image\/jpeg(?:;|$)/i.test(response.headers.get('content-type')||''))return false;
 try{
  const blob=await response.clone().blob();
  if(blob.size<100)return false;
  const signature=new Uint8Array(await blob.slice(0,3).arrayBuffer());
  return signature[0]===255&&signature[1]===216&&signature[2]===255;
 }catch(_){return false;}
}
async function albumCover(request){
 const url=new URL(request.url),canonical=new URL(url);canonical.search='';
 const shell=await caches.open(SHELL_CACHE);
 // Verify image type and signature before replacing a known-good cover.
 if(self.navigator?.onLine!==false&&!url.searchParams.has('ge_offline')){
  try{
   const fresh=await timeoutFetch(request,{cache:'no-store'},15000);
   if(await validAlbumCover(fresh)){
    await shell.put(canonical.href,fresh.clone()).catch(()=>{});
    return fresh;
   }
  }catch(_){}
 }
 const current=await shell.match(canonical.href);
 if(await validAlbumCover(current))return current;
 for(const name of await caches.keys()){
  const cache=await caches.open(name);
  const old=await cache.match(canonical.href,{ignoreSearch:true});
  if(await validAlbumCover(old)){
   await shell.put(canonical.href,old.clone()).catch(()=>{});
   return old;
  }
 }
 return new Response('Album artwork unavailable',{status:503});
}
function requestURL(path){return new URL(path,self.location.href).href;}
async function timeoutFetch(request,options={},ms=4200){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(request,{...options,signal:controller.signal})}
 finally{clearTimeout(timeout)}
}
async function validIndex(response,strict=false){
 if(!response?.ok||response.status!==200)return false;
 try{
  const html=await response.clone().text();
  return html.slice(0,30000).toLowerCase().includes('<!doctype html')&&
   html.includes('<title>Grand Element Radio</title>')&&
   html.includes('id="shipStage"')&&html.includes('id="player"')&&
   (!strict||html.includes(UI_MARKER));
 }catch(_){return false}
}
async function validAsset(path,response){
 if(!response?.ok||response.status!==200)return false;
 const type=response.headers.get('content-type')||'';
 const pathname=new URL(requestURL(path)).pathname;
 if(isAlbumCover(pathname))return validAlbumCover(response);
 if(IMAGE.test(pathname)&&!type.toLowerCase().startsWith('image/'))return false;
 if(STATIC_JSON.test(pathname)&&!/json/i.test(type))return false;
 if(/\.js$/i.test(pathname)&&/text\/html|application\/json/i.test(type))return false;
 if(/\.css$/i.test(pathname)&&/text\/html|application\/json/i.test(type))return false;
 try{
  const length=Number(response.headers.get('content-length'));
  if(Number.isFinite(length)&&length>0)return true;
  return (await response.clone().blob()).size>0;
 }catch(_){return false}
}
// One shared compatibility contract for installation, repair and readiness.
// Verify EQ capabilities, not an obsolete release date that blocks new builds.
async function validRepairAsset(path,response){
 if(!(await validAsset(path,response)))return false;
 const markers={
  '../config/music-routing.js':['function albumPaths(','function setCueManifest(','function radioCue('],
  './ge-touch-pause.js':['GE_TOUCH_PAUSE_V1'],
  './ge-music-v5.js':['geOfflineListBtn','geRepairWebsite','albumFullySelected'],
  './preview-lab.html':['Use the canonical same-origin recording for every album'],
  './live-spectrum.js':['GE_SUN_EQ_EXPLICIT_OFF_V1','window.GELiveAudioEQ={','getSpectrumFrame','function recover()'],
  './radio-components.css':['Published EQ editor:','#sunEQAura{inset:0!important}','.sun-hue-swatch'],
  './offline-manager.js':['2026.12.09-offline-manager-v19-profiles']
 }[path];
 if(!markers)return true;
 try{const source=await response.clone().text();return markers.every(marker=>source.includes(marker))}
 catch(_){return false}
}
async function offlineArtwork(cache){
 // One maintained source of truth for the deliberately compact set of
 // pictures guaranteed to be playable without Wi-Fi.
 const response=await cache.match('./offline-assets.json',{ignoreSearch:true});
 if(!response?.ok)throw Error('Offline background inventory is missing');
 const doc=await response.json();
 const names=Array.isArray(doc?.backgrounds)?doc.backgrounds:[];
 if(names.length<2||names.length>16)throw Error('Invalid offline background inventory');
 if(!names.includes('31.gif')||!names.includes('47.gif'))throw Error('Required Radio background missing from inventory');
 for(const name of names)
  if(!/^[a-z0-9][a-z0-9_-]*\.(?:gif|png|jpe?g|webp)$/i.test(name))throw Error('Invalid background path');
 return [...new Set(names)].map(name=>'../ge-images/img/'+name);
}
async function installShell(){
 if(await preferredProfile()==='lite'){
  const ready=await prepareLite();if(!ready.ready)throw Error('Lite startup package not verified: '+ready.missing.join(', '));return;
 }
 const cache=await caches.open(SHELL_CACHE);
 const home=requestURL('./index.html');
 const update=new URL(home);
 update.searchParams.set('_ge_offline_install',VERSION);
 const index=await timeoutFetch(update.href,{cache:'no-store'},25000);
 if(!(await validIndex(index,true)))throw Error('Radio startup page did not pass validation');
 // The app entry points reuse this one verified HTML body.
 await cache.put('./index.html',index.clone());
 await cache.put('./',index.clone());
 // Required startup files, catalog and essential artwork all have to verify.
 // An interrupted install fails instead of replacing the prior working worker.
 await Promise.all(REQUIRED.map(async path=>{
  const response=await timeoutFetch(requestURL(path),{cache:'reload'},25000);
  if(!(await validAsset(path,response)))throw Error('Required offline file not verified: '+path);
  // Never promote a new EQ shell with the old manual-activation script.
  if(!(await validRepairAsset(path,response)))throw Error('Application release mismatch: '+path);
  await cache.put(path,response.clone());
 }));
 const offlinePictures=await offlineArtwork(cache);
 await Promise.all(offlinePictures.map(async path=>{
  const response=await timeoutFetch(requestURL(path),{cache:'reload'},25000);
  if(!(await validAsset(path,response)))throw Error('Required offline background failed: '+path);
  await cache.put(path,response.clone());
 }));
 await Promise.allSettled(OPTIONAL.map(async path=>{
  const response=await timeoutFetch(requestURL(path),{cache:'reload'},12000);
  if(await validAsset(path,response))await cache.put(path,response.clone());
 }));
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{await installShell();await self.skipWaiting()})());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const names=await caches.keys();
  // Keep one previous working shell. Never delete any music, art or playlists.
  const prior=names.filter(name=>name.startsWith('ge-radio-shell-')&&name!==SHELL_CACHE);
  const keep=prior.at(-1);
  // Legacy shells sometimes contain listener recordings. Never delete one
  // unless its contents have been inspected and contain no audio at all.
  for(const name of prior.filter(x=>x!==keep)){
   try{
    const previous=await caches.open(name);
    let protectsMedia=false;
    for(const request of await previous.keys()){
     const url=new URL(request.url);
     const response=await previous.match(request);
     if(AUDIO.test(url.pathname)||/^audio\//i.test(response?.headers.get('content-type')||'')){
      protectsMedia=true;break;
     }
    }
    if(!protectsMedia)await caches.delete(name);
   }catch(_){/* Fail closed: retain an uninspectable cache. */}
  }
  await self.clients.claim();
 })());
});
async function cached(request,{media=false}={}){
 const url=typeof request==='string'?request:request.url;
 if(media){
  const audio=await caches.open(MEDIA_CACHE);
  const result=await audio.match(url,{ignoreSearch:true});
  if(result?.ok)return result;
 }
 const shell=await caches.open(SHELL_CACHE);
 const exact=await shell.match(url);
 if(exact?.ok)return exact;
 const canonical=new URL(url,self.location.href);canonical.search='';
 const saved=await shell.match(canonical.href);
 if(saved?.ok)return saved;
 const old=await caches.match(url,{ignoreSearch:true});
 return old?.ok?old:null;
}
async function savedIndex(offline=true){
 const shell=await caches.open(SHELL_CACHE);
 for(const response of [
  await shell.match('./index.html',{ignoreSearch:true}),
  await shell.match('./',{ignoreSearch:true}),
  await caches.match('./index.html',{ignoreSearch:true}),
  await caches.match('./',{ignoreSearch:true})
 ])if(await validIndex(response)){
  // Recreate the saved document without the network response's final URL
  // or redirect metadata. Relative resources stay at the requested address.
  const html=await response.text();
  const document=offline?html.replace(/<html(?=[\s>])/i,'<html data-ge-offline-boot="1"'):html;
  return new Response(document,{status:200,headers:{
   'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'
  }});
 }
 return new Response('Open Radio online once to repair the saved app.',{status:503,
  headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
}
async function rangeResponse(request,response){
 const range=request.headers.get('range');
 if(!range||!response)return response;
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!match||(!match[1]&&!match[2]))return response;
 const blob=await response.blob(),size=blob.size;
 const suffix=match[1]===''?Number(match[2]):null;
 const from=suffix===null?Number(match[1]):Math.max(0,size-suffix),to=suffix===null&&match[2]?Number(match[2]):size-1;
 if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=size||to<from||suffix===0)
  return new Response(null,{status:416,headers:{'content-range':'bytes */'+size}});
 const end=Math.min(to,size-1),headers=new Headers(response.headers);
 headers.set('content-range','bytes '+from+'-'+end+'/'+size);
 headers.set('accept-ranges','bytes');
 headers.set('content-length',String(end-from+1));
 return new Response(blob.slice(from,end+1),{status:206,headers});
}
// The saved profile controls launch; it never grants access.
async function preferredProfile(){
 try{const cache=await caches.open(PROFILE_CACHE),marker=await cache.match(requestURL('./offline-profile-state'));return marker&&await marker.text()==='lite'?'lite':'full'}catch(_){return 'full'}
}
async function validLiteAsset(path,response){
 if(!(await validAsset(path,response)))return false;
 if(path.endsWith('lite.html')){const html=await response.clone().text();return html.includes('GE_RADIO_LITE_V2')&&html.includes('ge-touch-pause.js')&&html.includes('music-routing.js');}
 if(path.endsWith('ge-touch-pause.js'))return (await response.clone().text()).includes('GE_TOUCH_PAUSE_V1');
 if(path.endsWith('music-routing.js'))return (await response.clone().text()).includes('function setCueManifest(');
 if(path.endsWith('manifest.json')){try{return Array.isArray((await response.clone().json()).files);}catch(_){return false;}}
 if(path.endsWith('offline-playback-core.js'))return (await response.clone().text()).includes('GE_OFFLINE_PLAYBACK_CORE_V2');
 return true;
}
async function liteStatus(){
 const result={type:'GE_RADIO_LITE_STATUS',version:VERSION,ready:false,missing:[]};
 const cache=await caches.open(PROFILE_CACHE);
 for(const path of LITE_ASSETS)try{if(!(await validLiteAsset(path,await cache.match(requestURL(path)))))result.missing.push(path)}catch(_){result.missing.push(path)}
 result.ready=result.missing.length===0;return result;
}
async function prepareLite(){
 const cache=await caches.open(PROFILE_CACHE);
 for(const path of LITE_ASSETS)try{
  if(await validLiteAsset(path,await cache.match(requestURL(path))))continue;
  // Reuse already verified FULL assets without transferring them again.
  // Keep the minimal files durable across FULL shell cache cleanup.
  let response=await cached(requestURL(path));
  if(!(await validLiteAsset(path,response))){
   if(self.navigator?.onLine===false)continue;
   response=await timeoutFetch(requestURL(path),{cache:'no-store'},15000);
  }
  if(await validLiteAsset(path,response))await cache.put(requestURL(path),response.clone());
 }catch(_){}
 return liteStatus();
}
async function savedLite(){
 const response=await (await caches.open(PROFILE_CACHE)).match(requestURL('./lite.html'));
 if(!(await validLiteAsset('./lite.html',response)))return new Response('Lite is not saved. Connect online and select OFFLINE > LITE.',{status:503,headers:{'content-type':'text/plain'}});
 return new Response(await response.text(),{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
async function savedProfile(){
 if(await preferredProfile()==='lite')return savedLite();
 return savedIndex();
}
async function navigation(request){
 const url=new URL(request.url),path=url.pathname;
 if(path.endsWith('/radio/lite.html'))return savedLite();
 // Every installed entry point checks the network when connected.
 // The same verified cached Radio remains the offline fallback.
 if(!path.endsWith('/radio/')&&!path.endsWith('/radio/index.html')&&!path.endsWith('/radio/offline-home.html')){
  if(self.navigator?.onLine===false)return await cached(request)||new Response('Page not saved offline',{status:503});
  try{
   const response=await timeoutFetch(request,{cache:'no-store'});
   if(response.ok){
    const cache=await caches.open(SHELL_CACHE);
    await cache.put(request,response.clone()).catch(()=>{});
    return response;
   }
  }catch(_){}
  return await cached(request)||new Response('Page not saved offline',{status:503});
 }
 // An explicit legacy offline launcher must prefer the saved app even
 // when Safari misreports connectivity. A first online visit can still repair.
 if(!url.searchParams.has('ge_online')&&await preferredProfile()==='lite')return savedProfile();
 if(self.navigator?.onLine===false||url.searchParams.has('ge_offline'))return savedProfile();
 if(path.endsWith('/radio/offline-home.html')){
  const saved=await savedProfile();if(saved.ok)return saved;
 }
 try{
  const onlineRequest=path.endsWith('/radio/offline-home.html')?requestURL('./index.html'):request;
  const fresh=await timeoutFetch(onlineRequest,{cache:'no-store'});
  if(await validIndex(fresh)){
   const cache=await caches.open(SHELL_CACHE);
   await cache.put('./index.html',fresh.clone()).catch(()=>{});
   await cache.put('./',fresh.clone()).catch(()=>{});
   return fresh;
  }
 }catch(_){}
 return savedProfile();
}
async function media(request){
 const url=new URL(request.url);
 // Explicit online playback requests use the current published recording.
 // Offline and untagged fallback requests retain local-first behavior even
 // when Safari misreports connectivity. Never delete listener downloads.
 if((AUDIO.test(url.pathname)&&!url.searchParams.has('ge_online'))||url.pathname.includes('/ge-images/img/')){
  // Offline pictures, like recordings, should never depend on a fresh network
  // probe to appear after Radio is relaunched in Airplane Mode.
  const saved=await cached(request,{media:true});
  if(saved?.ok)return rangeResponse(request,saved);
 }
 if(self.navigator?.onLine===false||url.searchParams.has('ge_offline')){
  const saved=await cached(request,{media:true});
  return saved?rangeResponse(request,saved):new Response('This file has not been downloaded',{status:503});
 }
 // Online playback uses the current published recording. Offline stays local-first.
 try{
  const network=await timeoutFetch(request,{cache:'no-store'},7500);
  if(network.ok){
   // Ordinary listening must not silently refill the persistent download cache.
   return network;
  }
 }catch(_){}
 const saved=await cached(request,{media:true});
 return saved?rangeResponse(request,saved):new Response('Media unavailable',{status:503});
}
// Always revalidate application code online. An exact cached URL is not
// evidence that its contents are current. Offline uses the last verified shell.
async function staticFile(request){
 const url=new URL(request.url);
 const application=/\.(?:js|css|json|webmanifest|html)$/i.test(url.pathname);
 const explicitOffline=url.searchParams.has('ge_offline')||url.searchParams.has('ge_offline_load');
 if(self.navigator?.onLine===false||explicitOffline)return await cached(request)||
  new Response('Offline app file missing. Reconnect and repair.',{status:503});
 try{
  const fresh=await timeoutFetch(request,{cache:'no-store'},application?3000:4200);
  if(await validAsset(url.pathname,fresh)){
   const cache=await caches.open(SHELL_CACHE);
   await cache.put(request,fresh.clone()).catch(()=>{});
   // Versioned static files also replace the canonical offline copy.
   if(application&&url.searchParams.has('v')&&[...url.searchParams.keys()].every(key=>key==='v')){
    const canonical=new URL(url);canonical.search='';
    await cache.put(canonical.href,fresh.clone()).catch(()=>{});
   }
   return fresh;
  }
  if(!application&&fresh.status!==503&&fresh.status!==504)return fresh;
 }catch(_){}
 return await cached(request)||new Response('App resource unavailable',{status:503});
}
async function shellStatus(){
 const result={type:'GE_RADIO_SHELL_STATUS',version:VERSION,ready:false,missing:[]};
 try{
  const shell=await caches.open(SHELL_CACHE);
  for(const entry of ['./index.html','./']){
   const index=await shell.match(entry,{ignoreSearch:true});
   if(!(await validIndex(index)))result.missing.push('Radio launch '+entry);
  }
  for(const file of REQUIRED){
   const saved=await shell.match(file,{ignoreSearch:true});
   if(!(await validRepairAsset(file,saved)))result.missing.push(file);
  }
  try{
   for(const path of await offlineArtwork(shell)){
    const saved=await shell.match(path,{ignoreSearch:true});
    if(!(await validAsset(path,saved)))result.missing.push(path);
   }
  }catch(_){result.missing.push('Offline background inventory incomplete')}
  result.ready=result.missing.length===0;
 }catch(_){result.missing.push('Offline startup cache unavailable')}
 return result;
}
// Repair the installed release in place. Never clear storage, delete music,
// unregister workers or fetch audio. Compare application code with the server.
let shellRepairTask=null;
async function repairShell(){
 const before=await shellStatus();
 if(self.navigator?.onLine===false)return {...before,type:'GE_RADIO_SHELL_REPAIR_RESULT',repaired:0,error:'Reconnect to repair missing application files.'};
 let repaired=0;
 const errors=[];
 try{
  const cache=await caches.open(SHELL_CACHE);
  const index=await cache.match('./index.html',{ignoreSearch:true});
  const fresh=await timeoutFetch(requestURL('./index.html'),{cache:'no-store'},12000);
  if(!(await validIndex(fresh)))throw Error('Current Radio page could not be verified; saved page retained.');
  const directory=await cache.match('./',{ignoreSearch:true});
  if(!(await validIndex(index))||!(await validIndex(directory))||(await index.clone().text())!==(await fresh.clone().text())||(await directory.clone().text())!==(await fresh.clone().text())){
   await cache.put('./index.html',fresh.clone());
   await cache.put('./',fresh.clone());repaired++;
  }
  async function restore(path){
   try{
    const old=await cache.match(path,{ignoreSearch:true});
    const app=/\.(?:js|css|json|webmanifest|html)$/i.test(path);
    if(!app&&await validRepairAsset(path,old))return;
    const response=await timeoutFetch(requestURL(path),{cache:'no-store'},12000);
    if(!(await validRepairAsset(path,response)))throw Error('File could not be verified; saved file retained');
    if(app&&old?.ok&&(await old.clone().text())===(await response.clone().text()))return;
    await cache.put(path,response.clone());
    if(app){const target=new URL(requestURL(path)).pathname;for(const key of await cache.keys()){
      const u=new URL(key.url);if(u.pathname===target&&u.searchParams.has('v')&&[...u.searchParams.keys()].every(k=>k==='v'))await cache.put(key,response.clone());
    }}
    repaired++;
   }catch(error){errors.push(path+': '+String(error?.message||error));}
  }
  await Promise.all(REQUIRED.map(restore));
  await Promise.all((await offlineArtwork(cache)).map(restore));
 }catch(error){errors.push(String(error?.message||error));}
 const after=await shellStatus();
 return {...after,type:'GE_RADIO_SHELL_REPAIR_RESULT',repaired,
  ...(errors.length?{error:errors[0]}:{})};
}
self.addEventListener('message',event=>{
 const type=event.data?.type;
 if(!['GE_RADIO_SHELL_STATUS','GE_RADIO_SHELL_REPAIR','GE_RADIO_LITE_STATUS','GE_RADIO_LITE_PREPARE'].includes(type))return;
 event.waitUntil((async()=>{
  let result;
  if(type==='GE_RADIO_LITE_STATUS')result=await liteStatus();
  else if(type==='GE_RADIO_LITE_PREPARE')result=await prepareLite();
  else if(type==='GE_RADIO_SHELL_REPAIR'){
   if(!shellRepairTask)shellRepairTask=repairShell().finally(()=>{shellRepairTask=null;});
   result=await shellRepairTask;
  }else result=await shellStatus();
  try{event.ports?.[0]?.postMessage(result)}catch(_){}
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 // Lite's shared core is served only from its verified durable package.
 if((url.pathname.endsWith('/radio/offline-playback-core.js')||url.pathname.endsWith('/radio/ge-touch-pause.js')||url.pathname.endsWith('/config/music-routing.js')||url.pathname.endsWith('/radio/manifest.json'))&&url.searchParams.has('ge_offline')){
  event.respondWith((async()=>{
   const path=url.pathname.endsWith('/config/music-routing.js')?'../config/music-routing.js':'./'+url.pathname.split('/').pop();
   const saved=await (await caches.open(PROFILE_CACHE)).match(requestURL(path));
   return await validLiteAsset(path,saved)?saved:new Response('Offline core missing',{status:503});
  })());return;
 }
 // Release checks must never return a cached version or stale fallback.
 if(url.pathname.endsWith('/radio/release-version.json')&&url.searchParams.has('ge_release_check')){
  event.respondWith(timeoutFetch(request,{cache:'no-store'},12000));return;
 }
 // The one MUSIC offline engine alone writes explicit downloaded audio.
 if(request.headers.get('X-GE-Offline-Download')==='1'){
  event.respondWith(timeoutFetch(request,{cache:'no-store'},90000));
  return;
 }
 if(request.headers.get('X-GE-Reload-Media')==='1'){
  event.respondWith((async()=>{
   const fresh=await timeoutFetch(request,{cache:'no-store'},90000);
   if(fresh.ok&&fresh.status===200){
    const cache=await caches.open(MEDIA_CACHE);
    await cache.put(request.url,fresh.clone()).catch(()=>{});
   }
   return fresh;
  })());
  return;
 }
 if(request.headers.get('X-GE-Template-Reload')==='1'||request.headers.get('X-GE-Reload')==='1'){
  event.respondWith((async()=>{
   const fresh=await timeoutFetch(request,{cache:'no-store'},15000);
   if(fresh.ok){
    const cache=await caches.open(SHELL_CACHE);
    await cache.put(request.url,fresh.clone()).catch(()=>{});
   }
   return fresh;
  })());
  return;
 }
 if(url.pathname.endsWith('/radio/lite.html')&&url.searchParams.get('ge_offline_boot_check')==='1'){
  event.respondWith((async()=>{const page=await savedLite();if(!page.ok)return page;const headers=new Headers(page.headers);headers.set('X-GE-Offline-Boot',VERSION);return new Response(await page.text(),{status:200,headers})})());return;
 }
 // Cache-only launch proof uses the same saved page as offline navigation.
 if(url.searchParams.get('ge_offline_boot_check')==='1'&&
    [requestURL('./'),requestURL('./index.html'),requestURL('./offline-home.html')].some(entry=>new URL(entry).pathname===url.pathname)){
  event.respondWith((async()=>{
   const saved=await savedIndex();
   if(!saved.ok)return saved;
   const headers=new Headers(saved.headers);
   headers.set('X-GE-Offline-Boot',VERSION);
   headers.set('Cache-Control','no-store');
   return new Response(await saved.text(),{status:200,headers});
  })());return;
 }
 if(request.mode==='navigate'){event.respondWith(navigation(request));return}
 if(isAlbumCover(url.pathname)){event.respondWith(albumCover(request));return;}
 if(AUDIO.test(url.pathname)||IMAGE.test(url.pathname)||request.destination==='audio'||request.destination==='image'){
  event.respondWith(media(request));return;
 }
 event.respondWith(staticFile(request));
});