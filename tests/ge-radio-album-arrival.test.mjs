import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import puppeteer from 'puppeteer-core';

const base='http://127.0.0.1:8765';
const manifest=JSON.parse(readFileSync('radio/manifest.json','utf8')).files;
const tracks=manifest.filter(p=>p.startsWith('ge-music/music/'));
const routing={window:{}};
runInNewContext(readFileSync('config/music-routing.js','utf8'),routing);
const approved=JSON.parse(readFileSync('config/site-live.json','utf8')).music.catalogRouting.playerSongPaths;
const aether=Array.from(routing.window.GEMusicRouting.albumPaths('Aether',tracks.slice().sort(),approved));
assert.equal(aether.length,10,'Official Aether master recordings only');
assert(aether[0].endsWith('Aether_01-The Journey.mp3'));
assert(aether.every(p=>! /The Journey (I|II|III)\.mp3$/.test(p)));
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
 // Fresh non-English visitor: QR must never show an unsolicited language prompt.
 await page.evaluateOnNewDocument(()=>{Object.defineProperty(navigator,'languages',{get:()=>['nl-NL','en']});Object.defineProperty(navigator,'language',{get:()=> 'nl-NL'});});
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
   // Sample actual compositor keyframes before the reveal at every viewport.
   // The ordinary QR and shared albums must use the same continuous flight.
   const motionPage=await openPage(context,viewport);
   try{
    await motionPage.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'no-preference'}]);
    await motionPage.goto(base+'/qr/radio/'+(label==='tablet'?'':'?album=aether'),{waitUntil:'domcontentloaded'});
    await motionPage.waitForFunction(()=>document.getElementById('sunWrap')?.getAnimations().length>0,{timeout:10000});
    const flight=await motionPage.$eval('#sunWrap',sun=>{
      const effect=sun.getAnimations()[0].effect;
      const duration=effect.getTiming().duration;
      return effect.getKeyframes().map(f=>({
        time:Math.round(f.computedOffset*duration),
        scale:Number(f.transform.match(/scale3d\(([0-9.]+)/)?.[1])
      })).filter(f=>f.time>=2900&&f.time<=17950);
    });
    assert(flight.length>60,label+' complete QR flight keyframes');
    assert.equal(flight[0].time,2900);
    assert.equal(flight.at(-1).time,17950);
    for(let i=1;i<flight.length;i++){
      assert(flight[i].scale>flight[i-1].scale,label+' forward zoom stopped at '+flight[i].time+'ms');
    }
    const horizon=flight.find(f=>f.time===9900),flyStart=flight.find(f=>f.time===10750),flyExit=flight.at(-1);
    assert(horizon&&flyStart&&flyStart.scale>horizon.scale&&flyExit.scale>flyStart.scale*1.2,label+' zoom continues visibly through corner and flyby');
    assert(flyExit.scale<=17.5,label+' original mobile compositor limit');
    console.log('PASS '+label+' · continuous shared QR flyby zoom');
   }finally{await motionPage.close();}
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
   const actualQueue=await page.evaluate(()=>[...document.querySelector('#site').contentWindow.document.querySelectorAll('#gePlaylistQuickSongs [data-ge-radio-song-path]')].map(b=>b.dataset.geRadioSongPath));
   assert.deepEqual(actualQueue,aether,label+' exact published album queue');
   assert(decodeURIComponent(prep.source).includes(aether[0]),label+' prepares first actual album recording');
   if(prep.hidden)assert.equal(prep.paused,true,'Do not start before the reveal');
   await page.waitForFunction(()=>document.querySelector('#gate')?.classList.contains('done'),{timeout:45000});
   const radioFrame=page.frames().find(f=>{try{return new URL(f.url()).pathname==='/radio/'}catch(_){return false}});
   assert(radioFrame,'The original Radio player must own playback');
   if(blocked){
    await radioFrame.waitForFunction(()=>window.GEInlineMusic?.active?.()===false&&document.getElementById('playBtn')?.textContent==='PLAYER',{timeout:15000});
    await radioFrame.evaluate(()=>window.GEMusicV5.open());
    await radioFrame.waitForFunction(()=>window.GEMusicV5.state().open);
    assert(await page.$eval('#soundHint',n=>n.hidden&&!n.classList.contains('show')),'No QR playback overlay over the album universe');
    await radioFrame.evaluate(()=>window.GEMusicV5.close());
    await radioFrame.click('#playBtn');
   }
   await page.waitForFunction(()=>{
    const w=document.querySelector('#site').contentWindow;
    const a=w.document.querySelector('#geInlineMusicFrame')?.contentWindow?.GEGetMusicTransport?.();
    return a&&!a.paused&&a.currentTime>.25;
   },{timeout:35000});
   await radioFrame.waitForFunction(()=>{
    const bins=window.GEGetLiveSpectrum?.();
    const graph=document.querySelector('#geInlineMusicFrame')?.contentWindow?.GEAudioGain?.getStatus?.();
    return window.GELiveAudioEQ?.isEnabled?.()&&graph?.contextState==='running'&&graph?.spectrumReady&&bins?.some(v=>v>1);
   },{timeout:25000});

   assert.equal(await radioFrame.evaluate(()=>document.querySelector('.ge-language-dialog')?.hidden),true,label+' QR suppresses unsolicited language prompt');
   const musicFrame=page.frames().find(f=>f.url().includes('/radio/preview-lab.html'));
   if(musicFrame)assert.equal(await musicFrame.evaluate(()=>document.querySelector('.ge-language-dialog')?.hidden),true,label+' nested Music suppresses QR language prompt');
   await radioFrame.evaluate(paths=>{window.GEMusicV5.acceptRadioCatalog(paths);window.GEMusicV5.open();},tracks);
   await radioFrame.waitForFunction(()=>!!document.querySelector('#geMusicV5Host')?.shadowRoot?.querySelector('.geUniverseAlbum[data-album="Aether"]'));
   assert(await page.$eval('#soundHint',n=>n.hidden&&!n.classList.contains('show')),'Album universe stays free of detached QR controls');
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
   // Public Sun Lab button must exist in the actual opened panel, not just
   // in the source markup. Check a fresh device's opt-in preference.
   await radioFrame.evaluate(()=>{
    window.GEMusicV5.close();
    window.GEHUD.setAuto(false);
    window.GEHUD.show();
    if(!document.body.classList.contains('view-player')){
      localStorage.setItem('GE_RADIO_LANDSCAPE_VIEW_V2','player');
      document.getElementById('viewToggle').click();
    }
   });
   await radioFrame.waitForFunction(()=>document.body.classList.contains('view-player'),{timeout:10000});
   await radioFrame.waitForSelector('#sunLabBtn',{visible:true,timeout:10000});
   await radioFrame.click('#sunLabBtn');
   await radioFrame.waitForSelector('#sunLabPanel.show #sunLabAutoHide',{visible:true,timeout:10000});
   const toggle=await radioFrame.$eval('#sunLabAutoHide',b=>{
    const r=b.getBoundingClientRect(),p=b.parentElement.getBoundingClientRect();
    const reset=b.parentElement.querySelector('.ge-eq-reset-slot').getBoundingClientRect();
    return {pressed:b.getAttribute('aria-pressed'),label:b.textContent.trim(),hidden:b.hidden,
      width:r.width,height:r.height,inside:r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1,
      afterReset:r.left>=reset.right-2};
   });
   assert.equal(toggle.pressed,'false',label+' Sun auto hide defaults OFF');
   assert.equal(toggle.label,'AUTO HIDE');
   assert(!toggle.hidden&&toggle.width>40&&toggle.height>=35&&toggle.inside&&toggle.afterReset,label+' Sun toggle in the fourth action slot: '+JSON.stringify(toggle));
   await radioFrame.click('#sunLabAutoHide');
   assert.equal(await radioFrame.$eval('#sunLabAutoHide',b=>b.getAttribute('aria-pressed')),'true');
   assert.equal(await radioFrame.evaluate(()=>localStorage.getItem('GE_SUN_AUTO_HIDE_V1')),'1');
   await radioFrame.click('#sunLabAutoHide');
   assert.equal(await radioFrame.$eval('#sunLabAutoHide',b=>b.getAttribute('aria-pressed')),'false');
   await radioFrame.click('#sunLabBtn');
   await radioFrame.waitForFunction(()=>!document.body.classList.contains('ge-eq-open'));
   // Rotation resets the HUD for 900 ms. Respect the existing guard.
   await new Promise(resolve=>setTimeout(resolve,1000));
   await radioFrame.evaluate(()=>window.GEHUD.hide());
   await radioFrame.waitForFunction(()=>document.body.classList.contains('hud-hidden'),{timeout:5000});
   if(!reduced){
    const moving=await radioFrame.$eval('#geFloatingSun',sun=>sun.getAnimations().some(a=>a.effect.getTiming().duration===6000));
    assert(moving,'Sun actually animates over six seconds');
    await radioFrame.waitForFunction(()=>{const o=Number(getComputedStyle(document.querySelector('header h1')).opacity);return o>0&&o<.98;},{timeout:2000});
    assert.equal(await radioFrame.$eval('header h1',e=>getComputedStyle(e).transitionDuration),'2s');
   }
   await radioFrame.waitForFunction(()=>{
    const sun=document.getElementById('geFloatingSun'),r=sun.getBoundingClientRect();
    return Math.abs(r.x+r.width/2-innerWidth/2)<2&&Math.abs(r.y+r.height/2-innerHeight/2)<2;
   },{timeout:12000});
   if(label==='phone'){
    await new Promise(resolve=>setTimeout(resolve,6300));
    assert.equal(await radioFrame.evaluate(()=>document.body.classList.contains('sun-faded')),false,'OFF remains visible past six-second hold');
    const dock=await radioFrame.evaluate(()=>[...document.querySelectorAll('#bottomActions button,#geUtilityRow button,#geUtilityRow a')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>({id:e.id||'store',opacity:Number(getComputedStyle(e).opacity),pointer:getComputedStyle(e).pointerEvents})));
    assert.ok(dock.length>=3,'actual dock controls are present');
    assert.ok(dock.every(e=>e.opacity<.01&&e.pointer==='none'),'every painted bottom control must hide: '+JSON.stringify(dock));
   }
   const home=await radioFrame.$eval('#homeLink',e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});
   // A tap on the visible Sun itself must follow the same return as the background.
   if(viewport.hasTouch){
    if(await radioFrame.$eval('#geSunTouchHelp',d=>d.open))await radioFrame.click('#geSunTouchHelpClose');
    await radioFrame.tap('#geFloatingSun');
   }else await radioFrame.click('#geFloatingSun');
   if(!reduced){
    const returnState=await radioFrame.evaluate(()=>{
      const sun=document.getElementById('geFloatingSun'),a=sun.getAnimations().find(a=>a.effect.getTiming().duration===6000);
      return {returning:sun.dataset.returning,hidden:document.body.classList.contains('hud-hidden'),duration:a?.effect.getTiming().duration};
    });
    assert(returnState.returning==='1'&&returnState.hidden&&returnState.duration===6000,'Return must be animated without revealing text: '+JSON.stringify(returnState));
    if(viewport.hasTouch){
      await radioFrame.tap('#hudTap');
      await radioFrame.waitForFunction(()=>document.body.classList.contains('hud-revealing')&&Number(getComputedStyle(document.querySelector('header h1')).opacity)>.99,{timeout:1000});
      assert(await radioFrame.$eval('#geFloatingSun',sun=>sun.dataset.returning==='1'&&sun.getAnimations().some(a=>a.effect.getTiming().duration===6000)),'Second tap reveals controls immediately without cancelling the flight');
    }else{
      await new Promise(resolve=>setTimeout(resolve,3000));
      assert.equal(await radioFrame.evaluate(()=>document.body.classList.contains('hud-hidden')&&!document.body.classList.contains('hud-revealing')),true,'Text remains hidden through the first four seconds of return');
      await radioFrame.waitForFunction(()=>{const o=Number(getComputedStyle(document.querySelector('header h1')).opacity);return document.body.classList.contains('hud-revealing')&&document.body.classList.contains('hud-hidden')&&o>0&&o<.98;},{timeout:3000});
      const overlap=await radioFrame.$eval('#geFloatingSun',sun=>{const a=sun.getAnimations().find(a=>a.effect.getTiming().duration===6000);return a?.currentTime});
      assert(overlap>=3900&&overlap<6000,'Fade-in overlaps final two seconds of the return');
    }
   }
   await radioFrame.waitForFunction(()=>!document.body.classList.contains('hud-hidden'),{timeout:12000});
   const restored=await radioFrame.$eval('#homeLink',e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,visibility:getComputedStyle(e).visibility}});
   assert(Math.abs(restored.x-home.x)<2&&Math.abs(restored.y-home.y)<2,'Sun returns to its original location');
   assert.equal(restored.visibility,'visible','Sun is visible at arrival');
   await radioFrame.waitForFunction(()=>Number(getComputedStyle(document.querySelector('header h1')).opacity)>.99,{timeout:500});
   await radioFrame.waitForFunction(()=>[...document.querySelectorAll('#bottomActions button,#geUtilityRow button,#geUtilityRow a')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').every(e=>Number(getComputedStyle(e).opacity)>.99),{timeout:1000});
   await radioFrame.click('#sunLabBtn');
   await radioFrame.waitForSelector('#sunLabPanel.show #sunLabAutoHide',{visible:true});
   await radioFrame.click('#sunLabAutoHide');
   await radioFrame.click('#sunLabBtn');
   await radioFrame.waitForFunction(()=>!document.body.classList.contains('ge-eq-open'));
   await radioFrame.evaluate(()=>window.GEHUD.hide());
   await radioFrame.waitForFunction(()=>{
    const sun=document.getElementById('geFloatingSun'),r=sun.getBoundingClientRect();
    return document.body.classList.contains('hud-hidden')&&Math.abs(r.x+r.width/2-innerWidth/2)<2&&Math.abs(r.y+r.height/2-innerHeight/2)<2;
   },{timeout:12000});
   assert.equal(await radioFrame.evaluate(()=>document.body.classList.contains('sun-faded')),false,'ON holds the centered Sun');
   if(label==='phone')await new Promise(resolve=>setTimeout(resolve,5000));
   assert.equal(await radioFrame.evaluate(()=>document.body.classList.contains('sun-faded')),false,'Sun remains visible before six seconds');
   await radioFrame.waitForFunction(()=>document.body.classList.contains('sun-faded'),{timeout:9000});
   await radioFrame.$eval('#hudTap',e=>e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true})));
   if(!reduced)assert.equal(await radioFrame.evaluate(()=>document.body.classList.contains('hud-hidden')&&!document.body.classList.contains('sun-faded')),true,'Faded Sun returns while text stays hidden');
   await radioFrame.waitForFunction(()=>!document.body.classList.contains('hud-hidden')&&!document.body.classList.contains('sun-faded'),{timeout:12000});
   console.log('PASS '+label+' · public AUTO HIDE button, centered Sun, opt-in hold and fade, touch restore');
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
