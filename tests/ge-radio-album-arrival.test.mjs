import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import puppeteer from 'puppeteer-core';

const base='http://127.0.0.1:8765';
const manifest=JSON.parse(readFileSync('radio/manifest.json','utf8')).files;
const tracks=manifest.filter(p=>p.startsWith('ge-music/music/'));
const aether=tracks.filter(p=>p.includes(' - Aether/'));
assert(aether.length>=3&&aether[0].includes('The Journey I.mp3'));
const routing={window:{}};
runInNewContext(readFileSync('config/music-routing.js','utf8'),routing);
for(const [slug,name] of Object.entries(routing.window.GEMusicRouting.albumLinks)){
 const result=await fetch(base+'/'+slug+'/');
 assert.equal(result.status,200,slug+' entrypoint');
 const html=await result.text(),album=routing.window.GEMusicRouting.albumLink(slug);
 assert(html.includes('content="https://grandelement.com'+album.cover+'"'));
 assert(html.includes('href="../qr/radio/?album='+slug+'"'));
 const image=decodeURIComponent(album.cover).slice(1);
 assert(existsSync(image),'Album cover exists: '+name);
 const bytes=readFileSync(image);
 assert(bytes[0]===255&&bytes[1]===216&&bytes[2]===255,'Valid JPEG '+name);
}
assert(existsSync('live/index.html'),'Existing Live page preserved');

