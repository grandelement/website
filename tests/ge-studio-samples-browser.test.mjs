import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const base='http://127.0.0.1:8765/studio/';
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
try{
 const page=await browser.newPage();const errors=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());
 await page.setRequestInterception(true);
 page.on('request',q=>{
   const u=q.url(),method=q.method();
   if(u.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/')){
     const route=new URL(u).pathname;
     const body=route==='/login'?{ok:true,token:'fixture-owner-session-token'}:{ok:true};
     void q.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify(body)});return;
   }
   if(u.startsWith('https://ge-radio-sync.grandelement.workers.dev/v1/dj-proxy/')){
     if(method==='POST')writes.push(u);
     void q.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-GE-DJ-Key','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify({ok:true,now:{slot:'n',title:'Fixture song'},next:{slot:'1',title:'Next'},coming:[{slot:'2',title:'After next'}],public_master:{ok:true},crossfade_seconds:8,station_id_crossfade_seconds:2})});return;
   }
   void(u.startsWith('http://127.0.0.1:8765/')||u.startsWith('blob:')?q.continue():q.abort());
 });
 await page.setViewport({width:1440,height:900});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 assert(await page.$eval('#lock',e=>!e.classList.contains('hide')));
 assert(await page.$eval('.workspace',e=>e.inert));
 assert.equal(await page.$('#brVideoControls'),null);
 await page.type('#password','fixture');await page.click('#enter');
 await page.waitForFunction(()=>document.getElementById('lock').classList.contains('hide')&&document.getElementById('studioNow').textContent.includes('Fixture song'));
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[844,390]]){
   await page.setViewport({width,height});await new Promise(r=>setTimeout(r,250));
   const v=await page.evaluate(()=>{const w=document.querySelector('.workspace').getBoundingClientRect(),n=document.querySelector('.topShell').getBoundingClientRect(),b=document.querySelector('.bottom').getBoundingClientRect();return {w:w.width,h:w.height,left:w.left,right:w.right,top:w.top,bottom:w.bottom,headerB:n.bottom,headerR:n.right,bottomT:b.top,bottomL:b.left,ww:innerWidth,wh:innerHeight};});
   assert(v.w>100&&v.h>100,JSON.stringify(v));assert(v.left>=0&&v.top>=0&&v.right<=v.ww+1&&v.bottom<=v.wh+1,JSON.stringify(v));
   if(width<height||height>650)assert(v.top>=v.headerB-2&&v.bottom<=v.bottomT+2,JSON.stringify(v));
 }
 await page.setViewport({width:1440,height:900});
 await page.click('[data-view="samples"]');
 await page.waitForSelector('#sampleURL');
 await page.type('#sampleURL','https://www.facebook.com/reel/12345');await page.click('#sampleAddURL');
 await page.waitForFunction(()=>document.getElementById('samplesList').textContent.includes('Review source link'));
 // Silent WAV fixture: zero PCM, no music or third-party audio, no external uploads.
 await page.evaluate(()=>{
   const data=new Uint8Array(44+8000*2),v=new DataView(data.buffer);const text=(o,s)=>{for(let i=0;i<s.length;i++)data[o+i]=s.charCodeAt(i)};
   text(0,'RIFF');v.setUint32(4,data.length-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,data.length-44,true);
   const file=new File([data],'private-fixture.wav',{type:'audio/wav'}),dt=new DataTransfer();dt.items.add(file);const input=document.getElementById('sampleFiles');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await page.waitForFunction(()=>document.getElementById('samplesList').textContent.includes('private-fixture')&&document.getElementById('sampleStatus').textContent.includes('new/updated'),{timeout:40000});
 await page.evaluate(()=>{const row=[...document.querySelectorAll('.sampleRow')].find(e=>e.textContent.includes('private-fixture'));[...row.querySelectorAll('button')].find(b=>b.textContent==='LOAD').click()});
 await page.waitForFunction(()=>document.getElementById('mixSampleName').textContent==='private-fixture');
 assert.equal(writes.length,0,'Local sample loading must not touch radio writes');
 assert(await page.evaluate(()=>!window.GESamples.canRadio({rights:'unreviewed',proof:'',creator:''})));
 assert(await page.evaluate(()=>!window.GESamples.canRadio({rights:'radio',proof:'',creator:'Known'})));
 assert(await page.evaluate(()=>window.GESamples.canRadio({rights:'radio',proof:'Fixture permission',creator:'Fixture creator'})));
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('lock').classList.contains('hide'));
 await page.click('[data-view="samples"]');
 await page.waitForFunction(()=>document.getElementById('samplesList').textContent.includes('private-fixture')&&document.getElementById('samplesList').textContent.includes('Review source link'));
 assert(!errors.length,errors.join('\n'));
 assert.equal(writes.length,0);
 console.log('PASS: owner gate, actual BLITZ control readback fixture, desktop/tablet/phone/landscape bounds, local link and audio import, persistent sample catalog, permission gate and no on-air writes.');
}finally{await browser.close()}
