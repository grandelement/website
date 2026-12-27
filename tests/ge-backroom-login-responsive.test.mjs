import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=process.env.GE_TEST_BACKROOM_URL||'http://127.0.0.1:8765/backroom/';
const localHTML=fs.readFileSync('backroom/index.html','utf8');
const expected=process.env.GE_EXPECT_CURRENT_BACKROOM?['save-center','video-creator','video-renderer','video-end-screen'].map(name=>{
 const url=localHTML.match(new RegExp('\\./'+name+'\\.js\\?v=[^"]+'))?.[0];assert(url,'Missing release script '+name);return {name,url};
}):null;
if(expected){
 let confirmed=false;
 for(let i=0;i<20;i++){
   try{
     const response=await fetch(base+'?verify='+encodeURIComponent(expected.at(-1).url),{cache:'no-store',signal:AbortSignal.timeout(10000)});
     const html=await response.text();
     confirmed=response.ok&&expected.every(e=>html.includes(e.url));
   }catch(error){console.log('Production readback:',error.message);}
   if(confirmed)break;
   if(i<19)await new Promise(r=>setTimeout(r,10000));
 }
 assert(confirmed,'Public website is still serving different Back Room release scripts');
 for(const {name,url} of expected){
   const response=await fetch(new URL(url,base),{cache:'no-store',signal:AbortSignal.timeout(15000)});
   assert(response.ok,'Production script unavailable: '+name);
   assert.equal(Buffer.compare(Buffer.from(await response.arrayBuffer()),fs.readFileSync('backroom/'+name+'.js')),0,'Production bytes differ for '+name);
 }
 console.log('Live HTML and exact JavaScript bytes confirmed: '+expected.map(e=>e.url).join(', '));
}
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
const bounded=(promise,ms)=>{let t;return Promise.race([promise,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('Browser main thread did not respond within '+ms+'ms')),ms);})]).finally(()=>clearTimeout(t));};
try{
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[844,390]]){
   const context=await browser.createBrowserContext(),page=await context.newPage();
   await page.setViewport({width,height,isMobile:width<768,deviceScaleFactor:1});
   const errors=[],privateCalls=[];page.on('pageerror',e=>errors.push(e.message));
   // A clean visitor with no account/session. Test UI without logging in or
   // sending writes. Block music files and any write request.
   await page.setRequestInterception(true);
   page.on('request',req=>{
     if(req.url().startsWith('https://ge-backroom-publisher.grandelement.workers.dev/'))privateCalls.push(req.url());
     void (req.method()!=='GET'||/\.mp3(?:\?|$)/i.test(req.url())?req.abort():req.continue());
   });
   const start=Date.now();
   await bounded(page.goto(base,{waitUntil:'domcontentloaded',timeout:20000}),25000);
   const state=await bounded(page.evaluate(async()=>{
     await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
     const field=document.getElementById('gatePassword'),b=field.getBoundingClientRect();
     return {locked:document.getElementById('backroomMain').classList.contains('hidden'),visible:b.width>0&&b.height>0&&b.top>=0&&b.bottom<=innerHeight&&b.left>=0&&b.right<=innerWidth,script:[...document.scripts].find(s=>s.src.includes('/save-center.js'))?.src};
   }),6000);
   assert(state.locked&&state.visible,'Password screen is not usable: '+JSON.stringify(state));
   await bounded(page.type('#gatePassword','startup-check'),6000);
   assert.equal(await bounded(page.$eval('#gatePassword',el=>el.value),6000),'startup-check');
   assert(!errors.length,'Startup JS errors: '+JSON.stringify(errors));
   assert(!privateCalls.length,'Locked public visitor made private publisher requests: '+JSON.stringify(privateCalls));
   console.log('PASS',width+'x'+height,Date.now()-start+'ms',state.script);
   await context.close();
 }
}finally{await browser.close();}
