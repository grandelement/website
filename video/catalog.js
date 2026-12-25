(()=>{
 'use strict';
 const $=id=>document.getElementById(id),C=window.GEVideoCatalog;
 let rows=[],active=null;
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
 function action(label,url){const a=el('a',label,'action');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
 function render(){
  $('list').replaceChildren();active=null;
  const q=$('search').value.trim().toLowerCase(),album=$('album').value;
  const filtered=rows.filter(([p])=>(!album||C.album(p)===album)&&C.title(p).toLowerCase().includes(q));
  $('status').textContent=filtered.length?filtered.length+' video'+(filtered.length===1?'':'s'):'No published videos'+(q||album?' match your search.':' yet.');
  for(const [path,r] of filtered){
   const card=el('article');card.id='track-'+r.youtube_id;
   const preview=el('div','','preview'),img=el('img');img.src=C.cover(path);img.alt=C.album(path)+' album art';img.loading='lazy';
   const play=el('button','▶ Watch here','play');play.type='button';
   const reset=()=>preview.replaceChildren(img,play);reset();
   play.onclick=()=>{
     if(active)active();active=reset;
     const frame=el('iframe');frame.title=C.title(path);frame.src='https://www.youtube-nocookie.com/embed/'+r.youtube_id+'?autoplay=1';frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;
     preview.replaceChildren(frame);
   };
   const info=el('div','','details'),buttons=el('div','','actions');
   buttons.append(action('Watch on YouTube','https://www.youtube.com/watch?v='+r.youtube_id));
   const share=el('button','Share','action');share.type='button';share.onclick=async()=>{
     const url=new URL(location.href);url.search='';url.searchParams.set('song',path);
     try{if(navigator.share)await navigator.share({title:C.title(path),url:url.href});else{await navigator.clipboard.writeText(url.href);share.textContent='Link copied';}}catch(e){if(e.name!=='AbortError'){share.textContent='Copy link';window.prompt('Copy the video link:',url.href);}}
   };buttons.append(share);
   if(r.download_id)buttons.append(action('Download','https://drive.google.com/uc?export=download&id='+encodeURIComponent(r.download_id)));
   info.append(el('h2',C.title(path)),el('p',C.album(path)),buttons);card.append(preview,info);$('list').append(card);
  }
  const song=new URLSearchParams(location.search).get('song'),match=filtered.find(([p])=>p===song);
  if(match)document.getElementById('track-'+match[1].youtube_id)?.scrollIntoView({block:'center'});
 }
 async function get(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('Catalog unavailable');return r.json();}
 Promise.all([get('../radio/manifest.json'),get('../config/site-live.json')]).then(([m,s])=>{
  rows=C.recordSet(s,m);$('album').append(...[...new Set(rows.map(([p])=>C.album(p)))].map(a=>new Option(a,a)));
  render();
 }).catch(()=>{$('status').textContent='Video catalog unavailable. Please try again.'});
 $('album').onchange=render;$('search').oninput=render;
})();
