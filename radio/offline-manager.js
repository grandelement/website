/* Grand Element Radio · Unified OFFLINE engine.
   MUSIC owns the only interface; Radio's OFFLINE button opens MUSIC.
   The service worker owns the startup shell. This engine owns authorized media downloads.
   Existing Cache Storage media, catalog, playlist, entitlement and selection keys are never cleared. */
(()=>{
'use strict';
const VERSION='2026.12.11-offline-manager-v20-media-first';
const playbackOnly=typeof document!=='undefined'&&document.currentScript?.hasAttribute('data-ge-playback-only');
const AUDIO='ge-radio-media-v4';
const PLAN='GE_RADIO_OFFLINE_PLAN_V1';
const PLAYER_MODE='GE_RADIO_OFFLINE_PLAYER_MODE_V1';
const ACTIVATED='GE_RADIO_OFFLINE_ACTIVATED_V1';
const PENDING='GE_RADIO_OFFLINE_PENDING_V2';
const STATUS='GE_RADIO_OFFLINE_STATUS_V2';
const SONG=/^ge-music\/music\/.+\.(?:mp3|wav|m4a|ogg)$/i;
const STATION=/^ge-music\/clips\/GE Station Identification - \d+\.(?:mp3|wav|m4a|ogg)$/i;
const safe=(value,pattern)=>typeof value==='string'&&value.length<1024&&
  !value.split('/').some(x=>x==='.'||x==='..'||!x)&&pattern.test(value);
const unique=a=>[...new Set((Array.isArray(a)?a:[]).filter(x=>typeof x==='string'))];
const bridge=()=>window.GERadioOfflineBridge||{};
const active=()=>{try{return localStorage.getItem(ACTIVATED)==='yes'}catch(_){return false}};
const installed=()=>!!(window.matchMedia?.('(display-mode: standalone)')?.matches||navigator.standalone===true);
const ios=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const forced=()=>window.GEForcedOffline?.()===true;
const canDownload=()=>!forced()&&navigator.onLine!==false&&bridge().canDownload?.()===true;
const address=path=>new URL('../'+path.split('/').map(encodeURIComponent).join('/'),location.href).href;
let lastStatus={state:'missing',percent:0,etaSeconds:null,message:''};
try{
 const saved=JSON.parse(localStorage.getItem(STATUS)||'null');
 if(saved&&['ready','partial','downloading','missing'].includes(saved.state)){
  // Previous READY must be reverified in this browser session.
  lastStatus={state:['downloading','ready'].includes(saved.state)?'partial':saved.state,
   percent:Math.max(0,Math.min(99,Number(saved.percent)||0)),
   etaSeconds:null,message:''};
 }
}catch(_){}
function report(fn,event){
 try{fn?.(event)}catch(error){console.warn('Offline progress callback failed',error)}
 if(!event||!['preparing','audio','verifying','finished','error','status','stopped'].includes(event.phase))return;
 const state=event.phase==='audio'||event.phase==='preparing'||event.phase==='verifying'?'downloading':
  event.phase==='finished'||event.phase==='status'?(event.ready?'ready':event.partial?'partial':'missing'):
  event.phase==='error'||event.phase==='stopped'?'partial':lastStatus.state;
 const percent=Number.isFinite(event.percent)?Math.max(0,Math.min(100,Math.round(event.percent))):
  (state==='ready'?100:lastStatus.percent);
 lastStatus={state,percent,etaSeconds:event.etaSeconds??null,
  message:String(event.message||'').slice(0,150)};
 try{localStorage.setItem(STATUS,JSON.stringify({...lastStatus,updatedAt:Date.now()}))}catch(_){}
 try{window.dispatchEvent?.(new CustomEvent('ge-radio-offline-status',{detail:lastStatus}))}catch(_){}
}
let busy=false,stopped=false,currentAbort=null;
function pending(){
 try{const v=JSON.parse(localStorage.getItem(PENDING)||'null');
  return v&&['all','checked','playlist','update'].includes(v.mode)&&
   Array.isArray(v.paths)?v:null;
 }catch(_){return null}
}
function savePending(value){try{localStorage.setItem(PENDING,JSON.stringify(value))}catch(_){}}
function clearPending(){try{localStorage.removeItem(PENDING)}catch(_){}}

function playerMode(){
 try{return localStorage.getItem(PLAYER_MODE)==='lite'?'lite':'full';}catch(_){return 'full';}
}
function setPlayerMode(mode){
 if(busy||!['full','lite'].includes(mode))return false;
 try{localStorage.setItem(PLAYER_MODE,mode);return true;}catch(_){return false;}
}
function plan(){
 try{return unique(JSON.parse(localStorage.getItem(PLAN)||'null')?.paths).filter(x=>safe(x,SONG))}catch(_){return []}
}
function planMode(){
 try{const mode=JSON.parse(localStorage.getItem(PLAN)||'null')?.mode;
  return ['all','checked','playlist'].includes(mode)?mode:'all';
 }catch(_){return 'all'}
}
function setPlan(paths,mode='all'){
 try{localStorage.setItem(PLAN,JSON.stringify({type:'music',mode,player:playerMode(),paths:unique(paths).filter(x=>safe(x,SONG)),at:Date.now()}))}catch(_){}
}
function audioResponse(response){
 return !!response?.ok&&response.status===200&&
  !/text\/html|application\/json|text\/plain|image\/|video\//i.test(response.headers.get('content-type')||'');
}
async function validAudio(cache,url){
 const r=await cache.match(url,{ignoreSearch:true});
 if(!audioResponse(r))return false;
 const length=Number(r.headers.get('content-length'));
 try{const size=(await r.blob()).size;return size>128&&(!(length>0)||length===size||!!r.headers.get('content-encoding'));}catch(_){return false}
}
async function alreadySaved(url){
 // All old audio caches remain valid after the rebuild. Do not duplicate blobs.
 for(const name of await caches.keys()){
  const cache=await caches.open(name);
  if(await validAudio(cache,url))return true;
 }
 return false;
}
async function catalog(){
 const url=new URL('./manifest.json',location.href).href;
 let response;
 if(!forced()&&!forced()&&navigator.onLine!==false){
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),8000);
  try{response=await fetch(url,{cache:'no-store',signal:abort.signal})}catch(_){}
  finally{clearTimeout(timeout)}
 }
 if(!response?.ok)response=await caches.match(url,{ignoreSearch:true});
 if(!response?.ok)throw Error('Offline library catalog is unavailable. Connect online once.');
 let manifest;
 try{manifest=await response.json()}catch(_){throw Error('Music catalog is invalid. Reconnect and repair.')}
 const files=unique(manifest?.files);
 return {songs:files.filter(p=>safe(p,SONG)),stations:files.filter(p=>safe(p,STATION))};
}
function authorized(paths){
 const given=bridge().allowedPaths?.();
 if(given===null)return paths;
 if(!Array.isArray(given))return [];
 const permitted=new Set(given);
 return paths.filter(x=>permitted.has(x));
}
async function shell({refresh=false}={}){
 if(!navigator.serviceWorker)return {ready:false,missing:['Offline startup not supported']};
 try{
  let reg=await navigator.serviceWorker.getRegistration('./');
  // getRegistration can return the website's broader root worker.
  // That is not an installed Radio worker and must never count as one.
  if((!reg||reg.scope!==new URL('./',location.href).href)&&!forced()&&navigator.onLine!==false)
   reg=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  if(!reg)return {ready:false,missing:['Offline startup not installed']};
  if(refresh&&!forced()&&navigator.onLine!==false)await reg.update().catch(()=>{});
  if(reg.installing){
   const worker=reg.installing;
   await Promise.race([new Promise(done=>{
    const changed=()=>{if(['installed','activated','redundant'].includes(worker.state)){
     worker.removeEventListener('statechange',changed);done();
    }};
    worker.addEventListener('statechange',changed);changed();
   }),new Promise(done=>setTimeout(done,16000))]);
  }
  reg=await navigator.serviceWorker.getRegistration('./')||reg;
  // A waiting worker cannot serve a closed Safari tab or its next navigation.
  const expectedScope=new URL('./',location.href).href;
  const expectedScript=new URL('./sw.js',location.href).href;
  const controlled=()=>reg.scope===expectedScope&&reg.active?.state==='activated'&&
   navigator.serviceWorker.controller===reg.active&&reg.active.scriptURL===expectedScript;
  if(!controlled()&&!forced()&&navigator.onLine!==false){
   const deadline=Date.now()+25000;
   while(!controlled()&&Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,250));
    reg=await navigator.serviceWorker.getRegistration('./')||reg;
   }
  }
  if(!controlled())return {ready:false,missing:['Radio startup worker not controlling this address. Reopen Radio online.']};
  const worker=reg.active;
  // The exact slashless bookmark falls outside /radio/. Verify the existing
  // root worker is active too, rather than relying on an online redirect.
  const rootScope=new URL('../',location.href).href;
  const bareURL=new URL('../radio',location.href).href;
  let root=await navigator.serviceWorker.getRegistration(bareURL);
  if((!root||root.scope!==rootScope)&&!forced()&&navigator.onLine!==false)
   root=await navigator.serviceWorker.register('../sw.js',{scope:'../',updateViaCache:'none'});
  const rootReady=()=>root?.scope===rootScope&&root.active?.state==='activated'&&
   root.active.scriptURL===new URL('../sw.js',location.href).href;
  if(!rootReady()&&!forced()&&navigator.onLine!==false){
   const deadline=Date.now()+30000;
   while(!rootReady()&&Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,250));
    root=await navigator.serviceWorker.getRegistration(bareURL)||root;
   }
  }
  if(!rootReady())return {ready:false,missing:['Website bookmark worker is not active. Keep Radio open online and retry.']};
  function ask(type,ms,target=worker){
   return new Promise(done=>{
    const chan=new MessageChannel();let finished=false;
    const settle=value=>{if(finished)return;finished=true;clearTimeout(timer);chan.port1.close?.();done(value)};
    const timer=setTimeout(()=>settle({ready:false,missing:['Offline startup check timed out']}),ms);
    chan.port1.onmessage=e=>settle(e.data);
    try{target.postMessage({type},[chan.port2])}
    catch(_){settle({ready:false,missing:['Offline startup check failed']})}
   });
  }
  let status=await ask('GE_RADIO_SHELL_STATUS',15000);
  // Repair verified application files once in the SAME download request;
  // never clear access, selection or media, and never pretend offline is ready.
  if(refresh&&!forced()&&navigator.onLine!==false&&status?.ready!==true&&!stopped){
   const repaired=await ask('GE_RADIO_SHELL_REPAIR',65000);
   if(repaired?.type==='GE_RADIO_SHELL_REPAIR_RESULT'&&repaired.ready===true)
    status=await ask('GE_RADIO_SHELL_STATUS',15000);
   else if(repaired?.missing?.length)status={...status,missing:repaired.missing};
  }
  if(status?.type!=='GE_RADIO_SHELL_STATUS'||typeof status.version!=='string'||!status.version)
   return {ready:false,missing:status?.missing?.length?status.missing:['Offline startup response invalid']};
  if(status.ready!==true)return {ready:false,missing:status.missing||[]};
  const bookmark=await ask('GE_RADIO_BOOKMARK_STATUS',6000,root.active);
  if(bookmark?.type!=='GE_RADIO_BOOKMARK_STATUS'||bookmark.ready!==true||
     bookmark.target!==expectedScope)
   return {ready:false,missing:['Bare Radio bookmark not verified. Reopen Radio online and retry.']};
  const entries=['./','./index.html','./offline-home.html'];
  const proofs=await Promise.all(entries.map(async path=>{
   const url=new URL(path,location.href);
   url.searchParams.set('ge_offline_boot_check','1');
   const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),6000);
   try{
    const response=await fetch(url.href,{cache:'no-store',signal:abort.signal});
    if(!response.ok||response.headers.get('X-GE-Offline-Boot')!==status.version)return path;
    const html=await response.text();
    return html.includes('id="player"')&&html.includes('id="shipStage"')?null:path;
   }catch(_){return path}finally{clearTimeout(timer)}
  }));
  const missing=proofs.filter(Boolean).map(path=>'Saved launch '+path+' not verified');
  if(!controlled()||!rootReady())missing.push('Radio startup controller changed during verification');
  return {ready:missing.length===0,missing};
 }catch(_){return {ready:false,missing:['Offline startup check failed']}}
}
async function inspect({onProgress,startup=null}={}){
 const engine=startup||await shell();
 const savedPlan=plan(),missing=[];
 let saved=0;
 for(let i=0;i<savedPlan.length;i++){
  if(await alreadySaved(address(savedPlan[i])))saved++;
  else missing.push(savedPlan[i]);
  if(i%8===0)report(onProgress,{phase:'checking',percent:savedPlan.length?Math.floor((i+1)/savedPlan.length*100):0});
 }
 let stations=[],stationSaved=0;
 try{stations=(await catalog()).stations;
  for(const path of stations)if(await alreadySaved(address(path)))stationSaved++;
 }catch(_){}
 const requireStations=planMode()==='all';
 const all=savedPlan.length>0&&saved===savedPlan.length&&
  (!requireStations||(stations.length>0&&stationSaved===stations.length));
 // Safari and installed Home Screen Radio each own their own Cache Storage.
 // Downloading and playback are allowed in either; never refuse Safari by platform.
 const ready=all&&engine.ready&&active();
 const result={ready,partial:!ready&&(saved>0||stationSaved>0),
  engine:engine.ready,engineMissing:engine.missing,
  saved,total:savedPlan.length,missing,stations:stationSaved,stationTotal:stations.length,
  installed:installed(),percent:ready?100:(savedPlan.length?Math.floor(saved/savedPlan.length*95):0)};
 if(!busy)report(onProgress,{phase:'status',ready,partial:result.partial,percent:result.percent});
 return result;
}
function stop(){
 stopped=true;
 clearPending();
 report(null,{phase:'stopped',message:'Stopped. Previously saved recordings remain available.'});
 try{currentAbort?.abort()}catch(_){}
}
async function downloadAudio(path,cache,{force=false}={}){
 const url=address(path);
 if(!force&&await alreadySaved(url))return;
 let last;
 for(let attempt=0;attempt<3&&!stopped;attempt++){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),90000);
  currentAbort=controller;
  try{
   // Keep the canonical saved key; bypass stale HTTP/CDN copies.
   const fresh=new URL(url);fresh.searchParams.set('ge_recording_update',String(Date.now()));
   const response=await fetch(fresh.href,{cache:'no-store',signal:controller.signal,
    headers:{'X-GE-Offline-Download':'1'}});
   if(!audioResponse(response))throw Error('Music download returned HTTP '+response.status+' ('+(response.headers.get('content-type')||'unknown type')+')');
   let blob;
   const received=bytes=>{try{window.dispatchEvent(new CustomEvent('ge-offline-download-bytes',{detail:{bytes}}));}catch(_){}};
   if(response.body?.getReader){const reader=response.body.getReader(),chunks=[];for(;;){const part=await reader.read();if(part.done)break;chunks.push(part.value);received(part.value.byteLength);}blob=new Blob(chunks,{type:response.headers.get('content-type')||'audio/mpeg'});}
   else{blob=await response.blob();received(blob.size);}
   const declared=Number(response.headers.get('content-length'));
   if(blob.size<=128||(!response.headers.get('content-encoding')&&declared>0&&declared!==blob.size))throw Error('Music file is incomplete');
   const headers=new Headers(response.headers);
   headers.set('Content-Length',String(blob.size));
   await cache.put(url,new Response(blob,{status:200,headers}));
   if(!(await validAudio(cache,url)))throw Error('Downloaded file could not be verified');
   return;
  }catch(error){
   last=error;
   if(stopped||/quota|storage|space|disk/i.test(String(error?.message||error)))break;
   if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
  }finally{clearTimeout(timer);currentAbort=null}
 }
 throw last||Error('Download interrupted');
}
async function save({mode='all',paths=[],onProgress}={}){
 if(busy)return {error:'busy',message:'Download already running'};
 if(!['all','checked','playlist','update'].includes(mode))
  return {error:'selection',message:'Choose a valid download option.'};
 if(forced()||navigator.onLine===false)return {error:'offline',message:'Turn OFFLINE off and connect online to download new music'};
 if(!canDownload())return {error:'access',message:'Enter your OFFLINE access code before downloading. Saved music stays available.'};
 // Best-effort browser persistence, requested only during an explicit download.
 // A denied request must not interrupt downloads or imply storage is guaranteed.
 if(mode!=='update'){try{void navigator.storage?.persist?.()?.catch(()=>{});}catch(_){}}
 busy=true;stopped=false;
 let failures=[],completed=0;
 const start=Date.now();
 try{
  report(onProgress,{phase:'preparing',percent:0,etaSeconds:null});
  // A failed startup check must not prevent authorized recordings from saving.
  const list=await catalog();
  if(stopped)return {error:'stopped',message:'Stopped. Existing music is safe.'};
  if(!list.stations.length)return {error:'catalog',message:'Station identification files are missing from the catalog.'};
  const allowed=authorized(list.songs),allow=new Set(allowed),previous=plan();
  if(!allowed.length)return {error:'access',message:'Your access code does not include published songs.'};
  const chosen=mode==='all'?allowed:
   mode==='update'?previous.filter(p=>allow.has(p)):
   unique(paths).filter(p=>safe(p,SONG)&&allow.has(p));
  if(mode==='checked'||mode==='playlist'){
   const requested=unique(paths);
   const known=new Set(list.songs);
   const missing=requested.filter(p=>!known.has(p));
   const denied=requested.filter(p=>known.has(p)&&!allow.has(p));
   if(missing.length||denied.length)return {error:'selection',message:
    (missing.length?missing.length+' selected song(s) not in the current catalog. ':'')+
    (denied.length?denied.length+' selected song(s) not covered by this offline code. ':'')+
    'Selection kept; no partial download started.'};
  }
  if(!chosen.length)return {error:'selection',message:'No authorized selected songs. Check your selection and offline code.'};
  // A valid MUSIC code alone is not proof of OFFLINE entitlement. Ask the
  // existing server to verify a signed OFFLINE-enabled session before saving.
  if(typeof bridge().verify==='function'){
   try{
    const verified=await bridge().verify(chosen[0]);
    if(verified!==true)return {error:'access',message:'OFFLINE permission was not verified for this code.'};
   }catch(error){
    return {error:'access',message:String(error?.message||'OFFLINE permission could not be verified.')};
   }
  }
  if(stopped)return {error:'stopped',message:'Stopped. Existing music is safe.'};
  // Preserve all earlier planned songs, even if today's access scope is narrower.
  // The plan describes only the current choice. Cached earlier music stays
  // untouched but must never be silently added to this request.
  const priorMode=planMode();
  setPlan(chosen,mode==='update'?priorMode:mode);
  const previousPending=pending();
  savePending({mode,player:playerMode(),paths:mode==='all'||mode==='update'?[]:chosen,
   tries:Math.min(5,Number(previousPending?.tries||0)+1),updatedAt:Date.now()});
  const withStations=mode==='all'||(mode==='update'&&priorMode==='all');
  const downloads=unique([...chosen,...(withStations?list.stations:[])]);
  const cache=await caches.open(AUDIO);
  const total=downloads.length;
  for(const path of downloads){
   if(stopped)break;
   try{await downloadAudio(path,cache)}catch(error){
    const message=String(error?.message||error);
    failures.push({path,error:message});
    if(/quota|storage full|out of space|disk full/i.test(message)){stopped=true}
   }
   completed++;
   const fraction=Math.min(0.98,completed/Math.max(1,total));
   const percent=Math.floor(fraction*99);
   const elapsed=(Date.now()-start)/1000;
   const etaSeconds=completed>0?Math.max(0,Math.ceil(elapsed*(total-completed)/completed)):null;
   report(onProgress,{phase:'audio',percent,etaSeconds});
  }
  if(completed>0){
   try{localStorage.setItem(ACTIVATED,'yes')}catch(_){}
   try{await bridge().rescan?.()}catch(_){}
  }
  report(onProgress,{phase:'verifying',percent:99,etaSeconds:null});
  const startup=await shell({refresh:!stopped});
  const checked=await inspect({startup});
  const quota=failures.some(f=>/quota|storage|space|disk/i.test(f.error));
  const result={...checked,mode,failures,stopped,completed,attempted:total,
   message:quota?'Device storage limit reached. Saved songs are safe. Free some space and use UPDATE MISSING.':
    failures.length?failures.length+' file(s) failed: '+failures[0].path.split('/').pop()+' · '+failures[0].error:
    !startup.ready?'Offline startup did not verify: '+String(startup.missing?.[0]||'Unknown file')+'. Saved music is safe. Use UPDATE MISSING online.':''
  };
  if(checked.ready||stopped||quota)clearPending();
  report(onProgress,{phase:'finished',percent:checked.ready?100:checked.percent,
   ready:checked.ready,partial:checked.partial,stopped,message:result.message});
  return result;
 }catch(error){
  const message=String(error?.message||error);
  const detail=/quota|storage|space|disk/i.test(message)?
   'Device storage is full. Previously saved music remains available.':
   'Download stopped: '+message.slice(0,140);
  report(onProgress,{phase:'error',message:detail});
  return {error:'download',message:detail,failures};
 }finally{busy=false;currentAbort=null}
}
// Inventory is read from actual Cache Storage keys, including earlier cache
// versions. Never infer downloaded files from the current selection or plan.
// Scan all browser cache namespaces, including historical GE repository URLs.
const LEGACY_AUDIO=/^ge-music\/(?:music|clips)\/.+\.(?:mp3|wav|m4a|ogg|aac|flac|opus|webm)$/i;
function recordingPath(request){
 try{
  const url=new URL(typeof request==='string'?request:request.url,location.href);
  let path=decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if(url.origin===location.origin)path=path.replace(/^(?:website|radio)\/(?=ge-music\/)/i,'');
  else if(url.hostname==='raw.githubusercontent.com'){
   const match=path.match(/^grandelement\/website\/[^/]+\/(ge-music\/.+)$/i);
   if(!match)return '';path=match[1];
  }else if(url.hostname==='grandelement.github.io')path=path.replace(/^website\//i,'');
  else return '';
  return safe(path,LEGACY_AUDIO)?path:'';
 }catch(_){return ''}
}
async function recordingEntries(errors=[]){
 const entries=[];
 if(typeof caches==='undefined')throw Error('This browser does not expose website Cache Storage.');
 for(const name of await caches.keys()){
  try{
   const cache=await caches.open(name);
   for(const request of await cache.keys()){
    const path=recordingPath(request);
    if(path)entries.push({cache,request,path,name});
   }
  }catch(error){errors.push(name+': '+String(error?.message||error))}
 }
 return entries;
}
async function storageEstimate(){
 try{const e=await navigator.storage?.estimate?.();return Number.isFinite(e?.usage)?e.usage:null}
 catch(_){return null}
}
async function entryBytes(cache,request){
 const response=await cache.match(request,{ignoreSearch:false,ignoreVary:true});
 const n=Number(response?.headers.get('content-length'));
 if(Number.isFinite(n)&&n>0)return n;
 return response&&recordingPath(request)?(await response.blob()).size:0;
}
async function inspectStorage(){
 const errors=[],entries=await recordingEntries(errors),files=new Map();
 let bytes=0,unknown=0;
 for(const {cache,request,path} of entries){
  let size=0;
  try{size=await entryBytes(cache,request)}catch(error){errors.push(path+': '+String(error?.message||error))}
  if(!size)unknown++;
  bytes+=size;
  const record=files.get(path)||{path,bytes:0,copies:0,unknownCopies:0,station:!safe(path,SONG)};
  record.bytes+=size;record.copies++;if(!size)record.unknownCopies++;
  files.set(path,record);
 }
 return {files:[...files.values()].sort((a,b)=>a.path.localeCompare(b.path)),copies:entries.length,bytes,unknown,
  cachesScanned:(await caches.keys()).length,errors,usage:await storageEstimate()};
}
async function inspectDeviceStorage(){
 const scan=await inspectStorage();
 const categories={artwork:{count:0,bytes:0,unknown:0},startup:{count:0,bytes:0,unknown:0},other:{count:0,bytes:0,unknown:0}};
 for(const name of await caches.keys()){
  try{
   const cache=await caches.open(name);
   for(const request of await cache.keys()){
    if(recordingPath(request))continue;
    let url;try{url=new URL(request.url,location.href)}catch(_){continue}
    const kind=url.pathname.includes('/ge-images/')||/\.(?:png|jpe?g|gif|webp|svg|ico)$/i.test(url.pathname)?'artwork':
      /^ge-radio-shell-|^ge-radio-app-/i.test(name)?'startup':'other';
    const item=categories[kind];item.count++;
    const n=await entryBytes(cache,request).catch(()=>0);item.bytes+=n;if(!n)item.unknown++;
   }
  }catch(error){scan.errors.push(name+': '+String(error?.message||error))}
 }
 const info={indexedDB:{available:false,names:[],protected:[]},privateFiles:{available:false,files:0,bytes:0,limited:false},localStorage:{bytes:null},details:null};
 try{
  if(typeof indexedDB!=='undefined'&&typeof indexedDB.databases==='function'){
   const dbs=await indexedDB.databases();info.indexedDB.available=true;
   info.indexedDB.names=dbs.map(d=>String(d.name||'Unnamed'));info.indexedDB.protected=info.indexedDB.names.filter(n=>/iam|studio/i.test(n));
  }
 }catch(error){scan.errors.push('Database inventory: '+String(error?.message||error))}
 try{
  if(typeof navigator.storage?.getDirectory==='function'){
   const root=await navigator.storage.getDirectory();info.privateFiles.available=true;
   let visited=0;
   async function walk(dir,depth){
    if(depth>12){info.privateFiles.limited=true;return;}
    for await(const [,handle] of dir.entries()){
     if(++visited>2000){info.privateFiles.limited=true;return;}
     if(handle.kind==='directory')await walk(handle,depth+1);
     else if(handle.kind==='file'){try{const file=await handle.getFile();info.privateFiles.files++;info.privateFiles.bytes+=file.size}catch(_){info.privateFiles.limited=true}}
     if(visited>2000)return;
    }
   }
   await walk(root,0);
  }
 }catch(error){scan.errors.push('Private file inventory: '+String(error?.message||error))}
 try{let size=0;for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);size+=2*(key.length+(localStorage.getItem(key)||'').length)}info.localStorage.bytes=size}catch(_){}
 try{const estimate=await navigator.storage?.estimate?.();info.details=estimate?.usageDetails||null}catch(_){}
 return {...scan,categories,...info};
}
async function listSaved(){return (await inspectStorage()).files}
// The lightweight player reads only the existing authorized device library.
// This never fetches music, creates a second media cache or grants access.
async function openSavedSong(path){
 if(!active()||!safe(path,SONG))return null;
 for(const entry of await recordingEntries()){
  if(entry.path!==path)continue;
  try{
   const response=await entry.cache.match(entry.request,{ignoreSearch:false,ignoreVary:true});
   if(!audioResponse(response))continue;
   const blob=await response.blob(),length=Number(response.headers.get('content-length'));
   if(blob.size>128&&(!(length>0)||length===blob.size||response.headers.get('content-encoding')))return blob;
  }catch(_){}
 }
 return null;
}
async function removeSaved(paths=null){
 if(busy)return {error:'busy',message:'Stop the current download first.'};
 busy=true;
 try{
  const beforeUsage=await storageEstimate();
  const targets=paths===null?null:new Set(unique(paths).filter(p=>safe(p,LEGACY_AUDIO)));
  const removed=new Set(),errors=[];
  let removedCopies=0,removedBytes=0,unknownBytes=0;
  for(let pass=0;pass<3;pass++){
   const entries=(await recordingEntries(errors)).filter(e=>!targets||targets.has(e.path));
   if(!entries.length)break;
   for(const {cache,request,path} of entries){
    try{
     const size=await entryBytes(cache,request).catch(()=>0);
     if(await cache.delete(request,{ignoreSearch:false,ignoreVary:true})){
      removed.add(path);removedCopies++;removedBytes+=size;if(!size)unknownBytes++;
     }
    }catch(error){errors.push(path+': '+String(error?.message||error))}
   }
  }
  if(paths===null){setPlan([],'checked');clearPending();try{localStorage.removeItem(ACTIVATED)}catch(_){}}
  else{setPlan(plan().filter(p=>!targets.has(p)),planMode());clearPending();}
  try{await bridge().rescan?.()}catch(_){}
  const remaining=await inspectStorage();
  if(!remaining.copies)try{localStorage.removeItem(ACTIVATED)}catch(_){}
  const left=targets?remaining.files.filter(f=>targets.has(f.path)).reduce((n,f)=>n+f.copies,0):remaining.copies;
  return {removed:removed.size,removedCopies,removedBytes,unknownBytes,remaining:remaining.files.length,
   remainingCopies:remaining.copies,targetCopiesRemaining:left,cachesScanned:remaining.cachesScanned,
   beforeUsage,afterUsage:remaining.usage,errors:[...new Set([...errors,...remaining.errors])]};
 }catch(error){return {error:'remove',message:String(error?.message||error)}}
 finally{busy=false;void syncStatus()}
}
async function reloadSaved({paths=null,onProgress}={}){
 if(busy)return {error:'busy',message:'Download already running'};
 if(!canDownload())return {error:'access',message:'Connect online with an OFFLINE-enabled code to reload files.'};
 busy=true;stopped=false;
 const failures=[];let completed=0;
 try{
  const inventory=await listSaved(),catalogue=await catalog();
  const chosen=paths===null?inventory.map(f=>f.path):unique(paths);
  const present=new Set(inventory.map(f=>f.path)),allowed=new Set(authorized(catalogue.songs));
  const stations=new Set(catalogue.stations);
  const permitted=chosen.filter(p=>present.has(p)&&(allowed.has(p)||stations.has(p)));
  if(!permitted.length)return {error:'selection',message:'No saved files eligible for reload.'};
  if(typeof bridge().verify==='function'){
   const first=permitted.find(p=>allowed.has(p))||[...allowed][0];
   if(!first||await bridge().verify(first)!==true)return {error:'access',message:'OFFLINE permission could not be verified.'};
  }
  const cache=await caches.open(AUDIO);
  report(onProgress,{phase:'preparing',percent:0});
  for(const path of permitted){
   if(stopped)break;
   try{
    // Replace only after a complete successful fetch, leaving the old copy on failure.
    await downloadAudio(path,cache,{force:true});
    const url=address(path);
    // Remove older duplicate variants only AFTER the canonical replacement verifies.
    for(const entry of await recordingEntries()){
     if(entry.path===path&&!(entry.name===AUDIO&&entry.request.url===url))
      await entry.cache.delete(entry.request,{ignoreSearch:false});
    }
   }catch(error){failures.push({path,error:String(error?.message||error)});}
   completed++;
   report(onProgress,{phase:'audio',percent:Math.floor(completed/permitted.length*98)});
  }
  try{await bridge().rescan?.()}catch(_){}
  const checked=await inspect();
  return {...checked,completed,failures,skipped:chosen.length-permitted.length,stopped};
 }catch(error){return {error:'reload',message:String(error?.message||error),failures}}
 finally{busy=false;void syncStatus()}
}
async function repair(args={}){return save({...args,mode:'update'})}
async function syncStatus(){
 if(busy)return;
 try{await inspect()}catch(_){}
}
async function resume(){
 // Never restart a stale ALL MUSIC request in the background.
 // Downloads require a fresh user choice, including UPDATE MISSING.
 return false;
}
// The saved choice applies to the next normal offline launch, not to the
// act of choosing it. Explicit FULL navigation always takes precedence.
async function openPreferredOfflinePlayer(){
 if(playbackOnly||forced()||playerMode()!=='lite'||!active())return;
 if(navigator.onLine!==false&&!window.GEOfflinePlaybackMode?.())return;
 const current=new URL(location.href);
 if(current.searchParams.get('ge_player')==='full')return;
 // A cached-shell read may complete after the listener starts using FULL.
 // Once a user interacts or music starts, never replace the active document.
 let interacted=false;
 const protect=()=>{interacted=true};
 const started=()=>interacted||window.GESavedMusic?.hasStarted?.()===true||
  Array.from(document.querySelectorAll('audio')).some(a=>!a.paused||a.currentTime>0);
 if(started())return;
 document.addEventListener('pointerdown',protect,{capture:true,once:true});
 document.addEventListener('keydown',protect,{capture:true,once:true});
 document.addEventListener('touchstart',protect,{capture:true,once:true,passive:true});
 try{
  const target=new URL('./offline-lite.html',current.href);
  const response=await caches.match(target.href,{ignoreSearch:true});
  if(!response?.ok||!(await response.text()).includes('GE_OFFLINE_LITE_V1'))return;
  if(started()||playerMode()!=='lite'||!active()||
     (navigator.onLine!==false&&!window.GEOfflinePlaybackMode?.()))return;
  location.replace(target.href);
 }catch(_){/* Keep FULL usable if the lightweight shell is not yet installed. */}
 finally{
  document.removeEventListener('pointerdown',protect,true);
  document.removeEventListener('keydown',protect,true);
  document.removeEventListener('touchstart',protect,true);
 }
}
function onReturn(){
 // iOS can suspend JS when switching apps. Reopening resumes missing files,
 // but never bypasses a new or expired code authorization.
 void syncStatus();
}
try{
 if(!playbackOnly){
 window.addEventListener?.('pageshow',onReturn);
 window.addEventListener?.('focus',onReturn);
 window.addEventListener?.('online',onReturn);
 document?.addEventListener?.('visibilitychange',()=>{if(!document.hidden)onReturn()});
 if(document?.readyState==='complete')setTimeout(onReturn,0);
 void openPreferredOfflinePlayer();
 }
}catch(_){}
window.GEOffline={isActive:active};
async function setForcedMode(on){
 if(busy)throw Error('Stop the current download first.');
 const worker=navigator.serviceWorker?.controller;
 const expected=new URL('./sw.js',location.href).href;
 if(!worker||worker.scriptURL!==expected)throw Error('Radio offline worker is not active. Update Radio online first.');
 const result=await new Promise((resolve,reject)=>{const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();reject(Error('Offline switch not supported by this installed release. Update online first.'));},8000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};worker.postMessage({type:'GE_RADIO_FORCE_OFFLINE',on},[channel.port2]);});
 if(!result?.ok||result.on!==on)throw Error(result?.error||'Offline switch was not verified.');
 try{localStorage.setItem('GE_RADIO_FORCE_OFFLINE_V1',on?'1':'0');sessionStorage.setItem('GE_MUSIC_OPEN_AFTER_ACCESS_V1','1')}catch(_){}
 const target=new URL('./',location.href);if(on){target.searchParams.set('ge_offline','1');target.searchParams.set('ge_player','full');}
 location.replace(target.href);
}
window.GEOfflineDownloads={inspect,save,repair,stop,catalog,plan,playerMode,setPlayerMode,setForcedMode,active,installed,canDownload,listSaved,openSavedSong,inspectStorage,inspectDeviceStorage,removeSaved,reloadSaved,
 isBusy:()=>busy,resume,syncStatus,status:()=>({...lastStatus}),pending,
 promptCode:()=>bridge().promptCode?.()};
})();