// One owner session and one song catalog. Browser rendering handles only owner-selected local files.
(()=>{
 'use strict';
 const $=id=>document.getElementById('brVideo'+id), C=window.GEVideoCatalog;
 if(!$('Controls')||!C)return;
 let paths=[],settings=null,requested=false,selection=new Set(),busy=false,controller=null,resultURL=null;
 const status=t=>$('Status').textContent=t;
 const call=async(options={})=>{const r=await window.GE_BACKROOM_VIDEO_SETTINGS(options);const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Owner sign-in required');return j;};
 const visible=()=>paths.filter(p=>(!$('Album').value||C.album(p)===$('Album').value)&&C.title(p).toLowerCase().includes($('Search').value.trim().toLowerCase()));
 const count=()=>$('Count').textContent=selection.size+' selected';
 const currentRecords=()=>settings?.videos?.records||{};
 function list(){
   $('Tracks').replaceChildren();
   for(const p of visible()){
     const label=document.createElement('label'),input=document.createElement('input');
     label.style.display='block';input.type='checkbox';input.checked=selection.has(p);
     input.addEventListener('change',()=>{if(input.checked)selection.add(p);else selection.delete(p);count();});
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
     const data=await call();settings=data.settings;
     const publicationReady=Object.hasOwn(settings,'videos');$('Publication').disabled=!publicationReady;
     const m=await window.GE_BACKROOM_READ_MUSIC_MANIFEST();paths=C.tracks(m);
     selection=new Set([...selection].filter(p=>paths.includes(p)));
     const album=$('Album').value,track=$('PublishTrack').value;
     $('Album').replaceChildren(new Option('All albums',''),...[...new Set(paths.map(C.album))].map(a=>new Option(a,a)));
     $('Album').value=album||'';
     $('PublishTrack').replaceChildren(...paths.map(p=>new Option(C.title(p)+' · '+C.album(p),p)));
     if(paths.includes(track))$('PublishTrack').value=track;
     fields();list();$('Controls').disabled=false;status('Owner verified · '+paths.length+' recordings'+(publicationReady?'':' · Video creation ready; public publishing waits for Publisher deployment.'));
   }catch(e){status(e.message||String(e));}
   finally{requested=false}
 }
 function num(id,min,max){const n=Number($(id).value);if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid '+id+' setting.');return n;}
 function renderSettings(profile){
   if(!profile?.profiles)throw Error('Published Radio EQ profile unavailable.');
   if(!selection.size)throw Error('Select at least one catalog song.');
   const [width,height]=$('Size').value.split('x').map(Number);
   return {effect:$('Effect').value,reach:num('Reach',1,100),intro:num('Intro',0,60),outro:$('OutroMode').value==='auto'?'auto':num('Outro',0,600),title:!!$('Title').checked,title_seconds:num('TitleTime',1,120),fit:$('Fit').value==='fit',roundLogo:$('RoundLogo').checked,width,height,fps:30,profile};
 }
 function selectedTracks(){return paths.filter(p=>selection.has(p)).map(p=>({path:p,title:C.title(p),album:C.album(p),background:C.cover(p),logo:'/ge-images/images/ge-logo-2.jpg'}));}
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
   if(!engine?.typeFor(format)){status(format.toUpperCase()+' encoding is unavailable here. Use desktop Chrome/Edge or choose WebM.');return;}
   let audioContext,folder=null;
   try{
     const tracks=selectedTracks();if(!tracks.length)throw Error('Choose a catalog song first.');
     const jobs=matchFiles(tracks,[...$('AudioFiles').files]);
     const saveToFolder=jobs.length>1||$('Folder').checked;
     if(saveToFolder&&typeof window.showDirectoryPicker!=='function')throw Error('For this browser, create one video at a time. Batch saving requires desktop Chrome or Edge.');
     const backgroundFile=$('BackgroundFile').files[0],logoFile=$('LogoFile').files[0],AC=window.AudioContext||window.webkitAudioContext;
     if(!AC)throw Error('Web Audio is unavailable in this browser.');
     busy=true;controller=new AbortController();
     audioContext=new AC({sampleRate:44100});
     // Resume directly from the owner's click and select the batch folder
     // before any network await consumes the browser's transient activation.
     const resume=audioContext.resume();
     if(saveToFolder)folder=await window.showDirectoryPicker({mode:'readwrite'});
     await resume;
     $('Controls').disabled=true;$('RenderProgress').hidden=false;$('Cancel').hidden=false;$('Download').hidden=true;
     if(resultURL){URL.revokeObjectURL(resultURL);resultURL=null;}$('Progress').value=0;
     status('Verifying current published EQ and owner access…');
     const fresh=await call(),options=renderSettings(fresh.settings?.visual?.sunEQ);
     for(let i=0;i<jobs.length;i++){
       const [track,audioFile]=jobs[i],prefix=jobs.length>1?'('+(i+1)+'/'+jobs.length+') ':'';
       const result=await engine.create({audioFile,track,settings:options,backgroundFile,logoFile,format,canvas:$('Preview'),audioContext,signal:controller.signal,directory:folder,
         status:t=>status(prefix+t),progress:(elapsed,total)=>{
           $('Progress').value=Math.min(.99,elapsed/Math.max(total,elapsed,.1));
           status(prefix+'Creating '+track.title+' · '+Math.floor(elapsed/60)+':'+String(Math.floor(elapsed%60)).padStart(2,'0')+' · '+(elapsed>total?'finishing effects':'rendering'));
         }});
       if(result.blob){
         resultURL=URL.createObjectURL(result.blob);const link=$('Download');link.href=resultURL;link.download=result.filename;link.textContent='DOWNLOAD '+format.toUpperCase();link.hidden=false;
         link.click();status('Video created · '+result.filename+'. If the download did not start, click DOWNLOAD '+format.toUpperCase()+'.');
       }else status(prefix+'Saved '+result.filename+' in your chosen folder.');
     }
     $('Progress').value=1;
     if(jobs.length>1)status('Created '+jobs.length+' videos in your chosen folder.');
   }catch(e){status(e.name==='AbortError'?'Video creation cancelled.':e.message||String(e));}
   finally{$('Cancel').hidden=true;try{await audioContext?.close();}catch(_){}controller=null;busy=false;$('Controls').disabled=false;}
 }
 async function exportJobs(){
   if(busy)return;busy=true;
   try{
     const fresh=await call(),options=renderSettings(fresh.settings?.visual?.sunEQ);
     const job={schema:'ge-video-job-v1',settings:options,tracks:selectedTracks().map(t=>({...t,background:decodeURIComponent(t.background.replace(/^\//,'')),logo:t.logo.replace(/^\//,'')}))};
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
     const previous=settings.videos??null,records={...currentRecords()};
     if(remove){if(!confirm('Remove this video from the GE website catalog? This will not delete it from YouTube.'))return {cancelled:true};delete records[p];}
     else{
       const r={youtube_id:C.youtubeId($('YouTube').value)};
       if($('AllowDownload').checked){r.download_id=$('Drive').value.trim();if(!r.download_id)throw Error('Enter the public Drive file ID.');}
       if(!C.validRecord(r))throw Error('Enter a valid YouTube URL and optional Drive ID.');
       if(!confirm('Publish the video on the public GE catalog'+(r.download_id?' and offer a public download':'')+'?'))return {cancelled:true};
       records[p]=r;
     }
     const next={records},save=await call({method:'POST',body:JSON.stringify({changes:{videos:next},expected:{videos:previous}})});
     const proof=await call();if(JSON.stringify(proof.settings.videos)!==JSON.stringify(next))throw Error('Saved, but readback differs. Reload and verify.');
     settings=proof.settings;fields();status('GitHub saved and verified · '+String(save.commit).slice(0,8)+'. Website deployment still required.');
     return {ok:true,commit:save.commit};
   }catch(e){status(e.message||String(e));throw e;}finally{busy=false;$('Controls').disabled=false;}
 }
 $('Album').addEventListener('change',list);$('Search').addEventListener('input',list);
 $('Select').onclick=()=>{visible().forEach(p=>selection.add(p));list();};$('Clear').onclick=()=>{selection.clear();list();};
 $('OutroMode').onchange=()=>$('Outro').disabled=$('OutroMode').value!=='manual';
 $('AllowDownload').onchange=()=>$('Drive').disabled=!$('AllowDownload').checked;
 $('PublishTrack').onchange=fields;$('Export').onclick=exportJobs;$('Create').onclick=createVideos;$('Cancel').onclick=()=>controller?.abort();
 $('FolderLabel').hidden=typeof window.showDirectoryPicker!=='function';
 for(const option of $('Format').options)option.disabled=!window.GEVideoRenderer?.typeFor(option.value);
 if($('Format').selectedOptions[0]?.disabled){const usable=[...$('Format').options].find(o=>!o.disabled);if(usable)$('Format').value=usable.value;}
 $('Format').addEventListener('change',()=>{if(!window.GEVideoRenderer?.typeFor($('Format').value))status('Choose a supported video format.');});$('Unpublish').onclick=()=>publish(true).catch(e=>status(e.message||String(e)));
 window.GE_VIDEO_CREATOR={open,publish};
})();
