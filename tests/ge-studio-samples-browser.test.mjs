import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const base='http://127.0.0.1:8765/studio/';
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
try{
 const page=await browser.newPage();const errors=[],writes=[],streamRequests=[];
 const mp4=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=black:s=64x64:r=10:d=2','-f','lavfi','-i','sine=frequency=997:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']);
 const link='https://www.facebook.com/reel/12345';let helperCalls=0,helperReady=false;
 // A local silent fixture validates actual browser media playback without tuning into the real station.
 const n=8000*45,wav=Buffer.alloc(44+n*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*2,40);
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());
 await page.setRequestInterception(true);
 page.on('request',q=>{
   const u=q.url(),method=q.method();
   const core=u.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@ffmpeg\/core@0\.12\.10\/dist\/umd\/(ffmpeg-core\.(?:js|wasm))$/);
   if(core)return void q.respond({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:core[1].endsWith('.wasm')?'application/wasm':'text/javascript',body:readFileSync('node_modules/@ffmpeg/core/dist/umd/'+core[1])});
   if(u==='https://ge-backroom-publisher.grandelement.workers.dev/manage/sample-link'){
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Expose-Headers':'X-GE-Sample-Metadata'};
     if(method==='OPTIONS')return void q.respond({status:200,headers});
     helperCalls++;assert.deepEqual(JSON.parse(q.postData()),{url:link,authorized:true});
     assert.equal(q.headers().authorization,'Bearer fixture-owner-session-token');
     if(!helperReady)return void q.respond({status:428,headers,contentType:'application/json',body:JSON.stringify({error:'Meta token missing'})});
     headers['X-GE-Sample-Metadata']=Buffer.from(JSON.stringify({title:'Authorized synthetic Facebook audio',videoId:'12345',creator:'Fixture creator'})).toString('base64');
     return void q.respond({status:200,headers,contentType:'video/mp4',body:mp4});
   }
   if(u.startsWith('https://radio.grandelement.prod.page/stream.mp3?')){streamRequests.push(u);return void q.respond({status:200,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*','Accept-Ranges':'none'},body:wav})}
   if(u.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/')){
     const route=new URL(u).pathname;
     const body=route==='/login'?{ok:true,token:'fixture-owner-session-token'}:{ok:true};
     void q.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify(body)});return;
   }
   if(u.startsWith('https://ge-radio-sync.grandelement.workers.dev/v1/dj-proxy/')){
     if(method==='POST')writes.push(u);
     void q.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-GE-DJ-Key','Access-Control-Allow-Methods':'GET, POST, OPTIONS'},body:JSON.stringify({ok:true,now:{slot:'n',title:'Fixture song'},next:{slot:'1',title:'Next'},coming:[{slot:'2',title:'After next'}],public_master:{ok:true},radio_meter:{active:true,db:-18,pct:70},crossfade_seconds:8,station_id_crossfade_seconds:2})});return;
   }
   void(u.startsWith('http://127.0.0.1:8765/')||u.startsWith('blob:')?q.continue():q.abort());
 });
 await page.setViewport({width:1440,height:900});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 assert(await page.$eval('#lock',e=>!e.classList.contains('hide')));
 assert(await page.$eval('.workspace',e=>e.inert));
 assert.equal(await page.$('#brVideoControls'),null);assert.equal(streamRequests.length,0);assert.equal(await page.$eval('#radioCue',e=>e.getAttribute('src')),null);
 await page.type('#password','fixture');await page.click('#enter');
 await page.waitForFunction(()=>document.getElementById('lock').classList.contains('hide')&&document.getElementById('radioNow').textContent.includes('Fixture song'));
 assert.equal(await page.$eval('meta[name="ge-studio-version"]',e=>e.content),'2026.12.28-r9');
 assert.equal(await page.$eval('#radioStatus',e=>e.dataset.station),'online');
 assert.equal(await page.$eval('#radioDb',e=>e.textContent),'-18');
 await page.click('#radioListen');await page.waitForFunction(()=>!document.querySelector('#radioCue').paused&&document.querySelector('#radioCue').currentTime>0&&document.querySelector('#radioListen').textContent==='STOP LISTENING');
 assert(streamRequests.length>0,'First tap actually plays fixture stream');
 await page.click('#bottomRadio');await page.waitForFunction(()=>!document.querySelector('#radioCue').hasAttribute('src')&&document.querySelector('#radioListen').textContent==='LISTEN');
 // A second press while the stream is opening must cancel it, not be ignored.
 await page.evaluate(()=>{document.getElementById('radioListen').click();document.getElementById('bottomRadio').click()});
 assert.equal(await page.$eval('#radioCue',e=>e.getAttribute('src')),null);assert.equal(await page.$eval('#radioListen',e=>e.textContent),'LISTEN');
 console.log('PASS first-tap native audio playback, immediate stop, and cancellation during startup');
 await page.click('[data-view="dj"]');await page.waitForFunction(()=>document.getElementById('studioNow').textContent.includes('Fixture song'));
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,568],[844,390],[568,320]]){
   await page.setViewport({width,height});await new Promise(r=>setTimeout(r,250));
   const v=await page.evaluate(()=>{const w=document.querySelector('.workspace').getBoundingClientRect(),n=document.querySelector('.topShell').getBoundingClientRect(),b=document.querySelector('.bottom').getBoundingClientRect();return {w:w.width,h:w.height,left:w.left,right:w.right,top:w.top,bottom:w.bottom,headerB:n.bottom,headerR:n.right,bottomT:b.top,bottomL:b.left,ww:innerWidth,wh:innerHeight};});
   assert(v.w>100&&v.h>100,JSON.stringify(v));assert(v.left>=0&&v.top>=0&&v.right<=v.ww+1&&v.bottom<=v.wh+1,JSON.stringify(v));
   assert(v.top>=v.headerB-2&&v.bottom<=v.bottomT+2,JSON.stringify(v));
   const visible=await page.evaluate(()=>Array.from(document.querySelectorAll('.nav button,.bottomBtns button')).map(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+2}));assert(visible.every(Boolean),width+'×'+height+' header or footer inaccessible');
   await page.click('[data-view="mixer"]');
   const mixer=await page.evaluate(()=>{const r=document.querySelector('.workspace').getBoundingClientRect();return [...document.querySelectorAll('.touchFader,#view-mixer button')].every(e=>{const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&b.top>=r.top-1&&b.bottom<=r.bottom+1&&b.left>=r.left-1&&b.right<=r.right+1&&(!e.classList.contains('touchFader')||b.height>=40)})});assert(mixer,width+'×'+height+' inaccessible mixer');
   await page.click('[data-view="effects"]');
   assert(await page.evaluate(()=>{const w=document.querySelector('.workspace').getBoundingClientRect();return [...document.querySelectorAll('#view-effects input')].every(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=w.top&&r.bottom<=w.bottom+1&&r.left>=w.left&&r.right<=w.right+1})}),width+'×'+height+' effects out of bounds');
   await page.click('[data-view="dj"]');
 }
 await page.setViewport({width:1440,height:900});
 await page.click('[data-view="samples"]');
 await page.waitForSelector('#sampleURL');
 await page.type('#sampleURL',link);await page.click('#sampleAddURL');
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('Confirm'));
 assert.equal(helperCalls,0);
 assert.equal(await page.$eval('#sampleAdvanced',e=>e.open),false);
 await page.click('#sampleLinkPermission');await page.click('#sampleAddURL');
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('Meta token missing'));
 assert.equal(await page.$eval('#sampleURL',e=>e.value),link);
 assert.equal(await page.evaluate(()=>GESamples.list().length),0);
 helperReady=true;await page.click('#sampleAddURL');
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('MP3 saved and loaded'),{timeout:180000});
 assert.equal(helperCalls,2);
 const imported=await page.evaluate(()=>GESamples.list()[0]);
 assert.equal(imported.creator,'Fixture creator');assert.equal(imported.sourceURL,link);assert.equal(imported.rights,'unreviewed');assert.equal(imported.hasMedia,true);assert(imported.duration>1.8);
 assert.equal(await page.$eval('#mixSampleName',e=>e.textContent),'Authorized synthetic Facebook audio');
 await page.click('#samplePlay');await page.waitForFunction(()=>parseFloat(document.getElementById('sampleMeter').style.width)>10,{timeout:5000});
 await page.click('#sampleStop');
 for(const [width,height] of [[1440,900],[768,1024],[390,844],[320,568],[844,390],[568,320]]){
   await page.setViewport({width,height});await new Promise(r=>setTimeout(r,100));
   assert(await page.evaluate(()=>['sampleURL','sampleAddURL','samplePlay'].every(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+1})),width+'×'+height+' link or playback control horizontally inaccessible');
 }
 await page.setViewport({width:1440,height:900});
 console.log('PASS authorized importer failure, retry, MP3 storage, private mixer playback, advanced controls and responsive widths');
 // Local test signal with quiet edges, no music, no external media or uploads.
 await page.evaluate(()=>{
   const data=new Uint8Array(44+8000*2),v=new DataView(data.buffer);const text=(o,s)=>{for(let i=0;i<s.length;i++)data[o+i]=s.charCodeAt(i)};
   text(0,'RIFF');v.setUint32(4,data.length-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,data.length-44,true);
   for(let i=2400;i<5600;i++)v.setInt16(44+i*2,Math.round(12000*Math.sin(2*Math.PI*997*i/8000)),true);
   const file=new File([data],'private-fixture.wav',{type:'audio/wav'}),dt=new DataTransfer();dt.items.add(file);const input=document.getElementById('sampleFiles');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await page.waitForFunction(()=>document.getElementById('samplesList').textContent.includes('private-fixture')&&document.getElementById('sampleStatus').textContent.includes('Saved locally'),{timeout:40000});
 assert.equal(await page.$eval('#mixSampleName',e=>e.textContent),'private-fixture','Single upload must select mixer automatically');
 assert(await page.$eval('#sampleDrop',e=>e.disabled),'Unreviewed sample must not expose broadcast action');
 assert.equal(writes.length,0,'Local sample loading must not touch radio writes');
 // The same archive attachment can be imported repeatedly without multiplying rows.
 const before=await page.evaluate(()=>GESamples.list().length);
 await page.evaluate(()=>{
   const x={clips:[{id:'GEV-fixture-id',attachment_path:'messages/inbox/example/videos/fixture.mp4',media_file:'fixture.mp4',message_sources:[{shared_by:'Fixture Sender',shared_at:'2025-01-01T00:00:00Z'}]}]};
   const upload=()=>{const f=new File([JSON.stringify(x)],'messenger.json',{type:'application/json'}),d=new DataTransfer();d.items.add(f);const i=document.getElementById('sampleJSON');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))};window.__qaImport=upload;upload();
 });
 await page.waitForFunction(n=>GESamples.list().length===n+1,{},before);
 await page.evaluate(()=>{document.getElementById('sampleStatus').textContent='REIMPORT';window.__qaImport()});
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('Imported 1 metadata records'));
 assert.equal(await page.evaluate(()=>GESamples.list().length),before+1);
 // Prepare a local WAV with silent edges removed, preserving the original.
 await page.evaluate(()=>{const row=[...document.querySelectorAll('.sampleRow')].find(e=>e.textContent.includes('private-fixture'));[...row.querySelectorAll('button')].find(b=>b.textContent==='EDIT').click()});
 await page.waitForFunction(()=>[...document.querySelectorAll('#sampleDetails button')].some(b=>b.textContent==='PREPARE AUDIO'));
 await page.evaluate(()=>{const row=[...document.querySelectorAll('.sampleRecord')].find(e=>e.textContent.includes('private-fixture'));row.querySelector('input[type=checkbox]').click()});
 await page.waitForFunction(()=>!document.getElementById('samplePrepareSelected').disabled);
 await page.click('#samplePrepareSelected');
 await page.waitForFunction(()=>GESamples.list().some(r=>r.sourceRecordId&&r.hasMedia),{timeout:30000});
 const prepared=await page.evaluate(()=>GESamples.list().find(r=>r.sourceRecordId&&r.hasMedia));
 assert(prepared.duration>.45&&prepared.duration<.85,JSON.stringify(prepared));assert.equal(prepared.rights,'unreviewed');assert.equal(prepared.voice,true);assert(prepared.analysis.source_trim_start>.05);assert(prepared.analysis.source_trim_end<1);
 assert(await page.evaluate(()=>GESamples.list().some(r=>r.title==='private-fixture'&&r.hasMedia)));
 // Verify the actual local playback button and channel meter, not on-air writes.
 await page.evaluate(()=>{const row=[...document.querySelectorAll('.sampleRow')].find(e=>e.textContent.includes('prepared audio'));[...row.querySelectorAll('button')].find(b=>b.textContent==='LOAD').click()});
 await page.waitForFunction(()=>document.getElementById('mixSampleName').textContent.includes('prepared audio'));
 await page.click('#samplePlay');
 await page.waitForFunction(()=>parseFloat(document.getElementById('sampleMeter').style.width)>10,{timeout:5000});
 assert.equal(writes.length,0,'Private audition may not alter the radio station');
 // Persist sample mixer settings before reload.
 await page.evaluate(()=>{for(const [id,v] of [['sampleLevel',87],['sampleComp',7]]){const e=document.getElementById(id);e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}))}document.getElementById('sampleVoiceEQ').click()});
 // A 2,000-record archive exercises batched transactions, duplicate index,
 // bounded DOM rows, creator grouping, and search across source events.
 const baseline=await page.evaluate(()=>GESamples.list().length);
 await page.evaluate(()=>{
   const clips=Array.from({length:2000},(_,i)=>({id:'GE-BATCH-'+i,title:'Batch test '+i,source_url:'https://example.invalid/clip/'+i,creator_name:'Creator '+(i%4),message_sources:[{shared_by:'Sender '+(i%10),conversation:'Batch conversation '+i}]}));
   clips.push({...clips[0],message_sources:[{shared_by:'Second Sender',conversation:'Second occurrence'}]});
   window.__batchUpload=()=>{const d=new DataTransfer();d.items.add(new File([JSON.stringify({clips})],'large.json',{type:'application/json'}));const input=document.getElementById('sampleJSON');input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}))};
   window.__batchUpload();
 });
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('Imported 2001 metadata records'),{timeout:90000});
 assert.equal(await page.evaluate(()=>GESamples.list().length),baseline+2000);
 assert.equal(await page.evaluate(()=>GESamples.list().find(r=>r.archiveKey==='GE-BATCH-0').occurrences.length),2);
 assert(await page.$$eval('.sampleRecord',rows=>rows.length<=60));
 await page.evaluate(()=>{document.getElementById('sampleStatus').textContent='REIMPORT LARGE';window.__batchUpload()});
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('Imported 2001 metadata records'),{timeout:90000});
 assert.equal(await page.evaluate(()=>GESamples.list().length),baseline+2000);
 await page.type('#sampleQuery','Second occurrence');
 await page.waitForFunction(()=>document.querySelectorAll('.sampleRecord').length===1&&document.querySelector('.sampleRecord').textContent.includes('Batch test 0'));
 await page.evaluate(()=>{const e=document.getElementById('sampleQuery');e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));const s=document.getElementById('sampleTypeFilter');s.value='voice';s.dispatchEvent(new Event('input',{bubbles:true}))});
 await page.waitForFunction(()=>document.querySelectorAll('.sampleRecord').length===1&&document.querySelector('.sampleRecord').textContent.includes('prepared audio'));
 await page.evaluate(()=>{const s=document.getElementById('sampleTypeFilter');s.value='';s.dispatchEvent(new Event('input',{bubbles:true}))});
 

 assert(await page.evaluate(()=>!window.GESamples.canRadio({rights:'unreviewed',proof:'',creator:''})));
 assert(await page.evaluate(()=>!window.GESamples.canRadio({rights:'radio',proof:'',creator:'Known'})));
 assert(await page.evaluate(()=>window.GESamples.canRadio({rights:'radio',proof:'Fixture permission',creator:'Fixture creator'})));
 await page.reload({waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.getElementById('lock').classList.contains('hide'));
 await page.click('[data-view="samples"]');
 await page.waitForFunction(n=>GESamples.list().length===n+2000,{},baseline);
 assert.equal(await page.$eval('#mixSampleName',e=>e.textContent),'private-fixture · prepared audio');
 assert.equal(await page.$eval('#sampleLevel',e=>e.value),'87');assert.equal(await page.$eval('#sampleComp',e=>e.value),'7');assert.equal(await page.$eval('#sampleVoiceEQ',e=>e.checked),true);
 await page.type('#sampleQuery','private-fixture');
 await page.waitForFunction(()=>document.getElementById('samplesList').textContent.includes('private-fixture'));
 assert(!errors.length,errors.join('\n'));
 assert.equal(writes.length,0);
 console.log('PASS: owner gate, actual BLITZ control readback fixture, desktop/tablet/phone/landscape bounds, local link and audio import, persistent sample catalog, permission gate, duplicate archive imports, local PCM preparation, actual private playback/meter, persistent sample mixer, batch preparation, 2,000-record import and repeat import, type/event search and no on-air writes.');
}finally{await browser.close()}
