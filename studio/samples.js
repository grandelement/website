/* Private Studio sample catalog. Authorized local files and direct media links
   share the existing Studio master. Facebook video imports use the authenticated Publisher and shared browser FFmpeg engine. */
(()=>{
'use strict';
const A=window.GEStudioAudio, byId=id=>document.getElementById(id);
const DB='GEStudioSamplesV1', STORE='samples', PAGE=60;
let dbPromise, records=[], selected=null, loaded=null, pending=[], page=0, opened=false, busy=false, objectURL='', generation=0;
let media,source,gain,compressor,analyser,filter,level=100,renderPending=false,cancelRequested=false,linkAbort=null;
const marked=new Set(),MIX_KEY='GEStudioSampleMixV1';
let mix={level:100,voiceEQ:false,ratio:3,lastId:null};
try{const saved=JSON.parse(localStorage.getItem(MIX_KEY)||'{}');mix.level=Math.max(0,Math.min(150,Number(saved.level??100)||0));mix.lastId=typeof saved.lastId==='string'?saved.lastId:null;mix.voiceEQ=saved.voiceEQ===true;mix.ratio=Math.max(1,Math.min(12,Number(saved.ratio)||3));}catch(_){}
level=mix.level;
function persistMix(){try{localStorage.setItem(MIX_KEY,JSON.stringify(mix))}catch(_){}}
function startJob(items){busy=true;cancelRequested=false;pending=items.map(name=>({name,progress:0,status:'Queued',state:'queued'}));render()}
function updateJob(job,p,status,state='running'){Object.assign(job,{progress:p,status,state});render()}
function endJob(){if(cancelRequested)for(const job of pending)if(job.state==='queued')Object.assign(job,{status:'Cancelled',state:'cancelled'});busy=false;render()}

function openDB(){
 if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open(DB,1);
   r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE))d.createObjectStore(STORE,{keyPath:'id'})};
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Close other Studio tabs to open samples'));
 }).catch(e=>{dbPromise=null;throw e});return dbPromise;
}
async function tx(mode,action){
 const d=await openDB();return new Promise((resolve,reject)=>{const t=d.transaction(STORE,mode);let result;try{const r=action(t.objectStore(STORE));if(r)r.onsuccess=()=>result=r.result}catch(e){t.abort();reject(e)}t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(t.error||Error('Sample storage failed'))});
}
const save=r=>tx('readwrite',s=>s.put(r)),remove=id=>tx('readwrite',s=>s.delete(id));
async function saveBatch(batch){
 const d=await openDB();return new Promise((resolve,reject)=>{
   const t=d.transaction(STORE,'readwrite'),store=t.objectStore(STORE);
   t.oncomplete=()=>resolve();t.onerror=t.onabort=()=>reject(t.error||Error('Sample batch storage failed'));
   try{for(const row of batch)store.put(row)}catch(e){try{t.abort()}catch(_){}reject(e)}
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
const message=t=>{for(const id of ['sampleStatus','mixSampleStatus'])if(byId(id))byId(id).textContent=t};
function normalize(x={}){
 const first=(Array.isArray(x.message_sources)?x.message_sources[0]:null)||{};
 return {
   id:uniqueID(),title:str(x.original_title||x.title||x.name||(x.media_file||x.attachment_path||'').split(/[\\/]/).at(-1)||'',220)||'Untitled sample',
   sourceURL:http(x.source_url||x.sourceURL),archiveKey:str(x.archiveKey||x.id||x.attachment_path,500),creator:str(x.creator_display_name||x.creator_name||x.creator||x.creator_handle,180),
   creatorProfile:http(x.creator_profile||x.creatorProfile),creatorEmail:str(x.creator_email||x.creatorEmail,180),credit:str(x.creator_credit||x.credit_line||x.credit,500),
   sender:str(x.messenger_sender||x.sender||first.shared_by,180),senderProfile:http(x.messenger_sender_profile||x.senderProfile),
   sharedAt:str(x.messenger_shared_at||x.sharedAt||first.shared_at,80),
   createdAt:str(x.post_date||x.createdAt,80),sourceFile:str(x.local_media_filename||x.media_file||x.sourceFile||x.attachment_path,500),sourcePath:str(x.attachment_path||x.sourcePath,1000),originalSourceFile:str(x.originalSourceFile,500),
   importedAt:now(),savedAt:str(x.savedAt||x.saved_at,80),description:str(x.description,3000),tags:str(x.tags,500),colors:str(x.colors,500),
   duration:(x.duration_seconds??x.duration)!=null&&Number.isFinite(Number(x.duration_seconds??x.duration))?Number(x.duration_seconds??x.duration):null,
   width:Number(x.width)||null,height:Number(x.height)||null,kind:str(x.kind,30)||'review',manualOrder:Number.isFinite(x.manualOrder)?x.manualOrder:null,
   trimStart:0,trimEnd:null,voice:!!x.voice,voiceState:'Not isolated',rights:'unreviewed',proof:'',notes:str(x.notes,3000),
   occurrences:[...(Array.isArray(x.occurrences)?x.occurrences:[]),...(Array.isArray(x.message_sources)?x.message_sources:[])].slice(0,1000),
   analysis:null,hash:/^[a-f0-9]{64}$/.test(x.sha256||'')?x.sha256:null,blob:null,sourceRecordId:str(x.sourceRecordId,200),sourceHash:str(x.sourceHash,80)
 };
}
const canRadio=r=>!!r&&['radio','both','owned'].includes(r.rights)&&!!str(r.proof,4000)&&!!str(r.credit||r.creator,500);
const canVideo=r=>!!r&&['video','both','owned'].includes(r.rights)&&!!str(r.proof,4000)&&!!str(r.credit||r.creator,500);
async function reload(){
 // Use key cursors rather than copying every media blob into memory for the list.
 const d=await openDB();records=await new Promise((resolve,reject)=>{
   const t=d.transaction(STORE,'readonly'),r=t.objectStore(STORE).openCursor(),out=[];
   r.onsuccess=()=>{const c=r.result;if(c){out.push(compact(c.value));c.continue()}else resolve(out)};r.onerror=()=>reject(r.error);
 });
 page=0;render();showSelection(selectedSample());
}
const get=id=>tx('readonly',s=>s.get(id));
function selectedSample(){return loaded||records.find(r=>r.id===mix.lastId&&playable(r))||null}
function showSelection(r){
 if(r){mix.lastId=r.id;persistMix();}
 else {mix.lastId=null;persistMix();}
 for(const id of ['sampleName','mixSampleName'])if(byId(id)){byId(id).textContent=r?.title||'No sample';byId(id).title=r?.title||''}
 if(byId('sampleRadioRights'))byId('sampleRadioRights').textContent=canRadio(r)?'RADIO CLEARED':'RADIO RIGHTS';
 syncSampleAir(r);
}
function syncSampleAir(r=selectedSample()){const drop=byId('sampleDrop');if(drop){drop.disabled=!A.onAir()&&!canRadio(r);drop.textContent=A.onAir()?'STOP DROP':'DROP TO RADIO';}}
function armSample(r){if(loaded?.id!==r.id){stop();loaded=null;generation++;}showSelection(r);message('Saved locally · 1 new/updated or retained · '+r.title+' · '+(canRadio(r)?'Radio cleared':'Private only — review Radio rights'));}

function matches(){
 const q=(byId('sampleQuery')?.value||'').toLowerCase().trim();
 const sort=byId('sampleSort')?.value||'importedAt';
 const rights=byId('sampleRightsFilter')?.value||'',type=byId('sampleTypeFilter')?.value||'';
 return records.filter(r=>(!rights||r.rights===rights)&&(!type||(type==='voice'?r.voice:type==='pattern'?r.analysis?.pattern?.startsWith('Symmetry'):type==='link'?!playable(r):type==='media'?r.hasMedia:type==='video'?r.kind==='video'||!!r.width:type==='audio'?r.kind==='audio'||(r.hasMedia&&!r.width&&/\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(r.sourceFile||'')):r.kind===type))&&(!q||[r.title,r.sender,r.creator,r.credit,r.tags,r.colors,r.sourceURL,r.description,r.createdAt,r.sharedAt,r.savedAt,r.notes,r.analysis?.pattern,r.sourcePath,(Array.isArray(r.analysis?.speech_segments)?r.analysis.speech_segments.map(x=>x?.text).join(' '):''),r.occurrences?.map(x=>[x.shared_by,x.sender,x.conversation,x.shared_at].join(' ')).join(' ')].join(' ').toLowerCase().includes(q))).sort((a,b)=>{
   if(sort==='duration')return (a.duration??Infinity)-(b.duration??Infinity);
   if(sort==='manualOrder')return (a.manualOrder??Number.MAX_SAFE_INTEGER)-(b.manualOrder??Number.MAX_SAFE_INTEGER)||String(a.id).localeCompare(String(b.id));
   if(['createdAt','sharedAt','importedAt','savedAt'].includes(sort))return String(b[sort]||'').localeCompare(String(a[sort]||''));
   return String(a[sort]||'').localeCompare(String(b[sort]||''),undefined,{numeric:true,sensitivity:'base'});
 });
}
function btn(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b}
function render(){
 if(!opened||renderPending)return;renderPending=true;requestAnimationFrame(()=>{
 renderPending=false;const host=byId('samplesList'),rows=matches();page=Math.max(0,Math.min(page,Math.max(0,Math.ceil(rows.length/PAGE)-1)));host.replaceChildren();
  const active=pending.filter(x=>x.state==='running'||x.state==='queued'),failures=pending.filter(x=>x.state==='failed');
 const completed=pending.length-active.length-failures.length-pending.filter(x=>x.state==='cancelled').length;
 const queue=byId('sampleQueueSummary');queue.hidden=!pending.length;
 queue.textContent=pending.length?completed+' completed · '+failures.length+' failed · '+active.length+' remaining'+(cancelRequested?' · Cancel requested':''):'';
 byId('sampleAddURL').disabled=busy;byId('sampleCancel').disabled=!busy||!active.length;byId('sampleClearQueue').disabled=busy||!pending.length;byId('sampleSelectPage').disabled=busy;byId('sampleUnselect').disabled=busy;
 byId('samplePrepareSelected').disabled=busy||!records.some(r=>marked.has(r.id)&&r.hasMedia);
 byId('sampleSelectedCount').textContent=marked.size+' selected';
 for(const item of [...active,...failures].slice(0,PAGE)){
  const row=document.createElement('div');row.className='sampleRow';const p=document.createElement('progress');p.max=1;p.value=item.progress;const text=document.createElement('span');text.textContent=item.name+' · '+item.status;row.append(p,text);host.append(row);
 }
 for(const r of rows.slice(page*PAGE,(page+1)*PAGE)){
   const row=document.createElement('div');row.className='sampleRow';
   const info=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small');title.textContent=r.title;
   meta.textContent=[r.creator||'Creator unknown',r.sender?'Shared by '+r.sender:'',r.duration!=null?Math.round(r.duration)+' s':'',r.hasMedia?'Local media':directMedia(r.sourceURL)?'Direct media link':'Reference · attach media',r.rights,r.colors].filter(Boolean).join(' · ');
   info.append(title,meta);const load=btn('LOAD',()=>void loadSample(r.id).catch(e=>message(e.message)));load.disabled=!playable(r);
   const check=document.createElement('input');check.type='checkbox';check.checked=marked.has(r.id);check.disabled=busy;check.setAttribute('aria-label','Select '+r.title);check.onchange=()=>{check.checked?marked.add(r.id):marked.delete(r.id);render()};
   const edit=btn('EDIT',()=>void editSample(r.id).catch(e=>message(e.message)));edit.disabled=busy;row.classList.add('sampleRecord');row.append(check,info,load,edit);
   if(byId('sampleSort').value==='manualOrder'){const up=btn('↑',()=>void moveSample(r.id,-1).catch(e=>message(e.message))),down=btn('↓',()=>void moveSample(r.id,1).catch(e=>message(e.message)));up.disabled=busy;down.disabled=busy;row.append(up,down);row.classList.add('sampleOrder')}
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
 startJob(files.map(f=>f.name));let saved=0,failed=0,duplicates=0,importedSample=null;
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
       item.rights='unreviewed';item.proof='';if(loaded?.id===item.id){stop();loaded.rights='unreviewed';loaded.proof=''}
     }
     delete item.restoredWithoutMedia;item.sourceFile=file.name;if(rel&&!item.sourcePath)item.sourcePath=rel;item.blob=file;item.hash=hash;
     const info=await analyzeFile(file,progress);info.kind=info.width&&info.height?'video':file.type.startsWith('audio/')||/\.(wav|mp3|flac|m4a|aac|ogg)$/i.test(file.name)?'audio':'review';const oldAnalysis=item.analysis,oldDuration=item.duration;Object.assign(item,info);if(item.duration==null)item.duration=oldDuration;item.analysis={...(oldAnalysis||{}),...info.analysis};if(!item.tags&&info.analysis?.pattern?.startsWith('Symmetry'))item.tags='kaleidoscope candidate';
     progress(.92,'Saving locally');await save(item);const ix=records.findIndex(r=>r.id===item.id);if(ix>=0)records[ix]=compact(item);else records.push(compact(item));
     saved++;importedSample=compact(item);progress(1,hash?'Saved':'Saved · no hash for large file','done');
   }catch(e){failed++;progress(0,'Failed · '+e.message,'failed')}
 }
 if(files.length===1&&importedSample&&playable(importedSample)&&!A.onAir())armSample(importedSample);else message(saved+' new/updated · '+duplicates+' duplicates · '+failed+' failed'+(cancelRequested?' · Cancelled after current file':'')+'. Keep original files and a metadata backup.');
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
       if(restore&&!existingId){fresh.id=str(x.id,200)||fresh.id;fresh.hash=/^[a-f0-9]{64}$/.test(x.hash||'')?x.hash:null;fresh.restoredWithoutMedia=true;fresh.importedAt=str(x.importedAt,80)||fresh.importedAt;fresh.voice=!!x.voice;fresh.voiceState=str(x.voiceState,140)||fresh.voiceState;fresh.trimStart=Math.max(0,Number(x.trimStart)||0);fresh.trimEnd=Number.isFinite(x.trimEnd)?x.trimEnd:null;if(['radio','video','both','owned','requested'].includes(x.rights)&&str(x.proof,4000)&&(fresh.credit||fresh.creator)){fresh.rights=x.rights;fresh.proof=str(x.proof,4000)}}
       if(existingId){if(!record.blob&&fresh.hash){if(record.hash!==fresh.hash){record.rights='unreviewed';record.proof='';}record.hash=fresh.hash;if(fresh.sourceFile)record.sourceFile=fresh.sourceFile;}for(const k of ['creator','credit','sender','senderProfile','creatorEmail','creatorProfile','sharedAt','createdAt','savedAt','description','sourceFile','sourcePath','tags','colors'])if(!record[k]&&fresh[k])record[k]=fresh[k];const events=new Map([...record.occurrences,...fresh.occurrences].map(e=>[JSON.stringify(e),e]));record.occurrences=[...events.values()].slice(0,1000)}
       // Explicit local offline analysis is accepted; never infer rights.
       if(x.analysis&&typeof x.analysis==='object'&&!record.blob){record.analysis=x.analysis;record.voiceState=str(x.voiceState,140)||record.voiceState;record.trimStart=Math.max(0,Number(x.trimStart)||0);record.trimEnd=Number.isFinite(x.trimEnd)?x.trimEnd:null}
       staged.set(record.id,record);remember(record);added++;
       if(staged.size>=64||i%64===63){await flush();count+=added;added=0;updateJob(job,(i+1)/items.length,'Catalog '+(i+1)+' / '+items.length);await new Promise(r=>setTimeout(r,0))}
     }
     await flush();count+=added;
     updateJob(job,cancelRequested?job.progress:1,cancelRequested?'Cancelled · committed batches retained':'Catalog saved',cancelRequested?'cancelled':'done');
   }catch(e){fail++;updateJob(job,job.progress,'Failed · '+e.message,'failed');message(file.name+' · '+e.message)}
 }
 message('Imported '+count+' metadata records · '+fail+' file errors'+(cancelRequested?' · Cancelled':'')+'. Rights remain unreviewed for new records.');
 }finally{endJob()}
}
async function moveSample(id,delta){
 if(busy)throw Error('Wait for current job');
 const all=records.slice().sort((a,b)=>(a.manualOrder??Number.MAX_SAFE_INTEGER)-(b.manualOrder??Number.MAX_SAFE_INTEGER)||String(a.id).localeCompare(String(b.id))),i=all.findIndex(r=>r.id===id);
 if(i<0||i+delta<0||i+delta>=all.length)return;
 [all[i],all[i+delta]]=[all[i+delta],all[i]];busy=true;
 try{for(let j=0;j<all.length;j+=64){const batch=[];for(let k=j;k<Math.min(j+64,all.length);k++){if(all[k].manualOrder===k)continue;const r=await get(all[k].id);if(r){r.manualOrder=k;batch.push(r)}}if(batch.length)await saveBatch(batch)}await reload();message('Manual order saved locally')}finally{busy=false;render()}
}
async function ensureGraph(){
 await A.ensure();if(media)return;
 const ctx=A.context();if(!ctx||!A.bus())throw Error('Studio audio graph is not ready');media=document.createElement('video');media.preload='metadata';media.playsInline=true;
 source=ctx.createMediaElementSource(media);filter=ctx.createBiquadFilter();filter.type='highpass';filter.frequency.value=mix.voiceEQ?120:10;
 compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-18;compressor.ratio.value=mix.ratio;
 gain=ctx.createGain();gain.gain.value=level/100;analyser=ctx.createAnalyser();analyser.fftSize=256;
 source.connect(filter).connect(compressor).connect(gain).connect(analyser).connect(A.bus());
 media.addEventListener('ended',()=>syncTransport());media.addEventListener('pause',syncTransport);media.addEventListener('play',syncTransport);
 media.addEventListener('timeupdate',()=>{if(loaded&&Number.isFinite(loaded.trimEnd)&&media.currentTime>=loaded.trimEnd){media.pause();media.currentTime=loaded.trimStart||0;}if(byId('samplePosition'))byId('samplePosition').textContent=media.currentTime.toFixed(1)+' s'});
 const bins=new Uint8Array(analyser.fftSize);
 const tick=()=>{analyser.getByteTimeDomainData(bins);let sum=0;for(const v of bins)sum+=((v-128)/128)**2;const db=Math.max(-60,20*Math.log10(Math.sqrt(sum/bins.length)||1e-6));const w=Math.max(0,Math.min(100,(db+60)/60*100))+'%';for(const id of ['sampleMeter','mixSampleMeter'])if(byId(id))byId(id).style.width=w;requestAnimationFrame(tick)};requestAnimationFrame(tick);
}
function syncTransport(){
 const play=media&&!media.paused;for(const id of ['samplePlay','mixSamplePlay'])if(byId(id))byId(id).textContent=play?'PAUSE':'PLAY';
}
function setLevel(v){level=Math.min(150,Math.max(0,Number(v)||0));mix.level=level;persistMix();if(gain)gain.gain.setTargetAtTime(level/100,A.context().currentTime,.015);for(const id of ['sampleLevel','mixSampleLevel'])if(byId(id))byId(id).value=level;if(byId('mixSampleRead'))byId('mixSampleRead').textContent=level+'%'}
async function loadSample(id){
 if(!A.authorized())throw Error('Owner sign-in required');
 const token=++generation,r=await get(id);if(!r)throw Error('Sample not found');if(!r.blob&&!directMedia(r.sourceURL))throw Error('This is a webpage link, not a direct audio file. Attach media or use a direct MP3/M4A/WAV URL.');
 if(A.onAir()&&!canRadio(r))throw Error('Radio permission and credit required before loading this sample on air');
 await ensureGraph();if(token!==generation)return;
 media.pause();if(objectURL)URL.revokeObjectURL(objectURL);objectURL=r.blob?URL.createObjectURL(r.blob):'';loaded=null;
 // Cross-origin media must permit CORS for Web Audio; never pretend silent audio is playing.
 media.crossOrigin='anonymous';const ready=waitMedia(media,'loadedmetadata');media.src=objectURL||r.sourceURL;
 try{await ready}catch(e){media.removeAttribute('src');media.load();throw Error('Media could not load. Use a direct file URL allowing cross-origin audio or attach a local file. '+(e.message||''))}
 if(token!==generation)return;loaded=r;
 if(Number.isFinite(media.duration))media.currentTime=Math.min(r.trimStart||0,Math.max(0,media.duration-.02));
 if(!r.blob&&Number.isFinite(media.duration)&&r.duration!==media.duration){r.duration=media.duration;await save(r);await reload();}
 showSelection(r);syncTransport();message('Loaded · '+r.title+' · '+(canRadio(r)?'Radio use recorded':'Private audition only'));
}
async function play(){
 const chosen=selectedSample();if(!chosen)throw Error('Load a sample from Samples first');
 if(A.onAir()&&!canRadio(chosen))throw Error('This sample is not cleared for Radio');
 await ensureGraph();if(!loaded||loaded.id!==chosen.id)await loadSample(chosen.id);if(!media.paused){media.pause();return}
 if(!A.onAir()&&!(await A.monitor()))throw Error('Enable CUE with headphones to audition privately.');
 if(A.onAir()&&!canRadio(loaded))throw Error('Radio permission and credit required');
 if(Number.isFinite(loaded.trimEnd)&&media.currentTime>=loaded.trimEnd)media.currentTime=loaded.trimStart||0;
 await media.play();message(A.onAir()?'Sample playing through Studio live master · check Radio reception':'Sample playing through Studio CUE');
}
function stop(){if(media){media.pause();media.currentTime=loaded?.trimStart||0;}syncTransport()}
async function adjacent(dir){const options=matches().filter(r=>playable(r)&&(!A.onAir()||canRadio(r)));if(!options.length)throw Error('No matching playable samples');let i=options.findIndex(r=>r.id===loaded?.id);i=i<0?(dir>0?0:options.length-1):(i+dir+options.length)%options.length;await loadSample(options[i].id)}
async function editSample(id){
 if(busy)throw Error('Wait for current job');
 const r=await get(id);if(!r)throw Error('Sample not found');selected=id;
 const fields=byId('sampleDetails');fields.hidden=false;fields.replaceChildren();
 const editors={};
 const entry=(label,key,type='text',value=r[key])=>{
   const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;
   if(type==='checkbox')input.checked=!!value;else input.value=value??'';if(type==='number'){input.min=0;input.step=.1}
   wrap.append(input);fields.append(wrap);editors[key]=input;
 };
 for(const [label,key,type] of [['Title','title'],['Original creator / speaker','creator'],['Creator profile URL','creatorProfile'],['Creator-provided email','creatorEmail'],['Credit line','credit'],['Messenger sender','sender'],['Shared timestamp','sharedAt'],['Original creation / post date','createdAt'],['Saved timestamp (if known)','savedAt'],['Source URL','sourceURL'],['Tags / subjects','tags'],['Colors','colors'],['Description / visible text','description','textarea'],['Notes','notes','textarea'],['Trim start (s)','trimStart','number'],['Trim stop (s, blank = end)','trimEnd','number'],['Spoken-word / vocal candidate','voice','checkbox'],['Rights evidence / agreed scope','proof','textarea']])entry(label,key,type);
 const rights=document.createElement('select');for(const [v,l] of [['unreviewed','Unreviewed · private only'],['requested','Permission requested'],['radio','Approved Radio'],['video','Approved Video'],['both','Approved Radio and Video'],['owned','Owned / fully authorized']])rights.append(new Option(l,v));rights.value=r.rights;const label=document.createElement('label');label.textContent='Permission status';label.append(rights);fields.append(label);
 const analysis=document.createElement('div');analysis.textContent='Voice: '+r.voiceState+' · '+(r.analysis?.pattern||'Pattern not assessed')+' · '+(Array.isArray(r.analysis?.frames)?r.analysis.frames:[]).map(f=>Number(f.time).toFixed(1)+'s '+(Array.isArray(f.colors)?f.colors.join('/'):'')).join(' | ')+' · '+(r.occurrences?.length||0)+' source events';fields.append(analysis);
 const speech=r.analysis?.speech_segments;
 if(Array.isArray(speech)&&speech.length){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Speech timecodes · automated, review before use';details.append(summary);const transcript=document.createElement('textarea');transcript.readOnly=true;transcript.rows=8;transcript.value=speech.map(seg=>Number(seg.start).toFixed(2)+'–'+Number(seg.end).toFixed(2)+' s · '+str(seg.text,1000)).join('\n');details.append(transcript);fields.append(details)}

 const saveBtn=btn('SAVE METADATA',async()=>{
   try{
    if(busy)throw Error('Wait for current job');const next=await get(id);if(!next)throw Error('Sample was removed');
    for(const [key,input] of Object.entries(editors)){let v=input.type==='checkbox'?input.checked:input.type==='number'?(input.value===''?null:Number(input.value)):str(input.value,3000);if(['creatorProfile','sourceURL'].includes(key))v=http(v);next[key]=v;}
    next.trimStart=next.trimStart||0;
    if(!Number.isFinite(next.trimStart)||next.trimStart<0||next.trimEnd!=null&&(!Number.isFinite(next.trimEnd)||next.trimEnd<=next.trimStart)||next.duration!=null&&(next.trimStart>=next.duration||next.trimEnd!=null&&next.trimEnd>next.duration+.01))throw Error('Invalid trim boundaries');
    next.rights=rights.value;if(['radio','video','both','owned'].includes(next.rights)&&(!next.proof||!(next.credit||next.creator)))throw Error('Enter permission evidence and creator/credit before approval.');
    if(loaded?.id===id&&A.onAir()&&!canRadio(next))stop();
    await save(next);if(loaded?.id===id)loaded=next;
    await reload();message('Metadata saved locally');
   }catch(e){message(e.message)}
 });
 fields.append(saveBtn,btn('PREPARE AUDIO',()=>void prepareAudio(id).catch(e=>message(e.message))),btn('USE VIDEO BACKGROUND',async()=>{try{const fresh=await get(id);if(!canVideo(fresh)||!fresh.blob)throw Error('Video permission, credit and local media required');if(!/^(video|image)\//.test(fresh.blob.type))throw Error('Select a video/image media file');A.view('video');await loadVideoStudio();if(!window.GE_VIDEO_CREATOR)throw Error('Video Creator unavailable');window.GE_VIDEO_CREATOR.useBackground(fresh.blob,fresh.title)}catch(e){message(e.message)}}),btn('ATTACH MEDIA',()=>{byId('sampleAttach').click()}),btn('PERMISSION REQUEST',()=>{
   const name=editors.creator.value||'there',title=editors.title.value,link=editors.sourceURL.value;
   const body='Hi '+name+',\n\nMay Grand Element use “'+title+'”'+(link?' ('+link+')':'')+' in our online Radio and/or music videos? We would credit you as you request. Please let us know which uses you allow, whether editing/voice extraction and monetization are permitted, any limitations, and the exact credit you prefer. We will not broadcast or publish until permission is confirmed.\n\nScott · Grand Element';
   const area=byId('samplePermissionDraft');area.hidden=false;area.value=body;area.focus();area.select();const mail=byId('sampleMail');const email=editors.creatorEmail.value.trim();mail.hidden=!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);if(!mail.hidden)mail.href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent('Permission request · Grand Element')+'&body='+encodeURIComponent(body);
 }),btn('DELETE',async()=>{if(busy){message('Wait for current job');return}if(!confirm('Remove this sample and its local copy? Keep your original file.'))return;if(loaded?.id===id){stop();generation++;loaded=null;media.removeAttribute('src');media.load();if(objectURL)URL.revokeObjectURL(objectURL);objectURL='';byId('sampleName').textContent=byId('mixSampleName').textContent='No sample'}await remove(id);marked.delete(id);selected=null;fields.hidden=true;await reload()}));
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
  const output={...parent,id:id2,title,archiveKey:'',sourceRecordId:id,sourceHash:parent.hash||'',sourceFile:file.name,sourcePath:'',blob:file,hash:await fileHash(file),duration:frames/rate,width:null,height:null,kind:'audio',trimStart:0,trimEnd:null,voice:true,voiceState:'Audio extracted; quiet edges trimmed. Not voice isolated.',rights:'unreviewed',proof:'',importedAt:now(),analysis:{...(parent.analysis||{}),source_trim_start:start/rate,source_trim_end:end/rate,original_duration:audio.duration,source_record:id,method:'local PCM RMS edge trim; no speech detection'}};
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
 const input=byId('sampleURL'),u=http(input.value);
 if(!u)throw Error('Enter a valid source link');
 if(busy)throw Error('Wait for current job');
 const existing=records.find(r=>r.sourceURL===u);
 if(existing?.hasMedia){await loadSample(existing.id);input.value='';return}
 if(facebookLink(u)){
  if(!byId('sampleLinkPermission').checked)throw Error('Confirm that this is your own or authorized non-music video before importing.');
  startJob(['Facebook video']);const job=pending[0];linkAbort=new AbortController();
  const timer=setTimeout(()=>linkAbort?.abort(),300000);
  let engine=null;
  try{
   updateJob(job,.08,'Retrieving authorized Facebook video');message('Retrieving video through the secure GE owner service…');
   let response;
   try{response=await A.ownerAPI('/manage/sample-link',{method:'POST',body:JSON.stringify({url:u,authorized:true,metaToken:byId('sampleMetaToken').value.trim()||undefined}),signal:linkAbort.signal});}
   catch(e){if(cancelRequested)throw Error('Import cancelled');if(e.name==='AbortError')throw Error('Import timed out');throw Error('GE media service unavailable. Check connection and retry.')}
   if(!response.ok){const error=await response.json().catch(()=>({}));if(response.status===428)byId('sampleAdvanced').open=true;throw Error(error.error||'Facebook import failed (HTTP '+response.status+').')}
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
    const code=await engine.exec(['-i','source.mp4','-map','0:a:0','-vn','-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','96k','-t','180','sample.mp3']);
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
   updateJob(job,.92,'Saving MP3 to sample library');await save(item);await reload();input.value='';
   updateJob(job,1,'MP3 saved','done');
   if(A.onAir()){message('MP3 saved. Stop broadcasting to audition this unreviewed sample.');return}
   await loadSample(item.id);message('MP3 saved and loaded. Press PLAY to audition privately.');
  }catch(e){updateJob(job,0,e.message,cancelRequested?'cancelled':'failed');throw e}
  finally{engine?.terminate();clearTimeout(timer);linkAbort=null;endJob()}
  return;
 }
 if(!directMedia(u))throw Error('This webpage is not a downloadable media link. Use a direct audio/video URL or import an authorized file.');
 // Preserve the existing direct-media playback path; do not create empty webpage records.
 const title=decodeURIComponent(new URL(u).pathname.split('/').pop()||'Sample').replace(/\.[a-z0-9]+$/i,'').replace(/[-_]+/g,' ').trim()||'Sample';
 const item=existing?await get(existing.id):normalize({source_url:u,title});
 if(!existing)await save(item);
 try{await loadSample(item.id);input.value='';await reload();message('Direct media loaded. Press PLAY to audition privately.');}
 catch(e){if(!existing)await remove(item.id);await reload();throw e}
}
function setup(){
 if(opened)return;opened=true;
 byId('studioSamplesHost').innerHTML=`
  <div class="sampleToolbar"><label>Import media <input id="sampleFiles" type="file" multiple accept="audio/*,video/*,.wav,.mp3,.m4a,.mp4,.mov,.webm,.flac"></label><label>Import folder <input id="sampleFolder" type="file" webkitdirectory multiple></label><label>Import catalog JSON <input id="sampleJSON" type="file" multiple accept=".json,application/json"></label><button id="sampleExport">BACKUP METADATA</button><button id="sampleBackupFolder">BACKUP TO FOLDER</button><button id="samplePersist">KEEP STORAGE</button><input id="sampleAttach" type="file" accept="audio/*,video/*" hidden></div>
  <div class="sampleToolbar"><input type="url" id="sampleURL" placeholder="Paste video or audio link"><button id="sampleAddURL">ADD LINK</button><label><input id="sampleLinkPermission" type="checkbox"> Own / authorized non-music video</label></div><details id="sampleAdvanced"><summary>Advanced</summary><div class="sampleToolbar"><label>Meta access token (optional, this page only) <input type="password" id="sampleMetaToken" autocomplete="off" placeholder="Token if required"></label><a href="/video-studio/SAMPLE-LINK-SETUP.md" target="_blank" rel="noopener">Facebook access setup</a><a href="/video-studio/ge-messenger-collector.user.js" target="_blank" rel="noopener">Messenger collector</a><a href="/video-studio/MESSENGER-IMPORT.md" target="_blank" rel="noopener">Archive import</a></div></details>
  <div class="sampleTransport"><strong id="sampleName">No sample loaded</strong><button id="samplePrev">◀</button><button id="samplePlay">PLAY</button><button id="sampleStop">STOP</button><button id="sampleNext">▶</button><span id="samplePosition">0.0 s</span><button id="sampleRadioRights">RADIO RIGHTS</button><button id="sampleDrop" disabled>DROP TO RADIO</button><label>Level <input id="sampleLevel" type="range" min="0" max="150" value="100"></label><label>Voice EQ <input id="sampleVoiceEQ" type="checkbox"></label><label>Comp <input id="sampleComp" type="range" min="1" max="12" value="3"></label></div>
  <div class="hmeter"><div id="sampleMeter" class="fill"></div></div><p id="sampleStatus" role="status">Imported files are stored on this device. For radio, review rights, then DROP TO RADIO.</p>
  <div class="sampleToolbar"><input id="sampleQuery" type="search" placeholder="Search creator, sender, tags, color, dates…"><select id="sampleSort" aria-label="Sort samples"><option value="importedAt">Imported newest</option><option value="title">Title A–Z</option><option value="creator">Creator</option><option value="sender">Sender</option><option value="tags">Tags / types</option><option value="colors">Colors</option><option value="duration">Length</option><option value="manualOrder">Manual order</option><option value="sharedAt">Shared date</option><option value="createdAt">Original date</option><option value="savedAt">Saved date</option></select><select id="sampleRightsFilter"><option value="">All permission statuses</option><option value="unreviewed">Unreviewed</option><option value="radio">Radio</option><option value="video">Video</option><option value="both">Radio and video</option><option value="owned">Owned</option></select><select id="sampleTypeFilter" aria-label="Filter media type"><option value="">All types</option><option value="voice">Spoken / vocal candidates</option><option value="pattern">Kaleidoscope candidates</option><option value="video">Video</option><option value="audio">Audio</option><option value="link">Missing media</option></select><button id="samplePagePrev">◀</button><span id="sampleCount"></span><button id="samplePageNext">▶</button></div>
  <div class="sampleToolbar"><button id="sampleSelectPage">SELECT PAGE</button><button id="sampleUnselect">CLEAR SELECTION</button><span id="sampleSelectedCount">0 selected</span><button id="samplePrepareSelected">PREPARE SELECTED AUDIO</button><button id="sampleCancel" disabled>CANCEL JOB</button><button id="sampleClearQueue" disabled>CLEAR QUEUE</button><span id="sampleQueueSummary" hidden></span></div><div id="samplesList"></div><div id="sampleDetails" class="sampleDetails" hidden></div><textarea id="samplePermissionDraft" rows="7" hidden></textarea><a id="sampleMail" hidden>OPEN EMAIL DRAFT</a>
 `;
 const action=fn=>()=>Promise.resolve().then(fn).catch(e=>message(e.message));
 byId('sampleFiles').onchange=action(async()=>{const f=[...byId('sampleFiles').files];byId('sampleFiles').value='';await importFiles(f)});
 byId('sampleFolder').onchange=action(async()=>{const all=[...byId('sampleFolder').files];byId('sampleFolder').value='';const manifest=all.filter(f=>/^(GE-private-sample-metadata|ge-messenger-links|GE-prepared-samples)\.json$/i.test(f.name));if(manifest.length>1)throw Error('Select one backup folder, not several');if(manifest.length){await importJSON(manifest);if(cancelRequested)return}const files=all.filter(f=>/\.(wav|mp3|m4a|aac|mp4|mov|webm|m4v|flac|ogg|mkv)$/i.test(f.name));if(files.length)await importFiles(files)});
 byId('sampleJSON').onchange=action(async()=>{const f=[...byId('sampleJSON').files];byId('sampleJSON').value='';await importJSON(f)});
 byId('sampleAttach').onchange=action(async()=>{const f=[...byId('sampleAttach').files];byId('sampleAttach').value='';if(selected&&f.length)await importFiles(f.slice(0,1),selected)});
 byId('sampleAddURL').onclick=action(addLink);
 byId('sampleRadioRights').onclick=action(async()=>{const r=selectedSample();if(!r)throw Error('Load a sample first');await editSample(r.id)});byId('sampleDrop').onclick=action(async()=>{const r=selectedSample();if(!A.onAir()&&!canRadio(r))throw Error('Record Radio permission and credit first');A.requestDrop();});byId('samplePlay').onclick=action(play);byId('sampleStop').onclick=stop;byId('samplePrev').onclick=action(()=>adjacent(-1));byId('sampleNext').onclick=action(()=>adjacent(1));
 byId('sampleLevel').oninput=()=>setLevel(byId('sampleLevel').value);byId('sampleVoiceEQ').checked=mix.voiceEQ;byId('sampleVoiceEQ').onchange=action(async()=>{mix.voiceEQ=byId('sampleVoiceEQ').checked;persistMix();if(filter)filter.frequency.setTargetAtTime(mix.voiceEQ?120:10,A.context().currentTime,.05)});
 byId('sampleComp').value=mix.ratio;byId('sampleComp').oninput=()=>{mix.ratio=Number(byId('sampleComp').value);persistMix();if(compressor)compressor.ratio.value=mix.ratio};
 for(const id of ['sampleQuery','sampleSort','sampleRightsFilter','sampleTypeFilter'])byId(id).oninput=()=>{page=0;render()};byId('samplePagePrev').onclick=()=>{page--;render()};byId('samplePageNext').onclick=()=>{page++;render()};
 byId('sampleSelectPage').onclick=()=>{if(!busy){matches().slice(page*PAGE,(page+1)*PAGE).forEach(r=>marked.add(r.id));render()}};
 byId('sampleUnselect').onclick=()=>{if(!busy){marked.clear();render()}};
 byId('samplePrepareSelected').onclick=action(prepareSelected);byId('sampleCancel').onclick=()=>{if(busy){cancelRequested=true;if(linkAbort)linkAbort.abort();message('Stopping after the current file or catalog batch…');render()}};
 byId('sampleClearQueue').onclick=()=>{if(!busy){pending=[];render()}};
 byId('sampleBackupFolder').hidden=!window.showDirectoryPicker;byId('sampleBackupFolder').onclick=action(backupFolder);
 byId('samplePersist').hidden=!navigator.storage?.persist;byId('samplePersist').onclick=action(async()=>{const kept=await navigator.storage.persist();message(kept?'Persistent browser storage granted. Keep a separate backup.':'Browser did not grant persistent storage; keep a separate backup.')});
 byId('sampleExport').onclick=()=>{const b=new Blob([JSON.stringify({schema:'ge-private-samples-v1',schema_version:1,samples:records},null,2)],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='GE-private-sample-metadata.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000);message('Metadata backup downloaded. Original media files are NOT included.')};
 byId('mixSamplePlay').onclick=action(play);byId('mixSampleOpen').onclick=()=>A.view('samples');byId('mixSampleLevel').oninput=()=>setLevel(byId('mixSampleLevel').value);
 setLevel(level);
}
window.GESamples={open:()=>{if(!A.authorized())return;setup();if(!busy)reload().catch(e=>message(e.message));},
 beforeBroadcast:()=>{if(loaded&&!canRadio(loaded)){stop();message('Unreviewed sample stopped before public broadcast.');}},
 getApprovedVideo:async id=>{const r=await get(id);if(!canVideo(r)||!r.blob)throw Error('Video permission and local media required');return r.blob;},
 list:()=>records.map(r=>({...r})),syncAir:syncSampleAir,canRadio,canVideo};
byId('mixSampleOpen').onclick=()=>A.view('samples');byId('mixSamplePlay').onclick=()=>{A.view('samples');message('Choose a sample first')};
})();
