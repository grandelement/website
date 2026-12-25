/* Shared GE music destination resolver. No playlist copies or secondary store. */
(function(global){
 'use strict';
 const AUDIO=/^ge-music\/music\/.+\.(?:mp3|m4a|wav|ogg|flac)$/i;
 const TARGETS=['front','store','player','radio'];
 // Permanent public album identities; do not rename a published slug.
 const ALBUM_LINKS=Object.freeze({
  'fundamental-groove':'Fundamental Groove','trio':'Trio','live-album':'Live',
  'sessions-1':'Sessions I','sessions-2':'Sessions II','intergy':'Intergy',
  'love':'Love','soul':'Soul','spirit':'Spirit','fire':'Fire','aether':'Aether','singles':'Singles'
 });
 function albumSlug(name){
  const wanted=String(name||'').trim().toLowerCase();
  return Object.keys(ALBUM_LINKS).find(slug=>ALBUM_LINKS[slug].toLowerCase()===wanted)||'';
 }
 function albumLink(slug){
  if(!Object.prototype.hasOwnProperty.call(ALBUM_LINKS,slug))return null;
  const name=ALBUM_LINKS[slug];
  return {slug,name,path:'/'+slug+'/',cover:'/ge-images/images/'+encodeURIComponent('Grand Element - '+name+'.jpg')};
 }
 function albumOf(path){
  return (String(path).split('/')[2]||'').replace(/^Grand Element - (?:\d{4} - )?/,'').trim()||'Other';
 }
 function songTitle(path){
  let name=String(path).split('/').pop()||'';
  try{name=decodeURIComponent(name)}catch(_){}
  return name.replace(/\.(mp3|m4a|wav|ogg|flac)$/i,'').replace(/^[^_]+_\d+[-_]?/,'').replace(/_/g,' ').replace(/\s+/g,' ').trim();
 }
 // A public album is the Back Room PLAYER selection in catalog order,
 // not every working recording in the album's storage folder.
 function albumPaths(name,orderedCatalog,approvedPaths){
  if(!Array.isArray(orderedCatalog)||!approvedPaths)return null;
  const approved=new Set(approvedPaths);
  const album=String(name||'').trim().toLowerCase();
  return [...new Set(orderedCatalog.filter(path=>typeof path==='string'&&AUDIO.test(path)&&
    approved.has(path)&&!isStoreOnly(path)&&albumOf(path).toLowerCase()===album))];
 }
 // Published ALBUMS records are independent of PLAYER and RADIO destinations.
 // Permanent album identity never conveys a private access code or grant.
 function publicAlbumSelection(slug,records,catalog){
  const album=albumLink(slug);
  if(!album||!records||!Object.prototype.hasOwnProperty.call(records,slug)||!Array.isArray(catalog))return null;
  const record=records[slug],paths=record?.songs;
  if(!Array.isArray(paths)||!paths.length||new Set(paths).size!==paths.length)return null;
  const available=new Set(catalog);
  if(paths.some(path=>typeof path!=='string'||!AUDIO.test(path)||path.split('/').some(part=>part==='.'||part==='..')||
    isStoreOnly(path)||albumOf(path).toLowerCase()!==album.name.toLowerCase()||!available.has(path)))return null;
  return {...album,paths:paths.slice(),publicListening:record.publicListening===true};
 }
 function matchesAlbumQueue(approved,requested){
  return Array.isArray(approved)&&approved.length>0&&Array.isArray(requested)&&approved.length===requested.length&&approved.every((p,i)=>p===requested[i]);
 }
 // One master cue configuration, with separate Store product identities.
 let cueMap=Object.create(null),storeMap=new Map();
 function readCues(manifest,path){
  const cues=manifest?.cueTracks?.[path];
  if(!Array.isArray(cues)||cues.length<2||cues[0]?.start_ms!==0||
   !cues.every((c,i)=>typeof c?.title==='string'&&c.title.trim()&&Number.isSafeInteger(c.start_ms)&&c.start_ms>=0&&(i===0||c.start_ms>cues[i-1].start_ms)))return [];
  return cues.map(c=>({title:c.title,start_ms:c.start_ms,store_path:typeof c.store_path==='string'&&AUDIO.test(c.store_path)?c.store_path:''}));
 }
 function setCueManifest(manifest){
  const next=Object.create(null),stores=new Map();
  for(const path of Object.keys(manifest?.cueTracks||{})){
   if(!AUDIO.test(path))continue;
   const cues=readCues(manifest,path);if(!cues.length)continue;
   next[path]=cues;
   for(const cue of cues)if(cue.store_path)stores.set(cue.store_path,{master:path,...cue});
  }
  cueMap=next;storeMap=stores;
  return true;
 }
 function cuesFor(path){return cueMap[path]||[];}
 function cueAt(path,seconds){
  const ms=Math.max(0,Number(seconds)||0)*1000;
  const cues=cuesFor(path);for(let i=cues.length-1;i>=0;i--)if(cues[i].start_ms<=ms)return cues[i];return null;
 }
 function radioCue(path,masterDurationMs){
  const entry=storeMap.get(path);if(!entry)return null;
  const list=cuesFor(entry.master),index=list.findIndex(c=>c.start_ms===entry.start_ms);
  const duration=typeof masterDurationMs==='function'?masterDurationMs(entry.master):masterDurationMs;
  const end=list[index+1]?.start_ms??duration;
  if(!Number.isSafeInteger(end)||end<=entry.start_ms||!Number.isSafeInteger(duration)||duration<end)throw Error('Invalid cue duration for '+path);
  return {master_path:entry.master,title:entry.title,cue_start_ms:entry.start_ms,cue_end_ms:end,duration_ms:end-entry.start_ms};
 }
 function isStoreOnly(path){return storeMap.has(path);}
 function playerPaths(paths){return paths.filter(path=>!isStoreOnly(path));}
 function entries(registry){
  return Array.isArray(registry)?registry:Array.isArray(registry?.playlists)?registry.playlists:[];
 }
 function selection(id,registry,allPaths){
  if(!id)return null; // CUSTOM keeps existing manual settings.
  if(id==='@all'){
   if(!Array.isArray(allPaths))return null; // Use the verified published snapshot.
   return [...new Set(allPaths.filter(path=>typeof path==='string'&&AUDIO.test(path)&&!path.includes('..')))];
  }
  const playlist=entries(registry).find(p=>p.id===id);
  if(!playlist||!Array.isArray(playlist.songs))return null; // Never silently fall back to all.
  return [...new Set(playlist.songs.filter(path=>typeof path==='string'&&AUDIO.test(path)&&!path.includes('..')))];
 }
 function resolve(record,registry,allPaths){
  const routing={...(record||{})};
  const assignments=routing.assignments||{};
  const missing=[];
  for(const destination of TARGETS){
   const id=String(assignments[destination]||'');
   if(!id)continue;
   const paths=selection(id,registry,allPaths);
   if(paths===null){missing.push(destination);continue}
   // Preserve the existing public choice: Singles is hidden from playlist-driven
   // cover stacks unless the owner expressly chooses ALL or enables it in CUSTOM.
   if(destination==='front')routing.frontAlbums=[...new Set(paths.map(albumOf))]
    .filter(name=>name!=='Singles');
   if(destination==='store'){
    routing.storeAlbums=[...new Set(paths.map(albumOf))];
    routing.storeSongPaths=paths;
   }
   if(destination==='player')routing.playerSongPaths=playerPaths(paths);
   if(destination==='radio')routing.radioSongPaths=paths;
  }
  if(Array.isArray(routing.playerSongPaths))routing.playerSongPaths=playerPaths(routing.playerSongPaths);
  return {routing,missing};
 }
 global.GEMusicRouting=Object.freeze({albumOf,songTitle,albumPaths,publicAlbumSelection,matchesAlbumQueue,selection,resolve,entries,albumSlug,albumLink,albumLinks:ALBUM_LINKS,readCues,setCueManifest,cuesFor,cueAt,radioCue,isStoreOnly,playerPaths});
})(window);
