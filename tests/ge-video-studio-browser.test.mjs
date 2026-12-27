import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const base=process.env.GE_TEST_STUDIO_URL||'http://127.0.0.1:8765/studio/#video';
const config=JSON.parse(fs.readFileSync('config/site-live.json','utf8'));
let settings={...config,videos:config.videos||{records:{},order:[]}};
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
try{
 const page=await browser.newPage(),errors=[];
 await page.setViewport({width:1440,height:900,deviceScaleFactor:1});
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',dialog=>void dialog.accept());
 await page.evaluateOnNewDocument(()=>{sessionStorage.setItem('GE_BACKROOM_PUBLISH_SESSION_V1','mock-owner');sessionStorage.setItem('GE_BACKROOM_ACTIVE_TAB_V1','radio');});
 await page.setRequestInterception(true);
 page.on('request',req=>{
   const url=req.url();
   if(/\.(mp3|wav|m4a|ogg)(?:\?|$)/i.test(url)){void req.abort();return;}
   if(url.startsWith('https://ge-radio-sync.grandelement.workers.dev/v1/dj-proxy/')){
     void req.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-GE-DJ-Key','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify({ok:true,now:{slot:'n',title:'Fixture'},next:{slot:'x',title:'Next'},coming:[],public_master:{ok:true},crossfade_seconds:8,station_id_crossfade_seconds:2})});return;
   }
   if(!url.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/')){
     void (url.startsWith('http://127.0.0.1:8765/')&&req.method()==='GET'?req.continue():req.abort());return;
   }
   const route=new URL(url).pathname;
   let data={ok:true,items:[],presets:[]};
   if(route==='/manage/public-config')data={ok:true,config};
   if(route==='/manage/public-settings')data={ok:true,settings};
   if(route==='/health')data={ok:true,configured:true};
   if(route==='/manage/public-settings'&&req.method()==='POST'){
     const body=JSON.parse(req.postData()||'{}');
     for(const [key,value] of Object.entries(body.changes||{}))settings={...settings,[key]:value};
     data={ok:true,commit:'fixture-readback'};
   }
   void req.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify(data)});
 });
 const click=async id=>{
   await page.waitForFunction(id=>{const e=document.getElementById(id);return e&&!e.disabled&&e.getBoundingClientRect().height>0;},{timeout:30000},id);
   await page.$eval('#'+id,e=>e.scrollIntoView({block:'center'}));
   await page.click('#'+id);
 };
 const enter=async()=>{
   await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
   await page.waitForFunction(()=>document.getElementById('lock').classList.contains('hide'),{timeout:40000});
   try{
     await page.waitForFunction(()=>document.querySelector('#brVideoControls:not([disabled])')&&document.querySelector('#brVideoTracks input'),{timeout:40000});
   }catch(error){
     console.error('Video startup diagnostic',JSON.stringify(await page.evaluate(()=>({hash:location.hash,active:document.querySelector('.view.on')?.id,host:document.getElementById('studioVideoHost')?.textContent.slice(0,300),status:document.getElementById('brVideoStatus')?.textContent,creator:!!window.GE_VIDEO_CREATOR,modules:[...document.scripts].map(s=>s.src).filter(Boolean)}))),errors);
     throw error;
   }
 };
 await enter();
 await click('brVideoTabMixer');
 await page.type('#brVideoPresetName','Browser test EQ');
 await click('brVideoSavePreset');
 await page.waitForFunction(()=>document.getElementById('brVideoPresetList').textContent.includes('Browser test EQ'));
 // A checked public preset is local until the explicit publish button.
 await page.$eval('#brVideoPresetList input[aria-label="Public Radio: Browser test EQ"]',e=>e.click());
 assert(!settings.visual.sunEQ.namedPresets?.some(p=>p.name==='Browser test EQ'));
 await click('brVideoTabArtwork');
 await page.select('#brVideoFps','30');
 await page.$eval('#brVideoIconSize',e=>{e.value='140';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});
 await click('brVideoTabUniverse');
 const enhanced=!!(await page.$('#brVideoUniverseView'));
 if(enhanced){await page.select('#brVideoUniverseView','ship');await page.select('#brVideoUniverseTiles','4');}
 await click('studioVideoSave');
 await page.waitForFunction(()=>document.getElementById('brVideoStatus').textContent.includes('SAVED'));
 const draft=await page.evaluate(()=>window.GEVideoEQPresets.read());
 assert.equal(draft.studio.Fps,'30');assert.equal(draft.studio.IconSize,'140');if(enhanced){assert.equal(draft.studio.UniverseView,'ship');assert.equal(draft.studio.UniverseTiles,'4');}
 await enter();
 await click('brVideoTabArtwork');
 assert.equal(await page.$eval('#brVideoFps',e=>e.value),'30');
 assert.equal(await page.$eval('#brVideoIconSize',e=>e.value),'140');
 await click('brVideoTabMixer');
 assert.equal(await page.$eval('#brVideoPresetList input[aria-label="Public Radio: Browser test EQ"]',e=>e.checked),true);
 await page.$eval('#brVideoPresetList input[aria-label="Public Radio: Browser test EQ"]',e=>[...e.closest('.brEQPresetRow').querySelectorAll('button')].find(b=>b.textContent==='DELETE').click());
 await page.waitForFunction(()=>!document.getElementById('brVideoPresetList').textContent.includes('Browser test EQ'));
 await click('studioVideoUndo');
 await page.waitForFunction(()=>document.getElementById('brVideoPresetList').textContent.includes('Browser test EQ'));
 await click('brVideoTabUniverse');
 if(enhanced){
   assert.equal(await page.$eval('#brVideoUniverseView',e=>e.value),'ship');
   assert.equal(await page.$eval('#brVideoUniverseTiles',e=>e.value),'4');
   // Real canvas preview, original website assets, no original song audio.
   await click('brVideoTabArtwork');
   await page.select('#brVideoSize','1280x720');
   await click('brVideoTabVideo');
   await page.$eval('#brVideoTracks input',e=>e.click());
   await click('brVideoTabUniverse');
   await page.$eval('#brVideoUniverseDuration',e=>{e.value='5';});
   for(const view of ['ship','universe']){
     await page.select('#brVideoUniverseView',view);
     await click('brVideoPreviewUniverse');
     await page.waitForFunction(()=>document.getElementById('brVideoPreviewStatus').textContent==='End screen preview finished',{timeout:45000});
     const frame=await page.$eval('#brVideoPreview',canvas=>{const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);let lit=0;for(let i=0;i<data.length;i+=64)if(data[i]+data[i+1]+data[i+2]>35)lit++;return {w:canvas.width,h:canvas.height,lit};});
     assert.equal(frame.w,1280);assert.equal(frame.h,720);assert(frame.lit>1000,view+' preview was blank');
   }
 }
 // Composition and editor remain available at desktop/tablet/phone layout sizes.
 for(const width of [1440,768,390]){
   await page.setViewport({width,height:844,deviceScaleFactor:1});await new Promise(r=>setTimeout(r,300));
   const state=await page.evaluate(()=>{const p=document.getElementById('brVideoPreview').getBoundingClientRect(),e=document.getElementById('brVideoTabMixer').getBoundingClientRect();return {preview:p.width>0&&p.height>0,eq:e.width>0&&e.height>0,overflow:document.documentElement.scrollWidth>innerWidth+1};});
   assert(state.preview&&state.eq&&!state.overflow,JSON.stringify(state));
 }
 assert(!errors.length,errors.join('\n'));
 console.log('PASS: Video Studio actual EQ tab, named preset, public checkbox, master save, icon size, FPS and layout survive reload; delete and undo work; responsive desktop, tablet, phone.');
}finally{await browser.close();}
