// Grand Element videos are keyed by the existing catalog's recording path.
(function(g){
 'use strict';
 const audio=/^ge-music\/music\/.+\.(mp3|m4a|wav|ogg|flac)$/i;
 const yt=/^[A-Za-z0-9_-]{11}$/;
 const drive=/^[A-Za-z0-9_-]{10,150}$/;
 function tracks(manifest){
   g.GEMusicRouting.setCueManifest(manifest);
   return [...new Set(manifest.files||[])].filter(p=>typeof p==='string'&&audio.test(p)&&!p.includes('..')&&!g.GEMusicRouting.isStoreOnly(p));
 }
 function title(path){return g.GEMusicRouting.songTitle(path);}
 function album(path){return g.GEMusicRouting.albumOf(path);}
 function cover(path){const name=album(path);return g.GEMusicRouting.albumLink(g.GEMusicRouting.albumSlug(name))?.cover||'/ge-images/images/'+encodeURIComponent('Grand Element - '+name+'.jpg');}
 function youtubeId(value){
   const text=String(value||'').trim();
   if(yt.test(text))return text;
   try{const url=new URL(text);if(url.protocol!=='https:')return '';
     const host=url.hostname.toLowerCase(),parts=url.pathname.split('/').filter(Boolean);
     let id=host==='youtu.be'?parts[0]:['youtube.com','www.youtube.com','m.youtube.com'].includes(host)?(url.searchParams.get('v')||(['embed','shorts','live'].includes(parts[0])?parts[1]:'')):'';
     return yt.test(id||'')?id:'';
   }catch(_){return '';}
 }
 function validRecord(r){return !!r&&typeof r==='object'&&yt.test(r.youtube_id||'')&&(!r.download_id||drive.test(r.download_id));}
 function orderedPaths(videos){const records=videos?.records||{};return [...new Set([...(Array.isArray(videos?.order)?videos.order:[]),...Object.keys(records)])].filter(p=>Object.hasOwn(records,p));}
 function recordSet(settings,manifest){const allowed=new Set(tracks(manifest)),v=settings?.videos;return orderedPaths(v).map(p=>[p,v.records[p]]).filter(([p,r])=>allowed.has(p)&&validRecord(r));}
 g.GEVideoCatalog={tracks,title,album,cover,youtubeId,validRecord,recordSet,orderedPaths};
})(window);
