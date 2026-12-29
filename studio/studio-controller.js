/* Studio uses the existing owner-verified BLITZ relay and the unchanged
   fixed-frame creator. No second radio queue or audio transport. */
'use strict';
let videoLoading=null;
const videoScripts=[
 '/config/music-routing.js?v=20261224-video',
 '/video/catalog-shared.js?v=20261226-order','/config/universe-orbits.js?v=20261225-end-screen',
 '/config/universe-souls.js?v=20261225-shared','/backroom/vendor/qrcode/qrcode.js?v=20261226',
 '/backroom/video-end-screen.js?v=20261226-ship-universe','/config/eq-presets.js?v=20261226-icon-baseline',
 '/backroom/video-eq-analysis.js?v=20261226-fixed60','/backroom/video-fixed-encoder.js?v=20261226-stall-guard',
 '/backroom/video-renderer.js?v=20261226-frameclock','/backroom/video-creator.js?v=20261228-r9'
];
const loadedStudioScripts=new Set();
async function loadVideoStudio(){
 if(!ownerReady)return;
 if(videoLoading)return videoLoading;
 if(window.GE_VIDEO_CREATOR){if($('brVideoControls')?.disabled)return window.GE_VIDEO_CREATOR.open();return;}
 const host=$('studioVideoHost');
 host.textContent='Loading Video Creator…';
 videoLoading=(async()=>{
   const response=await fetch('/studio/video-panel.html?v=20261228-r9',{cache:'no-cache'});
   if(!response.ok)throw Error('Video Creator panel unavailable');
   const html=await response.text();
   // Static same-origin authored fragment, never a remote user clip.
   host.innerHTML=html;
   if(!document.querySelector('link[data-ge-video-style]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/studio/video-studio.css?v=20261228-r9';l.dataset.geVideoStyle='1';document.head.append(l)}
   for(const src of videoScripts){
     if(loadedStudioScripts.has(src))continue;
     await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Could not load '+src.split('?')[0]))};document.head.append(script)});
     loadedStudioScripts.add(src);
   }
   if(!window.GE_VIDEO_CREATOR)throw Error('Video Creator did not initialize');
   const save=async(publish)=>{try{const result=await window.GE_VIDEO_CREATOR.save(publish);$('brVideoStatus').textContent=result?.commit?'SAVED · Radio EQ verified on GitHub; deployment pending.':'SAVED · Video settings on this device.'}catch(e){$('brVideoStatus').textContent='NOT SAVED · '+e.message}};
   $('studioVideoSave').onclick=()=>save(false);$('studioVideoUndo').onclick=()=>$('brVideoUndo').click();$('studioVideoPublish').onclick=()=>save(true);
   await window.GE_VIDEO_CREATOR.open();
 })().catch(e=>{console.error('GE Video Creator initialization failed',e);host.textContent=e.message;const b=document.createElement('button');b.textContent='Reload Studio to retry';b.onclick=()=>location.reload();host.append(b)})
 .finally(()=>videoLoading=null);
 return videoLoading;
}
let djBusy=false,djSignature='',queueSnapshot=null;
const studioQueue=s=>[s?.next,...(Array.isArray(s?.coming)?s.coming:[])].filter((x,i,all)=>x?.slot&&all.findIndex(y=>y?.slot===x.slot)===i);
const queueSignature=s=>JSON.stringify(studioQueue(s).map(x=>[x.slot,x.path,x.title]));
const djPost=async(path,body)=>{const r=await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw Error(d.error||'BLITZ request failed');return d};
async function djEdit(action){
 if(djBusy||!radioReady||!queueSnapshot)return;djBusy=true;
 const before=queueSnapshot;
 try{const r=await api('/control/status');if(!r.ok)throw Error('BLITZ status unavailable');const fresh=await r.json();await action(fresh,before);const read=await api('/control/status');if(!read.ok)throw Error('Command sent but readback unavailable');status=await read.json();displayRadioTracks(status);$('studioDJStatus').textContent='BLITZ command read back · audio transition not measured';}
 catch(e){$('studioDJStatus').textContent='NOT VERIFIED · '+e.message}
 finally{djBusy=false;djSignature='';if(status)renderStudioDJ(status,false)}
}
function renderStudioDJ(s,updateStatus=true){
 if(!s||djBusy||!$('view-dj').classList.contains('on'))return;
 queueSnapshot=s;
 $('studioNow').textContent='Now playing · '+(s.now?.title||'not verified');
 if(updateStatus)$('studioDJStatus').textContent=s.public_master?.ok===true?'BLITZ connected · public master reported healthy':'BLITZ control connected · public audio not verified';
 $('studioRadioSkip').disabled=!s.now?.slot;$('studioSaveFade').disabled=false;
 if(document.activeElement!==$('studioFade')&&$('studioFade').dataset.dirty!=='1'&&Number.isFinite(Number(s.crossfade_seconds)))$('studioFade').value=s.crossfade_seconds;
 if(document.activeElement!==$('studioIDFade')&&$('studioIDFade').dataset.dirty!=='1'&&Number.isFinite(Number(s.station_id_crossfade_seconds)))$('studioIDFade').value=s.station_id_crossfade_seconds;
 const signature=JSON.stringify([queueSignature(s),trackKey(s.now),radioHistory.map(trackKey)]);if(signature===djSignature)return;djSignature=signature;
 const rows=studioQueue(s),host=$('studioQueue'),scroll=host.scrollTop,first=!host.children.length;host.replaceChildren();
 const info=(track,kind)=>{if(!track?.title)return;const row=document.createElement('li'),label=document.createElement('span');row.className=kind;label.textContent=(kind==='current'?'▶ ':'✓ ')+[track.title,track.album].filter(Boolean).join(' · ');if(kind==='current')row.setAttribute('aria-current','true');row.append(label);host.append(row)};
 radioHistory.forEach(t=>info(t,'played'));info(s.now,'current');
 rows.forEach((track,i)=>{
   const row=document.createElement('li'),label=document.createElement('span');label.textContent=[track.title,track.album].filter(Boolean).join(' · ')||track.slot;
   const move=delta=>djEdit(async(fresh,before)=>{if(queueSignature(fresh)!==queueSignature(before))throw Error('Queue changed. Refresh and retry.');const slots=studioQueue(fresh).map(x=>x.slot);[slots[i],slots[i+delta]]=[slots[i+delta],slots[i]];await djPost('/control/reorder',{slots})});
   const button=(label,fn,off=false)=>{const b=document.createElement('button');b.textContent=label;b.disabled=off;b.onclick=fn;return b};
   row.append(label,button('↑',()=>move(-1),i===0),button('↓',()=>move(1),i===rows.length-1),button('REPLACE',()=>replaceStudioTrack(track)));host.append(row);
 });if(first)host.querySelector('.current')?.scrollIntoView({block:'nearest'});else host.scrollTop=scroll;
}
async function replaceStudioTrack(track){
 try{
   const r=await api('/control/library');if(!r.ok)throw Error('Music library unavailable');const data=await r.json();
   const dialog=$('studioDJPicker');dialog.replaceChildren();
   const select=document.createElement('select');select.append(new Option('Choose replacement…',''),...(data.items||[]).filter(x=>x.kind==='song'&&x.path).map(x=>new Option([x.title,x.album].filter(Boolean).join(' · '),x.path)));
   const b=document.createElement('button');b.textContent='REPLACE';b.onclick=()=>{if(!select.value)return;dialog.hidden=true;djEdit(async(fresh)=>{if(!studioQueue(fresh).some(x=>x.slot===track.slot&&x.path===track.path&&x.title===track.title))throw Error('That queue slot changed');await djPost('/control/replace',{slot:track.slot,path:select.value})})};
   const cancel=document.createElement('button');cancel.textContent='CANCEL';cancel.onclick=()=>dialog.hidden=true;dialog.append(select,b,cancel);dialog.hidden=false;
 }catch(e){$('studioDJStatus').textContent=e.message}
}
const picker=document.createElement('div');picker.id='studioDJPicker';picker.className='studioToolbar';picker.hidden=true;$('studioQueue').before(picker);
$('studioRadioReconnect').onclick=()=>connectRadio();
$('studioRadioRefresh').onclick=()=>poll();
$('studioRadioSkip').onclick=()=>djEdit(async(fresh,before)=>{if(fresh.now?.slot!==before.now?.slot)throw Error('Track changed. Retry.');await djPost('/control/skip',{})});
for(const id of ['studioFade','studioIDFade'])$(id).oninput=()=>$(id).dataset.dirty='1';
$('studioSaveFade').onclick=()=>djEdit(async()=>{const seconds=Number($('studioFade').value),station_id_seconds=Number($('studioIDFade').value);if(!Number.isFinite(seconds)||seconds<0||seconds>30||!Number.isFinite(station_id_seconds)||station_id_seconds<0||station_id_seconds>5)throw Error('Invalid fade value');await djPost('/control/crossfade',{seconds,station_id_seconds});delete $('studioFade').dataset.dirty;delete $('studioIDFade').dataset.dirty});
const playlistBar=document.createElement('div');playlistBar.className='studioToolbar';const playlists=document.createElement('select');playlists.setAttribute('aria-label','BLITZ saved playlist');playlists.append(new Option('Load saved playlists…',''));const refresh=document.createElement('button');refresh.textContent='PLAYLISTS';refresh.onclick=async()=>{try{const r=await api('/control/playlists');if(!r.ok)throw Error('BLITZ saved playlists unavailable');const data=await r.json();playlists.replaceChildren(new Option('Select playlist…',''),...(data.items||[]).map(p=>new Option(p.name,p.id)));$('studioDJStatus').textContent='Read existing BLITZ playlists'}catch(e){$('studioDJStatus').textContent=e.message}};const activate=document.createElement('button');activate.textContent='USE ON AIR';activate.onclick=()=>{if(!playlists.value||!confirm('Switch the actual BLITZ station playlist?'))return;djEdit(()=>djPost('/control/custom-mix',{enabled:true,playlist_id:playlists.value}))};playlistBar.append(refresh,playlists,activate);$('studioQueue').before(playlistBar);

