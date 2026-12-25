// One owner session and one catalog; only job instructions leave the browser.
(()=>{
 'use strict';
 const $=id=>document.getElementById('brVideo'+id), C=window.GEVideoCatalog;
 if(!$('Controls')||!C)return;
 let paths=[],settings=null,requested=false,selection=new Set(),busy=false;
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
     fields();list();$('Controls').disabled=false;status('Owner verified · '+paths.length+' recordings'+(publicationReady?'':' · Local export ready; public publishing waits for Publisher deployment.'));
   }catch(e){status(e.message||String(e));}
   finally{requested=false}
 }
 function num(id,min,max){const n=Number($(id).value);if(!Number.isFinite(n)||n<min||n>max)throw Error('Invalid '+id+' setting.');return n;}
 async function exportJobs(){
   if(busy)return;busy=true;
   try{
     const fresh=await call(),profile=fresh.settings?.visual?.sunEQ;
     if(!profile?.profiles)throw Error('Published Radio EQ profile unavailable.');
     if(!selection.size)throw Error('Select at least one recording.');
     const [width,height]=$('Size').value.split('x').map(Number);
     const job={schema:'ge-video-job-v1',settings:{effect:$('Effect').value,reach:num('Reach',1,100),intro:num('Intro',0,60),outro:$('OutroMode').value==='auto'?'auto':num('Outro',0,600),title:!!$('Title').checked,title_seconds:num('TitleTime',1,120),fit:$('Fit').value==='fit',width,height,fps:30,profile},tracks:paths.filter(p=>selection.has(p)).map(p=>({path:p,title:C.title(p),album:C.album(p),background:decodeURIComponent(C.cover(p).replace(/^\//,'')),logo:'ge-images/images/ge-logo-2.jpg'}))};
     const blob=new Blob([JSON.stringify(job,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
     link.href=url;link.download='GE-video-job.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
     status('Exported '+job.tracks.length+' recording(s). Open the job in GE Video Studio on your computer.');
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
 $('PublishTrack').onchange=fields;$('Export').onclick=exportJobs;$('Unpublish').onclick=()=>publish(true).catch(e=>status(e.message||String(e)));
 window.GE_VIDEO_CREATOR={open,publish};
})();
