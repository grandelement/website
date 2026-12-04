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
let entries=[],names=[],view='all',loaded=false,busy=false,serverReady=false,expected=null,baseSignature='';
let cuePreview=null,cueEnd=null;
let flags={frontAlbums:new Set(),storeAlbums:new Set(),storeSongPaths:new Set(),playerSongPaths:new Set(),radioSongPaths:new Set()};
const albumOf=path=>(String(path).split('/')[2]||'').replace(/^Grand Element - (?:\d{4} - )?/,'').trim()||'Other';
const songOf=path=>{
 let name=String(path).split('/').pop()||'';
 try{name=decodeURIComponent(name)}catch(_){}
 return name.replace(/\.(mp3|m4a|wav|ogg|flac)$/i,'').replace(/^[^_]+_\d+[-_]?/,'').replace(/_/g,' ').replace(/\s+/g,' ').trim();
};
const order=(a,b)=>{let x=ORDER.indexOf(a),y=ORDER.indexOf(b);return (x<0?999:x)-(y<0?999:y)||a.localeCompare(b)};
const trackNumber=path=>{
 const file=String(path).split('/').pop()||'';
 const match=file.match(/_(\d{1,3})(?=[_-])/);
 return match?Number(match[1]):Number.POSITIVE_INFINITY;
};
const songOrder=(a,b)=>order(a.album,b.album)||
 (trackNumber(a.path)-trackNumber(b.path))||
 a.path.localeCompare(b.path,undefined,{numeric:true,sensitivity:'base'});
