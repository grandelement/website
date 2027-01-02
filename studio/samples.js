/* Private Studio sample catalog. Authorized local files and direct media links
   share the existing Studio master. Facebook video imports use the authenticated Publisher and shared browser FFmpeg engine. */
(()=>{
'use strict';
const A=window.GEStudioAudio, byId=id=>document.getElementById(id);
const DB='GEStudioSamplesV1', STORE='samples', PAGE=60;
let dbPromise, records=[], selected=null, loaded=null, pending=[], page=0, opened=false, busy=false, objectURL='', generation=0;
let sampleOn=true,sampleCue=false,sampleProgram=null;
let media,source,normalizer,gain,analyser,localMonitor,loadingId=null,loadingPromise=null,playPending=false,level=100,renderPending=false,cancelRequested=false,linkAbort=null;
const marked=new Set(),MIX_KEY='GEStudioSampleMixV1';
let mix={level:100,lastId:null,quick:true,shuffle:false};
try{const saved=JSON.parse(localStorage.getItem(MIX_KEY)||'{}');mix.level=Math.max(0,Math.min(150,Number(saved.level??100)||0));mix.lastId=typeof saved.lastId==='string'?saved.lastId:null;mix.quick=saved.quick!==false;mix.shuffle=!!saved.shuffle;}catch(_){}
level=mix.level;
function persistMix(){try{localStorage.setItem(MIX_KEY,JSON.stringify(mix))}catch(_){}}
function startJob(items){busy=true;cancelRequested=false;pending=items.map(name=>({name,progress:0,status:'Queued',state:'queued'}));render()}
function updateJob(job,p,status,state='running'){Object.assign(job,{progress:p,status,state});render()}
function endJob(){if(cancelRequested)for(const job of pending)if(job.state==='queued')Object.assign(job,{status:'Cancelled',state:'cancelled'});busy=false;render()}

function openDB(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open(DB,2);
   r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:'id'});const meta=d.createObjectStore('settings');const store=r.transaction.objectStore(STORE);store.createIndex('sampleNumber','sampleNumber',{unique:true});let n=0;const cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){const row=c.value;row.sampleNumber=++n;c.update(row);c.continue()}else meta.put(n,'lastSampleNumber')}};
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Close other Studio tabs to open samples'));
 }).catch(e=>{dbPromise=null;throw e});return dbPromise;
}
async function tx(mode,action){
 const d=await openDB();return new Promise((resolve,reject)=>{const t=d.transaction(STORE,mode);let result;try{const r=action(t.objectStore(STORE));if(r)r.onsuccess=()=>result=r.result}catch(e){t.abort();reject(e)}t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(t.error||Error('Sample storage failed'))});
}
const save=r=>saveBatch([r]),remove=id=>tx('readwrite',s=>s.delete(id));
async function saveBatch(batch,fromDrive=false){
 const rows=Array.from(batch),d=await openDB();if(!fromDrive)for(const row of rows)row.driveDirty=true;return new Promise((resolve,reject)=>{
   const t=d.transaction([STORE,'settings'],'readwrite'),store=t.objectStore(STORE),meta=t.objectStore('settings');
   t.oncomplete=()=>{resolve();if(!fromDrive)scheduleDrive()};t.onerror=t.onabort=()=>reject(t.error||Error('Sample batch storage failed'));
   const counter=meta.get('lastSampleNumber');counter.onsuccess=()=>{let n=Number(counter.result)||0,i=0;const next=()=>{if(i===rows.length){meta.put(n,'lastSampleNumber');return}const row=rows[i++],q=store.get(row.id);q.onsuccess=()=>{if(q.result?.sampleNumber){row.sampleNumber=q.result.sampleNumber;store.put(row);next();return}const requested=Number(row.restoreSampleNumber);delete row.restoreSampleNumber;if(Number.isSafeInteger(requested)&&requested>0){const check=store.index('sampleNumber').getKey(requested);check.onsuccess=()=>{row.sampleNumber=check.result===undefined?requested:++n;n=Math.max(n,row.sampleNumber);store.put(row);next()}}else{row.sampleNumber=++n;store.put(row);next()}}};next()};
 });
}

const str=(s,max=1000)=>String(s??'').trim().slice(0,max);
const http=s=>{try{const u=new URL(s);return /^https?:$/.test(u.protocol)?u.href:''}catch{return ''}};
 const directMedia=u=>{try{return /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|mp4|m4v|mov)$/i.test(new URL(u).pathname)}catch{return false}};
 const playable=r=>!!(r?.hasMedia||(r?.sourceURL&&directMedia(r.sourceURL)));
const facebookLink=u=>{try{return ['facebook.com','www.facebook.com','m.facebook.com','fb.watch'].includes(new URL(u).hostname)}catch{return false}};
const uniqueID=()=>crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);
const now=()=>new Date().toISOString();
const compact=r=>{const {blob,...data}=r;return {...data,hasMedia:!!blob}};
const message=t=>{if(byId('quickSampleName'))byId('quickSampleName').title=t;for(const id of ['sampleStatus','mixSampleStatus'])if(byId(id))byId(id).textContent=t};
function normalize(x={}){
 const first=(Array.isArray(x.message_sources)?x.message_sources[0]:null)||{};
 return {
   id:uniqueID(),title:str(x.original_title||x.title||x.name||(x.media_file||x.attachment_path||'').split(/[\\/]/).at(-1)||'',220)||'Untitled sample',
   sourceURL:http(x.source_url||x.sourceURL),archiveKey:str(x.archiveKey||x.id||x.attachment_path,500),creator:str(x.creator_display_name||x.creator_name||x.creator||x.creator_handle,180),
   creatorProfile:http(x.creator_profile||x.creatorProfile),creatorEmail:str(x.creator_email||x.creatorEmail,180),credit:str(x.creator_credit||x.credit_line||x.credit,500),
   sender:str(x.messenger_sender||x.sender||first.shared_by,180),senderProfile:http(x.messenger_sender_profile||x.senderProfile),
   sharedAt:str(x.messenger_shared_at||x.sharedAt||first.shared_at,80),
   createdAt:str(x.post_date||x.createdAt,80),sourceFile:str(x.local_media_filename||x.media_file||x.sourceFile||x.attachment_path,500),sourcePath:str(x.attachment_path||x.sourcePath,1000),originalSourceFile:str(x.originalSourceFile,500),
   importedAt:now(),savedAt:str(x.savedAt||x.saved_at,80),subject:str(x.subject,220),description:str(x.description,3000),tags:str(x.tags,500),colors:str(x.colors,500),
   duration:(x.duration_seconds??x.duration)!=null&&Number.isFinite(Number(x.duration_seconds??x.duration))?Number(x.duration_seconds??x.duration):null,
   width:Number(x.width)||null,height:Number(x.height)||null,kind:str(x.kind,30)||'review',manualOrder:Number.isFinite(x.manualOrder)?x.manualOrder:null,
   trimStart:0,trimEnd:null,voice:!!x.voice,voiceState:'Not isolated',rights:'unreviewed',proof:'',notes:str(x.notes,3000),
   occurrences:[...(Array.isArray(x.occurrences)?x.occurrences:[]),...(Array.isArray(x.message_sources)?x.message_sources:[])].slice(0,1000),
   editorState:x.analysis?.collector_id?'RAW':str(x.editorState,20)||'LEGACY',analysis:null,hash:/^[a-f0-9]{64}$/.test(x.sha256||'')?x.sha256:null,blob:null,sourceRecordId:str(x.sourceRecordId,200),sourceHash:str(x.sourceHash,80)
 };
}
async function reload(){
 // Use key cursors rather than copying every media blob into memory for the list.
 const d=await openDB();records=await new Promise((resolve,reject)=>{
   const t=d.transaction(STORE,'readonly'),r=t.objectStore(STORE).openCursor(),out=[];
   r.onsuccess=()=>{const c=r.result;if(c){out.push(compact(c.value));c.continue()}else resolve(out)};r.onerror=()=>reject(r.error);
 });
 page=0;render();showSelection(selectedSample());
}
const get=id=>tx('readonly',s=>s.get(id));
function selectedSample(){return records.find(r=>r.id===(loadingId||mix.lastId)&&playable(r))||loaded||null}
function showSelection(r){
 if(r){mix.lastId=r.id;persistMix();}
 else {mix.lastId=null;persistMix();}
 for(const id of ['sampleName','mixSampleName','quickSampleName'])if(byId(id)){byId(id).textContent=r?.title||'No sample';byId(id).title=r?.title||''}
 if(byId('quickSampleNumber')&&document.activeElement!==byId('quickSampleNumber'))byId('quickSampleNumber').value=r?.sampleNumber||'';syncSampleAir(r);
}
function syncSampleAir(){if(sampleProgram)A.routeChannel(sampleProgram,localMonitor,sampleOn,sampleCue)}

async function armSample(r){await loadSample(r.id);message('Saved locally · '+r.title);}

