/* Private local-file cache. Resolution, artwork, and effect changes do not
   invalidate the source spectrum; only changed audio bytes or FFT version do. */
(()=>{
 'use strict';
 const VERSION='ge-eq-v2-48000-60',RATE=48000,BINS=1024;
 const script=new URL('./video-eq-worker.js?v=20261226-fixed60',document.currentScript.src);
 const pending=new WeakMap(),abortError=()=>new DOMException('Analysis cancelled.','AbortError');
 let database;
 function db(){
   if(!window.indexedDB)return Promise.resolve(null);
   return database??=new Promise(resolve=>{
     const request=indexedDB.open('GEVideoSpectrum',1);
     request.onupgradeneeded=()=>request.result.createObjectStore('tracks',{keyPath:'key'}).createIndex('at','at');
     request.onsuccess=()=>resolve(request.result);request.onerror=request.onblocked=()=>resolve(null);
   });
 }
 async function read(key){
   try{const d=await db();if(!d)return null;return await new Promise(resolve=>{
     const r=d.transaction('tracks').objectStore('tracks').get(key);r.onsuccess=()=>resolve(r.result?.value||null);r.onerror=()=>resolve(null);
   });}catch(_){return null;}
 }
 async function save(key,value){
   try{const d=await db();if(!d)return;await new Promise(resolve=>{
     const tx=d.transaction('tracks','readwrite'),store=tx.objectStore('tracks');
     store.put({key,value,at:Date.now()});let total=0;
     const scan=store.index('at').openCursor(null,'prev');scan.onsuccess=()=>{
       const cursor=scan.result;if(!cursor)return;total+=cursor.value.value.data.byteLength;if(total>128*1024*1024)cursor.delete();cursor.continue();
     };tx.oncomplete=tx.onerror=tx.onabort=()=>resolve();
   });}catch(_){}
 }
 function view(value,seconds){
   if(!Number.isFinite(seconds)||seconds<0||seconds>=value.duration)return null;
   const i=Math.min(value.data.length/BINS-1,Math.floor(seconds*value.rate+1e-7))*BINS;
   return value.data.subarray(i,i+BINS);
 }
 async function decode(file,bytes){
   const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
   if(!Offline)throw Error('Offline audio analysis is not available in this browser.');
   return new Offline(1,1,RATE).decodeAudioData(bytes||await file.arrayBuffer());
 }
 async function build(file,signal,progress){
   const check=()=>{if(signal?.aborted)throw abortError();};
   progress(0);const bytes=await file.arrayBuffer();check();
   const digest=await crypto.subtle.digest('SHA-256',bytes);check();
   const key=VERSION+':'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
   const cached=await read(key);check();
   if(cached?.data instanceof Uint8Array&&cached.rate===60&&cached.sampleRate===RATE&&cached.data.length===Math.ceil(cached.duration*60)*BINS){progress(1);return cached;}
   const decoded=await decode(file,bytes);check();
   const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i).slice());
   const value=await new Promise((resolve,reject)=>{
     const worker=new Worker(script),finish=(fn,value)=>{worker.terminate();signal?.removeEventListener('abort',cancel);fn(value);};
     const cancel=()=>finish(reject,abortError());
     signal?.addEventListener('abort',cancel,{once:true});
     worker.onmessage=({data})=>{if(data.error)finish(reject,Error(data.error));else if(data.result)finish(resolve,data.result);else if(Number.isFinite(data.progress))progress(data.progress);};
     worker.onerror=e=>finish(reject,Error(e.message||'Offline EQ worker failed.'));
     if(signal?.aborted)return cancel();worker.postMessage({channels,sampleRate:decoded.sampleRate},channels.map(c=>c.buffer));
   });check();await save(key,value);return value;
 }
 function prepare(file,{signal,progress=()=>{}}={}){
   let task=pending.get(file);
   if(task?.controller.signal.aborted)task=null;
   if(!task){
     const controller=new AbortController();
     task={controller,listeners:new Set(),progress:0};
     const own=task;
     task.promise=build(file,controller.signal,p=>{own.progress=p;for(const fn of own.listeners)fn(p);});
     pending.set(file,task);
     task.promise.catch(()=>{if(pending.get(file)===own)pending.delete(file);});
   }
   if(signal?.aborted)return Promise.reject(abortError());
   const own=task;
   return new Promise((resolve,reject)=>{
     const done=()=>{own.listeners.delete(progress);signal?.removeEventListener('abort',cancel);};
     const cancel=()=>{done();if(!own.listeners.size&&own.progress<1)own.controller.abort();reject(abortError());};
     own.listeners.add(progress);progress(own.progress);signal?.addEventListener('abort',cancel,{once:true});
     own.promise.then(value=>{done();resolve(value);},e=>{done();reject(e);});
   });
 }
 window.GEVideoAnalysis={prepare,view,decode,RATE};
})();
