import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

// Regression for the requested flow: ALBUMS -> cover -> complete list at album,
// unobtrusive unselected rows, and still-working native selection checkboxes.
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const page=await browser.newPage();
try{
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await page.goto('http://127.0.0.1:8765/radio/',{waitUntil:'domcontentloaded',timeout:30000});
 await page.waitForFunction(()=>!!window.GEMusicV5?.open,{timeout:20000});
 await page.evaluate(()=>window.GEMusicV5.open());
 await page.waitForFunction(()=>window.GEMusicV5.state().loaded,{timeout:20000});
 const inspect=()=>page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  const win=root.querySelector('.window');
  const scroll=root.querySelector('.scroll');
  const visible=node=>{if(!node)return false;const style=getComputedStyle(node),r=node.getBoundingClientRect();return style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>0.01&&r.width>3&&r.height>3;};
  const rows=[...root.querySelectorAll('.scroll .song')];
  const headings=[...root.querySelectorAll('.scroll .albumBrowseHeading')];
  const first=headings[0];
  return {
   albums:!!root.querySelector('.geStandaloneAlbumUniverse.isActive'),
   browse:win.classList.contains('geSimpleSongBrowser'),
   headings:headings.map(x=>x.textContent),
   songs:rows.map(x=>x.querySelector('.songLabel')?.textContent),
   selected:rows.filter(x=>x.classList.contains('selectedSong')).length,
   playReady:!root.querySelector('.playSelected').disabled,
   visibleTitles:rows.filter(x=>visible(x.querySelector('.songTitlePlay'))&&x.querySelector('.songTitlePlay').hasAttribute('aria-pressed')).length,
   divider:rows[0]?getComputedStyle(rows[0]).borderBottomWidth:null,
   firstHeadingOffset:first?Math.round(first.getBoundingClientRect().top-scroll.getBoundingClientRect().top):null,
   nav:visible(root.querySelector('.albumDetailBack'))&&visible(root.querySelector('.albumDetailPlaylist')),
   search:visible(root.querySelector('.geBrowseSearch')),
   save:visible(root.querySelector('.geBrowseSave')),
   plusButtons:rows.filter(x=>visible(x.querySelector('.geSongAdd'))).length,
   publicCountBanner:root.querySelector('.geBrowseMessage')?.textContent||'',
   count:window.GEMusicV5.state().count
  };
 });
 assert((await inspect()).albums,'MUSIC must open in ALBUMS cover view');
 // Check the rendered original stack at phone, landscape, tablet and desktop
 // dimensions. Use the actual computed padding so iOS safe-area insets are
 // accounted for when this test runs on a device with nonzero insets.
 for(const viewport of [{width:320,height:568,isMobile:true,hasTouch:true},{width:390,height:844,isMobile:true,hasTouch:true},{width:844,height:390,isMobile:true,hasTouch:true},{width:768,height:1024,isMobile:true,hasTouch:true},{width:1440,height:900,isMobile:false,hasTouch:false}]){
  await page.setViewport({...viewport,deviceScaleFactor:2});
  await new Promise(resolve=>setTimeout(resolve,150));
  const fit=await page.evaluate(()=>{
   const root=document.querySelector('#geMusicV5Host').shadowRoot;
   const universe=root.querySelector('.geStandaloneAlbumUniverse');
   const board=universe.querySelector('.geUniverseAlbums');
   const items=[...board.querySelectorAll('.geUniverseAlbum')],r=board.getBoundingClientRect(),css=getComputedStyle(board);
   const p={top:parseFloat(css.paddingTop)||0,bottom:parseFloat(css.paddingBottom)||0,left:parseFloat(css.paddingLeft)||0,right:parseFloat(css.paddingRight)||0};
   const boxes=items.map(item=>item.getBoundingClientRect());
   return {mode:universe.dataset.mode,count:items.length,top:p.top,bottom:p.bottom,
    inside:boxes.every(x=>x.top>=r.top+p.top-1&&x.bottom<=r.bottom-p.bottom+1&&x.left>=r.left+p.left-1&&x.right<=r.right-p.right+1),
    round:boxes.every(x=>Math.abs(x.width-x.height)<1),first:boxes[0]?.top,last:boxes.at(-1)?.bottom,viewport:r.height};
  });
  assert(fit.count>2&&fit.inside,'Every album must fit within the visible safe area: '+JSON.stringify({viewport,fit}));
  const navigationOnly=await page.evaluate(()=>[...document.querySelector('#geMusicV5Host').shadowRoot.querySelectorAll('.geUniverseAlbum')].every(item=>!item.classList.contains('geAlbumAllSelected')&&item.getAttribute('aria-label')==='Open '+item.dataset.album+' album'));
  assert(navigationOnly,'Home planets must not display song selection highlights');
  if(fit.mode!=='squares')assert(fit.round&&fit.top>=12&&fit.bottom>=12,'Round planets need clearance at both ends');
 }
 await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
 await new Promise(resolve=>setTimeout(resolve,150));
 // AETHER uses the same full-album browser as Fire and every other album.
 // Respect the owner’s current published PLAYER selection, including the
 // newly uploaded complete Journey master. Do not silently drop approved tracks.
 await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  const album=root.querySelector('.geUniverseAlbum[data-album="Aether"]');
  if(!album)throw Error('Aether cover not found');
  album.click();
 });
 await page.waitForFunction(()=>document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.albumDetailTitle')?.textContent==='Aether');
 assert.equal(await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailSongs').textContent),'SONGS','Album name must not replace the SONGS button');
 assert.equal(await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailBack').getAttribute('aria-pressed')),'true','ALBUMS stays active inside an album');
 assert.equal(await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailSongs').getAttribute('aria-pressed')),'false','SONGS must not illuminate for an individual album');
 const aether=await inspect();
 const expectedAether=await page.evaluate(async()=>{
  const cfg=await fetch('../config/site-live.json',{cache:'no-store'}).then(r=>r.json());
  const paths=cfg.music.catalogRouting.playerSongPaths.filter(p=>p.includes(' - Aether/'));
  return paths.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}))
    .map(p=>p.split('/').pop().replace(/\.[^.]+$/,'').replace(/^[^_]+_\d+[-_]?/,'').replace(/_/g,' ').trim());
 });
 assert.deepEqual(aether.songs,expectedAether,'AETHER must display every owner-approved PLAYER recording in album order');
 assert.equal(aether.selected,aether.songs.length,'Opening AETHER checks every track');
 assert(aether.songs.includes('The Journey'),'The approved complete Journey must be visible');
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailSongs').click());
 await page.waitForFunction(()=>!!document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.geSongsAlbumSquare[data-album="Aether"]'));
 const checked=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot,section=root.querySelector('.geSongsAlbumSquare[data-album="Aether"]'),head=section.querySelector('.albumBrowseHeading');
  if(head.getAttribute('aria-pressed')==='true')head.click();
  head.click();
  return [...section.querySelectorAll('.song')].every(row=>row.classList.contains('selectedSong'));
 });
 assert(checked,'Aether heading must select every published song');
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailBack').click());
 const shadows=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  return [...root.querySelectorAll('.geUniverseAlbum')].map(item=>({album:item.dataset.album,shadow:getComputedStyle(item).boxShadow,selected:item.classList.contains('geAlbumAllSelected')}));
 });
 assert(shadows.length>2&&shadows.every(item=>!item.selected&&item.shadow===shadows[0].shadow),'Selected songs must never add a white halo to any home planet: '+JSON.stringify(shadows));
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.geUniverseAlbum[data-album="Aether"]').click());
 assert.equal(aether.count,aether.songs.length,'Only AETHER is selected');
 assert(aether.playReady,'PLAY is ready without a second selection step');
 // Standard portrait album must show every approved song without scrolling.
 const aetherFit=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot,list=root.querySelector('.scroll');
  list.scrollTop=0;
  const bounds=list.getBoundingClientRect(),rows=[...list.querySelectorAll(':scope > .song')],last=rows.at(-1)?.getBoundingClientRect();
  return {fitted:list.classList.contains('geFitAlbumSongs'),count:rows.length,lastVisible:!!last&&last.bottom<=bounds.bottom+1,
   scrollHeight:list.scrollHeight,clientHeight:list.clientHeight,rowHeights:rows.map(row=>row.getBoundingClientRect().height)};
 });
 assert(aetherFit.fitted&&aetherFit.count===expectedAether.length&&aetherFit.lastVisible,'All Aether titles should fit at the standard phone size: '+JSON.stringify(aetherFit));
 assert(aetherFit.rowHeights.every(height=>height>=35),'Song targets must not collapse');
 const aetherScroll=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  const list=root.querySelector('.scroll'),rows=[...list.querySelectorAll('.song')];
  list.scrollTop=list.scrollHeight;
  const last=rows.at(-1)?.getBoundingClientRect(),viewport=list.getBoundingClientRect();
  return {overflow:getComputedStyle(list).overflowY,scrollHeight:list.scrollHeight,
   clientHeight:list.clientHeight,lastVisible:!!last&&last.top>=viewport.top-2&&last.bottom<=viewport.bottom+4,
   lastLabel:rows.at(-1)?.querySelector('.songLabel')?.textContent};
 });
 assert(['auto','scroll'].includes(aetherScroll.overflow),'Album song list needs its own scroll area');
 assert(aetherScroll.lastVisible,'Final AETHER track Starlight must be reachable by scrolling: '+JSON.stringify(aetherScroll));
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailBack').click());
 await page.waitForFunction(()=>!!document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.geStandaloneAlbumUniverse.isActive'));
 await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  const album=root.querySelector('.geUniverseAlbum[data-album="Fire"]');
  if(!album)throw Error('Fire cover not found');
  album.click();
 });
 await page.waitForFunction(()=>document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.albumDetailTitle')?.textContent==='Fire');
 await new Promise(r=>setTimeout(r,250));
 const listing=await inspect();
 assert(listing.browse,'Clicking an album must show song browsing');
 assert.equal(listing.headings.length,0,'Album focus must not show other album headings');
 assert(listing.songs.length>0,'The selected album must show its tracks');
 assert(listing.songs.length<30,'Album focus should be shorter than complete catalog');
 assert.equal(listing.divider,'0px','Song rows must not show dividers');
 assert(listing.search&&listing.save&&listing.nav,'Search, SAVE and navigation must stay visible');
 assert(!/\b\d+\s+SONGS\b/.test(listing.publicCountBanner),'Public song total must stay private');
 assert.equal(listing.visibleTitles,listing.songs.length,'Every song must expose an iPhone-tappable selection title');
 assert.equal(listing.selected,listing.songs.length,'Opening Fire checks every track');
 assert.equal(listing.count,listing.songs.length,'No songs from the previous album remain selected');
 assert(listing.playReady,'PLAY is ready immediately');
 const before=listing.count;
 await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  root.querySelector('.scroll .song .songTitlePlay').click();
 });
 const selected=await inspect();
 assert.equal(selected.count,before-1,'Tap a selected title to deselect it');
 assert.equal(selected.visibleTitles,selected.songs.length,'Selected songs retain visible title controls');
 const marked=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  const node=root.querySelector('.scroll .song.selectedSong .geSongTitleGlow');
  return {present:!!node,background:node?getComputedStyle(node).backgroundColor:''};
 });
 assert(marked.present&&marked.background!=='rgba(0, 0, 0, 0)',
  'Selected song title must have its visible highlighted state');
 await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  root.querySelector('.scroll .song .songTitlePlay').click();
 });
 const cleared=await inspect();
 assert.equal(cleared.count,before,'Reselecting by title restores the entire album');
 assert.equal(cleared.visibleTitles,cleared.songs.length,'Unselected songs keep tappable titles');
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailSongs').click());
 await page.waitForFunction(()=>document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelectorAll('.albumBrowseHeading').length>2);
 const all=await inspect();
 assert.equal(all.headings[0],'Aether','SONGS opens all albums starting with Aether');
 assert(all.headings.includes('Fire'),'SONGS includes the chosen album and others');
 const edges=await page.evaluate(()=>{
  const root=document.querySelector('#geMusicV5Host').shadowRoot;
  return [...root.querySelectorAll('.geSongsAlbumSquare')].map(section=>{
   const style=getComputedStyle(section),art=section.querySelector('.geAlbumSectionArt');
   const bounds=section.getBoundingClientRect(),image=art.getBoundingClientRect();
   return {album:section.dataset.album,border:style.borderTopWidth==='0px'&&style.borderBottomWidth==='0px',
    cropped:image.top<bounds.top&&image.bottom>bounds.bottom&&image.left<bounds.left&&image.right>bounds.right,
    clipped:style.overflow==='hidden'};
  });
 });
 assert(edges.length>2&&edges.every(e=>e.border&&e.cropped&&e.clipped),'All album artwork edges must be clipped without separator borders: '+JSON.stringify(edges));
 await page.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.albumDetailPlaylist').click());
 await page.waitForFunction(()=>document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.gePlaylistListTitle')?.textContent==='SAVED PLAYLISTS');
 const playlist=await inspect();
 assert(playlist.search&&playlist.save,'PLAYLIST must keep shared SEARCH and SAVE');
 console.log('PASS ALBUMS, album song views, permanent SONGS, tappable titles and exact song selection');
}finally{await browser.close()}