const status=message=>{$('brRouteStatus').textContent=String(message)};
const RAW_GITHUB='https://raw.githubusercontent.com/grandelement/website/';
function readCues(manifest,path){
 const cues=manifest?.cueTracks?.[path];
 if(!Array.isArray(cues)||cues.length<2||cues[0]?.start_ms!==0||
   !cues.every((c,i)=>typeof c?.title==='string'&&c.title.trim()&&Number.isSafeInteger(c.start_ms)&&
     c.start_ms>=0&&(i===0||c.start_ms>cues[i-1].start_ms)))return [];
 return cues.map(c=>({title:c.title,start_ms:c.start_ms}));
}
async function readManifest(ref='main',allowPublished=false,expectedCount=null){
 const urls=[RAW_GITHUB+encodeURIComponent(ref)+'/radio/manifest.json?fresh='+Date.now()];
 if(allowPublished)urls.push('../radio/manifest.json?router='+Date.now());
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
// Same GitHub playlist registry and owner session as the GE playlist editor.
async function playlistApi(method,body){
 const secret=token();if(!secret)throw Error('Sign in to the private Back Room first.');
 const response=await fetch(API+'/manage/github-playlists',{
  method,cache:'no-store',headers:{Authorization:'Bearer '+secret,...(body?{'Content-Type':'application/json'}:{})},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data.ok!==true)throw Error(data.error||'GitHub playlist HTTP '+response.status);
 return data;
}
const COLUMN={radio:'radioSongPaths',player:'playerSongPaths',store:'storeSongPaths'};
const playlistStatus=message=>{$('brRoutePlaylistStatus').textContent=String(message)};
function selectedColumnSongs(){
 const key=COLUMN[$('brRoutePlaylistColumn').value];
 if(!key)return [];
 const approved=effective(key);
 return entries.filter(row=>approved.has(row.path)).map(row=>row.path);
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
 const picker=$('brRouteSavedPlaylist'),prior=picker.value;
 picker.replaceChildren(new Option('CHOOSE SAVED PLAYLIST',''));
 for(const playlist of playlists){
  if(!playlist?.id||!playlist?.name)continue;
  const available=(playlist.songs||[]).filter(path=>entries.some(e=>e.path===path));
  picker.add(new Option(String(playlist.name)+' · '+available.length+' SONGS',playlist.id));
 }
 picker.value=playlists.some(row=>row.id===prior)?prior:'';
}
function updatePlaylistHint(){
 const active=Object.entries(assignments).filter(([,id])=>!!id);
 $('brRoutePlaylistHint').textContent=active.length?
  active.map(([dest,id])=>dest.toUpperCase()+': '+(id==='@all'?'ALL SONGS':(playlists.find(p=>p.id===id)?.name||'MISSING PLAYLIST'))).join(' · ')+
  ' · Checkboxes follow the selected playlist. Choose CUSTOM to edit manually.':
  'CUSTOM controls selected. Choose a saved playlist to reuse its songs.';
}
function updateCount(preserveStatus=false){
 const picked=$('brRoutePlaylistColumn').value;
 const chosen=loaded?selectedColumnSongs().length:0;
 $('brRoutePlaylistSelectionCount').textContent=loaded?
  chosen+' CHECKED '+picked.toUpperCase()+' SONGS · Name and save this list.':
  'Loading song selections…';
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
function toggle(kind,value,aria){
 const label=document.createElement('label');label.className='brRouteBox';
 label.title=aria+' · '+value;
 const input=document.createElement('input');input.type='checkbox';input.checked=effective(kind).has(value);
 const destination=Object.keys(DEST_KEYS).find(d=>DEST_KEYS[d].includes(kind));
 const pendingCue=kind==='radioSongPaths'&&entries.some(row=>row.path===value&&row.cues?.length)&&!effective(kind).has(value);
 input.disabled=!!assignments[destination]||pendingCue;
 if(pendingCue)label.title='Private cue test available; on-air cue approval pending.';
 input.setAttribute('aria-label',aria+' '+value);
 input.addEventListener('change',()=>{if(input.checked)flags[kind].add(value);else flags[kind].delete(value);updateCount()});
 label.append(input);return label;
}
function albumGroupToggle(kind,album,songs,word){
 const label=document.createElement('label');label.className='brRouteAlbumToggle';
 const box=document.createElement('input');box.type='checkbox';
 const selected=effective(kind);
 const checked=songs.filter(row=>selected.has(row.path)).length;
 const destination=Object.keys(DEST_KEYS).find(d=>DEST_KEYS[d].includes(kind));
 box.disabled=!!assignments[destination];
 box.checked=checked===songs.length;box.indeterminate=checked>0&&checked<songs.length;
 box.setAttribute('aria-label',word+' for all songs on '+album);
 box.addEventListener('change',()=>{
  for(const row of songs){
   if(box.checked){if(kind!=='radioSongPaths'||!row.cues?.length||flags[kind].has(row.path))flags[kind].add(row.path);}
   else flags[kind].delete(row.path);
  }
  render();
 });
 label.append(word+' ',box);return label;
}
function render(){
 const list=$('brRouteSongList'),header=$('brRouteStickyHead');
 list.replaceChildren();header.replaceChildren();
 const cols=view==='all'?PATH_KEYS:view==='front'?[]:view==='store'?['storeSongPaths']:view==='player'?['playerSongPaths']:['radioSongPaths'];
 const grid='minmax(0,1fr)'+cols.map(()=>' 49px').join('');
 header.style.gridTemplateColumns=grid;
 const word=document.createElement('strong');word.textContent='ALBUM / SONG';header.append(word);
 for(const kind of cols){const el=document.createElement('strong');el.textContent=kind==='storeSongPaths'?'STORE':kind==='playerSongPaths'?'PLAYER':'RADIO';header.append(el)}
 const term=$('brRouteSearch').value.trim().toLowerCase(),albumFilter=$('brRouteAlbum').value;
 for(const album of names){
  if(albumFilter&&albumFilter!==album)continue;
  const songs=entries.filter(row=>row.album===album&&(!term||(album+' '+row.title+' '+row.path).toLowerCase().includes(term)));
  if(!songs.length)continue;
  const group=document.createElement('section');group.className='brRouteAlbum';
  group.style.setProperty('--br-album-color',COLORS[album]||'#6da7c6');
  const head=document.createElement('div');head.className='brRouteAlbumHead';
  const title=document.createElement('strong');title.textContent=album+' · '+songs.length+' SONGS';head.append(title);
  if(view==='all'||view==='front'){
   const c=document.createElement('div');c.className='brRouteAlbumToggle';
   c.append('FRONT ',toggle('frontAlbums',album,'Show album on front'));head.append(c);
  }
  if(view==='all'||view==='store'){
   const c=document.createElement('div');c.className='brRouteAlbumToggle';
   c.append('STORE ',toggle('storeAlbums',album,'Show album in store'));head.append(c);
  }
  const albumSongs=entries.filter(row=>row.album===album);
  if(view==='all'||view==='player')head.append(albumGroupToggle('playerSongPaths',album,albumSongs,'PLAYER'));
  if(view==='all'||view==='radio')head.append(albumGroupToggle('radioSongPaths',album,albumSongs,'RADIO'));
  group.append(head);
  if(view!=='front')for(const row of songs){
   const line=document.createElement('div');line.className='brRouteSong';line.style.gridTemplateColumns=grid;
   const label=document.createElement('span');label.className='brRouteName';label.textContent=row.title;label.title=row.path;
   if(row.cues?.length){
    const button=document.createElement('button');button.type='button';button.className='brRouteCueOpen';
    button.textContent='TEST '+row.cues.length+' CUES';button.setAttribute('aria-label','Test cue markers for '+row.title);
    button.addEventListener('click',()=>openCuePreview(row));label.append(button);
   }
   line.append(label);
   for(const kind of cols)line.append(toggle(kind,row.path,kind==='radioSongPaths'?'Approve Radio Shuffle':kind==='playerSongPaths'?'Show in Music Player':'Show in Store'));
   group.append(line);
  }
  list.append(group);
 }
 if(!list.childElementCount)list.textContent='NO MATCHING SONGS';
 updateCount();
}
function setView(next){
 view=next;
 if(COLUMN[next])$('brRoutePlaylistColumn').value=next;
 $('brRouteMatrix').dataset.view=view;
 root.querySelectorAll('[data-route-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.routeView===view)));
 // Advanced station tools have their own panel, independent of catalog filters.
 render();
}
async function load(force=false,freshManifest=null){
 if(busy)return false;
 if(changed()&&!force&&!confirm('Discard unsaved master checkboxes and refresh?'))return false;
 busy=true;$('brRouteRefresh').disabled=true;$('brRouteSave').disabled=true;
 status('READING MASTER MUSIC MANIFEST…');
 try{
  const manifest=freshManifest||await readManifest('main',true);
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
  useRecord(record);loaded=true;render();
  status(serverReady?'READY · '+entries.length+' MUSIC FILES · ONE PUBLISHED MASTER.':notice);
  return true;
 }catch(error){serverReady=false;status('NOT LOADED · '+String(error.message||error)+' · Existing choices retained.');return false}
 finally{busy=false;$('brRouteRefresh').disabled=false;updateCount(true)}
}
async function saveCheckedPlaylist(){
 if(busy)return;
 if(!loaded||!serverReady){
  playlistStatus('NOT SAVED · Sign in and REFRESH the catalog first.');return;
 }
 const name=$('brRoutePlaylistName').value.trim(),songs=selectedColumnSongs();
 const column=$('brRoutePlaylistColumn').value.toUpperCase();
 if(!name||name.length>100){playlistStatus('ENTER A PLAYLIST NAME (1–100 CHARACTERS).');return}
 if(!songs.length){playlistStatus('CHECK AT LEAST ONE '+column+' SONG FIRST.');return}
 if(songs.length>500){playlistStatus('A PLAYLIST CAN CONTAIN UP TO 500 SONGS.');return}
 const existing=playlists.find(row=>row.name.trim().toLowerCase()===name.toLowerCase());
 if(existing&&!confirm('OVERWRITE SAVED PLAYLIST "'+existing.name+'" WITH '+songs.length+
    ' CHECKED '+column+' SONGS?\n\nThis replaces its songs wherever the playlist is assigned. It does not change the live DJ queue.'))return;
 const control=$('brRouteSavePlaylist');
 busy=true;control.disabled=true;
 playlistStatus('SAVING '+songs.length+' CHECKED '+column+' SONGS TO GITHUB…');
 try{
  const result=await playlistApi('POST',{action:'save',playlist:{
   id:existing?.id||'',name,public:existing?.visibility==='published',
   tracks:songs.map((track_path,position)=>({track_path,position}))
  }});
  if(!result.id||!result.commit_sha)throw Error('GitHub did not confirm the playlist commit.');
  // Verify the saved rows from GitHub before reporting success.
  const proof=await playlistApi('GET');
  const saved=proof.items?.find(row=>row.id===result.id);
  const verifiedSongs=(saved?.tracks||[]).map(row=>row.track_path);
  if(!saved||JSON.stringify(verifiedSongs)!==JSON.stringify(songs))
   throw Error('GitHub commit '+result.commit_sha.slice(0,12)+' exists, but the playlist readback differs. Inspect before retrying.');
  if(!Array.isArray(proof.items)||!proof.commit_sha)
   throw Error('Playlist write succeeded but the GitHub registry revision could not be verified.');
  playlists=proof.items.map(row=>{
   let metadata={};try{metadata=JSON.parse(row.metadata_json||'{}')}catch(_){}
   return {id:String(row.id||''),name:String(row.name||''),
    visibility:metadata.visibility||'unlisted',
    songs:(row.tracks||[]).map(track=>track.track_path)};
  });
  playlistRevision=proof.commit_sha;
  populatePlaylistChoices();
  $('brRouteSavedPlaylist').value=result.id;
  playlistStatus(existing?
   'EXISTING PLAYLIST UPDATED AND VERIFIED · "'+saved.name+'" · '+songs.length+
    ' SONGS · Destinations already assigned to it will use the updated songs after deployment. Live BLITZ is unchanged.':
   'PLAYLIST SAVED AND VERIFIED · "'+saved.name+'" · '+songs.length+
    ' SONGS · Select it under SAVED PLAYLISTS to reload. No public routing was changed.');
 }catch(error){playlistStatus('PLAYLIST NOT VERIFIED · '+String(error.message||error))}
 finally{busy=false;control.disabled=false;updateCount()}
}
function loadSavedPlaylistIntoCheckboxes(){
 if(busy||!loaded)return;
 const id=$('brRouteSavedPlaylist').value,playlist=playlists.find(row=>row.id===id);
 if(!playlist){playlistStatus('CHOOSE A SAVED PLAYLIST FIRST.');return;}
 const destination=$('brRoutePlaylistColumn').value,key=COLUMN[destination];
 if(!key)return;
 const available=new Set(entries.map(row=>row.path));
 const songs=playlist.songs||[],missing=songs.filter(path=>!available.has(path));
 if(!songs.length||missing.length){
  playlistStatus('NOT LOADED · Playlist is empty or contains '+missing.length+
   ' unavailable files. Repair it in FULL PLAYLIST EDITOR first.');return;
 }
 const current=effective(key);
 if(changed()&&(current.size!==songs.length||songs.some(path=>!current.has(path)))&&
    !confirm('REPLACE THE CURRENT '+destination.toUpperCase()+
      ' CHECKBOXES WITH "'+playlist.name+'"?\n\nOther unsaved destinations are preserved.'))return;
 flags[key]=new Set(songs);
 assignments[destination]=''; // CUSTOM enables further checkbox editing.
 if(destination==='store')flags.storeAlbums=new Set(songs.map(albumOf));
 render();
 playlistStatus('LOADED "'+playlist.name+'" · '+songs.length+' '+destination.toUpperCase()+
  ' SONGS · Edit the checkboxes if needed; SAVE ROUTING CHANGES only to publish.');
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
root.querySelectorAll('[data-route-playlist]').forEach(select=>select.addEventListener('change',()=>{
 const destination=select.dataset.routePlaylist,chosen=select.value;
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
}));
$('brRoutePlaylistColumn').addEventListener('change',updateCount);
$('brRouteSavedPlaylist').addEventListener('change',()=>{
 const chosen=playlists.find(row=>row.id===$('brRouteSavedPlaylist').value);
 if(!chosen)return;
 $('brRoutePlaylistName').value=chosen.name;
 playlistStatus('SELECTED "'+chosen.name+'". LOAD it into checkboxes to edit. SAVE the same name to update, with confirmation.');
});
$('brRouteSavePlaylist').addEventListener('click',()=>void saveCheckedPlaylist());
$('brRouteLoadPlaylist').addEventListener('click',loadSavedPlaylistIntoCheckboxes);
$('brRouteEditPlaylists').addEventListener('click',()=>{
  window.GE_BACKROOM_SHOW_RADIO_SECTION?.('playlists');
  const editor=document.getElementById('brRadioPlaylistTools');
  if(editor){editor.open=true;editor.scrollIntoView({block:'start',behavior:'smooth'});}
  else status('The shared GitHub playlist editor could not be found. Refresh Back Room.');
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
window.GE_BACKROOM_ROUTER_LOAD=()=>{if(token()&&!loaded)void load()};
window.GE_BACKROOM_ROUTER_DIRTY=changed;
setView('all');
// The Back Room boot callback can execute before this deferred script mounts.
// Loading here also restores RADIO directly after login on an already-active tab.
if(token()&&!loaded)void load();
})();