async function deleteSamples(ids){
 if(busy)throw Error('Wait for current job');
 ids=[...new Set(ids)];if(!ids.length||!confirm('Delete '+ids.length+' local sample(s)? Shared Drive copies are retained and can return on the next sync.'))return;
 if(ids.includes(loaded?.id)||ids.includes(mix.lastId)||ids.includes(loadingId)){stop();generation++;loaded=null;mix.lastId=null;persistMix();if(media){media.removeAttribute('src');media.load()}if(objectURL)URL.revokeObjectURL(objectURL);objectURL='';showSelection(null)}
 await tx('readwrite',store=>{for(const id of ids)store.delete(id)});for(const id of ids)marked.delete(id);
 if(ids.includes(selected)){selected=null;byId('sampleDetails').hidden=true}
 await reload();message('Deleted '+ids.length+' local sample(s) · shared copies retained');
}
function matches(){
 const q=(byId('sampleQuery')?.value||'').toLowerCase().trim();
 const type=byId('sampleTypeFilter')?.value||'';
 return records.filter(r=>(!type||(type==='voice'?r.voice:type==='pattern'?r.analysis?.pattern?.startsWith('Symmetry'):type==='link'?!playable(r):type==='media'?r.hasMedia:type==='video'?r.kind==='video'||!!r.width:type==='audio'?r.kind==='audio'||(r.hasMedia&&!r.width&&/\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(r.sourceFile||'')):r.kind===type))&&(!q||[r.sampleNumber,r.title,r.subject,r.sender,r.creator,r.credit,r.tags,r.colors,r.sourceURL,r.description,r.createdAt,r.sharedAt,r.savedAt,r.notes,r.analysis?.pattern,r.sourcePath,(Array.isArray(r.analysis?.speech_segments)?r.analysis.speech_segments.map(x=>x?.text).join(' '):''),r.occurrences?.map(x=>[x.shared_by,x.sender,x.conversation,x.shared_at].join(' ')).join(' ')].join(' ').toLowerCase().includes(q))).sort((a,b)=>String(b.importedAt||'').localeCompare(String(a.importedAt||'')));
}
function btn(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b}
function render(){
 if(!opened||renderPending)return;renderPending=true;requestAnimationFrame(()=>{
 renderPending=false;const host=byId('samplesList'),rows=matches();page=Math.max(0,Math.min(page,Math.max(0,Math.ceil(rows.length/PAGE)-1)));host.replaceChildren();
  const active=pending.filter(x=>x.state==='running'||x.state==='queued'),failures=pending.filter(x=>x.state==='failed');
 const completed=pending.length-active.length-failures.length-pending.filter(x=>x.state==='cancelled').length;
 const queue=byId('sampleQueueSummary');queue.hidden=!pending.length;
 queue.textContent=pending.length?completed+' completed · '+failures.length+' failed · '+active.length+' remaining'+(cancelRequested?' · Cancel requested':''):'';
 byId('sampleAddURL').disabled=busy;byId('sampleCancel').disabled=!busy||!active.length;byId('sampleClearQueue').disabled=busy||!pending.length;byId('sampleUnselect').disabled=busy;
 byId('samplePrepareSelected').disabled=busy||!records.some(r=>marked.has(r.id)&&r.hasMedia);
 byId('sampleSelectedCount').textContent=marked.size+' selected';byId('sampleDeleteSelected').disabled=busy||!marked.size;
 for(const item of [...active,...failures].slice(0,PAGE)){
  const row=document.createElement('div');row.className='sampleRow';const p=document.createElement('progress');p.max=1;p.value=item.progress;const text=document.createElement('span');text.textContent=item.name+' · '+item.status;row.append(p,text);host.append(row);
 }
 for(const r of rows.slice(page*PAGE,(page+1)*PAGE)){
   const row=document.createElement('div');row.className='sampleRow';
   const info=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent='#'+r.sampleNumber+' · '+r.title+(r.editorState&&r.editorState!=='LEGACY'?' · '+r.editorState:'');
   meta.textContent=[r.creator,r.hasMedia?(r.driveRev&&!r.driveDirty?'Synced to Drive':r.driveDirty?'Local · awaiting Drive sync':'Saved locally'):'Reference · attach media',r.colors].filter(Boolean).join(' · ');
   const subject=document.createElement("small");subject.className="sampleSubject";subject.textContent=r.subject?"SUBJECT: "+r.subject:"";const description=document.createElement("small");description.className="sampleDescription";description.textContent=r.description?"DESCRIPTION: "+r.description:"";const detail=document.createElement("small");detail.textContent=[r.tags,r.sourceFile].filter(Boolean).join(" · ");info.append(subject,description,title,meta,detail);const load=btn('LOAD',()=>void loadSample(r.id).catch(e=>message(e.message)));load.disabled=!playable(r);
   const check=document.createElement('input');check.type='checkbox';check.checked=marked.has(r.id);check.disabled=busy;check.setAttribute('aria-label','Select '+r.title);check.onchange=()=>{check.checked?marked.add(r.id):marked.delete(r.id);render()};
   const edit=btn('EDIT',()=>void editSample(r.id).catch(e=>message(e.message)));edit.disabled=busy;row.classList.add('sampleRecord');const del=btn('DELETE',()=>void deleteSamples([r.id]).catch(e=>message(e.message)));del.disabled=busy;const actions=document.createElement('div');actions.className='sampleRowActions';const fx=btn("FX",()=>void loadSample(r.id).then(()=>{A.openFX("sample");}).catch(e=>message(e.message)));fx.disabled=!playable(r);const analyze=btn('ANALYZE',()=>void analyzeSample(r.id).catch(e=>message(e.message)));analyze.disabled=busy||!playable(r);actions.append(load,fx,edit,analyze,del);row.append(check,info,actions);
   host.append(row);
 }
 byId('sampleCount').textContent=rows.length+' / '+records.length+' samples · Page '+(page+1)+' / '+Math.max(1,Math.ceil(rows.length/PAGE));
 byId('samplePagePrev').disabled=page===0;byId('samplePageNext').disabled=(page+1)*PAGE>=rows.length;
 });
}
function waitMedia(el,success,errorEvent='error',ms=10000){
 return new Promise((resolve,reject)=>{const cleanup=()=>{clearTimeout(timer);el.removeEventListener(success,done);el.removeEventListener(errorEvent,fail)};
 const done=()=>{cleanup();resolve()},fail=()=>{cleanup();reject(Error('Media cannot be decoded on this browser'))};let timer=setTimeout(()=>{cleanup();reject(Error('Media analysis timed out'))},ms);el.addEventListener(success,done,{once:true});el.addEventListener(errorEvent,fail,{once:true})});
}
const rgbNames=['black','white','gray','red','orange','yellow','green','cyan','blue','purple','pink'];
function colorClass(r,g,b){
 const h=Math.max(r,g,b),l=Math.min(r,g,b),d=h-l;if(h<28)return 0;if(d<24)return h>215?1:2;
 let hue=(h===r?(g-b)/d:h===g?2+(b-r)/d:4+(r-g)/d)*60;hue=(hue+360)%360;
 return hue<15||hue>=345?3:hue<45?4:hue<75?5:hue<155?6:hue<195?7:hue<255?8:hue<295?9:10;
}
async function analyzeFile(file,progress){
 const video=document.createElement('video');video.muted=true;video.preload='metadata';video.playsInline=true;
 const url=URL.createObjectURL(file);let info={duration:null,width:null,height:null,colors:'',analysis:{source:'local media metadata',frames:[],pattern:'not assessed'}};
 try{
   const ready=waitMedia(video,'loadedmetadata');video.src=url;await ready;
   info.duration=Number.isFinite(video.duration)?video.duration:null;info.width=video.videoWidth||null;info.height=video.videoHeight||null;progress(.4,'Metadata');
   if(info.width&&info.height&&info.duration>0){
     const c=document.createElement('canvas');c.width=c.height=48;const ctx=c.getContext('2d',{willReadFrequently:true});const totals=Array(11).fill(0);let mirrored=0,frames=0;
     for(const ratio of [.15,.38,.62,.85]){
       const t=Math.min(info.duration-.02,Math.max(0,info.duration*ratio));
       const seek=waitMedia(video,'seeked','error',8000);video.currentTime=t;await seek;
       ctx.drawImage(video,0,0,48,48);const pixels=ctx.getImageData(0,0,48,48).data,colors=Array(11).fill(0);let difference=0,spread=0;
       for(let y=0;y<48;y++)for(let x=0;x<48;x++){
         const i=(y*48+x)*4,j=(y*48+47-x)*4,k=((47-y)*48+x)*4;const cc=colorClass(pixels[i],pixels[i+1],pixels[i+2]);colors[cc]++;totals[cc]++;
         for(let ch=0;ch<3;ch++){difference+=Math.abs(pixels[i+ch]-pixels[j+ch])+Math.abs(pixels[i+ch]-pixels[k+ch]);spread+=Math.abs(pixels[i+ch]-pixels[((y*48+((x+13)%48))*4)+ch]);}
       }
       const dominant=colors.map((n,i)=>[n,rgbNames[i]]).sort((a,b)=>b[0]-a[0]).slice(0,3).map(a=>a[1]);
       const symmetry=spread>10000?Math.max(0,1-difference/(2*spread)):0;if(symmetry>.6)mirrored++;frames++;
       info.analysis.frames.push({time:t,colors:dominant,symmetry:Number(symmetry.toFixed(2))});progress(.4+.4*frames/4,'Color frame '+frames+'/4');
     }
     info.colors=totals.map((n,i)=>[n,rgbNames[i]]).sort((a,b)=>b[0]-a[0]).slice(0,3).filter(x=>x[0]>0).map(x=>x[1]).join(', ');
     info.analysis.pattern=mirrored>=3?'Symmetry / kaleidoscope candidate (review)':'No strong mirrored pattern detected in sampled frames';
   }
 }catch(e){info.analysis.warning=e.message}
 finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url)}
 return info;
}
async function fileHash(file){
 if(file.size>128*1024*1024||!crypto.subtle)return null;
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function importFiles(files,attachId=null){
 if(busy)throw Error('Wait for current import');
 const draft=snapshotMetadata();startJob(files.map(f=>f.name));let saved=0,failed=0,duplicates=0,importedSample=null;
 try{
 for(let i=0;i<files.length&&!cancelRequested;i++){
   const file=files[i],job=pending[i],progress=(p,t,state='running')=>updateJob(job,p,t,state);
   try{
     progress(.04,'Reading');const hash=await fileHash(file);const duplicate=hash&&records.find(r=>r.hasMedia&&r.hash===hash);
     const rel=(file.webkitRelativePath||'').replace(/\\/g,'/');
     const missing=records.filter(r=>!r.hasMedia);
     const exact=missing.filter(r=>r.sourcePath&&rel&&(rel===r.sourcePath||rel.endsWith('/'+r.sourcePath)));
     const byHash=hash?missing.filter(r=>r.hash===hash):[];
     const byName=missing.filter(r=>r.sourceFile&&r.sourceFile.split(/[\\/]/).at(-1)===file.name);
     const candidates=exact.length?exact:byHash.length?byHash:byName;
     const target=attachId?await get(attachId):candidates.length===1?await get(candidates[0].id):null;
     if(duplicate&&!attachId&&!target){duplicates++;importedSample=duplicate;progress(1,'Duplicate · retained existing sample','done');continue}
     if(candidates.length>1&&!attachId){failed++;progress(0,'Ambiguous source · attach using EDIT','failed');continue}
     const item=target||normalize({title:file.name.replace(/\.[^.]+$/,''),sourceFile:file.name,sourcePath:rel});
     // Permission is not transferable to replacement media or an unverifiable backup.
     if(target&&(target.blob||target.hash||target.restoredWithoutMedia)&&(!hash||target.hash!==hash)){
       item.rights='unreviewed';item.proof='';if(item.analysis){delete item.analysis.normalization;delete item.analysis.speech_segments;delete item.analysis.transcript;delete item.analysis.translation;}if(loaded?.id===item.id){stop();loaded.rights='unreviewed';loaded.proof=''}
     }
     delete item.restoredWithoutMedia;item.sourceFile=file.name;if(rel&&!item.sourcePath)item.sourcePath=rel;item.blob=file;item.hash=hash;
     const info=await analyzeFile(file,progress);info.kind=info.width&&info.height?'video':file.type.startsWith('audio/')||/\.(wav|mp3|flac|m4a|aac|ogg)$/i.test(file.name)?'audio':'review';const oldAnalysis=item.analysis,oldDuration=item.duration;Object.assign(item,info);if(item.duration==null)item.duration=oldDuration;item.analysis={...(oldAnalysis||{}),...info.analysis};if(!item.tags&&info.analysis?.pattern?.startsWith('Symmetry'))item.tags='kaleidoscope candidate';
     if(!target)applyMetadata(item,draft);progress(.92,'Saving locally');await save(item);const ix=records.findIndex(r=>r.id===item.id);if(ix>=0)records[ix]=compact(item);else records.push(compact(item));
     saved++;importedSample=compact(item);progress(1,hash?'Saved':'Saved · no hash for large file','done');
   }catch(e){failed++;progress(0,'Failed · '+e.message,'failed')}
 }
 if(files.length===1&&importedSample&&playable(importedSample)&&!A.onAir())await armSample(importedSample);else message(saved+' new/updated · '+duplicates+' duplicates · '+failed+' failed'+(cancelRequested?' · Cancelled after current file':'')+'. Keep original files and a metadata backup.');
 }finally{endJob()}
}
async function importJSON(files){
 if(busy)throw Error('Wait for current import');
 startJob(files.map(f=>f.name));let count=0,fail=0;
 try{
 for(let fi=0;fi<files.length&&!cancelRequested;fi++){
   const file=files[fi],job=pending[fi];let added=0;
   try{
     updateJob(job,0.01,'Reading catalog');
     if(file.size>100*1024*1024)throw Error('JSON exceeds 100 MB; split export');
     const data=JSON.parse(await file.text()),restore=data.schema==='ge-private-samples-v1'&&confirm('Restore your private Studio metadata backup, including recorded permission evidence? Only choose your own trusted backup.');const items=Array.isArray(data)?data:Array.isArray(data.clips)?data.clips:Array.isArray(data.samples)?data.samples:[data];
     // Build indexes once per source. A batch commits atomically before its
     // records become visible; duplicate identifiers inside a batch merge too.
     const byID=new Map(records.map((r,i)=>[r.id,i])),byURL=new Map(),byArchive=new Map(),staged=new Map();
     const remember=r=>{if(!r.sourceRecordId){if(r.sourceURL&&!byURL.has(r.sourceURL))byURL.set(r.sourceURL,r.id);if(r.archiveKey&&!byArchive.has(r.archiveKey))byArchive.set(r.archiveKey,r.id)}};
     records.forEach(remember);
     const flush=async()=>{if(!staged.size)return;await saveBatch(staged.values());for(const row of staged.values()){const i=byID.get(row.id);if(i==null){byID.set(row.id,records.length);records.push(compact(row))}else records[i]=compact(row)}staged.clear()};
     for(let i=0;i<items.length&&!cancelRequested;i++){
       const x=items[i];if(!x||typeof x!=='object')continue;
       const fresh=normalize(x),existingId=restore&&typeof x.id==='string'&&(byID.has(x.id)||staged.has(x.id))?x.id:!restore&&((fresh.sourceURL&&byURL.get(fresh.sourceURL))||(fresh.archiveKey&&byArchive.get(fresh.archiveKey)));
       const record=existingId?(staged.get(existingId)||await get(existingId)):fresh;
       if(restore&&!existingId){fresh.id=str(x.id,200)||fresh.id;fresh.hash=/^[a-f0-9]{64}$/.test(x.hash||'')?x.hash:null;fresh.restoredWithoutMedia=true;fresh.restoreSampleNumber=x.sampleNumber;fresh.importedAt=str(x.importedAt,80)||fresh.importedAt;fresh.voice=!!x.voice;fresh.voiceState=str(x.voiceState,140)||fresh.voiceState;fresh.trimStart=Math.max(0,Number(x.trimStart)||0);fresh.trimEnd=Number.isFinite(x.trimEnd)?x.trimEnd:null;if(['radio','video','both','owned','requested'].includes(x.rights)&&str(x.proof,4000)&&(fresh.credit||fresh.creator)){fresh.rights=x.rights;fresh.proof=str(x.proof,4000)}}
       if(existingId){if(!record.blob&&fresh.hash){if(record.hash!==fresh.hash){record.rights='unreviewed';record.proof='';}record.hash=fresh.hash;if(fresh.sourceFile)record.sourceFile=fresh.sourceFile;}for(const k of ['creator','credit','sender','senderProfile','creatorEmail','creatorProfile','sharedAt','createdAt','savedAt','subject','description','sourceFile','sourcePath','tags','colors'])if(!record[k]&&fresh[k])record[k]=fresh[k];const events=new Map([...record.occurrences,...fresh.occurrences].map(e=>[JSON.stringify(e),e]));record.occurrences=[...events.values()].slice(0,1000)}
       // Explicit local offline analysis is accepted; never infer rights.
       if(x.analysis&&typeof x.analysis==='object'&&!record.blob){record.analysis=x.analysis;record.voiceState=str(x.voiceState,140)||record.voiceState;record.trimStart=Math.max(0,Number(x.trimStart)||0);record.trimEnd=Number.isFinite(x.trimEnd)?x.trimEnd:null}
       staged.set(record.id,record);remember(record);added++;
       if(staged.size>=64||i%64===63){await flush();count+=added;added=0;updateJob(job,(i+1)/items.length,'Catalog '+(i+1)+' / '+items.length);await new Promise(r=>setTimeout(r,0))}
     }
     await flush();count+=added;
     updateJob(job,cancelRequested?job.progress:1,cancelRequested?'Cancelled · committed batches retained':'Catalog saved',cancelRequested?'cancelled':'done');
   }catch(e){fail++;updateJob(job,job.progress,'Failed · '+e.message,'failed');message(file.name+' · '+e.message)}
 }
 message('Imported '+count+' metadata records · '+fail+' file errors'+(cancelRequested?' · Cancelled':'')+'. ');
 }finally{endJob()}
}
function ensureMedia(){if(media)return;media=document.createElement('audio');media.preload='auto';media.playsInline=true;media.crossOrigin='anonymous';
 media.addEventListener('ended',()=>{try{media.currentTime=loaded?.trimStart||0}catch(_){}syncTransport()});media.addEventListener('pause',syncTransport);media.addEventListener('play',syncTransport);
 media.addEventListener('timeupdate',()=>{if(loaded&&Number.isFinite(loaded.trimEnd)&&media.currentTime>=loaded.trimEnd){media.pause();media.currentTime=loaded.trimStart||0;}if(byId('samplePosition'))byId('samplePosition').textContent=media.currentTime.toFixed(1)+' s'});
}
async function ensureGraph(){
 ensureMedia();const ready=A.ensure();if(source){await ready;return}const ctx=A.context();if(!ctx||!A.bus())throw Error('Studio audio graph is not ready');
 source=ctx.createMediaElementSource(media);const g=A.createChannelFX('sample');gain=g.gain;analyser=g.analyser;sampleProgram=g.program;localMonitor=g.monitor;normalizer=ctx.createGain();source.connect(normalizer).connect(g.input);applyNormalization();A.channelSettings('sample').level=level;A.applyFX('sample');syncSampleAir();
 const bins=new Uint8Array(analyser.fftSize);
 const tick=()=>{analyser.getByteTimeDomainData(bins);let sum=0;for(const v of bins)sum+=((v-128)/128)**2;const db=Math.max(-60,20*Math.log10(Math.sqrt(sum/bins.length)||1e-6));const w=Math.max(0,Math.min(100,(db+60)/60*100))+'%';for(const id of ['sampleMeter','mixSampleMeter'])if(byId(id))byId(id).style.width=w;requestAnimationFrame(tick)};requestAnimationFrame(tick);await ready;
}
function syncFX(){const c=A.channelSettings('sample'),on=c.enabled!==false,b=byId('mixSampleFx');b.textContent=on?'FX ON':'FX OFF';b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on);if(byId('sampleVoiceEQ'))byId('sampleVoiceEQ').checked=c.filterOn&&c.frequency>0;if(byId('sampleComp'))byId('sampleComp').value=1+c.compStrength*.11}
function syncTransport(){
 const play=media&&!media.paused;for(const id of ['samplePlay','mixSamplePlay','quickSamplePlay'])if(byId(id))byId(id).textContent=play?'PAUSE':'PLAY';
}
function setLevel(v){level=Math.min(150,Math.max(0,Number(v)||0));mix.level=level;A.channelSettings("sample").level=level;persistMix();A.applyFX("sample");if(gain)gain.gain.setTargetAtTime(level/100,A.context().currentTime,.015);for(const id of ['sampleLevel','mixSampleLevel'])if(byId(id))byId(id).value=level;if(byId('mixSampleRead'))byId('mixSampleRead').textContent=level+'%'}
function loadSample(id,automatic=false){
 if(!automatic)manualRevision++;
 if(autoPlaying&&loaded?.id!==id)stop();
 if(loaded?.id===id&&!loadingPromise)return Promise.resolve(loaded);
 if(loadingId===id&&loadingPromise)return loadingPromise;
 loadingId=id;
 const task=loadSampleMedia(id);loadingPromise=task;
 task.finally(()=>{if(loadingPromise===task){loadingId=null;loadingPromise=null}}).catch(()=>{});
 return task;
}
async function loadSampleMedia(id){
 const token=++generation,r=await get(id);if(!r)throw Error('Sample not found');if(!r.blob&&!directMedia(r.sourceURL))throw Error('This is a webpage link, not a direct audio file. Attach media or use a direct MP3/M4A/WAV URL.');
 
 ensureMedia();if(token!==generation)return;
 media.pause();if(objectURL)URL.revokeObjectURL(objectURL);objectURL=r.blob?URL.createObjectURL(r.blob):'';loaded=null;
 // Cross-origin media must permit CORS for Web Audio; never pretend silent audio is playing.
 const ready=waitMedia(media,'loadedmetadata');media.src=objectURL||r.sourceURL;
 try{await ready}catch(e){if(token!==generation)return;media.removeAttribute('src');media.load();throw Error('Media could not load. Use a direct file URL allowing cross-origin audio or attach a local file. '+(e.message||''))}
 if(token!==generation)return;loaded=r;applyNormalization();
 if(Number.isFinite(media.duration))media.currentTime=Math.min(r.trimStart||0,Math.max(0,media.duration-.02));
 if(!r.blob&&Number.isFinite(media.duration)&&r.duration!==media.duration){r.duration=media.duration;await save(r);await reload();}
 showSelection(r);syncTransport();message('Loaded · '+r.title);return r;
}
async function play(automatic=false){
 if(!automatic){manualRevision++;autoPlaying=null;if(!media||media.paused)applyNormalization();}
 if(playPending)return;
 const chosen=selectedSample();if(!chosen)throw Error('Choose a sample first');
 if(media&&!media.paused){media.pause();return}
 playPending=true;
 try{
   const graphReady=ensureGraph();graphReady.catch(()=>{});
   if(!loaded||loaded.id!==chosen.id)await loadSample(chosen.id);
   if(!loaded||loaded.id!==chosen.id)return;
   if(A.onAir()&&loaded.analysis?.collector_id&&loaded.editorState!=='READY')throw Error('Approve this sample before on-air playback.');
   if(media.ended||media.currentTime>=media.duration-.02||(Number.isFinite(loaded.trimEnd)&&media.currentTime>=loaded.trimEnd))media.currentTime=loaded.trimStart||0;
   syncSampleAir();
   await graphReady;const playback=media.play();await playback;
   message(A.onAir()?'Playing · Studio / Radio':'Playing · '+loaded.title);
 }finally{playPending=false;syncTransport()}
}
function stop(){manualRevision++;autoPlaying=null;if(media){media.pause();try{media.currentTime=loaded?.trimStart||0}catch(_){} }syncTransport()}
async function adjacent(dir){if(autoPlaying)stop();const options=records.filter(playable).sort((a,b)=>a.sampleNumber-b.sampleNumber);if(!options.length)throw Error('No matching playable samples');let i=options.findIndex(r=>r.id===loaded?.id);if(mix.shuffle&&options.length>1){const choices=options.filter(r=>r.id!==loaded?.id);await loadSample(choices[Math.floor(Math.random()*choices.length)].id);return}i=i<0?(dir>0?0:options.length-1):(i+dir+options.length)%options.length;await loadSample(options[i].id)}
async function waveformEditor(r,host,editors,saveBtn){
 if(!r.blob)return;
 const shell=document.createElement('section'),toolbar=document.createElement('div'),canvas=document.createElement('canvas'),status=document.createElement('small');
 shell.className='sampleWaveEditor';toolbar.className='sampleToolbar';canvas.className='sampleWaveCanvas';canvas.tabIndex=0;canvas.setAttribute('aria-label','Waveform: drag to select trim range; wheel zoom; arrows pan');shell.append(toolbar,canvas,status);host.prepend(shell);
 let audio,peaks=[],duration=0,zoom=1,offset=0,anchor=null,pointers=new Map(),pinch=null;
 const bounds=()=>[Number(editors.trimStart.value)||0,editors.trimEnd.value===''?duration:Number(editors.trimEnd.value)];
 const time=x=>Math.max(0,Math.min(duration,offset+x/canvas.getBoundingClientRect().width*duration/zoom));
 function paint(){
  if(!duration||!canvas.isConnected)return;
  const w=Math.max(1,Math.floor(canvas.clientWidth*devicePixelRatio)),h=Math.max(1,Math.floor(canvas.clientHeight*devicePixelRatio));canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#0c1923';ctx.fillRect(0,0,w,h);
  const [a,b]=bounds(),span=duration/zoom;ctx.fillStyle='#22475a';ctx.fillRect((a-offset)/span*w,0,(b-a)/span*w,h);
  ctx.strokeStyle='#79e0d1';ctx.beginPath();
  for(let x=0;x<w;x++){const i=Math.min(peaks.length-1,Math.max(0,Math.floor((offset+x/w*span)/duration*peaks.length)));const v=peaks[i]||0;ctx.moveTo(x,h/2-v*h*.46);ctx.lineTo(x,h/2+v*h*.46)}ctx.stroke();
  status.textContent=a.toFixed(2)+' – '+b.toFixed(2)+' s · '+zoom.toFixed(1)+'×';
 }
 function magnify(factor,x){const at=time(x),next=Math.max(1,Math.min(64,zoom*factor));offset=Math.max(0,Math.min(duration-duration/next,at-x/canvas.clientWidth*duration/next));zoom=next;paint()}
 function select(a,b){if(Math.abs(a-b)<.03)return;editors.trimStart.value=Math.min(a,b).toFixed(3);editors.trimEnd.value=Math.max(a,b).toFixed(3);paint()}
 canvas.onwheel=e=>{if(!duration)return;e.preventDefault();magnify(e.deltaY<0?1.25:.8,e.offsetX)};
 canvas.onpointerdown=e=>{if(!duration)return;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e.offsetX);if(pointers.size===2){pinch=Math.abs([...pointers.values()][0]-[...pointers.values()][1]);anchor=null;}else anchor=time(e.offsetX)};
 canvas.onpointermove=e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,e.offsetX);if(pointers.size===2){const [a,b]=pointers.values(),d=Math.abs(a-b);if(pinch>0&&d>0)magnify(d/pinch,(a+b)/2);pinch=d;return}if(anchor!==null)select(anchor,time(e.offsetX))};
 canvas.onpointerup=e=>{if(anchor!==null&&pointers.size===1){const t=time(e.offsetX);if(Math.abs(anchor-t)<.03&&loaded?.id===r.id&&media)media.currentTime=t;else select(anchor,t)}pointers.delete(e.pointerId);anchor=null;pinch=null};
 canvas.onpointercancel=()=>{pointers.clear();anchor=null;pinch=null};
 canvas.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();offset=Math.max(0,Math.min(duration-duration/zoom,offset+(e.key==='ArrowRight'?1:-1)*duration/zoom/4));paint()}};
 for(const k of ['trimStart','trimEnd'])editors[k].addEventListener('input',paint);
 toolbar.append(btn('FIT',()=>{zoom=1;offset=0;paint()}),btn('−',()=>magnify(.8,canvas.clientWidth/2)),btn('+',()=>magnify(1.25,canvas.clientWidth/2)),btn('TRIM / SAVE',()=>saveBtn.click()),btn('AUDITION',async()=>{try{if(A.onAir())throw Error('Stop on-air mode before auditioning a draft');await saveBtn.onclick();await loadSample(r.id);await play()}catch(e){message(e.message)}}));
 status.textContent='Decoding local audio…';
 try{
  const context=new AudioContext();try{audio=await context.decodeAudioData(await r.blob.arrayBuffer())}finally{await context.close()}
  if(!canvas.isConnected)return;duration=audio.duration;const count=Math.min(12000,audio.length),step=Math.ceil(audio.length/count);peaks=new Float32Array(count);
  for(let c=0;c<audio.numberOfChannels;c++){const a=audio.getChannelData(c);for(let i=0;i<a.length;i++){const j=Math.floor(i/step);peaks[j]=Math.max(peaks[j],Math.abs(a[i]))}}
  audio=null;paint();
 }catch(e){status.textContent='Waveform unavailable: '+e.message}
}

