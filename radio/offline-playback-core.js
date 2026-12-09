/* GE offline core. One verified inventory, metadata and queue shared by FULL and LITE. */
(function(){
'use strict';
const KEY='GE_RADIO_OFFLINE_PROFILE_V1',CACHE='ge-radio-offline-profile-v1';
const choice=v=>v==='lite'?'lite':'full';
function preference(){try{return choice(localStorage.getItem(KEY))}catch(_){return 'full'}}
function setPreference(v){try{localStorage.setItem(KEY,choice(v))}catch(_){}return choice(v)}
function active(){try{return localStorage.getItem('GE_RADIO_OFFLINE_ACTIVATED_V1')==='yes'}catch(_){return false}}
const ALBUM_ORDER = Object.freeze(['Fundamental Groove','Trio','Live','Sessions I','Sessions II','Intergy','Love','Soul','Spirit','Fire','Aether','Singles']);
function fileName(url){ return decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || ''); }
function stripExtension(name){ return String(name||'').replace(/\.[a-z0-9]+$/i,''); }
function cleanAlbumName(name){ return String(name||'').replace(/^Grand Element\s*-\s*\d{4}\s*-\s*/i,'').trim(); }
function isStationID(url){ return /\/clips\/.*GE(?:%20| )Station(?:%20| )Identification/i.test(String(url||'')); }
function albumNameFromURL(url){
  const decoded = decodeURI(String(url||''));
  if(/\/Grand Element - Singles\//i.test(decoded)) return 'Singles';
  const folder = decoded.match(/Grand Element - \d{4} - ([^/]+)\//i);
  if(folder) return cleanAlbumName(folder[1]);
  return parseTrack(url).album;
}
function parseTrack(url){
  const base = stripExtension(fileName(url)).replace(/\+/g,' ');
  if(/\/Grand Element - Singles\//i.test(decodeURI(String(url||'')))){
    const single = base.match(/^Singles(?:[ _-]+(\d{1,3}))?[ _-]+(.+)$/i);
    if(single) return {album:'Singles',track:single[1]?Number(single[1]):0,song:single[2].replace(/[_-]+/g,' ').trim()};
  }
  const match = base.match(/^(.*?)[ _-]+(\d{1,3})[ _-]+(.+)$/);
  if(match){
    return {album:cleanAlbumName(match[1].replace(/[_-]+/g,' ').trim()),track:Number(match[2]),song:match[3].replace(/[_-]+/g,' ').trim()};
  }
  return {album:'Grand Element',track:0,song:base.replace(/[_-]+/g,' ').trim() || 'Track'};
}
function albumRank(url){
  const album = albumNameFromURL(url).toLowerCase();
  const rank = ALBUM_ORDER.findIndex(item=>item.toLowerCase()===album);
  return rank < 0 ? 999 : rank;
}
function orderedSort(a,b){
  const albumDifference = albumRank(a)-albumRank(b);
  if(albumDifference) return albumDifference;
  const trackDifference = parseTrack(a).track-parseTrack(b).track;
  return trackDifference || a.localeCompare(b);
}

// Check the actual cached recording, not its filename, status or plan alone.
async function recordingBlob(response){
 if(!response?.ok||response.status!==200||/text\/|json|image\/|video\//i.test(response.headers.get('content-type')||''))return null;
 const length=Number(response.headers.get('content-length')),blob=await response.blob();
 return blob.size>128&&(!(length>0)||length===blob.size||!!response.headers.get('content-encoding'))?blob:null;
}
async function scan(){
  const songs=new Set();
  const stations=new Set();
  try{
    const names=await caches.keys();
    for(const name of names){
      let cache;
      try{ cache=await caches.open(name); }catch(_e){ continue; }
      let keys=[];
      try{ keys=await cache.keys(); }catch(_e){ continue; }

      for(const request of keys){
        let parsed;
        try{ parsed=new URL(request.url); }catch(_e){ continue; }

        // Cache Storage is shared only inside the same browser + origin.
        if(parsed.origin!==location.origin) continue;

        let path;try{path=decodeURIComponent(parsed.pathname).replace(/^\/+/, '');}catch(_){continue;}
        if(!/^ge-music\/(?:music|clips)\//i.test(path)||!/\.(mp3|m4a|ogg|wav)$/i.test(path))continue;
        try{
          const response=await cache.match(request,{ignoreVary:true});
          if(!(await recordingBlob(response)))continue;
        }catch(_){continue;}
        parsed.search='';parsed.hash='';

        if(path.toLowerCase().startsWith('ge-music/clips/')){
          if(/GE Station Identification/i.test(decodeURIComponent(request.url))){
            stations.add(parsed.href);
          }
          continue;
        }

        if(!path.toLowerCase().startsWith('ge-music/music/')) continue;
        // Include downloaded Singles in the offline catalog.
        if(isStationID(request.url)) continue;
        songs.add(parsed.href);
      }
    }
  }catch(_e){}


  return {songs:[...songs].sort(orderedSort),stations:[...stations]};
}
function select(queue,current,direction,{shuffle=false,random=Math.random}={}){
 if(!queue.length)return '';
 const i=queue.indexOf(current);
 if(shuffle){const other=queue.filter(x=>x!==current);return (other.length?other:queue)[Math.floor(random()*(other.length||queue.length))];}
 if(i<0)return queue[0];
 return queue[(i+(direction==='previous'?-1:direction==='next'?1:0)+queue.length)%queue.length];
}
async function read(url,{recording=false}={}){
 const target=new URL(url,location.href);if(target.origin!==location.origin)return null;
 target.search='';target.hash='';
 for(const name of await caches.keys())try{
  const response=await (await caches.open(name)).match(target.href,{ignoreSearch:true,ignoreVary:true});
  if(recording){const blob=await recordingBlob(response);if(blob)return blob;}
  else if(response?.ok&&response.status===200)return response;
 }catch(_){}
 return null;
}
async function savedProfile(){
 try{
  const cache=await caches.open(CACHE),marker=await cache.match(new URL('./offline-profile-state',location.href).href);
  const value=marker?.ok?await marker.text():'';
  return ['full','lite'].includes(value)?value:'';
 }catch(_){return ''}
}
async function commitProfile(profile){
 const cache=await caches.open(CACHE);
 await cache.put(new URL('./offline-profile-state',location.href).href,new Response(choice(profile),{headers:{'Content-Type':'text/plain'}}));
 return choice(profile);
}
window.GEOfflineCore={scan,select,read,active,preference,setPreference,savedProfile,commitProfile,ALBUM_ORDER,fileName,stripExtension,cleanAlbumName,isStationID,albumNameFromURL,parseTrack,albumRank,orderedSort,marker:'GE_OFFLINE_PLAYBACK_CORE_V2'};
})();
