// One owner session and one song catalog. Browser rendering handles only owner-selected local files.
(()=>{
 'use strict';
 const $=id=>document.getElementById('brVideo'+id), C=window.GEVideoCatalog;
 if(!$('Controls')||!C)return;
 let paths=[],settings=null,requested=false,selection=new Set(),busy=false,controller=null,resultURL=null;
 const DEFAULT_ICON='/ge-images/images/favicon-square.jpg';
 const iconPresets={sun:[DEFAULT_ICON,true],ship:['/ge-images/images/ge-logo-4-cutout.png',false],comet:['/ge-images/images/ge-logo-3-transparent.png',false],album:[null,true],library:[null,true],local:[null,true]};
 let inventory=[],inventoryRequest=null,previewController=null,previewTimer=0;
 let labSchema=null,labDrafts={},labRevision=0,liveSession=null,automatedSnapshot=null;
 const EQ=window.GEVideoEQPresets;
 if(!EQ){$('Status').textContent='EQ preset module unavailable. Reload Back Room.';return;}
 let presetState=EQ.cleanStore({version:1,presets:[],defaultSnapshot:null}),presetReadError='';
 const undoStack=[];let savingStudio=false,restoringUndo=false;
 try{presetState=EQ.read();}catch(e){presetReadError='Saved EQ presets could not be read: '+e.message;}
 const labMode=()=>$('Effect').value==='rainbow-aurora'?$('LabLayer').value:$('Effect').value;
 const liveEdits=()=>({revision:labRevision,effect:$('Effect').value,reach:num('Reach',1,100),overrides:labDrafts,blend:$('Blend').value});
 function presetMessage(message){$('PresetStatus').textContent=message;}
 function getPreset(key){
   if(key==='builtin')return EQ.builtIn();
   if(key==='builtin:spectrum'||key==='builtin:aurora')return {effect:key.split(':')[1],reach:100,blend:'radio',overrides:{}};
   const match=/^custom:(\d+)$/.exec(key||'');return match?presetState.presets[Number(match[1])]?.snapshot:null;
 }
 function populatePresets(selected, target){
   const old=selected??$('PresetSelect').value,other=target??$('MorphTarget').value;
   for(const id of ['PresetSelect','MorphTarget']){
     const el=$(id);el.replaceChildren(new Option('Spectrum · Rainbow','builtin'),new Option('Spectrum · Water','builtin:spectrum'),new Option('Aurora','builtin:aurora'));
     presetState.presets.forEach((item,i)=>el.add(new Option(item.name,'custom:'+i)));
     const wanted=id==='PresetSelect'?old:other;
     if([...el.options].some(o=>o.value===wanted))el.value=wanted;
   }
   renderPresetList();
 }
 function snapshot(){
   if(automatedSnapshot)return EQ.clean(automatedSnapshot);
   const overrides={};
   for(const mode of ['rainbow','spectrum','aurora']){
     const base=settings?.visual?.sunEQ?.profiles?.[mode]||{},draft=labDrafts[mode]||{};
     const fields=labSchema?.[mode]||Object.keys(base).filter(k=>typeof base[k]==='number').map(key=>({key,base:base[key]}));
     overrides[mode]={...draft};
     for(const field of fields)if(Number.isFinite(draft[field.key]??field.base))overrides[mode][field.key]=draft[field.key]??field.base;
   }
   return EQ.clean({effect:$('Effect').value,reach:num('Reach',1,100),blend:$('Blend').value,overrides});
 }
 function writePresets(next,message){
   try{presetState=EQ.write(next);populatePresets();presetMessage(message);return true;}
   catch(e){presetMessage('Could not save EQ presets: '+e.message+'. Export a backup if storage is unavailable.');return false;}
 }
 function recordUndo(){
   if(restoringUndo)return;
   try{
     const point={eq:snapshot(),store:EQ.clone(presetState),morph:$('Morph').checked,target:$('MorphTarget').value};
     if(JSON.stringify(point)===JSON.stringify(undoStack.at(-1)))return;
     undoStack.push(point);if(undoStack.length>50)undoStack.shift();$('Undo').disabled=false;
   }catch(_){}
 }
 function renderPresetList(){
   const host=$('PresetList');host.replaceChildren();
   for(const [key,name] of [['builtin','Spectrum · Rainbow'],['builtin:spectrum','Spectrum · Water'],['builtin:aurora','Aurora']]){
     const row=document.createElement('div');row.className='brEQPresetRow';
     const title=document.createElement('span');title.textContent=name+' · Built-in';
     const b=document.createElement('button');b.type='button';b.textContent='LOAD';b.onclick=presetAction(()=>{recordUndo();$('PresetSelect').value=key;applySnapshot(getPreset(key));presetMessage('Loaded '+name);});row.append(title,b);host.append(row);
   }
   if(!presetState.presets.length){const note=document.createElement('p');note.textContent='Name the current EQ and SAVE PRESET to add a custom look.';host.append(note);}

   presetState.presets.forEach((item,i)=>{
     const row=document.createElement('div');row.className='brEQPresetRow';
     const name=document.createElement('span');name.textContent=item.name+' · '+({spectrum:'Spectrum / Water',rainbow:'Spectrum / Rainbow',aurora:'Aurora','rainbow-aurora':'Spectrum + Aurora'})[item.snapshot.effect];
     const control=(text,handler)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=presetAction(handler);row.append(b);return b;};
     row.append(name);control('LOAD',()=>{recordUndo();$('PresetSelect').value='custom:'+i;applySnapshot(item.snapshot);presetMessage('Loaded '+item.name);});
     const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=item.public;box.disabled=item.snapshot.blend!=='radio';box.setAttribute('aria-label','Public Radio: '+item.name);label.append(box,document.createTextNode('Public Radio'));row.append(label);
     box.onchange=()=>{recordUndo();const next=EQ.clone(presetState);next.presets[i].public=box.checked;if(!writePresets(next,'Public selection staged. Press PUBLISH TO GITHUB at the top to publish.'))box.checked=item.public;};
     control('DELETE',()=>{$('PresetSelect').value='custom:'+i;$('DeletePreset').click();});
     host.append(row);
   });
 }
 const studioFields=['Background','BackgroundLibrary','Fit','Size','Fps','Icon','IconLibrary','RoundLogo','IconSize','Intro','IntroFade','Title','TitleTime','OutroMode','Outro','OutroZoom','OutroHold','OutroFade','OutroSettle','Universe','UniverseDuration','UniverseSpeed','UniverseHoldLinks','UniverseView','UniverseTiles','UniverseMotion','UniverseQR','Format','Folder','Morph','MorphTime','MorphRepeat','HueDrift','HueTime','LabLayer'];
 function studioValues(){
   const result={};
   for(const id of studioFields){const el=$(id);if(el.type==='checkbox')result[id]=el.checked;else if(el.type==='number'||el.type==='range'){num(id,Number(el.min),Number(el.max));result[id]=el.value;}else result[id]=el.value;}
   // File inputs cannot be restored securely across refresh. Keep their selected
   // mode explicit, so the user knows to reselect the file.
   result.MorphTargetName=presetState.presets[Number($('MorphTarget').value.match(/^custom:(\d+)$/)?.[1])]?.name||'';result.MorphTargetBuiltin=$('MorphTarget').value.startsWith('builtin')?$('MorphTarget').value:'builtin';
   return result;
 }
 function restoreStudio(){
   const studio=presetState.studio||{};
   for(const id of studioFields){
     const el=$(id),v=studio[id];
     if(el.type==='checkbox'){if(typeof v==='boolean')el.checked=v;}
     else if(el.type==='number'||el.type==='range'){if(typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))&&Number(v)>=Number(el.min)&&Number(v)<=Number(el.max))el.value=v;}
     else if(typeof v==='string'&&[...el.options].some(o=>o.value===v))el.value=v;
   }
   const target=presetState.presets.findIndex(p=>p.name===studio.MorphTargetName);
   $('MorphTarget').value=target>=0?'custom:'+target:([...$('MorphTarget').options].some(o=>o.value===studio.MorphTargetBuiltin)?studio.MorphTargetBuiltin:'builtin');
   $('IconSizeValue').value=$('IconSize').value+'%';
   $('MorphOptions').hidden=!$('Morph').checked;$('HueOptions').hidden=!$('HueDrift').checked;
   syncEndLayout();
   $('OutroMode').dispatchEvent(new Event('change'));artworkFields();checkMorphCompatibility();updateLab();
 }
 const publicList=()=>EQ.cleanPublic(presetState.presets.filter(p=>p.public).map(({name,snapshot})=>({name,snapshot})));
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function syncPublishedEQ(){
   const remote=EQ.cleanPublished(settings?.visual?.sunEQ?.namedPresets),base=presetState.publicBase;
   // Do not overwrite a locally staged publication or a concurrent owner edit.
   if(base!==null&&!equal(publicList(),base)){if(!equal(base,remote))presetMessage('Public EQ changed elsewhere. Export your presets and review the new published list before saving.');return;}
   const next=EQ.clone(presetState);
   for(const p of next.presets)p.public=false;
   for(const remoteItem of remote){
     const index=next.presets.findIndex(p=>p.name===remoteItem.name);
     if(index<0)next.presets.push({...remoteItem,public:true});
     else if(equal(next.presets[index].snapshot,remoteItem.snapshot))next.presets[index].public=true;
     else{
       const old=next.presets[index];let n=1;do{old.name=remoteItem.name.slice(0,60)+' (local '+n+++')';}while(next.presets.some((p,j)=>j!==index&&p.name===old.name));
       next.presets.push({...remoteItem,public:true});
     }
   }
   next.publicBase=remote;
   if(!equal(next,presetState))writePresets(next,'Published Radio EQ list synchronized.');
 }
 async function saveStudio(publishPublic=false){
   if(busy||requested||savingStudio)throw Error('Video Studio is busy. Wait until it finishes.');
   savingStudio=true;
   try{
     const next=EQ.clone(presetState);next.defaultSnapshot=snapshot();next.studio=studioValues();next.studio.IconScaleBasis='200';
     if(!writePresets(next,'Video Studio settings saved on this device.'))throw Error('Browser storage failed; settings not saved.');
     if(!publishPublic)return {ok:true};
     const desired=publicList(),base=presetState.publicBase;
     if(equal(desired,base??[]))return {ok:true};
     if(!settings)throw Error('Studio saved locally; owner connection required to publish public EQ.');
     const latest=await call(),visual=latest.settings?.visual;
     if(!visual?.sunEQ)throw Error('Studio saved locally, but public Radio EQ settings unavailable.');
     if(!equal(EQ.cleanPublished(visual.sunEQ.namedPresets),base??[]))throw Error('Studio saved locally. Public EQ changed elsewhere; no public overwrite.');
     const updated={...visual,sunEQ:{...visual.sunEQ,namedPresets:desired}};
     const saved=await call({method:'POST',body:JSON.stringify({changes:{visual:updated},expected:{visual}})});
     if(!saved.commit)throw Error('Studio saved locally; public commit not confirmed.');
     const proof=await call();if(!equal(EQ.cleanPublished(proof.settings?.visual?.sunEQ?.namedPresets),desired))throw Error('Public EQ readback did not match. Check before retrying.');
     settings=proof.settings;
     const stored=EQ.clone(presetState);stored.publicBase=desired;
     if(!writePresets(stored,'Studio saved · public Radio EQ verified on GitHub.'))throw Error('Radio EQ committed; device confirmation failed.');
     return {ok:true,commit:saved.commit};
   }finally{savingStudio=false;}
 }
 $('Undo').onclick=()=>{
   const before=undoStack.pop();if(!before)return;
   restoringUndo=true;
   try{before.store.publicBase=presetState.publicBase;if(!writePresets(before.store,'Last EQ change undone.'))return;applySnapshot(before.eq);$('MorphTarget').value=before.target;$('Morph').checked=before.morph;$('MorphOptions').hidden=!before.morph;checkMorphCompatibility();}
   finally{restoringUndo=false;$('Undo').disabled=!undoStack.length;}
 };
 // Capture an entire slider gesture, not every animation/input event.
 $('Lab').addEventListener('pointerdown',e=>{if(e.target.matches('input[type=range],#brVideoReach,#brVideoEffect,#brVideoBlend'))recordUndo();});
 $('Lab').addEventListener('keydown',e=>{if(!e.repeat&&e.target.matches('input[type=range],#brVideoReach,#brVideoEffect,#brVideoBlend'))recordUndo();});
 function takeManual(){
   if(automatedSnapshot){labDrafts=EQ.clone(automatedSnapshot.overrides);$('Reach').value=String(Math.round(automatedSnapshot.reach*100)/100);automatedSnapshot=null;}
   if(liveSession&&$('Morph').checked){$('Morph').checked=false;$('MorphOptions').hidden=true;presetMessage('Automatic transition stopped. Manual EQ is now in control.');}
 }
 function checkMorphCompatibility(){
   const target=getPreset($('MorphTarget').value);
   if($('Morph').checked&&target&&(target.effect!==$('Effect').value||target.blend!==$('Blend').value)){$('Morph').checked=false;$('MorphOptions').hidden=true;presetMessage('Transition disabled because the effect or blend changed. Choose a compatible preset to enable it again.');}
 }
 function applySnapshot(raw,initial=false){
   const value=EQ.clean(raw);if(!initial)takeManual();
   $('Effect').value=value.effect;$('Reach').value=String(value.reach);$('Blend').value=value.blend;labDrafts=EQ.clone(value.overrides);
   labRevision++;updateLab();if(!initial){checkMorphCompatibility();if(!liveSession)queuePreview();}
 }
 function paintAutomation(value){
   automatedSnapshot=value;
   // Update the existing sliders in place. Do not rebuild a live mixer or fire input handlers.
   if(document.activeElement!==$('Reach'))$('Reach').value=String(Math.round(value.reach));
   const mode=labMode(),fields=value.overrides?.[mode]||{};
   for(const input of $('LabControls').querySelectorAll('input[data-eq-key]')){
     const n=fields[input.dataset.eqKey];if(!Number.isFinite(n)||document.activeElement===input)continue;
     input.value=String(n);const output=input.parentElement.querySelector('output');if(output)output.textContent=input.value;
   }
 }
 function automationSettings(){
   let morph=null;
   if($('Morph').checked){
     const start=snapshot(),target=getPreset($('MorphTarget').value);
     if(!target)throw Error('Choose a saved transition target.');
     if(start.effect!==target.effect||start.blend!==target.blend)throw Error('Transition target must use the same EQ effect and blend. Load the target, adjust its effect and save another preset.');
     morph={start,target:EQ.clean(target),duration:num('MorphTime',5,600),repeat:$('MorphRepeat').checked};
   }
   return {morph,hueSeconds:$('HueDrift').checked?num('HueTime',10,600):0};
 }
 function updateLab(){
   const mode=labMode(),host=$('LabControls');$('LabLayerLabel').hidden=$('Effect').value!=='rainbow-aurora';
   host.replaceChildren();
   if(!labSchema?.[mode]){host.textContent='Choose a song to load its Sun Lab controls.';return;}
   for(const field of labSchema[mode]){
     const label=document.createElement('label'),name=document.createElement('span'),out=document.createElement('output'),input=document.createElement('input');
     name.textContent=field.label;input.type='range';input.min=field.min;input.max=field.max;input.step=field.step;
     input.value=String(automatedSnapshot?.overrides?.[mode]?.[field.key]??labDrafts[mode]?.[field.key]??field.base);input.dataset.eqKey=field.key;
     input.id='brVideoLab-'+mode+'-'+field.key;label.htmlFor=input.id;
     out.textContent=input.value;out.htmlFor=input.id;
     input.addEventListener('input',()=>{const value=Number(input.value);takeManual();(labDrafts[mode]??={})[field.key]=value;out.textContent=input.value;labRevision++;if(!liveSession)queuePreview();});
     label.append(name,out,input);host.append(label);
   }
 }
 function acceptLab(schema){if(schema&&typeof schema==='object'){labSchema=schema;updateLab();}}
 function updateLiveButtons(){
   const session=liveSession;
   if(session?.rendering){$('Controls').disabled=true;$('Record').hidden=false;$('StopRecord').hidden=true;$('StopPreview').hidden=true;$('Cancel').hidden=false;return;}
   $('Record').hidden=!!session?.active;
   $('StopRecord').hidden=!session?.active;
   $('StopPreview').hidden=!session||!!session.active;
   if(session){$('Record').disabled=!session.ready||session.record;$('StopRecord').disabled=false;}
   else $('Record').disabled=false;
 }
 // Settings tabs change visibility only: never rebuild the preview, mixer or form state.
 const tabs=[...$('Tabs').querySelectorAll('[role="tab"]')];
 function selectVideoTab(tab,focus=false){
   for(const item of tabs){
     const active=item===tab;
     item.setAttribute('aria-selected',String(active));item.tabIndex=active?0:-1;
     document.getElementById(item.getAttribute('aria-controls')).hidden=!active;
   }
   $('SettingsPanels').scrollTop=0;
   if(focus){tab.focus();tab.scrollIntoView({block:'nearest',inline:'nearest'});}
 }
 $('Tabs').addEventListener('click',event=>{
   const tab=event.target.closest('[role="tab"]');
   if(tab&&tabs.includes(tab))selectVideoTab(tab);
 });
 $('Tabs').addEventListener('keydown',event=>{
   const index=tabs.indexOf(event.target);if(index<0)return;
   const next=['ArrowRight','ArrowDown'].includes(event.key)?(index+1)%tabs.length:['ArrowLeft','ArrowUp'].includes(event.key)?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
   if(next<0)return;event.preventDefault();selectVideoTab(tabs[next],true);
 });
 const studioHeader=document.querySelector('#backroomMain > header');
 function measureStudioHeader(){
   const height=studioHeader?.getBoundingClientRect().height||0;
   $('Controls').style.setProperty('--br-video-header-height',Math.ceil(height)+'px');
 }
 if(window.ResizeObserver&&studioHeader)new ResizeObserver(measureStudioHeader).observe(studioHeader);
 window.addEventListener('resize',measureStudioHeader);measureStudioHeader();
 function lockLiveSettings(){
   const locked=new Map();
   const allowed=new Set(['brVideoEffect','brVideoReach','brVideoBlend','brVideoLabLayer','brVideoResetLab','brVideoPresetSelect','brVideoPresetName','brVideoLoadPreset','brVideoSavePreset','brVideoDefaultPreset','brVideoRestoreDefault','brVideoRecord','brVideoStopRecord','brVideoStopPreview']);
   for(const node of $('Controls').querySelectorAll('input,select,button')){
     if(node.id==='brVideoFullscreen'||allowed.has(node.id)||node.closest('#brVideoLabControls,#brVideoTabs'))continue;
     locked.set(node,node.disabled);node.disabled=true;
   }
   return ()=>{for(const [node,was] of locked)node.disabled=was;};
 }
 const fullscreenFrame=$('PreviewFrame'),fullscreenButton=$('Fullscreen');
 function syncFullscreen(){
   const active=document.fullscreenElement===fullscreenFrame;
   fullscreenButton.textContent=active?'EXIT FULLSCREEN':'⛶ FULLSCREEN';
   fullscreenButton.setAttribute('aria-pressed',String(active));
 }
 fullscreenButton.hidden=!document.fullscreenEnabled||!fullscreenFrame.requestFullscreen;
 fullscreenButton.onclick=async()=>{try{
   if(document.fullscreenElement===fullscreenFrame)await document.exitFullscreen();
   else await fullscreenFrame.requestFullscreen();
 }catch(e){$('PreviewStatus').textContent='Fullscreen unavailable: '+e.message;}};
 document.addEventListener('fullscreenchange',syncFullscreen);
 function setProgress(value,label){
   const p=$('Progress');if(value==null)p.removeAttribute('value');else p.value=Math.max(0,Math.min(1,value));
   $('ProgressLabel').textContent=label??(Math.floor(p.value*100)+'%');
 }
 function stage(message,state='working'){
   const el=$('PreviewStatus');el.dataset.state=state;el.textContent=message;
   if(state==='complete')setProgress(1,'100% · COMPLETE');
   else if(state==='error')setProgress(0,'STOPPED');
   else if(message.includes('Finalizing')){const match=message.match(/(\d+)%/);setProgress(.95+.04*(Number(match?.[1]||0)/100),'FINALIZING · '+(match?.[0]||'…'));}
   else if(/Encoding final|Combining original|Verifying completed/.test(message))setProgress(null,'FINALIZING…');
 }
 const MP4_LIB='./vendor/ffmpeg/ffmpeg.js?v=0.12.15';
 const MP4_CORE='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
 let mp4Engine=null,mp4Loading=null;
 function mp4Message(message){const el=$('Mp4Status');if(el)el.textContent=message;}
 async function mp4BlobURL(url,type){const response=await fetch(url,{mode:'cors',signal:AbortSignal.timeout(180000)});if(!response.ok)throw Error('MP4 engine download failed ('+response.status+').');return URL.createObjectURL(new Blob([await response.arrayBuffer()],{type}));}
 async function installMp4(){
   if(mp4Engine)return mp4Engine;
   if(mp4Loading)return mp4Loading;
   mp4Loading=(async()=>{
     mp4Message('Downloading MP4 engine… keep this page open.');
     if(!window.FFmpegWASM?.FFmpeg){
       await new Promise((resolve,reject)=>{
         const script=document.createElement('script');script.src=MP4_LIB;script.onload=resolve;script.onerror=()=>reject(Error('MP4 engine script could not be downloaded.'));document.head.append(script);
       });
     }
     const ffmpeg=new window.FFmpegWASM.FFmpeg();
     const coreURL=await mp4BlobURL(MP4_CORE+'ffmpeg-core.js','text/javascript');
     const wasmURL=await mp4BlobURL(MP4_CORE+'ffmpeg-core.wasm','application/wasm');
     try{await ffmpeg.load({coreURL,wasmURL});}finally{URL.revokeObjectURL(coreURL);URL.revokeObjectURL(wasmURL);}
     mp4Engine=ffmpeg;mp4Message('MP4 engine ready for this session.');return ffmpeg;
   })().catch(error=>{mp4Message('MP4 engine unavailable: '+error.message);throw error;}).finally(()=>{mp4Loading=null;});
   return mp4Loading;
 }
 async function muxFixed({encoded,audioFile,format,first,duration,intro,songDuration,signal,status:report}){
   const ffmpeg=await installMp4();
   if(signal.aborted)throw new DOMException('Video creation cancelled.','AbortError');
   const stamp='ge-'+Date.now(),input=stamp+'.'+encoded.extension,audio=stamp+'-audio',output=stamp+'.'+format;
   const seconds=x=>Math.max(0,x).toFixed(6);
   const start=Math.max(0,first-intro),end=Math.min(songDuration,first+duration-intro),delay=Math.max(0,intro-first);
   const hasSong=end>start;
   let stallTimer,stallReject;const resetStall=()=>{clearTimeout(stallTimer);stallTimer=setTimeout(()=>{ffmpeg.terminate();mp4Engine=null;stallReject?.(Error('Video finalization stopped responding for two minutes. Try 1080p / 30 FPS.'));},120000);};
   const onProgress=({progress:p})=>{resetStall();if(Number.isFinite(p))report('Finalizing '+format.toUpperCase()+' · '+Math.max(0,Math.min(99,Math.round(p*100)))+'%');};
   const cancel=()=>{ffmpeg.terminate();mp4Engine=null;};
   signal.addEventListener('abort',cancel,{once:true});ffmpeg.on('progress',onProgress);
   try{
     await ffmpeg.writeFile(input,new Uint8Array(await encoded.blob.arrayBuffer()));
     if(hasSong)await ffmpeg.writeFile(audio,new Uint8Array(await audioFile.arrayBuffer()));
     const command=['-hide_banner',...(encoded.extension==='h264'?['-r',String(encoded.fps)]:[]),'-i',input];
     if(hasSong)command.push('-i',audio);
     else command.push('-f','lavfi','-i','anullsrc=r=48000:cl=stereo');
     command.push('-map','0:v:0','-map','1:a:0');
     if(hasSong)command.push('-af','atrim=start='+seconds(start)+':end='+seconds(end)+',asetpts=PTS-STARTPTS,adelay='+Math.round(delay*1000)+':all=1,apad');
     command.push('-t',seconds(duration));
     if(format==='mp4'){
       command.push(...(encoded.extension==='h264'?['-c:v','copy']:['-c:v','libx264','-preset','ultrafast','-crf','17','-pix_fmt','yuv420p']),'-c:a','aac','-b:a','320k','-movflags','+faststart');
     }else command.push('-c:v','copy','-c:a','libopus','-b:a','192k');
     const code=await Promise.race([new Promise((_,reject)=>{stallReject=reject;resetStall();}),ffmpeg.exec([...command,output])]);clearTimeout(stallTimer);
     if(code!==0)throw Error('Final video mux failed (code '+code+').');
     const data=await ffmpeg.readFile(output);
     if(!data.length)throw Error('Final video output was empty.');
     return new Blob([data],{type:'video/'+format});
   }catch(error){if(signal.aborted)throw new DOMException('Video creation cancelled.','AbortError');throw error;}
   finally{clearTimeout(stallTimer);signal.removeEventListener('abort',cancel);ffmpeg.off('progress',onProgress);if(!signal.aborted&&mp4Engine===ffmpeg){await ffmpeg.deleteFile(input).catch(()=>{});await ffmpeg.deleteFile(audio).catch(()=>{});await ffmpeg.deleteFile(output).catch(()=>{});}}
 }
 let analysisController=null;
 async function prepareSelectedAudio(){
   analysisController?.abort();const ctrl=new AbortController();analysisController=ctrl;
   const files=[...$('AudioFiles').files];if(!files.length){$('AnalysisStatus').textContent='';return;}
   try{
     for(let i=0;i<files.length;i++)await window.GEVideoAnalysis.prepare(files[i],{signal:ctrl.signal,progress:p=>{
       if(analysisController===ctrl)$('AnalysisStatus').textContent='Preparing EQ '+(files.length>1?(i+1)+'/'+files.length+' · ':'')+Math.round(p*100)+'%';
     }});
     if(analysisController===ctrl)$('AnalysisStatus').textContent='EQ READY';
   }catch(e){if(!ctrl.signal.aborted&&analysisController===ctrl)$('AnalysisStatus').textContent='EQ preparation failed: '+e.message;}
 }
 function deliverResult(result,format){
   if(!result?.blob)return;
   if(resultURL)URL.revokeObjectURL(resultURL);
   resultURL=URL.createObjectURL(result.blob);const link=$('Download');link.href=resultURL;link.download=result.filename;
   link.textContent='DOWNLOAD '+format.toUpperCase();link.hidden=false;link.click();
 }
 async function runLive(record=false){
   if(busy||requested||$('Controls').disabled)return;
   const engine=window.GEVideoRenderer,format=$('Format').value;
   let ac,unlock=()=>{},optionsReachBeforeAutomation=null;
   try{
     if(record&&(!window.VideoEncoder||!window.VideoFrame))throw Error('Fixed-frame recording requires a browser with WebCodecs video encoding. Try current Chrome or Edge.');
     const tracks=selectedTracks();if(tracks.length!==1)throw Error('Select exactly one song for full preview or live recording.');
     const [[track,audioFile]]=matchFiles(tracks,[...$('AudioFiles').files]);
     const backgroundFile=chosenFile('BackgroundFile',$('Background').value),logoFile=chosenFile('LogoFile',$('Icon').value);
     const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio unavailable.');
     stopPreview();busy=true;controller=new AbortController();ac=new AC();const resume=ac.resume();
     liveSession={record,stop:false,active:false,ready:false,changed:updateLiveButtons};
     unlock=lockLiveSettings();updateLiveButtons();$('RenderProgress').hidden=false;$('Cancel').hidden=true;setProgress(0);
     $('PreviewStatus').textContent='Preparing full song…';await resume;
     const fresh=await call(),options=renderSettings(fresh.settings?.visual?.sunEQ,fresh.settings);optionsReachBeforeAutomation=options.reach;
     let result=await engine.create({audioFile,track,settings:options,backgroundFile,logoFile,format,mux:muxFixed,prepareMux:installMp4,canvas:$('Preview'),audioContext:ac,signal:controller.signal,session:liveSession,onControls:acceptLab,getLive:liveEdits,onAutomation:paintAutomation,
       status:t=>stage(t),progress:(elapsed,total)=>{
         setProgress(Math.min(.95,.95*elapsed/Math.max(total,elapsed,.1)));
         if(liveSession?.rendering)return;
         const time=Math.floor(elapsed/60)+':'+String(Math.floor(elapsed%60)).padStart(2,'0');
         $('PreviewStatus').textContent=(liveSession?.active?'● RECORDING':'PLAYING')+' · '+track.title+' · '+time;
       }});
     if(result.blob){deliverResult(result,format);stage('COMPLETE · '+result.filename,'complete');status('Video created · '+result.filename);}
     else $('PreviewStatus').textContent='Preview finished · settings kept for this video.';
     setProgress(1);
   }catch(e){stage(e.name==='AbortError'?'Preview stopped.':e.message||String(e),'error');status($('PreviewStatus').textContent);}
   finally{try{await ac?.close();}catch(_){}if(automatedSnapshot){automatedSnapshot=null;$('Reach').value=String(optionsReachBeforeAutomation??$('Reach').value);updateLab();}liveSession=null;controller=null;busy=false;unlock();$('Controls').disabled=false;$('Cancel').hidden=true;updateLiveButtons();}
 }

 const validArtwork=p=>typeof p==='string'&&/^ge-images\/(?:images|img)\//.test(p)&&!p.split('/').some(x=>!x||x==='.'||x==='..')&&!/[?#\\]/.test(p)&&/\.(?:jpe?g|png|gif|webp|svg|avif)$/i.test(p);
 const assetURL=p=>'/'+p.split('/').map(encodeURIComponent).join('/');
 function populateArtwork(){
   for(const id of ['IconLibrary','BackgroundLibrary']){
     const el=$(id),previous=el.value||presetState.studio?.[id],groups=new Map();
     el.replaceChildren(new Option('Choose an image…',''));
     for(const path of inventory){
       const folder=path.slice(0,path.lastIndexOf('/'));
       if(!groups.has(folder)){const g=document.createElement('optgroup');g.label=folder.replace('ge-images/','');groups.set(folder,g);el.append(g);}
       groups.get(folder).append(new Option(path.split('/').pop()+(path.endsWith('.gif')?' (GIF)':''),path));
     }
     if(inventory.includes(previous))el.value=previous;
   }
 }
 async function loadArtwork(refresh=false){
   if(inventoryRequest)return inventoryRequest;
   if(inventory.length&&!refresh)return;
   inventoryRequest=(async()=>{
     const el=$('ArtworkStatus');el.hidden=false;el.textContent='Loading GE image folders…';
     try{
       let images;
       if(refresh){
         const r=await fetch('https://api.github.com/repos/grandelement/website/git/trees/main?recursive=1',{credentials:'omit',signal:AbortSignal.timeout(10000)});
         if(!r.ok)throw Error('Image folder refresh unavailable.');
         const tree=await r.json();if(tree.truncated||!Array.isArray(tree.tree))throw Error('Image folder list incomplete.');
         images=tree.tree.filter(x=>x.type==='blob').map(x=>x.path);
       }else{
         const r=await fetch('/ge-images/artwork-manifest.json',{cache:'no-cache'});if(!r.ok)throw Error('Image folder list unavailable.');
         images=(await r.json()).images;
       }
       inventory=[...new Set(images.filter(validArtwork))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
       populateArtwork();el.textContent=inventory.length+' existing GE images · GIFs use their still frame in video.';
     }catch(e){el.textContent=e.message+' '+(inventory.length?'Keeping the loaded list.':'Try REFRESH IMAGE FOLDERS.');}
   })().finally(()=>{inventoryRequest=null});
   return inventoryRequest;
 }
 function stopPreview(){clearTimeout(previewTimer);previewController?.abort();previewController=null;$('StopPreview').hidden=true;}
 function artworkFields(){
   const icon=$('Icon').value,bg=$('Background').value;
   $('IconLibraryLabel').hidden=icon!=='library';$('LogoFileLabel').hidden=icon!=='local';
   $('BackgroundLibraryLabel').hidden=bg!=='library';$('BackgroundFileLabel').hidden=bg!=='local';
   $('RefreshArtwork').hidden=icon!=='library'&&bg!=='library';
   $('ArtworkStatus').hidden=$('RefreshArtwork').hidden;
   if(!$('RefreshArtwork').hidden)loadArtwork();
 }
 function chosenFile(id,mode){const file=mode==='local'?$(id).files[0]:null;if(mode==='local'&&!file)throw Error('Choose the '+(id==='LogoFile'?'center icon':'background')+' file.');return file;}
 function libraryAsset(id){const path=$(id).value;if(!inventory.includes(path))throw Error('Choose a GE '+(id==='IconLibrary'?'center icon':'background')+'.');return assetURL(path);}
 function trackArtwork(p){
   const icon=$('Icon').value,bg=$('Background').value;
   return {path:p,title:C.title(p),album:C.album(p),albumCover:C.cover(p),background:bg==='library'?libraryAsset('BackgroundLibrary'):C.cover(p),logo:icon==='library'?libraryAsset('IconLibrary'):icon==='album'?C.cover(p):(iconPresets[icon]?.[0]||DEFAULT_ICON)};
 }
 async function preview(mode="still"){
   const play=mode!=="still",universe=mode==="universe";
   stopPreview();if(busy||$('Controls').disabled||!settings)return;
   const p=paths.find(p=>selection.has(p));if(!p){updateUniverseLinks();$('PreviewStatus').textContent='Choose a song to see your video.';const c=$('Preview');c.getContext('2d').clearRect(0,0,c.width,c.height);return;}
   const ctrl=new AbortController();previewController=ctrl;
   let ac=null;
   try{
     const track=trackArtwork(p),options=renderSettings(settings.visual?.sunEQ,settings);updateUniverseLinks(track);
     if(universe){
       $('StopPreview').hidden=false;
       $('PreviewStatus').textContent='Loading GE end screen artwork…';
       await window.GEVideoRenderer.previewUniverse({track,settings:options,canvas:$('Preview'),signal:ctrl.signal,status:t=>{if(previewController===ctrl)$('PreviewStatus').textContent=t;}});
       if(previewController===ctrl)$('PreviewStatus').textContent='End screen preview finished';
       return;
     }
     const backgroundFile=chosenFile('BackgroundFile',$('Background').value),logoFile=chosenFile('LogoFile',$('Icon').value);
     let audioFile=null;
     if(play){
       const files=[...$('AudioFiles').files];
       if(files.length||mode==='start')audioFile=matchFiles(selectedTracks(),files).find(([t])=>t.path===p)?.[1];
       const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Audio preview is unavailable.');ac=new AC();await ac.resume();$('StopPreview').hidden=false;
     }
     $('PreviewStatus').textContent=play?'Preparing real audio and EQ…':'Preparing '+track.title+' artwork…';
     await window.GEVideoRenderer.preview({track,settings:options,backgroundFile,logoFile,canvas:$('Preview'),audioFile,audioContext:ac,mode,signal:ctrl.signal,onControls:acceptLab,status:t=>{if(previewController===ctrl)$('PreviewStatus').textContent=t;}});
     if(previewController===ctrl)$('PreviewStatus').textContent=track.title+(play?' · preview finished':' · composition (play preview to see real EQ)');
   }catch(e){if(!ctrl.signal.aborted)$('PreviewStatus').textContent=e.message||String(e);}
   finally{try{await ac?.close();}catch(_){}if(previewController===ctrl){previewController=null;$('StopPreview').hidden=true;}}
 }
 function updateUniverseLinks(track){
   const host=$('UniverseLinks');host.replaceChildren();
   if(!track){host.textContent='Select a song to see its end-screen destinations.';return;}
   const urls=window.GEVideoEndScreen?.destinations(track);
   if(!urls)return;
   for(const [key,label] of [['website','Website'],['radio','Radio'],['album','Album']]){
     if(!urls[key])continue;
     if(host.childNodes.length)host.append(' · ');
     const a=document.createElement('a');a.href=urls[key];a.textContent=label;a.target='_blank';a.rel='noopener';host.append(a);
   }
 }
 function queuePreview(){if(liveSession)return;stopPreview();previewTimer=setTimeout(()=>preview(),400);}

 const status=t=>$('Status').textContent=t;
 const call=async(options={})=>{const r=await window.GE_BACKROOM_VIDEO_SETTINGS(options);const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Owner sign-in required');return j;};
 const visible=()=>paths.filter(p=>(!$('Album').value||C.album(p)===$('Album').value)&&C.title(p).toLowerCase().includes($('Search').value.trim().toLowerCase()));
 const count=()=>$('Count').textContent=selection.size+' selected';
 const currentRecords=()=>settings?.videos?.records||{};
 let catalogOrder=[];
 function renderCatalog(reset=false){
   if(reset)catalogOrder=C.orderedPaths(settings?.videos);
   const list=$('CatalogList');list.replaceChildren();
   const move=(p,target)=>{const i=catalogOrder.indexOf(p);if(i<0||target<0||target>=catalogOrder.length||i===target)return;catalogOrder.splice(i,1);catalogOrder.splice(target,0,p);renderCatalog();};
   catalogOrder.forEach((p,i)=>{
     const row=document.createElement('li'),label=document.createElement('span');label.textContent=C.title(p)+' · '+C.album(p);row.append(label);
     const button=(name,fn,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=fn;b.disabled=disabled;row.append(b);};
     const edit=()=>{$('PublishTrack').value=p;fields();};
     button('↑',()=>move(p,i-1),i===0);button('↓',()=>move(p,i+1),i===catalogOrder.length-1);
     button('EDIT',edit,!paths.includes(p));button('REMOVE',()=>{edit();publish(true).catch(e=>status(e.message));},!paths.includes(p));
     const a=document.createElement('a');a.textContent=' Watch';a.href='https://www.youtube.com/watch?v='+currentRecords()[p].youtube_id;a.target='_blank';a.rel='noopener noreferrer';row.append(a);
     row.draggable=true;row.ondragstart=e=>e.dataTransfer.setData('text/plain',p);row.ondragover=e=>e.preventDefault();row.ondrop=e=>{e.preventDefault();move(e.dataTransfer.getData('text/plain'),i);};list.append(row);
   });
   const dirty=JSON.stringify(catalogOrder)!==JSON.stringify(C.orderedPaths(settings?.videos));
   $('SaveOrder').disabled=!dirty;$('CatalogStatus').textContent=catalogOrder.length+' published videos'+(dirty?' · Unsaved order':'');
 }
 async function saveCatalog(next){
   const previous=settings.videos??null,save=await call({method:'POST',body:JSON.stringify({changes:{videos:next},expected:{videos:previous}})});
   if(!save.commit)throw Error('No GitHub commit confirmed.');const proof=await call();if(JSON.stringify(proof.settings.videos)!==JSON.stringify(next))throw Error('Saved, but readback differs. Reload and verify.');
   settings=proof.settings;fields();renderCatalog(true);status('GitHub saved and verified · '+String(save.commit).slice(0,8)+'. Website deployment still required.');return {ok:true,commit:save.commit};
 }
 function list(){
   $('Tracks').replaceChildren();
   for(const p of visible()){
     const label=document.createElement('label'),input=document.createElement('input');
     label.style.display='block';input.type='checkbox';input.checked=selection.has(p);
     input.addEventListener('change',()=>{if(input.checked)selection.add(p);else selection.delete(p);count();queuePreview();});
     label.append(input,document.createTextNode(' '+C.title(p)+' · '+C.album(p)));$('Tracks').append(label);
   }
   count();
 }
 function fields(){
   const r=currentRecords()[$('PublishTrack').value];
   $('YouTube').value=r?.youtube_id||'';$('AllowDownload').checked=!!r?.download_id;
   $('Drive').disabled=!$('AllowDownload').checked;$('Drive').value=r?.download_id||'';
 }
 async function open(){
   if(requested||busy)return;requested=true;$('Controls').disabled=true;status('Verifying owner access…');
   try{
     const data=await call();settings=data.settings;syncPublishedEQ();
     const publicationReady=Object.hasOwn(settings,'videos');$('Publication').disabled=!publicationReady;
     const m=await window.GE_BACKROOM_READ_MUSIC_MANIFEST();paths=C.tracks(m);
     selection=new Set([...selection].filter(p=>paths.includes(p)));
     const album=$('Album').value,track=$('PublishTrack').value;
     $('Album').replaceChildren(new Option('All albums',''),...[...new Set(paths.map(C.album))].map(a=>new Option(a,a)));
     $('Album').value=album||'';
     $('PublishTrack').replaceChildren(...paths.map(p=>new Option(C.title(p)+' · '+C.album(p),p)));
     if(paths.includes(track))$('PublishTrack').value=track;
     fields();renderCatalog(true);list();$('Controls').disabled=false;artworkFields();queuePreview();status('Owner verified · '+paths.length+' recordings'+(publicationReady?'':' · Video creation ready; public publishing waits for Publisher deployment.'));
   }catch(e){status(e.message||String(e));}
   finally{requested=false}
 }
 function num(id,min,max){const input=$(id);const raw=String(input.value??'').trim();const fallback=Number(input.defaultValue);const n=raw===''?fallback:Number(raw);if(Number.isFinite(n)&&n>=min&&n<=max)return n;if(id.startsWith('Outro')&&Number.isFinite(fallback)&&fallback>=min&&fallback<=max){input.value=String(fallback);return fallback;}throw Error('Invalid '+id+' setting.');}
 function renderSettings(profile,site=settings){
   if(!profile?.profiles)throw Error('Published Radio EQ profile unavailable.');
   if(!selection.size)throw Error('Select at least one catalog song.');
   const [width,height]=$('Size').value.split('x').map(Number);
   return {automation:automationSettings(),liveRevision:labRevision,universe:$('Universe').checked?{duration:num('UniverseDuration',5,20),speed:num('UniverseSpeed',.25,6),view:$('UniverseView').value,tiles:Number($('UniverseTiles').value),motion:$('UniverseMotion').checked,qr:$('UniverseQR').checked,holdLinks:$('UniverseHoldLinks').checked,visible:site?.albums?.visible,moonPeriod:site?.radioMoon?.orbitSeconds,basePeriod:site?.easySettings?.AMBIENT_ORBIT_BASE_SEC,stepPeriod:site?.easySettings?.AMBIENT_ORBIT_STEP_SEC}:null,effect:$('Effect').value,reach:num('Reach',1,100),intro:num('Intro',0,60),introFade:num('IntroFade',0,60),outro:$('OutroMode').value==='manual'?num('Outro',0,600):$('OutroMode').value,ending:{zoom:$('OutroMode').value==='logo'?num('OutroZoom',.1,60):3,hold:$('OutroMode').value==='logo'?num('OutroHold',0,60):1,fade:['logo','fade'].includes($('OutroMode').value)?num('OutroFade',.1,60):1.5,settle:$('OutroMode').value==='settle'?num('OutroSettle',1,180):20},title:!!$('Title').checked,title_seconds:num('TitleTime',1,120),fit:$('Fit').value==='fit',roundLogo:$('RoundLogo').checked,iconScale:num('IconSize',12.5,200)/50,width,height,fps:$('Fps').value==='30'?30:60,profile,overrides:structuredClone(labDrafts),blend:$('Blend').value};
 }
 function selectedTracks(){return paths.filter(p=>selection.has(p)).map(trackArtwork);}
 const fileKey=str=>String(str).normalize('NFKC').toLowerCase().replace(/\.[a-z0-9]{2,5}$/i,'').replace(/[^a-z0-9]/g,'');
 function matchFiles(tracks,files){
   if(!files.length)throw Error('Choose the original audio file(s) from your computer.');
   if(tracks.length===1&&files.length===1)return [[tracks[0],files[0]]];
   const used=new Set();
   return tracks.map(track=>{
     const names=new Set([fileKey(track.title),fileKey(track.path.split('/').pop())]);
     const matches=files.filter(f=>names.has(fileKey(f.name))&&!used.has(f));
     if(matches.length!==1)throw Error('Select one matching original file for '+track.title+'.');
     used.add(matches[0]);return [track,matches[0]];
   });
 }
 async function createVideos(){
   if(busy||requested||$('Controls').disabled)return;
   const engine=window.GEVideoRenderer,format=$('Format').value;
   if(!window.VideoEncoder||!window.VideoFrame){status('Fixed-frame export requires a browser with WebCodecs video encoding. Try current Chrome or Edge.');return;}
   let folder=null;
   try{
     const tracks=selectedTracks();if(!tracks.length)throw Error('Choose a catalog song first.');
     const jobs=matchFiles(tracks,[...$('AudioFiles').files]);
     const saveToFolder=jobs.length>1||$('Folder').checked;
     if(saveToFolder&&typeof window.showDirectoryPicker!=='function')throw Error('For this browser, create one video at a time. Batch saving requires desktop Chrome or Edge.');
     const backgroundFile=chosenFile('BackgroundFile',$('Background').value),logoFile=chosenFile('LogoFile',$('Icon').value);
     stopPreview();busy=true;controller=new AbortController();
     // Select the batch folder directly from the owner's click.
     if(saveToFolder)folder=await window.showDirectoryPicker({mode:'readwrite'});
     $('Controls').disabled=true;$('RenderProgress').hidden=false;$('Cancel').hidden=false;$('Download').hidden=true;
     if(resultURL){URL.revokeObjectURL(resultURL);resultURL=null;}setProgress(0);
     status('Verifying current published EQ and owner access…');
     const fresh=await call(),options=renderSettings(fresh.settings?.visual?.sunEQ,fresh.settings);
     for(let i=0;i<jobs.length;i++){
       const [track,audioFile]=jobs[i],prefix=jobs.length>1?'('+(i+1)+'/'+jobs.length+') ':'';
       let result=await engine.create({audioFile,track,settings:options,backgroundFile,logoFile,format,mux:muxFixed,prepareMux:installMp4,canvas:$('Preview'),signal:controller.signal,directory:folder,
         status:t=>{status(prefix+t);stage(prefix+t);},progress:(elapsed,total)=>{
           setProgress(Math.min(.95,.95*elapsed/Math.max(total,elapsed,.1)));
          
         }});
       if(result.blob){
         deliverResult(result,format);status('COMPLETE · '+result.filename+'. If the download did not start, click DOWNLOAD.');
       }else status(prefix+'Saved '+result.filename+' in your chosen folder.');
     }
     setProgress(1);
     stage('COMPLETE · '+jobs.length+' video'+(jobs.length===1?'':'s'),'complete');
     if(jobs.length>1)status('COMPLETE · Created '+jobs.length+' videos in your chosen folder.');
   }catch(e){status(e.name==='AbortError'?'Video creation cancelled.':e.message||String(e));stage($('Status').textContent,'error');}
   finally{$('Cancel').hidden=true;controller=null;busy=false;$('Controls').disabled=false;}
 }
 async function exportJobs(){
   if(busy)return;busy=true;
   try{
     if($('Icon').value==='local'||$('Background').value==='local')throw Error('Use CREATE VIDEO with local artwork, or choose GE folder images for the desktop render job.');
     const fresh=await call(),options=renderSettings(fresh.settings?.visual?.sunEQ,fresh.settings);
     if(options.universe||options.automation.morph||options.automation.hueSeconds)throw Error('The orbiting end screen and EQ automation require browser CREATE VIDEO. Disable them to export desktop render instructions.');
     const job={schema:'ge-video-job-v1',settings:options,tracks:selectedTracks().map(t=>({...t,background:decodeURIComponent(t.background.replace(/^\//,'')),logo:decodeURIComponent(t.logo.replace(/^\//,''))}))};
     const blob=new Blob([JSON.stringify(job,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
     link.href=url;link.download='GE-video-job.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
     status('Saved desktop render instructions (JSON), not a video. Use CREATE VIDEO for a playable file.');
   }catch(e){status(e.message||String(e));}finally{busy=false}
 }
 async function publish(remove=false){
   if(busy||requested||!settings||$('Controls').disabled||$('Publication').disabled)throw Error('Video owner access is not ready. Reopen the Video tab.');busy=true;$('Controls').disabled=true;
   try{
     const p=$('PublishTrack').value;
     if(!paths.includes(p))throw Error('Choose a catalog recording.');
     const records={...currentRecords()};
     if(remove){if(!confirm('Remove this video from the GE website catalog? This will not delete it from YouTube.'))return {cancelled:true};delete records[p];}
     else{
       const r={youtube_id:C.youtubeId($('YouTube').value)};
       if($('AllowDownload').checked){r.download_id=$('Drive').value.trim();if(!r.download_id)throw Error('Enter the public Drive file ID.');}
       if(!C.validRecord(r))throw Error('Enter a valid YouTube URL and optional Drive ID.');
       if(!confirm('Publish the video on the public GE catalog'+(r.download_id?' and offer a public download':'')+'?'))return {cancelled:true};
       records[p]=r;
     }
     const order=[...catalogOrder.filter(p=>Object.hasOwn(records,p)),...Object.keys(records).filter(p=>!catalogOrder.includes(p))];
     return await saveCatalog({records,order});
   }catch(e){status(e.message||String(e));throw e;}finally{busy=false;$('Controls').disabled=false;}
 }
 $('Album').addEventListener('change',()=>{const tracks=visible();selection.clear();tracks.forEach(p=>selection.add(p));list();queuePreview();});$('Search').addEventListener('input',list);
 $('Select').onclick=()=>{visible().forEach(p=>selection.add(p));list();queuePreview();};$('Clear').onclick=()=>{selection.clear();list();queuePreview();};
 $('Icon').onchange=()=>{$('RoundLogo').checked=iconPresets[$('Icon').value][1];artworkFields();queuePreview();};
 $('Background').onchange=()=>{artworkFields();queuePreview();};
 $('LogoFile').onchange=()=>{$('Icon').value='local';$('Icon').dispatchEvent(new Event('change'));};
 $('BackgroundFile').onchange=()=>{$('Background').value='local';$('Background').dispatchEvent(new Event('change'));};
 $('RefreshArtwork').onclick=()=>loadArtwork(true).then(queuePreview);
 for(const id of ['IconLibrary','BackgroundLibrary','RoundLogo','IconSize','Fit','Size','Fps','Title','TitleTime','Intro','IntroFade','Outro','OutroZoom','OutroHold','OutroFade','OutroSettle'])$(id).addEventListener('change',queuePreview);
 $('AudioFiles').addEventListener('change',()=>{prepareSelectedAudio();queuePreview();});
 $('IconSize').addEventListener('input',()=>{$('IconSizeValue').value=$('IconSize').value+'%';queuePreview();});
  $('Effect').onchange=()=>{takeManual();checkMorphCompatibility();labRevision++;updateLab();queuePreview();};
 $('Reach').addEventListener('input',()=>{const value=$('Reach').value;takeManual();$('Reach').value=value;labRevision++;if(!liveSession)queuePreview();});
 $('Blend').onchange=()=>{takeManual();checkMorphCompatibility();labRevision++;queuePreview();};
 $('LabLayer').onchange=updateLab;
 $('ResetLab').onclick=()=>{recordUndo();takeManual();labDrafts={};$('Blend').value='radio';labRevision++;updateLab();queuePreview();};
 $('InstallMp4').onclick=()=>installMp4().catch(e=>status(e.message||String(e)));
 function syncEndLayout(){
   $('UniverseOptions').hidden=!$('Universe').checked;
   const ship=$('UniverseView').value==='ship',tiles=Number($('UniverseTiles').value),portrait=$('Size').value==='1080x1920';
   $('UniverseQRLabel').hidden=ship;
   $('UniverseLayoutNote').textContent=(ship?'Original radio cockpit; all video windows stay inside its glass. QR codes remain in Universe view so the dashboard stays clear.':'Planets and QR codes have their own space outside the video windows.')+(tiles>4?' These windows are visual only; YouTube allows at most four clickable elements.':'')+(portrait&&ship?' Landscape is recommended; portrait preserves the complete cockpit with black bars.':'');
 }
 $('Universe').onchange=()=>{syncEndLayout();queuePreview();};
 for(const id of ['UniverseView','UniverseTiles','UniverseDuration','UniverseSpeed','UniverseHoldLinks','UniverseMotion','UniverseQR'])$(id).addEventListener('change',()=>{syncEndLayout();if($('Universe').checked&&selection.size&&!busy&&!liveSession)preview('universe');});
 $('Size').addEventListener('change',syncEndLayout);
 $('PreviewUniverse').onclick=()=>preview('universe');
 $('FullPreview').onclick=()=>runLive(false);
 $('Record').onclick=()=>{if(liveSession){if(!window.VideoEncoder||!window.VideoFrame){status('This browser cannot encode fixed frames. Try current Chrome or Edge.');return;}liveSession.record=true;updateLiveButtons();}else runLive(true);};
 $('StopRecord').onclick=()=>{if(liveSession)liveSession.stop=true;};
 $('PlayPreview').onclick=()=>preview('start');$('PreviewEnding').onclick=()=>preview('end');$('StopPreview').onclick=()=>{if(liveSession){if(!liveSession.ready)controller?.abort();else liveSession.stop=true;}else{stopPreview();queuePreview();}};
 $('OutroMode').onchange=()=>{const mode=$('OutroMode').value;$('OutroLogoOptions').hidden=mode!=='logo';$('OutroFadeOptions').hidden=!['logo','fade'].includes(mode);$('OutroSettleOptions').hidden=mode!=='settle';$('OutroManualOptions').hidden=mode!=='manual';$('Outro').disabled=mode!=='manual';queuePreview();};
 $('AllowDownload').onchange=()=>$('Drive').disabled=!$('AllowDownload').checked;
 $('PublishTrack').onchange=fields;$('Export').onclick=exportJobs;$('Create').onclick=createVideos;$('Cancel').onclick=()=>controller?.abort();
 $('FolderLabel').hidden=typeof window.showDirectoryPicker!=='function';
 $('SavePublication').onclick=()=>publish().catch(e=>status(e.message));
 $('RefreshCatalog').onclick=async()=>{if(busy||requested)return;if(!equal(catalogOrder,C.orderedPaths(settings?.videos))&&!confirm('Discard unsaved catalog order?'))return;try{const fresh=await call();settings=fresh.settings;renderCatalog(true);fields();}catch(e){status(e.message);}};
 $('SaveOrder').onclick=async()=>{if(busy||requested||!settings)return;busy=true;$('Controls').disabled=true;try{await saveCatalog({records:{...currentRecords()},order:[...catalogOrder]});}catch(e){status(e.message);}finally{busy=false;$('Controls').disabled=false;}};
 $('Unpublish').onclick=()=>publish(true).catch(e=>status(e.message||String(e)));

 function presetAction(fn){return ()=>{try{fn();}catch(e){presetMessage(e.message||String(e));}};}
 $('LoadPreset').onclick=presetAction(()=>{const value=getPreset($('PresetSelect').value);if(!value)throw Error('Choose a preset.');recordUndo();applySnapshot(value);presetMessage('EQ preset loaded.');});
 $('SavePreset').onclick=presetAction(()=>{
   const name=$('PresetName').value.trim();if(!name)throw Error('Enter a name for your EQ preset.');if(name.length>80)throw Error('Use a name of 80 characters or fewer.');
   const next=EQ.clone(presetState),index=next.presets.findIndex(p=>p.name===name);
   if(index>=0){if(liveSession)throw Error('That preset already exists. Choose a new name while recording.');if(!confirm('Replace the saved EQ preset “'+name+'”?'))return;}
   recordUndo();const item={name,snapshot:snapshot(),public:index>=0&&next.presets[index].public&&$('Blend').value==='radio'};
   if(index>=0)next.presets[index]=item;else{if(next.presets.length>=100)throw Error('Preset limit reached. Export a backup and remove an unused preset.');next.presets.push(item);}
   if(writePresets(next,'Saved EQ preset: '+name)){populatePresets('custom:'+(index>=0?index:next.presets.length-1));$('PresetName').value='';}
 });
 $('DefaultPreset').onclick=presetAction(()=>{recordUndo();const next=EQ.clone(presetState);next.defaultSnapshot=snapshot();writePresets(next,'Current EQ saved as the default for future videos on this device.');});
 $('RestoreDefault').onclick=presetAction(()=>{recordUndo();applySnapshot(presetState.defaultSnapshot||EQ.builtIn());presetMessage('Video Studio default loaded.');});
 $('DeletePreset').onclick=presetAction(()=>{
   const match=/^custom:(\d+)$/.exec($('PresetSelect').value);
   if(!match)throw Error('Built-in EQ effects cannot be removed.');
   const next=EQ.clone(presetState),index=Number(match[1]),item=next.presets[index];if(!item)return;
   if(!confirm('Delete EQ preset “'+item.name+'”?'))return;recordUndo();
   const targetName=presetState.presets[Number(($('MorphTarget').value.match(/^custom:(\d+)$/)||[])[1])]?.name;
   next.presets.splice(index,1);
   if(writePresets(next,'Deleted preset: '+item.name)){
     const t=targetName?next.presets.findIndex(p=>p.name===targetName):-1;
     populatePresets('builtin',t>=0?'custom:'+t:'builtin');
     if(targetName===item.name){$('Morph').checked=false;$('MorphOptions').hidden=true;}
   }
 });
 $('ExportPresets').onclick=presetAction(()=>{
   const blob=new Blob([JSON.stringify(presetState,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='GE-video-EQ-presets.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);presetMessage('EQ preset backup downloaded.');
 });
 $('ImportPresets').onclick=()=>$('PresetFile').click();
 $('PresetFile').onchange=async()=>{
   const file=$('PresetFile').files[0];$('PresetFile').value='';if(!file)return;
   try{
     if(file.size>1000000)throw Error('Preset file too large.');
     const incoming=EQ.cleanStore(JSON.parse(await file.text())),next=EQ.clone(presetState);
     const names=new Set(next.presets.map(p=>p.name));let added=0;
     for(const item of incoming.presets){let name=item.name;if(names.has(name)){if(JSON.stringify(next.presets.find(p=>p.name===name)?.snapshot)===JSON.stringify(item.snapshot))continue;let i=1;do{name=item.name.slice(0,60)+' (imported '+i+++')';}while(names.has(name));}names.add(name);next.presets.push({name,snapshot:item.snapshot});added++;}
     if(next.presets.length>100)throw Error('Import exceeds the 100 preset limit.');
     if(incoming.defaultSnapshot&&confirm('Use the imported Video Studio default on this device?'))next.defaultSnapshot=incoming.defaultSnapshot;
     recordUndo();writePresets(next,'Imported '+added+' EQ presets.');
   }catch(e){presetMessage('Import failed: '+e.message);}
 };
 $('Morph').onchange=()=>{$('MorphOptions').hidden=!$('Morph').checked;queuePreview();};
 $('HueDrift').onchange=()=>{$('HueOptions').hidden=!$('HueDrift').checked;queuePreview();};
 for(const id of ['MorphTarget','MorphTime','MorphRepeat','HueTime'])$(id).addEventListener('change',queuePreview);
 populatePresets();applySnapshot(presetState.defaultSnapshot||EQ.builtIn(),true);restoreStudio();
 if(presetReadError)presetMessage(presetReadError);
 window.GE_VIDEO_CREATOR={open,publish,save:saveStudio};
})();