async function editSample(id){
 if(busy)throw Error('Wait for current job');
 const r=await get(id);if(!r)throw Error('Sample not found');selected=id;
 const fields=byId('sampleDetails');fields.hidden=false;fields.replaceChildren();
 const editors={};
 const entry=(label,key,type='text',value=r[key])=>{
   const wrap=document.createElement('label');wrap.textContent=label;if(key==='subject'||key==='description')wrap.className=key==='subject'?'sampleSubject':'sampleDescription';const input=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;
   if(type==='checkbox')input.checked=!!value;else input.value=value??'';if(type==='number'){input.min=0;input.step=.1}
   wrap.append(input);fields.append(wrap);editors[key]=input;
 };
 for(const [label,key,type] of [['Subject','subject'],['Description / visible text','description','textarea'],['Title','title'],['Original creator / speaker','creator'],['Creator profile URL','creatorProfile'],['Creator-provided email','creatorEmail'],['Credit line','credit'],['Messenger sender','sender'],['Shared timestamp','sharedAt'],['Original creation / post date','createdAt'],['Saved timestamp (if known)','savedAt'],['Source URL','sourceURL'],['Tags / subjects','tags'],['Colors','colors'],['Notes','notes','textarea'],['Trim start (s)','trimStart','number'],['Trim stop (s, blank = end)','trimEnd','number'],['Spoken-word / vocal candidate','voice','checkbox']])entry(label,key,type);

 const analysis=document.createElement('div');analysis.textContent='Voice: '+r.voiceState+' · '+(r.analysis?.pattern||'Pattern not assessed')+' · '+(Array.isArray(r.analysis?.frames)?r.analysis.frames:[]).map(f=>Number(f.time).toFixed(1)+'s '+(Array.isArray(f.colors)?f.colors.join('/'):'')).join(' | ')+' · '+(r.occurrences?.length||0)+' source events';fields.append(analysis);
 if(r.analysis?.normalization){const el=document.createElement('small');el.textContent='Playback normalization: '+r.analysis.normalization.gainDb.toFixed(1)+' dB (non-destructive)';fields.append(el)}if(r.analysis?.translation){const el=document.createElement('textarea');el.readOnly=true;el.rows=5;el.value=r.analysis.translation;el.setAttribute('aria-label','English translation');fields.append(el)} const speech=r.analysis?.speech_segments;
 if(Array.isArray(speech)&&speech.length){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Speech timecodes · automated, review before use';details.append(summary);const transcript=document.createElement('textarea');transcript.readOnly=true;transcript.rows=8;transcript.value=speech.map(seg=>Number(seg.start).toFixed(2)+'–'+Number(seg.end).toFixed(2)+' s · '+str(seg.text,1000)).join('\n');details.append(transcript);fields.append(details)}

 const saveBtn=btn('SAVE METADATA',async()=>{
   try{
    if(busy)throw Error('Wait for current job');const next=await get(id);if(!next)throw Error('Sample was removed');
    for(const [key,input] of Object.entries(editors)){let v=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:Number(input.value)):str(input.value,3000);if(['creatorProfile','sourceURL'].includes(key))v=http(v);next[key]=v;}
    next.trimStart=next.trimStart||0;
    if(!Number.isFinite(next.trimStart)||next.trimStart<0||next.trimEnd!=null&&(!Number.isFinite(next.trimEnd)||next.trimEnd<=next.trimStart)||next.duration!=null&&(next.trimStart>=next.duration||next.trimEnd!=null&&next.trimEnd>next.duration+.01))throw Error('Invalid trim boundaries');

    if(next.analysis?.collector_id&&next.editorState!=='READY')next.editorState='DRAFT';await save(next);for(const [,key] of metadataFields)rememberMetadata(key,next[key]);if(loaded?.id===id){loaded=next;applyNormalization();}
    await reload();message('Metadata saved locally');return true;
   }catch(e){message(e.message);return false}
 });
 fields.append(saveBtn,btn('ANALYZE AUDIO',()=>void analyzeSample(id).then(()=>editSample(id)).catch(e=>message(e.message))),btn('PREPARE AUDIO',()=>void prepareAudio(id).catch(e=>message(e.message))),btn('USE VIDEO BACKGROUND',async()=>{try{const fresh=await get(id);if(!fresh?.blob)throw Error('Local media required');if(!/^(video|image)\//.test(fresh.blob.type))throw Error('Select a video/image media file');A.view('video');await loadVideoStudio();if(!window.GE_VIDEO_CREATOR)throw Error('Video Creator unavailable');window.GE_VIDEO_CREATOR.useBackground(fresh.blob,fresh.title)}catch(e){message(e.message)}}),btn('ATTACH MEDIA',()=>{byId('sampleAttach').click()}),btn('DELETE',()=>void deleteSamples([id]).catch(e=>message(e.message))));
 if(r.analysis?.collector_id){
  entry('Permission evidence (required for approval)','proof','textarea');
  fields.append(btn('APPROVE & NEXT',async()=>{try{
   if(!editors.proof.value.trim())throw Error('Enter permission evidence before approving.');
   if(!confirm('Confirm permission to use this recording for Studio and radio playback?'))return;
   if(!await saveBtn.onclick())return;
   const next=await get(id);next.editorState='READY';next.rights='radio';next.proof=editors.proof.value.trim();await save(next);await reload();
   const upcoming=records.filter(x=>x.hasMedia&&x.analysis?.collector_id&&x.editorState!=='READY').sort((a,b)=>a.sampleNumber-b.sampleNumber);
   const pick=upcoming.find(x=>x.sampleNumber>r.sampleNumber)||upcoming[0];if(pick)await editSample(pick.id);else message('Approved · no pending samples');
  }catch(e){message(e.message)}}));
 }
 void waveformEditor(r,fields,editors,saveBtn);
 fields.scrollIntoView({block:'nearest'});
}
// Save locally to the user's chosen folder. No HTTP upload and no shared storage.
async function backupFolder(){
 if(busy)throw Error('Wait for current import');
 if(!window.showDirectoryPicker)throw Error('Folder backup requires desktop Chrome or Edge. Use metadata backup and keep original media in other browsers.');
 const directory=await window.showDirectoryPicker({mode:'readwrite'});
 const batch=await directory.getDirectoryHandle('GE-Samples-'+now().replace(/[:.]/g,'-')+'-'+uniqueID().slice(0,8),{create:true});
 busy=true;const saved=[];let files=0;
 try{
   for(let i=0;i<records.length;i++){
     const r=await get(records[i].id);if(!r)continue;const row=compact(r);
     if(r.blob){
       const original=r.sourceFile||r.blob.name||'media';
       const extension=(original.match(/\.[a-z0-9]{1,8}$/i)||['.bin'])[0];
       const file='sample-'+String(i+1)+'-'+String(r.id).replace(/[^a-zA-Z0-9_-]/g,'_')+extension;
       const handle=await batch.getFileHandle(file,{create:true});const output=await handle.createWritable();
       try{await output.write(r.blob);await output.close()}catch(e){await output.abort().catch(()=>{});throw e}
       row.originalSourceFile=r.sourceFile;row.sourceFile=file;row.sourcePath=file;files++;
     }
     saved.push(row);if(i%5===0||i===records.length-1)message('Backing up '+(i+1)+' / '+records.length);
   }
   const handle=await batch.getFileHandle('GE-private-sample-metadata.json',{create:true});const output=await handle.createWritable();
   await output.write(JSON.stringify({schema:'ge-private-samples-v1',schema_version:1,samples:saved},null,2));await output.close();
   message('Folder backup complete · '+saved.length+' records · '+files+' media files. Keep this private.');
 }finally{busy=false}
}
async function prepareAudio(id,inBatch=false){
 if(busy&&!inBatch)throw Error('Wait for the current import or backup');
 const parent=await get(id);
 if(!parent?.blob)throw Error('Attach authorized local media first');
 if(parent.blob.size>128*1024*1024||parent.duration>600)throw Error('Use the local batch audio preparation tool for clips over 128 MB or ten minutes');
 const existing=parent.hash&&records.find(r=>r.hasMedia&&r.sourceRecordId===id&&r.sourceHash===parent.hash);
 if(existing){message('Prepared audio already exists · '+existing.title);return 'duplicate'}
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error('Local audio decoding unavailable');
 if(!inBatch)busy=true;
 try{
  message('Decoding locally · '+parent.title);
  let audio;
  try{audio=await new Offline(1,1,48000).decodeAudioData(await parent.blob.arrayBuffer())}catch(e){throw Error('This browser cannot decode this audio/container. Use the local FFmpeg preparation tool.')}
  if(!audio.length||audio.duration>600)throw Error('Use the local batch audio preparation tool for long clips');
  const rate=audio.sampleRate,channels=Math.min(2,audio.numberOfChannels),planes=Array.from({length:channels},(_,c)=>audio.getChannelData(c));
  const block=Math.round(rate*.02),threshold=10**(-48/20);let first=-1,last=-1;
  for(let i=0;i<audio.length;i+=block){
    const end=Math.min(audio.length,i+block);let square=0;
    for(const plane of planes)for(let j=i;j<end;j++)square+=plane[j]*plane[j];
    if(Math.sqrt(square/((end-i)*channels))>=threshold){if(first<0)first=i;last=end}
    if(i&&i%(block*500)===0)await new Promise(r=>setTimeout(r,0));
  }
  if(first<0)throw Error('No audible content found above the quiet threshold');
  const start=Math.max(0,first-Math.round(rate*.12)),end=Math.min(audio.length,last+Math.round(rate*.12)),frames=end-start;
  if(frames<rate*.15)throw Error('Audible content too short');
  const bytes=frames*channels*2,buffer=new ArrayBuffer(44+bytes),view=new DataView(buffer);
  const ascii=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i))};
  ascii(0,'RIFF');view.setUint32(4,36+bytes,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,rate,true);view.setUint32(28,rate*channels*2,true);view.setUint16(32,channels*2,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,bytes,true);
  for(let i=0;i<frames;i++){for(let c=0;c<channels;c++){const v=Math.max(-1,Math.min(1,planes[c][start+i]));view.setInt16(44+(i*channels+c)*2,v<0?v*32768:v*32767,true)}if(i&&i%(rate*10)===0)await new Promise(r=>setTimeout(r,0))}
  const title=parent.title+' · prepared audio',id2=uniqueID(),file=new File([buffer],'GE-audio-'+id2+'.wav',{type:'audio/wav'});
  const output={...parent,id:id2,title,archiveKey:'',sourceRecordId:id,sourceHash:parent.hash||'',sourceFile:file.name,sourcePath:'',blob:file,hash:await fileHash(file),duration:frames/rate,width:null,height:null,kind:'audio',trimStart:0,trimEnd:null,voice:true,voiceState:'Audio extracted; quiet edges trimmed. Not voice isolated.',rights:'unreviewed',proof:'',importedAt:now(),analysis:{...(parent.analysis||{}),source_trim_start:start/rate,source_trim_end:end/rate,original_duration:audio.duration,source_record:id,normalization:null,speech_segments:null,transcript:null,translation:null,method:'local PCM RMS edge trim; no speech detection'}};
  delete output.restoredWithoutMedia;
  await save(output);records.push(compact(output));render();message('Prepared audio saved · '+(frames/rate).toFixed(2)+' s · original retained · confirm separate permission');return 'saved';
 }finally{if(!inBatch){busy=false;render()}}
}
async function prepareSelected(){
 if(busy)throw Error('Wait for current job');
 const chosen=records.filter(r=>marked.has(r.id)&&r.hasMedia);if(!chosen.length)throw Error('Select samples with local media');
 startJob(chosen.map(r=>r.title));let saved=0,failed=0,duplicates=0;
 try{for(let i=0;i<chosen.length&&!cancelRequested;i++){const job=pending[i];updateJob(job,.08,'Extracting audio locally');try{const state=await prepareAudio(chosen[i].id,true);if(state==='duplicate')duplicates++;else saved++;updateJob(job,1,state==='duplicate'?'Already prepared':'Audio saved','done')}catch(e){failed++;updateJob(job,0,e.message,'failed')}await new Promise(r=>setTimeout(r,0))}
 message(saved+' audio clips saved · '+duplicates+' existing · '+failed+' failed'+(cancelRequested?' · Cancelled after current file':'')+' · Originals retained. Music may remain.');
 }finally{endJob()}
}
async function addLink(){
 const input=byId('sampleURL'),u=http(input.value),draft=snapshotMetadata();
 if(!u)throw Error('Enter a valid source link');
 if(busy)throw Error('Wait for current job');
 const existing=records.find(r=>r.sourceURL===u);
 if(existing?.hasMedia){await loadSample(existing.id);input.value='';return}
 if(facebookLink(u)){
  if(!confirm('Import this video only if you own it or have authorization to download its non-music audio. Continue?'))return;
  startJob(['Facebook video']);const job=pending[0];linkAbort=new AbortController();
  const timer=setTimeout(()=>linkAbort?.abort(),300000);
  let engine=null;
  try{
   updateJob(job,.08,'Retrieving authorized Facebook video');message('Retrieving video through the secure GE owner service…');
   let response;
   try{response=await A.ownerAPI('/manage/sample-link',{method:'POST',body:JSON.stringify({url:u,authorized:true}),signal:linkAbort.signal});}
   catch(e){if(cancelRequested)throw Error('Import cancelled');if(e.name==='AbortError')throw Error('Import timed out');throw Error('GE media service unavailable. Check connection and retry.')}
   if(!response.ok){const error=await response.json().catch(()=>({}));if(response.status===428)throw Error('Facebook requires access from the GE server. Import the MP3 using Choose Files instead.');throw Error(error.error||'Facebook import failed (HTTP '+response.status+').')}
   const encoded=response.headers.get('X-GE-Sample-Metadata');
   if(!encoded)throw Error('GE media service has not returned video metadata.');
   const m=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))));
   const data=new Uint8Array(await response.arrayBuffer());
   if(cancelRequested)throw Error('Import cancelled');
   if(!data.length||data.length>24*1024*1024||String.fromCharCode(...data.subarray(4,8))!=='ftyp')throw Error('Facebook did not return a supported MP4 under 24 MB.');
   const video=document.createElement('video'),videoURL=URL.createObjectURL(new Blob([data],{type:'video/mp4'}));
   let duration;
   try{video.preload='metadata';const ready=waitMedia(video,'loadedmetadata');video.src=videoURL;await ready;duration=video.duration;}
   finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(videoURL);}
   if(!Number.isFinite(duration)||duration<=0||duration>180)throw Error('Mobile import supports clips up to three minutes. Use an authorized shorter video.');
   if(cancelRequested)throw Error('Import cancelled');
   updateJob(job,.4,'Preparing browser audio encoder');message('Loading the audio encoder. Keep Studio open…');
   const {createFFmpeg}=await import('/backroom/ffmpeg-engine.mjs?v=20261228-r8');
   engine=await createFFmpeg(linkAbort.signal);
   const stop=()=>engine?.terminate();linkAbort.signal.addEventListener('abort',stop,{once:true});
   let output;
   try{
    if(linkAbort.signal.aborted)throw Error('Import cancelled');
    updateJob(job,.6,'Extracting MP3');message('Extracting the audio to MP3…');
    await engine.writeFile('source.mp4',data);
    const code=await engine.exec(['-i','source.mp4','-map','0:a:0','-vn','-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','128k','-t','180','sample.mp3']);
    if(code!==0)throw Error('The video has no supported audio track or MP3 extraction failed.');
    output=await engine.readFile('sample.mp3');
   }finally{linkAbort.signal.removeEventListener('abort',stop);engine.terminate();engine=null}
   if(cancelRequested)throw Error('Import cancelled');
   if(!output?.length)throw Error('MP3 extraction returned no audio.');
   updateJob(job,.75,'Validating audio');
   const file=new File([output],'facebook-'+String(m.videoId||'sample').replace(/[^0-9]/g,'')+'.mp3',{type:'audio/mpeg'});
   const hash=await fileHash(file),info=await analyzeFile(file,()=>{});
   if(!info.duration||Math.abs(info.duration-duration)>.5)throw Error('Prepared MP3 could not be decoded or duration differs from the video.');
   if(cancelRequested)throw Error('Import cancelled');
   const item=existing?await get(existing.id):normalize({...m,source_url:u});
   Object.assign(item,{title:str(m.title,220)||'Facebook video',sourceURL:u,sourceFile:file.name,blob:file,hash,duration:info.duration,kind:'audio',createdAt:str(m.createdAt,80),description:str(m.description,3000),creator:str(m.creator,180)||item.creator,width:null,height:null,voice:false,voiceState:'Audio extracted; speech is not isolated.',analysis:{facebook_video_id:str(m.videoId,80),source_duration:duration,method:'FFmpeg browser MP3 extraction'},rights:'unreviewed',proof:''});
   if(!existing)applyMetadata(item,draft);updateJob(job,.92,'Saving MP3 to sample library');await save(item);await reload();input.value='';
   updateJob(job,1,'MP3 saved','done');
   
   await loadSample(item.id);message('MP3 saved and loaded. Press PLAY.');
  }catch(e){updateJob(job,0,e.message,cancelRequested?'cancelled':'failed');throw e}
  finally{engine?.terminate();clearTimeout(timer);linkAbort=null;endJob()}
  return;
 }
 if(!directMedia(u))throw Error('This webpage is not a downloadable media link. Use a direct audio/video URL or import an authorized file.');
 // Preserve the existing direct-media playback path; do not create empty webpage records.
 const title=decodeURIComponent(new URL(u).pathname.split('/').pop()||'Sample').replace(/\.[a-z0-9]+$/i,'').replace(/[-_]+/g,' ').trim()||'Sample';
 const item=existing?await get(existing.id):normalize({source_url:u,title});
 if(!existing){applyMetadata(item,draft);await save(item);}
 try{await loadSample(item.id);input.value='';await reload();message('Direct media loaded. Press PLAY.');}
 catch(e){if(!existing)await remove(item.id);await reload();throw e}
}
const metadataFields=[['Subject','subject'],['Description','description'],['Title','title'],['Creator / speaker','creator'],['Creator profile URL','creatorProfile'],['Creator email','creatorEmail'],['Credit','credit'],['Sender','sender'],['Tags / subjects','tags'],['Colors','colors'],['Notes','notes']];
const metadataKey='GEStudioSampleMetadataV1';
let metadataDraft={},metadataHistory={};
try{const saved=JSON.parse(localStorage.getItem(metadataKey)||'{}');metadataDraft=saved.draft||{};metadataHistory=saved.history||{}}catch(_){}
function persistMetadata(){try{localStorage.setItem(metadataKey,JSON.stringify({draft:metadataDraft,history:metadataHistory}))}catch(_){}}
function rememberMetadata(key,value){value=str(value,3000);if(!value)return;metadataHistory[key]=[value,...(metadataHistory[key]||[]).filter(v=>v!==value)].slice(0,100);persistMetadata()}
function metadataChoices(key,select){select.replaceChildren(new Option('Previous entries…',''));const values=[...new Set([...(metadataHistory[key]||[]),...records.map(r=>r[key]).filter(v=>typeof v==='string'&&v.trim())])].slice(0,200);for(const v of values)select.add(new Option(v.length>100?v.slice(0,100)+'…':v,v))}
function setupMetadata(){const host=byId('sampleMetadata');for(const [label,key] of metadataFields){const wrap=document.createElement('label');wrap.textContent=label;if(key==='subject'||key==='description')wrap.className=key==='subject'?'sampleSubject':'sampleDescription';const input=document.createElement(['description','notes'].includes(key)?'textarea':'input');input.value=metadataDraft[key]||'';input.maxLength=3000;const history=document.createElement('select');history.setAttribute('aria-label','Previous '+label);const refresh=()=>metadataChoices(key,history);input.onfocus=refresh;history.onfocus=refresh;input.oninput=()=>{metadataDraft[key]=input.value;persistMetadata()};input.onchange=()=>rememberMetadata(key,input.value);history.onchange=()=>{if(history.value){input.value=history.value;metadataDraft[key]=input.value;rememberMetadata(key,input.value)}history.selectedIndex=0};refresh();wrap.append(input,history);host.append(wrap)}byId('sampleClearMetadata').onclick=()=>{metadataDraft={};for(const input of host.querySelectorAll('input,textarea'))input.value='';persistMetadata()}}
function snapshotMetadata(){const draft={};for(const [,key] of metadataFields){const value=str(metadataDraft[key],3000);if(value){draft[key]=value;rememberMetadata(key,value)}}return draft}
function applyMetadata(item,draft){for(const [key,value] of Object.entries(draft))item[key]=['creatorProfile'].includes(key)?http(value):value;return item}
// Level analysis is non-destructive, applied before the channel's optional FX.
let manualRevision=0,autoEnabled=false,autoPlaying=null,autoPending=false,radioSnapshot=null,radioReadAt=0,lastAutoTrack='',autoDue=0;
let trackPolicies={};try{trackPolicies=JSON.parse(localStorage.getItem('GEStudioTrackSamplePolicyV1')||'{}')||{}}catch(_){}
function trackPath(d){return d?.now?.kind==='song'&&d.now.path&&d.now.slot?String(d.now.path):''}
function autoStatus(t){const b=byId('quickSampleAuto');if(b)b.title=t;if(byId('sampleAutoStatus'))byId('sampleAutoStatus').textContent=t}
function syncQuick(){byId('quickSampler').hidden=!mix.quick;for(const [id,on,label] of [['sampleQuickToggle',mix.quick,'QUICK PLAYER '+(mix.quick?'ON':'OFF')],['quickSampleShuffle',mix.shuffle,'SHUF'],['quickSampleAuto',autoEnabled,'AUTO']]){const b=byId(id);if(b){b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));b.textContent=label}}if(!autoEnabled)autoStatus('AUTO off')}
async function findNumber(){const n=Number(byId('quickSampleNumber').value),r=records.find(x=>x.sampleNumber===n);if(!r)throw Error('Sample #'+n+' not found');if(!playable(r))throw Error('Sample #'+n+' has no playable media');if(autoPlaying)stop();await loadSample(r.id)}
function applyNormalization(){
 if(!normalizer)return;const n=loaded?.analysis?.normalization;let db=Number.isFinite(n?.gainDb)&&n.trimStart===(loaded?.trimStart||0)&&n.trimEnd===(loaded?.trimEnd??null)?Math.max(-35,Math.min(12,n.gainDb)):0;
 if(autoPlaying){const m=Number(radioSnapshot?.radio_meter?.db);A.sampleAutoGain(Math.max(-40,Math.min(-12,m+1)));}else A.sampleAutoGain(0);
 normalizer.gain.setTargetAtTime(10**(db/20),A.context().currentTime,.015);
}
function readRadioStatus(d){radioSnapshot=d;radioReadAt=Date.now();const p=byId('sampleTrackPolicy'),key=trackPath(d);p.disabled=!key;p.value=trackPolicies[key]||'';p.title=key?'Set only after reviewing the entire track; unknown tracks block AUTO.':'Wait for an identified BLITZ song';autoTick()}
function trackWindow(){
 const d=radioSnapshot,key=trackPath(d),now=Date.now()/1000,start=Number(d?.now_started_at),duration=Number(d?.now_duration),fade=Math.max(8,Number(d?.crossfade_seconds)||0,Number(d?.station_id_crossfade_seconds)||0);
 if(!key||trackPolicies[key]!=='instrumental'||d.now_metadata_source!=='icecast'||Date.now()-radioReadAt>8000||!Number.isFinite(start)||!Number.isFinite(duration)||duration<=0||!d.radio_meter?.active||d.radio_meter.age==null||Number(d.radio_meter.age)>5||!Number.isFinite(Number(d.radio_meter.db))||Number(d.radio_meter.db)<-42)return null;
 const elapsed=now-start,remaining=duration-elapsed-fade-20;
 return elapsed>=25&&remaining>0?{key:key+'|'+d.now.slot+'|'+start,remaining}:null;
}
function sampleLength(r){return Math.max(0,(r.trimEnd??r.duration??0)-(r.trimStart||0))}
function autoEligible(r,w){return (!r.analysis?.collector_id||r.editorState==='READY')&&r.hasMedia&&Number.isFinite(r.analysis?.normalization?.gainDb)&&r.analysis.normalization.trimStart===(r.trimStart||0)&&r.analysis.normalization.trimEnd===(r.trimEnd??null)&&sampleLength(r)>=.25&&sampleLength(r)+4<w.remaining}
async function autoTick(){
 if(!autoEnabled)return;const w=trackWindow(),ready=w&&A.autoAirReady()&&sampleOn&&!document.hidden;
 if(autoPlaying&&(!ready||w.key!==autoPlaying.track||w.remaining<Math.max(0,(loaded?.trimEnd??media?.duration??0)-(media?.currentTime||0))+2||media?.paused&&!autoPending)){stop()}
 if(!ready){autoStatus('AUTO waiting · approved instrumental, live BLITZ and clear channels required');return}
 if(autoPlaying){applyNormalization();autoStatus('AUTO playing #'+loaded?.sampleNumber);return}
 if(busy||autoPending||playPending||loadingPromise||media&&!media.paused||w.key===lastAutoTrack){autoStatus('AUTO waiting');return}
 if(!autoDue)autoDue=Date.now()+15000+Math.random()*45000;if(Date.now()<autoDue){autoStatus('AUTO waiting · safe window');return}
 const options=records.filter(r=>autoEligible(r,w));if(!options.length){autoStatus('AUTO waiting · analyze a shorter local sample');return}
 autoPending=true;const revision=manualRevision,chosen=options[Math.floor(Math.random()*options.length)];try{await loadSample(chosen.id,true);const fresh=trackWindow();if(revision!==manualRevision||!autoEnabled||!fresh||fresh.key!==w.key||!autoEligible(chosen,fresh)||!Number.isFinite(media?.duration)||Math.max(0,(chosen.trimEnd??media.duration)-(chosen.trimStart||0))+4>=fresh.remaining||!A.autoAirReady()||!sampleOn||document.hidden)return;autoPlaying={track:fresh.key};A.autoPreset();applyNormalization();await play(true);lastAutoTrack=fresh.key;autoDue=Date.now()+60000+Math.random()*120000;autoStatus('AUTO playing #'+chosen.sampleNumber)}catch(e){stop();autoStatus('AUTO error · '+e.message);autoDue=Date.now()+60000}finally{autoPending=false}
}
setInterval(autoTick,500);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&autoPlaying)stop()});
async function analyzeSample(id){
 if(busy)throw Error('Wait for the current job');if(media&&!media.paused)throw Error('Pause sample playback before analysis');const record=await get(id);if(!record?.blob)throw Error('Attach local audio before analysis');if(record.blob.size>128*1024*1024||record.duration>600)throw Error('Analyze clips up to ten minutes / 128 MB');
 startJob([record.title]);const job=pending[0];let worker;try{
 const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error('Audio decoding unavailable');
 updateJob(job,.05,'Decoding audio');let decoded;
 try{decoded=await new Offline(1,1,48000).decodeAudioData(await record.blob.arrayBuffer())}catch(e){throw Error('Unsupported audio/container. Prepare an MP3 or WAV first.')}
 if(!decoded.length||decoded.duration>600)throw Error('Audio must be between zero and ten minutes');
 const {measureAudio,mono16k,suggestMetadata}=await import('./sample-analysis.mjs?v=20261229-r18');
 const normalization=measureAudio(decoded,record.trimStart,record.trimEnd);record.duration=decoded.duration;
 record.analysis={...(record.analysis||{}),normalization};await save(record);if(loaded?.id===id){loaded=record;applyNormalization()}await reload();
 if(cancelRequested)throw Error('Cancelled after normalization');
 updateJob(job,.18,'Loading local speech recognition model (first run downloads model)');
 const pcm=await mono16k(decoded,record.trimStart,record.trimEnd);
 const speech=await new Promise((resolve,reject)=>{worker=new Worker('./sample-speech-worker.mjs?v=20261229-r18',{type:'module'});const timer=setTimeout(()=>settle(reject,Error('Speech recognition timed out')),20*60*1000);const poll=setInterval(()=>{if(cancelRequested)settle(reject,Error('Cancelled'))},250);const settle=(fn,v)=>{clearTimeout(timer);clearInterval(poll);fn(v)};worker.onmessage=e=>{const m=e.data;if(m.type==='progress')updateJob(job,.3,m.message);if(m.type==='result')settle(resolve,m);if(m.type==='error')settle(reject,Error(m.message))};worker.onerror=e=>settle(reject,Error(e.message||'Speech worker unavailable'));worker.postMessage({pcm},[pcm.buffer])});
 if(cancelRequested)throw Error('Cancelled');
 const text=speech.text||'',translation=speech.translation||'',suggest=suggestMetadata(translation||text);
 record.analysis={...record.analysis,transcript:text,translation,speech_segments:(speech.segments||[]).map(x=>({...x,start:x.start+(record.trimStart||0),end:x.end+(record.trimStart||0)})),speech_model:'Whisper tiny multilingual',speech_review_required:true};
 if(text.trim()){record.voice=true;record.voiceState='Automated speech transcript · review';if(!record.subject)record.subject=suggest.subject;if(!record.description)record.description=suggest.description;record.tags=[...new Set([...(record.tags||'').split(',').map(s=>s.trim()).filter(Boolean),...suggest.tags])].join(', ').slice(0,500)}
 await save(record);if(loaded?.id===id){loaded=record;applyNormalization()}await reload();updateJob(job,1,'Normalized and speech analyzed · review metadata','done');message('Analyzed #'+record.sampleNumber+' · '+normalization.gainDb.toFixed(1)+' dB playback adjustment');
 }catch(e){updateJob(job,0,'Analysis incomplete · '+e.message,'failed');throw e}finally{worker?.terminate();endJob()}
}

 // Shared private library. OAuth tokens are memory-only; no Drive media or credentials in GitHub.
 const DRIVE_CLIENT='1009073403254-cv3bva9cc2oao3k23u6fil055sp1t3ou.apps.googleusercontent.com';
 const DRIVE_FOLDER='1nU1vwVHXrRNVRJwVVqBUIp0QyCmyLVmI';
 const DRIVE_SCOPE='https://www.googleapis.com/auth/drive';
 const DRIVE_API='https://www.googleapis.com/drive/v3';
 let driveToken='',driveExpiry=0,driveClient=null,driveSyncing=false,driveTimer,driveSerial=0,driveVerified=false;
 const driveReady=()=>A.authorized()&&driveVerified&&!!driveToken&&Date.now()<driveExpiry;
 function driveStatus(text){
  const el=byId('sampleDriveStatus');if(el)el.textContent=text;
  if(byId('sampleDriveConnect'))byId('sampleDriveConnect').textContent=driveReady()?'DISCONNECT':'CONNECT DRIVE';
  if(byId('sampleDriveSync'))byId('sampleDriveSync').disabled=!driveReady()||driveSyncing;
 }
 function driveDisconnect(text='Drive disconnected · local copies retained'){
  driveSerial++;driveToken='';driveExpiry=0;driveVerified=false;clearTimeout(driveTimer);driveStatus(text);
 }
 async function driveFetch(url,opts={}){
  if(!A.authorized()||!driveToken||Date.now()>=driveExpiry)throw Error('Connect Drive again');
  const serial=driveSerial,headers=new Headers(opts.headers||{});headers.set('Authorization','Bearer '+driveToken);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000);
  try{
   const res=await fetch(url,{...opts,headers,signal:controller.signal,credentials:'omit',cache:'no-store'});
   if(serial!==driveSerial)throw Error('Drive disconnected');
   if(res.status===401){driveDisconnect('Drive session expired · reconnect');throw Error('Drive session expired · reconnect')}
   if(!res.ok){const detail=await res.json().catch(()=>({}));throw Error('Drive HTTP '+res.status+' · '+(detail.error?.message||res.statusText))}
   return res;
  }finally{clearTimeout(timer)}
 }
 const driveJSON=async(u,opts)=> (await driveFetch(u,opts)).json();
 function driveURL(path,params={}){return DRIVE_API+path+'?'+new URLSearchParams(params)}
 async function verifyDrive(){
  const f=await driveJSON(driveURL('/files/'+DRIVE_FOLDER,{fields:'id,mimeType,ownedByMe,trashed,capabilities(canAddChildren),permissions(type,role)'}));
  if(f.id!==DRIVE_FOLDER||f.mimeType!=='application/vnd.google-apps.folder'||!f.ownedByMe||f.trashed||!f.capabilities?.canAddChildren||!Array.isArray(f.permissions)||f.permissions.length!==1||f.permissions[0].type!=='user'||f.permissions[0].role!=='owner')throw Error('The GE library must be an owner-only Drive folder. No files were uploaded.');
  driveVerified=true;
 }
 function initDrive(){
  if(driveClient||!window.google?.accounts?.oauth2)return;
  driveClient=google.accounts.oauth2.initTokenClient({client_id:DRIVE_CLIENT,scope:DRIVE_SCOPE,include_granted_scopes:false,
   callback:async response=>{
    if(response.error||!response.access_token){driveDisconnect('Drive sign-in not completed · '+(response.error||'no access token'));return}
    if(!A.authorized()||!google.accounts.oauth2.hasGrantedAllScopes(response,DRIVE_SCOPE)){driveDisconnect('Required Drive permission not granted');return}
    driveToken=response.access_token;driveExpiry=Date.now()+Math.max(0,Number(response.expires_in||3600)-60)*1000;driveSerial++;
    driveStatus('Checking private folder…');
    try{await verifyDrive();driveStatus('Drive connected');await syncDrive()}catch(e){if(!driveVerified)driveDisconnect(e.message);else driveStatus(e.message)}
   },error_callback:e=>driveDisconnect('Google sign-in '+(e.type||'failed')+' · try again')});
  if(byId('sampleDriveConnect'))byId('sampleDriveConnect').disabled=false;
  driveStatus('Drive not connected');
 }
 function loadDriveAuth(){
  if(window.google?.accounts?.oauth2){initDrive();return}
  const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.onload=initDrive;script.onerror=()=>{driveStatus('Google sign-in could not load · tap CONNECT DRIVE to retry');byId('sampleDriveConnect').disabled=false};document.head.append(script);
 }
 function connectDrive(){
  if(!A.authorized())return;
  if(driveReady()){driveDisconnect();return}
  if(!driveClient){driveStatus('Loading Google sign-in · tap again when ready');loadDriveAuth();return}
  if(!confirm('Connect your existing private GE Studio Drive folder? Google requests Drive access to reach that folder. Studio will upload authorized local media and metadata only into that folder. Originals remain on this device.'))return;
  driveStatus('Waiting for Google sign-in…');
  try{driveClient.requestAccessToken({prompt:'select_account'})}catch(e){driveStatus(e.message)}
 }
 async function driveList(){
  const files=[];let pageToken='';
  do{
   const params={q:"'"+DRIVE_FOLDER+"' in parents and trashed = false",fields:'nextPageToken,files(id,name,mimeType,appProperties,modifiedTime,ownedByMe,shared)',pageSize:'1000'};
   if(pageToken)params.pageToken=pageToken;
   const result=await driveJSON(driveURL('/files',params));
   files.push(...(result.files||[]).filter(f=>f.ownedByMe&&!f.shared&&f.appProperties?.geStudio==='1'));pageToken=result.nextPageToken||'';
  }while(pageToken);
  return files;
 }
 async function uploadDrive(name,type,blob,props,id=null){
  const boundary='ge_'+uniqueID(),meta={name,mimeType:type,appProperties:{geStudio:'1',...props}};
  if(!id)meta.parents=[DRIVE_FOLDER];
  const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta),'\r\n--'+boundary+'\r\nContent-Type: '+type+'\r\n\r\n',blob,'\r\n--'+boundary+'--\r\n']);
  return driveJSON('https://www.googleapis.com/upload/drive/v3/files'+(id?'/'+encodeURIComponent(id):'')+'?uploadType=multipart&fields=id,modifiedTime,appProperties,ownedByMe,shared',{method:id?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 }
 async function driveDownload(id){return driveFetch(driveURL('/files/'+encodeURIComponent(id),{alt:'media'}))}
 async function shareMP3(blob){
  if(blob.size>128*1024*1024)throw Error('Use the local 128 kbps MP3 preparation tool for files over 128 MB');
  const {createFFmpeg}=await import('/backroom/ffmpeg-engine.mjs?v=20261228-r8');
  const engine=await createFFmpeg();
  try{
   await engine.writeFile('sample.in',new Uint8Array(await blob.arrayBuffer()));
   const status=await engine.exec(['-i','sample.in','-map','0:a:0','-vn','-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','128k','-f','mp3','sample.mp3']);
   if(status!==0)throw Error('128 kbps MP3 conversion failed');
   const output=await engine.readFile('sample.mp3');
   if(!output?.length)throw Error('MP3 conversion produced no audio');
   return new Blob([output],{type:'audio/mpeg'});
  }finally{engine.terminate()}
 }
 const driveKey=r=>r.driveKey||r.id;
 const driveFields=r=>{const {blob,driveKey,driveRev,driveDirty,driveMediaId,driveSourceHash,driveMP3Hash,hasMedia,restoreSampleNumber,...metadata}=r;return metadata};
 async function syncDrive(){
  if(!driveReady()){driveStatus('Connect Drive first');return}
  if(driveSyncing||busy){scheduleDrive();return}
  driveSyncing=true;startJob(['Shared library']);const job=pending[0];let pushed=0,pulled=0,failed=0,conflicts=0;const errors=[];
  const report=(i,total,description)=>{updateJob(job,total?i/total:0,description);driveStatus(description)};
  try{
   await verifyDrive();await reload();
   const cloud=await driveList(),assets=new Map(cloud.map(f=>[f.id,f])),remote=new Map();
   for(const f of cloud)if(f.appProperties.kind==='catalog'&&f.appProperties.key){const old=remote.get(f.appProperties.key);if(!old||f.modifiedTime>old.modifiedTime)remote.set(f.appProperties.key,f)}
   const local=new Map(records.map(r=>[driveKey(r),r]));
   let done=0,total=remote.size+records.filter(r=>r.hasMedia).length;
   for(const [key,f] of remote){
    if(cancelRequested||!driveReady())break;
    report(done++,total,'Checking shared samples · '+(done-1)+' / '+total);
    const existing=local.get(key);
    if(existing?.driveRev===f.modifiedTime)continue;
    if(existing&&(existing.driveDirty||!existing.driveRev)){conflicts++;continue}
    try{
     const data=await (await driveDownload(f.id)).json();
     if(data.schema!=='ge-studio-drive-v1'||data.key!==key||!data.record||typeof data.record!=='object'||!/^[-\w]{1,100}$/.test(key)||!(/^[a-f0-9]{64}$/).test(data.mp3Hash||'')||!(/^[a-f0-9]{64}$/).test(data.sourceHash||''))throw Error('Invalid cloud sample metadata');
     const asset=assets.get(data.mediaId);if(!asset||asset.appProperties.kind!=='audio'||asset.appProperties.key!==key||asset.mimeType!=='audio/mpeg')throw Error('Shared MP3 missing or not private');
     // Keep a device's original video/audio when a counterpart is already stored.
     const original=existing?await get(existing.id):null;
     let blob=original?.blob,hash=original?.hash;
     if(!blob||original.driveSourceHash!==data.sourceHash){
      blob=await (await driveDownload(asset.id)).blob();hash=await fileHash(blob);
      if(hash!==data.mp3Hash)throw Error('Shared MP3 checksum mismatch');
     }
     const row={...normalize(data.record),...data.record,id:original?.id||key,blob,hash,driveKey:key,driveRev:f.modifiedTime,driveDirty:false,driveMediaId:asset.id,driveSourceHash:data.sourceHash,driveMP3Hash:data.mp3Hash};
     if(original?.blob&&blob===original.blob){row.kind=original.kind;row.width=original.width;row.height=original.height;row.sourceFile=original.sourceFile;row.sourcePath=original.sourcePath}
     else{row.kind='audio';row.width=null;row.height=null;row.sourceFile='GE-'+key+'.mp3';row.sourcePath='';row.originalSourceFile=data.record.sourceFile||'';row.restoreSampleNumber=data.record.sampleNumber}
     delete row.sampleNumber;await saveBatch([row],true);local.set(key,compact(row));pulled++;
    }catch(e){failed++;errors.push(e.message)}
   }
   await reload();
   const candidates=records.filter(r=>r.hasMedia);
   total=remote.size+candidates.length;
   for(const r of candidates){
    if(cancelRequested||!driveReady())break;
    report(done++,total,'Syncing · '+r.title);
    const key=driveKey(r),f=remote.get(key);
    if(f&&f.modifiedTime!==r.driveRev){continue}
    if(f&&!r.driveDirty)continue;
    try{
     const item=await get(r.id);if(!item?.blob)continue;
     const sourceHash=item.driveSourceHash&&item.hash===item.driveMP3Hash?item.driveSourceHash:(item.hash||await fileHash(item.blob));
     if(!sourceHash)throw Error('Cannot verify source hash');
     let mediaId=item.driveMediaId,mp3Hash=item.driveMP3Hash;
     if(!mediaId||!mp3Hash||item.driveSourceHash!==sourceHash||!assets.has(mediaId)){
      // Reuse verified immutable audio uploaded on an earlier interrupted run.
      const prior=cloud.find(a=>a.appProperties.kind==='audio'&&a.appProperties.key===key&&a.appProperties.source===sourceHash&&a.mimeType==='audio/mpeg'&&/^[a-f0-9]{64}$/.test(a.appProperties.hash||''));
      if(prior&&await fileHash(await (await driveDownload(prior.id)).blob())===prior.appProperties.hash){mediaId=prior.id;mp3Hash=prior.appProperties.hash}
      else{
       report(done-1,total,'Converting to 128 kbps MP3 · '+item.title);
       const mp3=await shareMP3(item.blob);if(cancelRequested)break;
       mp3Hash=await fileHash(mp3);if(!mp3Hash)throw Error('Cannot verify converted MP3');
       report(done-1,total,'Uploading MP3 · '+item.title);
       const asset=await uploadDrive('GE-'+key+'-'+sourceHash.slice(0,12)+'.mp3','audio/mpeg',mp3,{kind:'audio',key,source:sourceHash,hash:mp3Hash});
       if(!asset.ownedByMe||asset.shared)throw Error('Uploaded media is not private');
       if(await fileHash(await (await driveDownload(asset.id)).blob())!==mp3Hash)throw Error('Uploaded MP3 checksum mismatch');
       mediaId=asset.id;assets.set(mediaId,asset);
      }
     }
     const payload={schema:'ge-studio-drive-v1',key,record:driveFields(item),mediaId,sourceHash,mp3Hash};
     if(f){const latest=await driveJSON(driveURL('/files/'+f.id,{fields:'modifiedTime,ownedByMe,shared,parents'}));if(latest.modifiedTime!==item.driveRev||!latest.ownedByMe||latest.shared||!latest.parents?.includes(DRIVE_FOLDER)){conflicts++;continue}}
     const saved=await uploadDrive('GE-'+key+'.json','application/json',JSON.stringify(payload),{kind:'catalog',key},f?.id);
     if(!saved.ownedByMe||saved.shared)throw Error('Uploaded catalog is not private');
     const check=await (await driveDownload(saved.id)).json();
     if(check.key!==key||check.mediaId!==mediaId||check.mp3Hash!==mp3Hash)throw Error('Drive catalog verification failed');
     Object.assign(item,{driveKey:key,driveRev:saved.modifiedTime,driveDirty:false,driveMediaId:mediaId,driveSourceHash:sourceHash,driveMP3Hash:mp3Hash});
     await saveBatch([item],true);pushed++;
    }catch(e){failed++;errors.push(e.message)}
   }
   await reload();
   const summary=(cancelRequested?'Stopped · ':'')+pushed+' uploaded · '+pulled+' downloaded · '+conflicts+' conflicts · '+failed+' failed'+(errors.length?' · '+errors[0]:'');
   updateJob(job,1,summary,failed||conflicts?'failed':'done');driveStatus(summary);
  }catch(e){updateJob(job,0,e.message,'failed');driveStatus(e.message)}
  finally{driveSyncing=false;endJob();if(byId('sampleDriveSync'))byId('sampleDriveSync').disabled=!driveReady()}
 }
 function scheduleDrive(){
  if(!driveReady()||driveSyncing)return;clearTimeout(driveTimer);driveTimer=setTimeout(()=>{if(busy)scheduleDrive();else void syncDrive()},1800);
 }

// Remote mode sends only commands and a small metadata catalog. The host
// executes commands using the same sample transport and the existing mixer.
const REMOTE_TOKEN_KEY='GE_BACKROOM_PUBLISH_SESSION_V1',REMOTE_PROTOCOL='ge-samples-v1';
function remoteSocket(role){
 const token=sessionStorage.getItem(REMOTE_TOKEN_KEY);
 if(!token)throw Error('Sign in to Studio first');
 return new WebSocket('wss://ge-backroom-publisher.grandelement.workers.dev/manage/sample-remote?role='+role,[REMOTE_PROTOCOL,token]);
}
let hostSocket=null,hostTimer=null,hostSignature='',hostCatalogSignature='',hostBusy=false;
function hostStatus(text){if(byId('sampleHostStatus'))byId('sampleHostStatus').textContent=text}
function hostSend(value,ws=hostSocket){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(value))}
function hostSnapshot(force=false){
 if(hostSocket?.readyState!==WebSocket.OPEN)return;
 const c=A.channelSettings('sample'),r=loaded, state={type:'state',number:r?.sampleNumber||null,title:r?.title||'',playing:!!media&&!media.paused,level,fx:c.enabled!==false,voiceEQ:!!c.filterOn&&c.frequency>0,comp:c.compStrength||0,onAir:A.remoteAirReady()&&sampleOn,audioReady:A.context()?.state==='running'};
 const signature=JSON.stringify(state);
 if(force||signature!==hostSignature){hostSignature=signature;hostSend(state)}
 const items=records.filter(playable).sort((a,b)=>a.sampleNumber-b.sampleNumber).map(x=>({number:x.sampleNumber,title:String(x.title||'').slice(0,160),ready:!x.analysis?.collector_id||x.editorState==='READY'}));
 const catalog=JSON.stringify(items);
 if(force||catalog!==hostCatalogSignature){
   hostCatalogSignature=catalog;
   // Bounded per-message size; every batch belongs to a single snapshot.
   const batch=crypto.randomUUID();
   if(!items.length)hostSend({type:'catalog',batch,offset:0,total:0,items:[]});
   for(let i=0;i<items.length;i+=200)hostSend({type:'catalog',batch,offset:i,total:items.length,items:items.slice(i,i+200)});
 }
}
async function hostCommand(m,ws){
 if(hostBusy){hostSend({type:'ack',id:m.id,client:m.client,ok:false,error:'Host busy; try again'},ws);return}
 hostBusy=true;
 try{
  if(ws!==hostSocket||m.expires<Date.now())throw Error('Command expired');
  if(['select','previous','next','play','pause','stop'].includes(m.action)){autoEnabled=false;autoPlaying=null;syncQuick()}
  switch(m.action){
   case 'select':{const r=records.find(x=>x.sampleNumber===m.value&&playable(x));if(!r)throw Error('Sample not found on host');await loadSample(r.id);break}
   case 'previous':await adjacent(-1);break;
   case 'next':await adjacent(1);break;
   case 'play':
    if(!A.remoteAirReady()||!sampleOn)throw Error('Enable ON AIR and the sample channel on the host first');
    if(A.context()?.state!=='running')throw Error('Wake host audio from Studio on the laptop');
    if(!media||media.paused)await play();
    if(!media||media.paused)throw Error('Host audio did not start');break;
   case 'pause':if(media&&!media.paused){await play();if(!media.paused)throw Error('Host did not pause')}break;
   case 'stop':stop();break;
   case 'level':setLevel(m.value);break;
   case 'fx':A.channelSettings('sample').enabled=m.value;A.applyFX('sample');syncFX();break;
   case 'voiceEQ':{const c=A.channelSettings('sample');c.filterOn=m.value;c.frequency=m.value?31:0;A.applyFX('sample');syncFX();break}
   case 'comp':A.channelSettings('sample').compStrength=m.value;A.applyFX('sample');syncFX();break;
   default:throw Error('Unsupported command');
  }
  hostSnapshot();hostSend({type:'ack',id:m.id,client:m.client,ok:true},ws);
 }catch(e){hostSnapshot();hostSend({type:'ack',id:m.id,client:m.client,ok:false,error:e.message},ws)}
 finally{hostBusy=false}
}
function endHost(text='Remote host off'){
 const ws=hostSocket;hostSocket=null;clearInterval(hostTimer);hostTimer=null;
 if(ws)ws.close();const b=byId('sampleHostToggle');if(b){b.textContent='ENABLE REMOTE HOST';b.classList.remove('on');b.setAttribute('aria-pressed','false')}hostStatus(text);
}
async function toggleHost(){
 if(hostSocket){endHost();return}
 // A real click unlocks browser audio before accepting network commands.
 await A.ensure();if(A.context()?.state!=='running')throw Error('Audio is suspended; enable Studio audio first');
 await reload();const ws=remoteSocket('host');hostSocket=ws;
 const b=byId('sampleHostToggle');b.textContent='STOP REMOTE HOST';b.classList.add('on');b.setAttribute('aria-pressed','true');hostStatus('Connecting remote host…');
 let accepted=false,failure='';
 ws.onmessage=e=>{if(ws!==hostSocket)return;let m;try{m=JSON.parse(e.data)}catch(_){return}
  if(m.type==='connected'){accepted=true;hostStatus('Remote host connected');hostSignature=hostCatalogSignature='';hostSnapshot(true);hostTimer=setInterval(()=>hostSnapshot(),1000)}
  if(m.type==='snapshot'&&accepted)hostSnapshot(true);
  if(m.type==='command'&&accepted)void hostCommand(m,ws);
  if(m.type==='error'){failure=m.error;hostStatus(failure)}
 };
 ws.onerror=()=>{failure='Remote relay unavailable. Check Studio release and sign-in.';hostStatus(failure)};
 ws.onclose=()=>{if(hostSocket===ws)endHost(failure||'Remote host disconnected · enable again')};
}
let controllerSocket=null,controllerOnline=false,controllerState=null,controllerItems=[],controllerBatch='',controllerExpected=0,controllerPending=null,controllerReconnect=null,controllerDelay=1000;
const remoteEl=id=>byId('remote'+id);
function remoteMessage(text){remoteEl('Status').textContent=text}
function remoteRefresh(){
 const s=controllerState,online=controllerOnline&&!!s;
 remoteEl('Connection').textContent=online?(s.onAir?'HOST ON AIR':'HOST CONNECTED · OFF AIR'):'HOST OFFLINE';
 remoteEl('Connection').dataset.station=online?(s.onAir?'online':''):'error';
 remoteEl('Title').textContent=online?(s.number?'#'+s.number+' · '+s.title:'Choose a sample'):'Waiting for host';
 remoteEl('Play').textContent=s?.playing?'PAUSE':'PLAY';
 for(const el of document.querySelectorAll('#view-remote [data-host-control]'))el.disabled=!online||!!controllerPending;
 remoteEl('Play').disabled=!online||!!controllerPending||(!s.playing&&(!s.onAir||!s.audioReady));
 if(!online)return;
 if(document.activeElement!==remoteEl('Number'))remoteEl('Number').value=s.number||'';
 for(const [id,value] of [['Level',s.level],['Comp',s.comp]])if(document.activeElement!==remoteEl(id))remoteEl(id).value=value;
 remoteEl('FX').textContent=s.fx?'FX ON':'FX OFF';remoteEl('FX').classList.toggle('on',s.fx);
 remoteEl('EQ').textContent=s.voiceEQ?'VOICE EQ ON':'VOICE EQ OFF';remoteEl('EQ').classList.toggle('on',s.voiceEQ);
}
function remoteRenderList(){
 const q=remoteEl('Search').value.toLowerCase().trim(),list=remoteEl('List'),f=document.createDocumentFragment();
 for(const x of controllerItems.filter(x=>!q||('#'+x.number+' '+x.title).toLowerCase().includes(q))){
  const b=btn('#'+x.number+' · '+x.title+(x.ready?'':' · Needs approval'),()=>sendRemoteCommand('select',x.number));b.disabled=!controllerOnline||!controllerState||!!controllerPending;b.dataset.hostControl='';f.append(b)
 }
 list.replaceChildren(f);remoteEl('Count').textContent=controllerItems.length+' samples';
}
function clearRemotePending(){if(controllerPending){clearTimeout(controllerPending.timer);controllerPending=null}}
function sendRemoteCommand(action,value){
 if(controllerSocket?.readyState!==WebSocket.OPEN||!controllerOnline||!controllerState||controllerPending)return;
 if(action==='select'&&(!Number.isSafeInteger(value)||value<1)){remoteMessage('Enter a valid sample number');return}
 const id=crypto.randomUUID();controllerPending={id,timer:setTimeout(()=>{clearRemotePending();remoteMessage('Host did not confirm. Check the host before retrying.');remoteRefresh()},15000)};
 try{controllerSocket.send(JSON.stringify({type:'command',id,action,value}));remoteMessage('Waiting for host…')}catch(e){clearRemotePending();remoteMessage(e.message)}remoteRefresh();
}
function connectRemote(){
 clearTimeout(controllerReconnect);if(controllerSocket?.readyState===WebSocket.OPEN||controllerSocket?.readyState===WebSocket.CONNECTING)return;
 let ws;try{ws=remoteSocket('remote')}catch(e){remoteMessage(e.message);return}
 controllerSocket=ws;controllerOnline=false;controllerState=null;remoteRefresh();remoteMessage('Connecting…');
 ws.onmessage=e=>{if(controllerSocket!==ws)return;let m;try{m=JSON.parse(e.data)}catch(_){return}
  if(m.type==='connected'){controllerDelay=1000;remoteMessage('Remote connected · waiting for host')}
  if(m.type==='host'){controllerOnline=m.online===true;if(!controllerOnline){controllerState=null;controllerItems=[];controllerBatch='';clearRemotePending();remoteRenderList()}remoteMessage(controllerOnline?'Host connected':'Enable remote host on the laptop');remoteRefresh()}
  if(m.type==='state'){controllerOnline=true;controllerState=m;remoteRefresh()}
  if(m.type==='catalog'){
   if(m.offset===0){controllerItems=[];controllerBatch=m.batch;controllerExpected=m.total}
   if(m.batch!==controllerBatch||m.offset!==controllerItems.length||!Array.isArray(m.items))return;
   controllerItems.push(...m.items);if(controllerItems.length===controllerExpected){remoteRenderList();remoteRefresh()}
  }
  if(m.type==='ack'&&m.id===controllerPending?.id){clearRemotePending();remoteMessage(m.ok?'Host confirmed':m.error||'Host rejected command');remoteRefresh()}
  if(m.type==='error'){clearRemotePending();remoteMessage(m.error||'Relay error');remoteRefresh()}
 };
 ws.onerror=()=>remoteMessage('Remote relay unavailable · reconnecting');
 ws.onclose=()=>{if(controllerSocket!==ws)return;controllerSocket=null;controllerOnline=false;controllerState=null;controllerItems=[];controllerBatch='';clearRemotePending();remoteRenderList();remoteRefresh();remoteMessage('Disconnected · reconnecting');controllerReconnect=setTimeout(connectRemote,controllerDelay);controllerDelay=Math.min(30000,controllerDelay*2)};
}
let remoteOpened=false;
function openRemote(){
 if(remoteOpened)return;remoteOpened=true;
 remoteEl('Retry').onclick=()=>{if(controllerSocket){const ws=controllerSocket;controllerSocket=null;ws.close()}clearRemotePending();connectRemote()};
 remoteEl('Go').onclick=()=>sendRemoteCommand('select',Number(remoteEl('Number').value));
 remoteEl('Number').onkeydown=e=>{if(e.key==='Enter')remoteEl('Go').click()};
 remoteEl('Play').onclick=()=>sendRemoteCommand(controllerState?.playing?'pause':'play');
 for(const [id,action] of [['Prev','previous'],['Next','next'],['Stop','stop']])remoteEl(id).onclick=()=>sendRemoteCommand(action);
 remoteEl('Level').onchange=()=>sendRemoteCommand('level',Number(remoteEl('Level').value));remoteEl('Comp').onchange=()=>sendRemoteCommand('comp',Number(remoteEl('Comp').value));
 remoteEl('FX').onclick=()=>sendRemoteCommand('fx',!controllerState?.fx);remoteEl('EQ').onclick=()=>sendRemoteCommand('voiceEQ',!controllerState?.voiceEQ);
 remoteEl('Search').oninput=remoteRenderList;
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(controllerSocket?.readyState===WebSocket.OPEN)controllerSocket.send(JSON.stringify({type:'snapshot'}));else connectRemote()}});
 connectRemote();
}