const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
async function openPage(context,viewport,blocked=false){
 const page=await context.newPage();
 await page.setViewport(viewport);
 await page.setBypassServiceWorker(true);
 await page.setRequestInterception(true);
 page.on('request',req=>{
  const u=req.url();
  if(u.startsWith(base)||u.startsWith('data:')||u.startsWith('blob:')||u==='about:blank')void req.continue().catch(()=>{});
  else void req.abort().catch(()=>{});
 });
 // Test policy rejection deterministically, then let the actual native
 // player start on the existing album play button's real click.
 if(blocked)await page.evaluateOnNewDocument(()=>{
  const nativePlay=HTMLMediaElement.prototype.play;
  document.addEventListener('click',()=>{try{window.top.__geAlbumUserTap=true}catch(_){}},true);
  HTMLMediaElement.prototype.play=function(){
   if(this.id==='audio'&&!window.top.__geAlbumUserTap)
    return Promise.reject(new DOMException('Autoplay test','NotAllowedError'));
   return nativePlay.apply(this,arguments);
  };
 });
 return page;
}
try{
 for(const [label,viewport,reduced,blocked] of [
  ['phone',{width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2},false,false],
  ['tablet',{width:768,height:1024,isMobile:true,hasTouch:true,deviceScaleFactor:2},true,true],
  ['desktop',{width:1280,height:800,deviceScaleFactor:1},true,false]
 ]){
  const context=await browser.createBrowserContext();
  try{
   const page=await openPage(context,viewport,blocked);
   if(reduced)await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
   try{await page.goto(base+'/aether/',{waitUntil:'domcontentloaded',timeout:30000})}
   catch(error){if(!String(error).includes('ERR_ABORTED'))throw error;}
   await page.waitForFunction(()=>document.querySelector('#moon')?.alt==='Aether album artwork',{timeout:30000});
   assert((await page.$eval('#moon',n=>n.src)).endsWith('Grand%20Element%20-%20Aether.jpg'));
   await page.waitForFunction(()=>document.querySelector('#site')?.contentWindow?.GEQRIntroAudioReady===true,{timeout:45000});
   const prep=await page.evaluate(()=>{
    const w=document.querySelector('#site').contentWindow;
    const frame=w.document.querySelector('#geInlineMusicFrame');
    const audio=frame?.contentWindow?.GEGetMusicTransport?.();
    return {selected:new URL(w.location.href).searchParams.get('album'),source:audio?.src||'',paused:audio?.paused,
      hidden:!document.querySelector('#gate').classList.contains('done')};
   });
   assert.equal(prep.selected,'Aether');
   assert(decodeURIComponent(prep.source).includes(aether[0]),label+' prepares first actual album recording');
   if(prep.hidden)assert.equal(prep.paused,true,'Do not start before the reveal');
   await page.waitForFunction(()=>document.querySelector('#gate')?.classList.contains('done'),{timeout:45000});
   if(blocked){
    await page.waitForFunction(()=>document.querySelector('#soundHint')?.classList.contains('show')&&document.querySelector('#soundHint').textContent==='PLAY AETHER',{timeout:15000});
    await page.click('#soundHint');
   }
   await page.waitForFunction(()=>{
    const w=document.querySelector('#site').contentWindow;
    const a=w.document.querySelector('#geInlineMusicFrame')?.contentWindow?.GEGetMusicTransport?.();
    return a&&!a.paused&&a.currentTime>.25;
   },{timeout:35000});
   const radioFrame=page.frames().find(f=>{try{return new URL(f.url()).pathname==='/radio/'}catch(_){return false}});
   assert(radioFrame,'The original Radio player must own playback');
   await radioFrame.evaluate(paths=>{window.GEMusicV5.acceptRadioCatalog(paths);window.GEMusicV5.open();},tracks);
   await radioFrame.waitForFunction(()=>!!document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.geUniverseAlbum[data-album="Aether"]'));
   await radioFrame.evaluate(()=>document.querySelector('#geMusicV5Host').shadowRoot.querySelector('.geUniverseAlbum[data-album="Aether"]').click());
   await radioFrame.waitForFunction(()=>document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.albumDetailTitle')?.textContent==='Aether');
   const layout=await radioFrame.evaluate(()=>{
    const root=document.querySelector('#geMusicV5Host').shadowRoot;
    const one=s=>root.querySelector(s),box=e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,l:r.left,r:r.right,w:r.width,h:r.height}};
    const buttons=[...root.querySelectorAll('.geSelectionTools > button'),one('.geOfflineDockToggle'),one('.gePlayerSunReturn'),one('.shareSelected'),one('.buySelected'),one('.playSelected')];
    const rects=buttons.map(box),tabs=[...root.querySelectorAll('.albumDetailNav > button')].map(box),tools=[one('.geBrowseSearch'),...root.querySelectorAll('.geBrowseTools button')].filter(e=>e&&e.getBoundingClientRect().width>0).map(box);
    const delta=items=>Math.max(...items.map(r=>r.y))-Math.min(...items.map(r=>r.y));
    return {count:rects.length,delta:delta(rects),inside:rects.every(r=>r.w>25&&r.h>=35&&r.l>=-1&&r.r<=innerWidth+1),ordered:rects.every((r,i)=>i===0||r.x>rects[i-1].x),tabs:delta(tabs),tools:delta(tools),twoRows:tools[0].y>tabs[0].y,active:one('.albumDetailBack').getAttribute('aria-pressed'),inactive:one('.albumDetailSongs').getAttribute('aria-pressed')};
   });
   assert(layout.count===7&&layout.delta<=3&&layout.inside&&layout.ordered,label+' seven footer controls on one line: '+JSON.stringify(layout));
   assert(layout.tabs<=3&&layout.tools<=3&&layout.twoRows,label+' compact original two-row navigation');
   assert.equal(layout.active,'true');assert.equal(layout.inactive,'false');
   console.log('PASS '+label+' · album preview, prepared source, playback, compact controls');
  }finally{await context.close();}
 }
 // Existing Radio QR must keep the original moon, original URL and no album.
 const context=await browser.createBrowserContext();
 try{
  const page=await openPage(context,{width:390,height:844,isMobile:true,hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.goto(base+'/qr/radio/',{waitUntil:'domcontentloaded'});
  assert((await page.$eval('#moon',n=>n.src)).endsWith('/ge-radio-logo.png'));
  await page.waitForFunction(()=>document.querySelector('#site')?.src.includes('/radio/?qr=1'));
  const child=await page.$eval('#site',n=>n.src);
  assert.equal(new URL(child).searchParams.get('album'),null);
  console.log('PASS original Radio QR unchanged');
 }finally{await context.close();}
}finally{await browser.close();}
