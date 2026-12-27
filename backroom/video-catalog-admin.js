// Authoritative public video catalog administration, separate from Studio rendering.
(()=>{'use strict';
const $=id=>document.getElementById('brVideo'+id),C=window.GEVideoCatalog;
if(!$('Publication')||!C)return;
let paths=[],settings=null,busy=false,requested=false;
const status=t=>$('Status').textContent=t;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const DRAFT='GE_VIDEO_CATALOG_DRAFT_V1';
const call=async(options={})=>{const r=await window.GE_BACKROOM_VIDEO_SETTINGS(options);const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Owner sign-in required');return j;};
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
   settings=proof.settings;try{localStorage.removeItem(DRAFT)}catch(_){}fields();renderCatalog(true);status('GitHub saved and verified · '+String(save.commit).slice(0,8)+'. Website deployment still required.');return {ok:true,commit:save.commit};
 }
 function fields(){
   const r=currentRecords()[$('PublishTrack').value];
   $('YouTube').value=r?.youtube_id||'';$('AllowDownload').checked=!!r?.download_id;
   $('Drive').disabled=!$('AllowDownload').checked;$('Drive').value=r?.download_id||'';
 }
 async function publish(remove=false){
   if(busy||requested||!settings||$('Publication').disabled)throw Error('Video owner access is not ready. Reopen the Video tab.');busy=true;$('Publication').disabled=true;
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
   }catch(e){status(e.message||String(e));throw e;}finally{busy=false;$('Publication').disabled=false;}
 }

async function open(){
 if(busy||requested)return;requested=true;$('Publication').disabled=true;
 try{const data=await call();settings=data.settings;if(!Object.hasOwn(settings,'videos'))throw Error('Publisher video catalog schema unavailable.');
 const m=await window.GE_BACKROOM_READ_MUSIC_MANIFEST();paths=C.tracks(m);
 const track=$('PublishTrack').value;$('PublishTrack').replaceChildren(...paths.map(p=>new Option(C.title(p)+' · '+C.album(p),p)));if(paths.includes(track))$('PublishTrack').value=track;
 fields();renderCatalog(true);$('Publication').disabled=false;status('Owner verified · '+paths.length+' recordings');
 try{const draft=JSON.parse(localStorage.getItem(DRAFT)||'null');if(draft){if(equal(draft.base,settings.videos)&&paths.includes(draft.path)&&Array.isArray(draft.order)&&draft.order.length===catalogOrder.length&&draft.order.every(p=>catalogOrder.includes(p))&&new Set(draft.order).size===draft.order.length){catalogOrder=draft.order;$('PublishTrack').value=draft.path;$('YouTube').value=draft.youtube;$('AllowDownload').checked=!!draft.allow;$('Drive').disabled=!draft.allow;$('Drive').value=draft.drive||'';renderCatalog();status('Saved local catalog draft restored. Publish when ready.')}else status('Public catalog changed since the local draft. Review current records before publishing.')}}catch(_){}
 }catch(e){status(e.message||String(e));}finally{requested=false}
}
$('AllowDownload').onchange=()=>$('Drive').disabled=!$('AllowDownload').checked;
$('PublishTrack').onchange=fields;
 $('SavePublication').onclick=()=>publish().catch(e=>status(e.message));
 $('RefreshCatalog').onclick=async()=>{if(busy||requested)return;if(!equal(catalogOrder,C.orderedPaths(settings?.videos))&&!confirm('Discard unsaved catalog order?'))return;try{const fresh=await call();settings=fresh.settings;renderCatalog(true);fields();}catch(e){status(e.message);}};
 $('SaveOrder').onclick=async()=>{if(busy||requested||!settings)return;busy=true;$('Publication').disabled=true;try{await saveCatalog({records:{...currentRecords()},order:[...catalogOrder]});}catch(e){status(e.message);}finally{busy=false;$('Publication').disabled=false;}};
 $('Unpublish').onclick=()=>publish(true).catch(e=>status(e.message||String(e)));
function saveDraft(){
 if(requested||busy||!settings||$('Publication').disabled)throw Error('Owner video catalog unavailable');
 const draft={base:settings.videos,path:$('PublishTrack').value,youtube:$('YouTube').value,allow:$('AllowDownload').checked,drive:$('Drive').value,order:[...catalogOrder]};
 localStorage.setItem(DRAFT,JSON.stringify(draft));if(localStorage.getItem(DRAFT)!==JSON.stringify(draft))throw Error('Draft readback failed');
 status('Catalog draft saved on this device · Not published');return {ok:true};
}
window.GE_VIDEO_CATALOG_ADMIN={open,publish,saveDraft};
})();