function setup(){
 if(opened)return;opened=true;
 byId('studioSamplesHost').innerHTML=`
  <div class="sampleToolbar"><button id="sampleHostToggle" aria-pressed="false">ENABLE REMOTE HOST</button><a href="/studio/?mode=remote" target="_blank" rel="noopener">REMOTE CONTROL</a><span id="sampleHostStatus" role="status">Remote host off</span></div><div class="sampleToolbar"><button id="sampleDriveConnect" disabled>CONNECT DRIVE</button><button id="sampleDriveSync" disabled>SYNC NOW</button><span id="sampleDriveStatus" role="status">Loading Drive sign-in…</span></div><div class="sampleToolbar"><button id="sampleQuickToggle" aria-pressed="true">QUICK PLAYER ON</button><span id="sampleAutoStatus" role="status">AUTO off</span></div><details open><summary>Reusable upload metadata</summary><div class="sampleDetails" id="sampleMetadata"></div><button type="button" id="sampleClearMetadata">CLEAR METADATA</button></details><div class="sampleToolbar"><label>Import media <input id="sampleFiles" type="file" multiple accept="audio/*,video/*,.wav,.mp3,.m4a,.mp4,.mov,.webm,.flac"></label></div>
  <div class="sampleToolbar"><input type="url" id="sampleURL" placeholder="Paste video or audio link"><button id="sampleAddURL">ADD LINK</button></div><details id="sampleAdvanced"><summary>Advanced</summary><div class="sampleToolbar"><a href="/video-studio/ge-messenger-collector.user.js" target="_blank" rel="noopener">Messenger collector</a><a href="/video-studio/MESSENGER-IMPORT.md" target="_blank" rel="noopener">Archive import</a></div></details>
  <div class="sampleTransport"><strong id="sampleName">No sample loaded</strong><button id="samplePrev">◀</button><button id="samplePlay">PLAY</button><button id="sampleStop">STOP</button><button id="sampleNext">▶</button><span id="samplePosition">0.0 s</span><button id="sampleRack">FX EDIT</button><label>Level <input id="sampleLevel" type="range" min="0" max="150" value="100"></label><label>Voice EQ <input id="sampleVoiceEQ" type="checkbox"></label><label>Comp <input id="sampleComp" type="range" min="1" max="12" value="3"></label></div>
  <div class="hmeter"><div id="sampleMeter" class="fill"></div></div><p id="sampleStatus" role="status">Local files are retained. Connect Drive to share MP3 copies across devices.</p>
  <div class="sampleToolbar"><input id="sampleQuery" type="search" placeholder="Search creator, sender, tags, color, dates…"><select id="sampleTypeFilter" aria-label="Filter media type"><option value="">All types</option><option value="voice">Spoken / vocal candidates</option><option value="pattern">Kaleidoscope candidates</option><option value="video">Video</option><option value="audio">Audio</option><option value="link">Missing media</option></select><button id="samplePagePrev">◀</button><span id="sampleCount"></span><button id="samplePageNext">▶</button></div>
  <div class="sampleToolbar"><button id="sampleUnselect">CLEAR SELECTION</button><span id="sampleSelectedCount">0 selected</span><button id="sampleDeleteSelected">DELETE SELECTED</button><button id="samplePrepareSelected">PREPARE SELECTED AUDIO</button><button id="sampleCancel" disabled>CANCEL JOB</button><button id="sampleClearQueue" disabled>CLEAR QUEUE</button><span id="sampleQueueSummary" hidden></span></div><div id="samplesList"></div><details class="sampleImportTools"><summary>Library tools</summary><div class="sampleToolbar"><label>Import folder <input id="sampleFolder" type="file" webkitdirectory multiple></label><label>Import catalog JSON <input id="sampleJSON" type="file" multiple accept=".json,application/json"></label><button id="sampleExport">BACKUP METADATA</button><button id="sampleBackupFolder">BACKUP TO FOLDER</button><button id="samplePersist">KEEP STORAGE</button><input id="sampleAttach" type="file" accept="audio/*,video/*" hidden></div></details><div id="sampleDetails" class="sampleDetails" hidden></div>
 `;
 setupMetadata();
 byId('sampleHostToggle').onclick=async()=>{const b=byId('sampleHostToggle');b.disabled=true;try{await toggleHost()}catch(e){hostStatus(e.message)}finally{b.disabled=false}};
 byId('sampleDriveConnect').onclick=connectDrive;byId('sampleDriveSync').onclick=()=>void syncDrive();loadDriveAuth();
 const action=fn=>()=>{try{return Promise.resolve(fn()).catch(e=>message(e.message))}catch(e){message(e.message)}};
 byId('sampleFiles').onchange=action(async()=>{const f=[...byId('sampleFiles').files];byId('sampleFiles').value='';await importFiles(f)});
 byId('sampleFolder').onchange=action(async()=>{const all=[...byId('sampleFolder').files];byId('sampleFolder').value='';const manifest=all.filter(f=>/^(GE-private-sample-metadata|ge-messenger-links|GE-prepared-samples)\.json$/i.test(f.name));if(manifest.length>1)throw Error('Select one backup folder, not several');if(manifest.length){await importJSON(manifest);if(cancelRequested)return}const files=all.filter(f=>/\.(wav|mp3|m4a|aac|mp4|mov|webm|m4v|flac|ogg|mkv)$/i.test(f.name));if(files.length)await importFiles(files)});
 byId('sampleJSON').onchange=action(async()=>{const f=[...byId('sampleJSON').files];byId('sampleJSON').value='';await importJSON(f)});
 byId('sampleAttach').onchange=action(async()=>{const f=[...byId('sampleAttach').files];byId('sampleAttach').value='';if(selected&&f.length)await importFiles(f.slice(0,1),selected)});
 byId('sampleAddURL').onclick=action(addLink);
 byId('sampleQuickToggle').onclick=()=>{mix.quick=!mix.quick;persistMix();syncQuick()};
 byId('quickSampleGo').onclick=action(findNumber);byId('quickSampleNumber').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();byId('quickSampleGo').click()}};
 byId('quickSamplePlay').onclick=action(play);byId('quickSamplePrev').onclick=action(()=>adjacent(-1));byId('quickSampleNext').onclick=action(()=>adjacent(1));
 byId('quickSampleShuffle').onclick=()=>{mix.shuffle=!mix.shuffle;persistMix();syncQuick()};
 byId('quickSampleAuto').onclick=action(async()=>{if(autoEnabled){autoEnabled=false;if(autoPlaying)stop();syncQuick();return}await A.ensure();autoEnabled=true;syncQuick();autoTick()});
 byId('sampleTrackPolicy').onchange=()=>{const key=trackPath(radioSnapshot);if(!key)return;const value=byId('sampleTrackPolicy').value;if(value)trackPolicies[key]=value;else delete trackPolicies[key];try{localStorage.setItem('GEStudioTrackSamplePolicyV1',JSON.stringify(trackPolicies))}catch(_){}autoTick()};
 syncQuick();byId('sampleRack').onclick=()=>A.openFX('sample');byId('samplePlay').onclick=action(play);byId('sampleStop').onclick=stop;byId('samplePrev').onclick=action(()=>adjacent(-1));byId('sampleNext').onclick=action(()=>adjacent(1));
 byId('sampleLevel').oninput=()=>setLevel(byId('sampleLevel').value);byId('sampleVoiceEQ').onchange=()=>{const c=A.channelSettings('sample');c.filterOn=byId('sampleVoiceEQ').checked;c.frequency=c.filterOn?31:0;A.applyFX('sample');syncFX()};
 byId('sampleComp').oninput=()=>{A.channelSettings('sample').compStrength=(Number(byId('sampleComp').value)-1)/.11;A.applyFX('sample');syncFX()};syncFX();
 for(const id of ['sampleQuery','sampleTypeFilter'])byId(id).oninput=()=>{page=0;render()};byId('samplePagePrev').onclick=()=>{page--;render()};byId('samplePageNext').onclick=()=>{page++;render()};
 byId('sampleUnselect').onclick=()=>{if(!busy){marked.clear();render()}};
 byId('sampleDeleteSelected').onclick=action(()=>deleteSamples([...marked]));byId('samplePrepareSelected').onclick=action(prepareSelected);byId('sampleCancel').onclick=()=>{if(busy){cancelRequested=true;if(linkAbort)linkAbort.abort();message('Stopping after the current file or catalog batch…');render()}};
 byId('sampleClearQueue').onclick=()=>{if(!busy){pending=[];render()}};
 byId('sampleBackupFolder').hidden=!window.showDirectoryPicker;byId('sampleBackupFolder').onclick=action(backupFolder);
 byId('samplePersist').hidden=!navigator.storage?.persist;byId('samplePersist').onclick=action(async()=>{const kept=await navigator.storage.persist();message(kept?'Persistent browser storage granted. Keep a separate backup.':'Browser did not grant persistent storage; keep a separate backup.')});
 byId('sampleExport').onclick=()=>{const b=new Blob([JSON.stringify({schema:'ge-private-samples-v1',schema_version:1,samples:records},null,2)],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='GE-private-sample-metadata.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);message('Metadata backup downloaded. Original media files are NOT included.')};
 byId('mixSamplePlay').onclick=action(play);byId('mixSampleOpen').onclick=()=>A.view('samples');byId('mixSampleLevel').oninput=()=>setLevel(byId('mixSampleLevel').value);
 setLevel(level);
 setInterval(()=>{if(driveReady()&&!busy&&!driveSyncing)void syncDrive();else if(driveToken&&!driveReady())driveDisconnect('Drive session expired · reconnect')},120000);
}
window.GESamples={openRemote,open:()=>{if(!A.authorized())return;setup();if(!busy)reload().then(()=>{const r=selectedSample();if(r&&!loaded&&!loadingPromise)return loadSample(r.id)}).catch(e=>message(e.message));},
 beforeBroadcast:()=>{if(loaded?.analysis?.collector_id&&loaded.editorState!=='READY')stop()},radioStatus:readRadioStatus,
 getApprovedVideo:async id=>{const r=await get(id);if(!r?.blob)throw Error('Local media required');return r.blob;},
 list:()=>records.map(r=>({...r})),syncAir:syncSampleAir,syncFX};
byId("mixSampleOn").onclick=()=>{sampleOn=!sampleOn;const b=byId("mixSampleOn");b.textContent=sampleOn?"ON":"OFF";b.classList.toggle("on",sampleOn);b.setAttribute("aria-pressed",String(sampleOn));syncSampleAir()};byId("mixSampleCue").onclick=()=>{sampleCue=!sampleCue;byId("mixSampleCue").classList.toggle("on",sampleCue);byId("mixSampleCue").setAttribute("aria-pressed",String(sampleCue));syncSampleAir()};
byId("mixSampleFx").onclick=()=>{const c=A.channelSettings("sample");c.enabled=c.enabled===false;A.applyFX("sample");syncFX();};syncFX();
byId('mixSampleOpen').onclick=()=>A.view('samples');byId('mixSamplePlay').onclick=()=>{A.view('samples');message('Choose a sample first')};
})();





