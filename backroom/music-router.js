/* GE Radio/Music: one inventory, four destinations, one published save. */
(()=>{
'use strict';
const root=document.getElementById('brCatalogRouting');
if(!root)return;
const $=id=>document.getElementById(id);
const API='https://ge-backroom-publisher.grandelement.workers.dev';
const TOKEN_KEY='GE_BACKROOM_PUBLISH_SESSION_V1';
const ORDER=['Fundamental Groove','Trio','Live','Sessions I','Sessions II','Intergy','Love','Soul','Spirit','Fire','Aether','Singles'];
const SONG=/^ge-music\/music\/.+\.(?:mp3|m4a|wav|ogg|flac)$/i;
const PATH_KEYS=['storeSongPaths','playerSongPaths','radioSongPaths'];
const COLORS=window.GE_ALBUM_COLORS||{};
const shared=window.GEMusicRouting;
if(!shared){document.getElementById('brRouteStatus').textContent='Playlist resolver unavailable. Refresh Back Room.';return;}
const DEST_KEYS={front:['frontAlbums'],store:['storeAlbums','storeSongPaths'],player:['playerSongPaths'],radio:['radioSongPaths']};
let playlists=[],playlistRevision='',assignments={front:'',store:'',player:'',radio:''};
let entries=[],names=[],view='radio',loaded=false,busy=false,serverReady=false,expected=null,baseSignature='';
let cuePreview=null,cueEnd=null;
let flags={frontAlbums:new Set(),storeAlbums:new Set(),storeSongPaths:new Set(),playerSongPaths:new Set(),radioSongPaths:new Set()};
const albumOf=shared.albumOf;
const songOf=shared.songTitle;
const order=(a,b)=>{let x=ORDER.indexOf(a),y=ORDER.indexOf(b);return (x<0?999:x)-(y<0?999:y)||a.localeCompare(b)};
const trackNumber=path=>{
 const file=String(path).split('/').pop()||'';
 const match=file.match(/_(\d{1,3})(?=[_-])/);
 return match?Number(match[1]):Number.POSITIVE_INFINITY;
};
const songOrder=(a,b)=>order(a.album,b.album)||
 (trackNumber(a.path)-trackNumber(b.path))||
 a.path.localeCompare(b.path,undefined,{numeric:true,sensitivity:'base'});
const status=message=>{if(window.GE_BACKROOM_MUSIC_STATUS)window.GE_BACKROOM_MUSIC_STATUS('brRouteStatus',message);else $('brRouteStatus').textContent=String(message)};
const PUBLISHED_MANIFEST='../radio/manifest.json';
function readCues(manifest,path){return shared.readCues(manifest,path);}
async function readManifest(ref='main',allowPublished=false,expectedCount=null){
 const urls=[PUBLISHED_MANIFEST+'?router='+Date.now()];
 // The public manifest is deployed from main; a requested unpublished revision
 // cannot be read from a private repository without authenticated server access.
 if(ref!=='main'&&!allowPublished)throw Error('Requested revision is not yet published. Publish the manifest first.');
 const errors=[];
 for(const url of urls){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch(url,{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('Manifest HTTP '+response.status);
   const manifest=await response.json();
   if(!Array.isArray(manifest.files)||!manifest.files.length)throw Error('Invalid music manifest.');
   if(Number.isSafeInteger(expectedCount)&&manifest.files.length!==expectedCount)
    throw Error('GitHub inventory has not reached the expected revision.');
   return manifest;
  }catch(error){errors.push(String(error.message||error));}
  finally{clearTimeout(timer);}
 }
 throw Error(errors.join(' / ')||'Music manifest unavailable.');
}
function cueTime(ms){
 const seconds=Math.floor(ms/1000);
 return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
function closeCuePreview(){
 const panel=$('brRouteCuePreview'),audio=$('brRouteCueAudio');
 if(panel.hidden)return;
 cuePreview=null;cueEnd=null;
 audio.pause();audio.removeAttribute('src');audio.load();panel.hidden=true;
}
window.GE_BACKROOM_CLOSE_CUE_PREVIEW=closeCuePreview;
function renderCuePreview(){
 const audio=$('brRouteCueAudio'),buttons=$('brRouteCueButtons'),out=$('brRouteCueStatus');
 if(!cuePreview)return;
 const duration=Number(audio.duration)*1000,ready=Number.isFinite(duration)&&duration>cuePreview.cues.at(-1).start_ms;
 buttons.replaceChildren();
 for(const [index,cue] of cuePreview.cues.entries()){
  const button=document.createElement('button');button.type='button';
  const next=cuePreview.cues[index+1],end=next?.start_ms??(ready?Math.round(duration):null);
  button.textContent=cue.title+' · '+cueTime(cue.start_ms)+' → '+(end===null?'END':cueTime(end));
  button.disabled=!ready;
  button.addEventListener('click',()=>{
   cueEnd=end/1000;
   try{audio.currentTime=cue.start_ms/1000;const playback=audio.play();
    out.textContent='TESTING '+cue.title+' · '+cueTime(cue.start_ms)+' to '+cueTime(end);
    Promise.resolve(playback).catch(error=>{cueEnd=null;out.textContent='PLAY FAILED · '+String(error.message||error)});
   }catch(error){cueEnd=null;out.textContent='PLAY FAILED · '+String(error.message||error)}
  });
  buttons.append(button);
 }
 out.textContent=ready?'MASTER LOADED · '+cueTime(Math.round(duration))+' · Choose a cue to test.':
  Number.isFinite(duration)?'INVALID CUES · Last cue must precede the end of the actual master.':'LOADING MASTER AUDIO METADATA…';
}
function openCuePreview(row){
 closeCuePreview();cuePreview=row;cueEnd=null;
 $('brRouteCueTitle').textContent=row.title+' · '+row.cues.length+' CUE MARKERS';
 const panel=$('brRouteCuePreview'),audio=$('brRouteCueAudio');panel.hidden=false;
 audio.src='../'+row.path.split('/').map(encodeURIComponent).join('/');
 renderCuePreview();audio.load();
 panel.scrollIntoView({block:'nearest'});
}
$('brRouteCueClose').addEventListener('click',closeCuePreview);
$('brRouteCueAudio').addEventListener('loadedmetadata',renderCuePreview);
$('brRouteCueAudio').addEventListener('error',()=>{
 if(cuePreview)$('brRouteCueStatus').textContent='MASTER AUDIO UNAVAILABLE · The new recording may not have reached the website yet.';
});
$('brRouteCueAudio').addEventListener('timeupdate',()=>{
 const audio=$('brRouteCueAudio');
 if(cueEnd!==null&&audio.currentTime>=cueEnd){
  const end=cueEnd;cueEnd=null;audio.pause();audio.currentTime=end;
  $('brRouteCueStatus').textContent='CUE COMPLETE · '+cueTime(Math.round(end*1000));
 }
});
const sorted=key=>[...flags[key]].sort();
function resolved(){
 return shared.resolve({
  ...Object.fromEntries(Object.keys(flags).map(key=>[key,[...flags[key]]])),
  assignments
 },{playlists},entries.map(row=>row.path));
}
function effective(key){return new Set(resolved().routing[key]||[])}
const snapshot=()=>JSON.stringify({
 frontAlbums:sorted('frontAlbums'),storeAlbums:sorted('storeAlbums'),
 storeSongPaths:sorted('storeSongPaths'),playerSongPaths:sorted('playerSongPaths'),
 radioSongPaths:sorted('radioSongPaths'),assignments
});
// Fresh page sessions have no saved baseline yet. Do not treat initial
// empty checkbox state as unsaved edits, but keep warnings after loading.
const changed=()=>loaded&&snapshot()!==baseSignature;
const token=()=>{try{return sessionStorage.getItem(TOKEN_KEY)||''}catch(_){return ''}};
async function ownerApi(method,body){
 const secret=token();if(!secret)throw Error('Sign in to the private Back Room first.');
 const response=await fetch(API+'/manage/player-profile',{
  method,cache:'no-store',headers:{Authorization:'Bearer '+secret,...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.ok!==true)throw Error(data.error||'Publisher HTTP '+response.status);
 return data;
}
function useRecord(record){
 const paths=entries.map(row=>row.path);
 assignments=Object.fromEntries(['front','store','player','radio'].map(key=>[
  key,String(record?.assignments?.[key]||'')
 ]));
 flags={
  frontAlbums:new Set(Array.isArray(record?.frontAlbums)?record.frontAlbums:names.filter(name=>name!=='Singles')),
  storeAlbums:new Set(Array.isArray(record?.storeAlbums)?record.storeAlbums:names),
  storeSongPaths:new Set(Array.isArray(record?.storeSongPaths)?record.storeSongPaths:paths),
  playerSongPaths:new Set(Array.isArray(record?.playerSongPaths)?record.playerSongPaths:paths),
  radioSongPaths:new Set(Array.isArray(record?.radioSongPaths)?record.radioSongPaths:[])
 };
 baseSignature=snapshot();
 populatePlaylistChoices();
}
function populatePlaylistChoices(){
 for(const destination of ['front','store','player','radio']){
  const control=root.querySelector('[data-route-playlist="'+destination+'"]');
  if(!control)continue;
  control.replaceChildren(new Option('CUSTOM · CHECKBOXES',''));
  control.add(new Option(destination==='front'?'ALL ALBUMS':'ALL SONGS','@all'));
  for(const playlist of playlists){
   if(!playlist?.id||!playlist?.name)continue;
   const available=(playlist.songs||[]).filter(path=>entries.some(e=>e.path===path));
   control.add(new Option(String(playlist.name)+' · '+available.length+' SONGS',playlist.id));
  }
  control.value=assignments[destination];
  if(control.value!==assignments[destination]){
   control.add(new Option('MISSING PLAYLIST · RELOAD',assignments[destination]));
   control.value=assignments[destination];
  }
 }
}
function updatePlaylistHint(){
 const active=Object.entries(assignments).filter(([,id])=>!!id);
 $('brRoutePlaylistHint').textContent=active.length?
  active.map(([dest,id])=>(dest==='front'?'ALBUMS / FRONT':dest.toUpperCase())+': '+(id==='@all'?'ALL SONGS':(playlists.find(p=>p.id===id)?.name||'MISSING PLAYLIST'))).join(' · ')+
  ' · Checkboxes follow the selected playlist. Choose CUSTOM to edit manually.':
  'CUSTOM controls selected. Choose a saved playlist to reuse its songs.';
}
function updateCount(preserveStatus=false){
 if(!loaded){
  $('brRouteCounts').textContent='SIGN IN TO LOAD THE MASTER CATALOG';
  $('brRouteSave').textContent='SAVE · SIGN IN REQUIRED';
  $('brRouteSave').disabled=busy;return;
 }
 const route=resolved();
 $('brRouteCounts').textContent=entries.length+' FILES · '+(route.routing.frontAlbums?.length||0)+' FRONT · '+
  (route.routing.storeAlbums?.length||0)+' STORE · '+
  (route.routing.playerSongPaths?.length||0)+' PLAYER · '+(route.routing.radioSongPaths?.length||0)+' RADIO';
 updatePlaylistHint();
 $('brRouteSave').textContent=serverReady?'SAVE ROUTING CHANGES':'SAVE · CONNECTION NEEDED';
 $('brRouteSave').disabled=busy;
 if(changed()&&preserveStatus!==true)status(serverReady?'UNSAVED ROUTING CHANGES · SAVE ROUTING CHANGES to publish.':
  'READ ONLY · Publisher needs the new Music routing deployment before it can save.');
}
// The same flat album, master and song rows as the GE playlist editor.
// Data remains in the existing destination-specific routing flags.
const expandedAlbums=new Set();
const viewFields={radio:'radioSongPaths',player:'playerSongPaths',store:'storeSongPaths',storeAlbums:'frontAlbums'};
const viewDestination=()=>view==='storeAlbums'?'front':view;
function routingCheckbox(kind,values,aria,select){
 const hit=document.createElement('label');hit.className='brPlaylistAlbumCheck';
 const box=document.createElement('input');box.type='checkbox';box.setAttribute('aria-label',aria);
 const selected=effective(kind),count=values.filter(value=>selected.has(value)).length;
 const destination=Object.keys(DEST_KEYS).find(d=>DEST_KEYS[d].includes(kind));
 const canSelect=value=>kind==='playerSongPaths'?!shared.isStoreOnly(value):kind!=='radioSongPaths'||!entries.some(row=>row.path===value&&row.cues?.length)||flags[kind].has(value);
 box.disabled=!!assignments[destination]||!values.length||(values.length===1&&!canSelect(values[0]));
 box.checked=values.length>0&&count===values.length;box.indeterminate=count>0&&count<values.length;
 if(box.disabled&&kind==='radioSongPaths'&&!assignments[destination])hit.title='Private cue test available; on-air cue approval pending.';
 box.addEventListener('change',()=>{
  if(box.disabled)return;
  for(const value of values){if(box.checked){if(canSelect(value))flags[kind].add(value);}else flags[kind].delete(value);}
  select();
 });
 hit.append(box);return hit;
}
function render(){
 const list=$('brRouteSongList'),header=$('brRouteStickyHead');
 list.replaceChildren();header.replaceChildren();
 const kind=viewFields[view]||viewFields.radio;
 const albumOnly=view==='storeAlbums';
 const selected=effective(kind);
 const visibleEntries=kind==='playerSongPaths'?entries.filter(row=>!shared.isStoreOnly(row.path)):entries;
 const values=albumOnly?names:visibleEntries.map(row=>row.path);
 const master=document.createElement('div');master.className='brPlaylistAlbumHead brPlaylistMaster';
 const masterTitle=document.createElement('span');masterTitle.textContent='ALL ALBUMS · '+values.filter(value=>selected.has(value)).length+'/'+values.length;
 if(albumOnly){
  const columns=document.createElement('div');columns.className='brPlaylistAlbumHead brRouteAlbumColumns';
  const label=document.createElement('span');label.textContent='ALBUM VISIBILITY';
  const front=document.createElement('b');front.textContent='FRONT';
  const store=document.createElement('b');store.textContent='STORE';
  columns.append(label,front,store);list.append(columns);
  master.append(masterTitle,routingCheckbox('frontAlbums',values,'Select all front albums',render),routingCheckbox('storeAlbums',values,'Select all store albums',render));
 }else master.append(masterTitle,routingCheckbox(kind,values,'Select or clear every eligible song for '+view,render));
 list.append(master);
 const term=$('brRouteSearch').value.trim().toLowerCase(),albumFilter=$('brRouteAlbum').value;
 for(const album of names){
  if(albumFilter&&albumFilter!==album)continue;
  const allSongs=visibleEntries.filter(row=>row.album===album);
  const songs=allSongs.filter(row=>!term||(album+' '+row.title+' '+row.path).toLowerCase().includes(term));
  if(!songs.length)continue;
  const albumValues=albumOnly?[album]:allSongs.map(row=>row.path);
  const count=albumValues.filter(value=>selected.has(value)).length;
  const group=document.createElement('section');group.className='brPlaylistAlbumGroup';
  const head=document.createElement('div');head.className='brPlaylistAlbumHead';
  const title=document.createElement(albumOnly?'span':'button');title.textContent=albumOnly?album:album+' · '+count+'/'+albumValues.length;
  const body=document.createElement('div');body.className='brPlaylistAlbumSongs';
  if(!albumOnly){
   title.type='button';title.className='brPlaylistAlbumExpand';
   const opened=expandedAlbums.has(album)||!!term||!!albumFilter;
   title.setAttribute('aria-expanded',String(opened));body.hidden=!opened;
   title.addEventListener('click',()=>{const open=body.hidden;body.hidden=!open;title.setAttribute('aria-expanded',String(open));if(open)expandedAlbums.add(album);else expandedAlbums.delete(album);});
  }
  if(albumOnly)head.append(title,routingCheckbox('frontAlbums',[album],'Show '+album+' on front',render),routingCheckbox('storeAlbums',[album],'Show '+album+' in store',render));
  else head.append(title,routingCheckbox(kind,albumValues,'Select every song on '+album,render));
  group.append(head);
  if(!albumOnly)for(const row of songs){
   const line=document.createElement('div');line.className='brPlaylistSongRow';
   const label=document.createElement('span');label.className='brSongCaption';label.textContent=row.title;label.title=row.path;
   if(row.cues?.length){
    const button=document.createElement('button');button.type='button';button.className='brRouteCueOpen';
    button.textContent='CUES';button.setAttribute('aria-label','Test cue markers for '+row.title);
    button.addEventListener('click',()=>openCuePreview(row));label.append(button);
   }
   line.append(label,routingCheckbox(kind,[row.path],'Include '+row.title+' in '+view,render));body.append(line);
  }
  if(!albumOnly)group.append(body);
  list.append(group);
 }
 if(list.childElementCount===(albumOnly?2:1)){const empty=document.createElement('p');empty.textContent='NO MATCHING SONGS';list.append(empty);}
 updateCount();
}
const arrivalFields={"stars":[1800,0,10000],"sunFade":[1800,100,10000],"sunEnd":[18000,1000,60000],"approach":[20400,1000,90000],"enter":[2500,100,15000],"sunScale":[0.76,0.1,3],"sunTravel":[0.64,0.1,2],"bank":[0.72,0.1,0.95],"planetScale":[0.85,0.1,3],"planetFade":[700,100,10000],"panelFade":[1200,100,10000],"panelOut":[500,100,10000]};
function arrivalSettings(input={}){const out={};for(const [k,[d,min,max]] of Object.entries(arrivalFields)){const v=input[k]??d;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid '+k);out[k]=v;}if(out.sunEnd<=out.stars+out.sunFade||out.approach<out.sunEnd)throw Error('Sun movement must finish before approach ends');return out;}

const arrivalPanel=document.createElement('details');arrivalPanel.hidden=false;arrivalPanel.innerHTML='<summary>ADVANCED ANIMATION</summary><p>Shared album entrance · timing in milliseconds, scales as multipliers.</p><div></div><p role="status"></p>';$('brRouteAlbumSection').append(arrivalPanel);const arrivalAlbum=document.createElement('select');arrivalAlbum.setAttribute('aria-label','Select album');for(const name of ORDER)arrivalAlbum.add(new Option(name,name));arrivalAlbum.value='Aether';$('brRouteAlbumSection').prepend(arrivalAlbum);const arrivalInputs={};const labels={stars:'Stars introduction',sunFade:'Sun fade in',sunEnd:'Sun movement end (absolute)',approach:'Planet approach end (absolute)',enter:'Play transition',sunScale:'Sun initial scale',sunTravel:'Sun horizontal travel factor',bank:'Sun bank threshold',planetScale:'Planet initial scale',planetFade:'Planet fade in',panelFade:'Information fade in',panelOut:'Information fade out'};for(const [k,[d,min,max]] of Object.entries(arrivalFields)){const label=document.createElement('label');label.style.display='block';label.textContent=labels[k]+' ';const input=document.createElement('input');input.type='number';input.min=min;input.max=max;input.step='any';input.value=d;label.append(input);arrivalPanel.querySelector('div').append(label);arrivalInputs[k]=input;}
let arrivalPrevious=null,arrivalLoaded=false;const arrivalStatus=arrivalPanel.querySelector('[role=status]');const fillArrival=v=>{for(const k in arrivalInputs)arrivalInputs[k].value=v[k]};async function arrivalRequest(settings){const secret=token();if(!secret)throw Error('Sign in first');const r=await fetch(API+'/manage/arrival-settings?album='+encodeURIComponent(arrivalAlbum.value),{method:settings?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},...(settings?{body:JSON.stringify({settings})}:{})});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Vault unavailable');fillArrival(arrivalSettings(j.settings));arrivalPrevious=j.previous;arrivalLoaded=true;arrivalStatus.textContent=settings?'SAVED · Reload album to test':'Published settings loaded';}
function arrivalButton(name,fn){const b=document.createElement('button');b.type='button';b.textContent=name;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){arrivalStatus.textContent='NOT SAVED · '+e.message}finally{b.disabled=false}};arrivalPanel.append(b)}
arrivalButton('LOAD PUBLISHED',()=>arrivalRequest());arrivalButton('SAVE & APPLY',()=>{if(!arrivalLoaded)throw Error('Load published settings first');return arrivalRequest(arrivalSettings(Object.fromEntries(Object.entries(arrivalInputs).map(([k,v])=>[k,v.valueAsNumber]))))});arrivalButton('RESTORE PREVIOUS',()=>{if(!arrivalPrevious)throw Error('Load published settings first');return arrivalRequest(arrivalPrevious)});arrivalButton('RESET DEFAULTS',()=>{fillArrival(arrivalSettings());arrivalStatus.textContent='Defaults staged · Save & Apply to publish'});arrivalButton('OPEN ALBUM',()=>{const name=arrivalAlbum.value;window.open('/radio/?qr=1&intro=1&kind=album&album='+encodeURIComponent(name),'_blank','noopener')});arrivalAlbum.addEventListener('change',()=>{arrivalLoaded=false;arrivalPrevious=null;arrivalRequest().catch(e=>arrivalStatus.textContent=e.message)});arrivalPanel.addEventListener('toggle',()=>{if(arrivalPanel.open&&!arrivalLoaded)arrivalRequest().catch(e=>arrivalStatus.textContent=e.message)});
function setView(next){
 if(!viewFields[next])return;
 if(next!==view)expandedAlbums.clear();
 view=next;
 $('brRouteMatrix').dataset.view=view;
 for(const select of root.querySelectorAll('[data-route-playlist]'))select.closest('label').hidden=select.dataset.routePlaylist!==viewDestination();
 $('brRouteRadioSettings').hidden=view!=='radio';
 root.querySelectorAll('[data-route-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.routeView===view)));
 render();
}
async function load(force=false,freshManifest=null){
 if(busy)return false;
 if(changed()&&!force&&!confirm('Discard unsaved master checkboxes and refresh?'))return false;
 busy=true;$('brRouteRefresh').disabled=true;$('brRouteSave').disabled=true;
 status('READING MASTER MUSIC MANIFEST…');
 try{
  const manifest=freshManifest||await readManifest('main',true);
  shared.setCueManifest(manifest);
  // Stage inventory and routing before replacing visible selections.
  const nextEntries=[...new Set(manifest.files.filter(path=>typeof path==='string'&&SONG.test(path)&&!path.includes('..')))]
   .map(path=>({path,album:albumOf(path),title:songOf(path),cues:readCues(manifest,path)}))
   .sort(songOrder);
  if(!nextEntries.length)throw Error('No committed song files. Settings were not changed.');
  const nextNames=[...new Set(nextEntries.map(row=>row.album))].sort(order);
  let record,nextExpected=null,nextPlaylists=[],nextRevision='',nextReady=false,notice='';
  try{
   const result=await ownerApi('GET');
   if(!Object.prototype.hasOwnProperty.call(result,'routing'))throw Error('Publisher needs deployment of the new Music routing handler.');
   if(!Array.isArray(result.playlists)||!result.playlists.every(p=>Array.isArray(p.songs))||
      typeof result.playlistRevision!=='string')
    throw Error('The updated playlist-first Publisher must be deployed to enable saving.');
   record=result.routing;nextExpected=JSON.parse(JSON.stringify(record));
   nextPlaylists=result.playlists;nextRevision=result.playlistRevision;nextReady=true;
  }catch(error){
   const current=await fetch('../config/site-live.json?router='+Date.now(),{cache:'no-store'});
   if(!current.ok)throw error;
   const cfg=await current.json(),saved=cfg.music?.catalogRouting||{};
   record={...saved,radioSongPaths:cfg.music?.radioMasterSongPaths||[]};
   try{
    const response=await fetch('../playlists/registry.json?router='+Date.now(),{cache:'no-store'});
    if(response.ok){const data=await response.json();nextPlaylists=shared.entries(data)}
   }catch(_){}
   const detail=String(error.message||error);
   notice=/GitHub|HTTP 401|HTTP 403/i.test(detail)
     ?'GITHUB CONNECTION FAILED · '+detail+
       ' · The private Vault can still be connected. Verify the Publisher GitHub App installation and Contents permission before saving.'
     :'READ ONLY · '+detail+' · Verify the Back Room Publisher connection before saving.';
  }
  entries=nextEntries;names=nextNames;expected=nextExpected;playlists=nextPlaylists;playlistRevision=nextRevision;serverReady=nextReady;
  const select=$('brRouteAlbum'),prior=select.value;
  select.replaceChildren(new Option('ALL ALBUMS',''));
  for(const album of names)select.add(new Option(album,album));
  select.value=names.includes(prior)?prior:'';
  window.GE_BACKROOM_MUSIC_CATALOG_READY?.();
  window.GE_BACKROOM_PLAYLIST_CATALOG_UPDATED?.(entries.map(row=>row.path));
  useRecord(record);loaded=true;render();
  status(serverReady?'READY · '+entries.length+' MUSIC FILES · ONE PUBLISHED MASTER.':notice);
  return true;
 }catch(error){serverReady=false;status('NOT LOADED · '+String(error.message||error)+' · Existing choices retained.');return false}
 finally{busy=false;$('brRouteRefresh').disabled=false;updateCount(true)}
}
async function save(){
 if(busy)return;
 if(!loaded){status('SIGN IN AND PRESS REFRESH TO LOAD THE MASTER CATALOG.');return;}
 if(!serverReady){
  status('NOT SAVED · Radio music publishing is not connected. Your choices are only on this screen. Check the GitHub authorization message above, then REFRESH.');
  return;
 }
 if(!changed()){status('NO CHANGES.');return;}
 const resolvedSelection=resolved();
 if(resolvedSelection.missing.length){
  status('NOT SAVED · Missing playlist: '+resolvedSelection.missing.join(', ')+'. Refresh and repair the selection.');return;
 }
 const now=resolvedSelection.routing;
 const oldRadio=Array.isArray(expected?.radioSongPaths)?expected.radioSongPaths:[];
 const radioSongPaths=assignments.radio?[...now.radioSongPaths]:
  [...oldRadio.filter(path=>flags.radioSongPaths.has(path)),
   ...sorted('radioSongPaths').filter(path=>!oldRadio.includes(path))];
 const routing={frontAlbums:[...now.frontAlbums],storeAlbums:[...now.storeAlbums],
  storeSongPaths:[...now.storeSongPaths],playerSongPaths:[...now.playerSongPaths],
  radioSongPaths,assignments:{...assignments}};
 if(!routing.radioSongPaths.length){status('NOT SAVED · Retain at least one RADIO track.');return;}
 const pendingCues=entries.filter(row=>row.cues?.length&&routing.radioSongPaths.includes(row.path)&&!oldRadio.includes(row.path));
 if(pendingCues.length){status('NOT SAVED · '+pendingCues.map(row=>row.title).join(', ')+' · Test the master cues first; independent on-air cue playback is not verified. Other Radio selections remain unchanged.');return;}
 if(!confirm('PUBLISH FRONT / STORE / PLAYER / RADIO CHECKBOXES?\n\nThis changes public music routing and the website Radio rotation in one GitHub commit. It does not change payments or the separate legacy BLITZ DJ queue.'))return;
 busy=true;$('brRouteSave').disabled=true;status('SAVING ALL MUSIC DESTINATIONS…');
 try{
  const result=await ownerApi('POST',{action:'save_catalog_routing',routing,expectedRouting:expected,playlistRevision});
  if(!result.commit||!result.routing)throw Error('No GitHub commit confirmation.');
  // Verify actual GitHub content before clearing the owner's unsaved choices.
  const proof=await ownerApi('GET');
  if(!proof.routing||JSON.stringify(proof.routing)!==JSON.stringify(result.routing))
    throw Error('Commit '+result.commit.slice(0,12)+' exists, but GitHub readback differs. Do not retry until reviewed.');
  expected=JSON.parse(JSON.stringify(proof.routing));useRecord(proof.routing);render();
  status('GITHUB VERIFIED · '+result.commit.slice(0,12)+' · ALL CHECKBOXES SAVED.');
 }catch(error){status('NOT SAVED · '+String(error.message||error))}
 finally{busy=false;updateCount()}
}
async function refreshCatalog(){
 if(busy)return;
 if(changed()&&!confirm('Discard unsaved master checkboxes and refresh?'))return;
 busy=true;$('brRouteRefresh').disabled=true;$('brRouteSave').disabled=true;
 status('SCANNING GITHUB MUSIC FILES…');
 try{
  // One owner action scans the actual repository, rebuilds only if necessary,
  // then reads the exact resulting GitHub revision, never stale Pages HTML.
  const result=await ownerApi('POST',{action:'rebuild_manifest'});
  const manifest=await readManifest(result.commit||'main',false,Number(result.count));
  closeCuePreview();
  busy=false;
  if(await load(true,manifest)&&serverReady)
   status('GITHUB CATALOG '+(result.unchanged?'CURRENT':'UPDATED')+' · '+entries.length+' MUSIC FILES'+
    (result.commit?' · '+result.commit.slice(0,12):'')+' · READY');
 }catch(error){serverReady=false;status('REFRESH FAILED · '+String(error.message||error)+' · Existing choices retained.')}
 finally{busy=false;$('brRouteRefresh').disabled=false;updateCount(true)}
}
// Existing station and playlist controls are mounted in their dedicated panels.
// Public Player settings remain in WEBSITE.
const djRow=document.createElement('div');
djRow.className='brRouteDjSaveRow';
djRow.innerHTML='<label for="brRouteDjName">BLITZ PLAYLIST NAME</label>'+
 '<input id="brRouteDjName" type="text" maxlength="100" value="GE Master Rotation" aria-label="Name for the original BLITZ playlist">'+
 '<button type="button" id="brRouteDjSave">SAVE CHECKED RADIO SONGS AS BLITZ PLAYLIST</button>'+
 '<p class="brRouteHelp">SAVE creates or updates a playlist in the original BLITZ DJ Booth, but does not put it on air. After saving, choose it under RADIO 1 and press USE ON RADIO 1.</p>';
$('brRouteRadioAux').insertBefore(djRow,$('brRadioStationStatus'));
async function saveBlitzPlaylist(){
 if(!loaded||busy)return;
 if(!serverReady){status('The new Publisher must be deployed before saving a Radio selection.');return;}
 if(changed()){status('SAVE ALL CHANGES first, so the approved RADIO checkboxes match GitHub.');return;}
 const chosen=[...resolved().routing.radioSongPaths],name=$('brRouteDjName').value.trim();
 if(!name||!chosen.length){status('Enter a playlist name and check at least one RADIO song.');return;}
 if(!confirm('SAVE '+chosen.length+' RADIO SONGS IN THE ORIGINAL BLITZ DJ BOOTH AS "'+name+'"?\n\nThis saves a playlist only. It will not change the live radio until you press USE ON RADIO 1.'))return;
 busy=true;$('brRouteDjSave').disabled=true;status('VERIFYING MUSIC FILES AND SAVING BLITZ DJ PLAYLIST…');
 try{
  if(typeof window.GE_BACKROOM_SAVE_RADIO_SELECTION!=='function')
   throw Error('The original BLITZ playlist connection is not available on this page.');
  const saved=await window.GE_BACKROOM_SAVE_RADIO_SELECTION(name,chosen);
  if(saved.cancelled){status('BLITZ playlist update cancelled.');return;}
  status(saved.vaultSaved?
   'BLITZ DJ PLAYLIST SAVED · '+saved.name+' · '+saved.count+' SONGS · VAULT VERIFIED. Choose the playlist and press USE ON RADIO 1.':
   'BLITZ PLAYLIST SAVED · '+saved.name+' · '+saved.count+' SONGS · VAULT SYNC NOT VERIFIED. '+saved.vaultError);
  document.getElementById('brRadio1Check')?.click();
 }catch(error){status('BLITZ PLAYLIST NOT VERIFIED · '+String(error.message||error))}
 finally{busy=false;$('brRouteDjSave').disabled=false;updateCount()}
}
$('brRouteDjSave').addEventListener('click',()=>void saveBlitzPlaylist());
$('brRoutePlaylistLoad').addEventListener('click',()=>{
 if(!loaded||busy){status('SIGN IN AND REFRESH THE CATALOG FIRST.');return;}
 const destination=viewDestination(),select=root.querySelector('[data-route-playlist="'+destination+'"]'),chosen=select.value;
 if(chosen===assignments[destination])return;
 if(!chosen&&assignments[destination]){
  const previous=resolved().routing;
  for(const key of DEST_KEYS[destination])flags[key]=new Set(previous[key]||[]);
 }
 assignments[destination]=chosen;
 if(destination==='radio'&&chosen&&chosen!=='@all'){
  const name=playlists.find(p=>p.id===chosen)?.name;
  if(name)$('brRouteDjName').value=name;
 }
 render();
});
$('brRoutePlaylistSave').addEventListener('click',async()=>{
 if(!loaded||busy||!serverReady){status('SIGN IN AND REFRESH THE CATALOG FIRST.');return;}
 const kind=viewFields[view],selected=effective(kind);
 const tracks=entries.filter(row=>selected.has(view==='storeAlbums'?row.album:row.path)).map(row=>({track_path:row.path,track_title:row.title,album:row.album}));
 if(!tracks.length){status('SELECT AT LEAST ONE SONG OR ALBUM TO SAVE.');return;}
 const prior=playlists.find(p=>p.id===assignments[viewDestination()]);
 const name=prompt('Save selected songs as a shared GE playlist:',prior?.name||'');
 if(name===null||!name.trim())return;
 const control=$('brRoutePlaylistSave');control.disabled=true;
 try{
  const result=await window.GE_BACKROOM_SAVE_CATALOG_PLAYLIST(name.trim(),tracks);
  if(result?.commit)status('PLAYLIST SAVED & VERIFIED IN GITHUB · '+name.trim()+' · '+result.commit.slice(0,12));
  else status('PLAYLIST NOT SAVED.');
 }catch(error){status('PLAYLIST NOT VERIFIED · '+String(error.message||error))}
 finally{control.disabled=false}
});
$('brRouteRefresh').addEventListener('click',()=>void refreshCatalog());
$('brRouteSave').addEventListener('click',()=>void save());
$('brRouteSearch').addEventListener('input',render);
$('brRouteAlbum').addEventListener('change',render);
root.querySelectorAll('[data-route-view]').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.routeView)));
const prior=window.GE_BACKROOM_TAB_SELECTED;
window.GE_BACKROOM_TAB_SELECTED=tab=>{
 prior?.(tab);
 if(tab!=='radio')closeCuePreview();
 if(tab==='radio'&&token()&&(!loaded||!changed()))void load(true);
};
window.GE_BACKROOM_READ_MUSIC_MANIFEST=()=>readManifest('main',true);
window.GE_BACKROOM_PLAYLIST_REGISTRY_UPDATED=async()=>{
 if(!loaded||busy||!token())return;
 try{
  const result=await ownerApi('GET');
  if(!Array.isArray(result.playlists)||typeof result.playlistRevision!=='string')throw Error('Playlist registry unavailable');
  playlists=result.playlists;playlistRevision=result.playlistRevision;populatePlaylistChoices();render();
 }catch(error){status('PLAYLIST REGISTRY REFRESH FAILED · '+String(error.message||error));}
};
window.GE_BACKROOM_ROUTER_LOAD=()=>{if(token()&&!loaded)void load()};
window.GE_BACKROOM_ROUTER_DIRTY=changed;
setView('radio');
// The Back Room boot callback can execute before this deferred script mounts.
// Loading here also restores RADIO directly after login on an already-active tab.
if(token()&&!loaded)void load();
})();
