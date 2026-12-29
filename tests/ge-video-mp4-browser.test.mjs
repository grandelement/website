// Real UI -> fixed frames -> actual FFmpeg WASM mux -> downloaded MP4 -> ffprobe.
// Only locally synthesized test signal / images; no protected media or live writes.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root='http://127.0.0.1:8765/',config=JSON.parse(fs.readFileSync('config/site-live.json','utf8'));
const fps=Number(process.env.GE_TEST_FPS||30),songSeconds=Number(process.env.GE_TEST_DURATION||.5),width=Number(process.env.GE_TEST_WIDTH||1280),height=width===1920?1080:720;assert([30,60].includes(fps));
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'ge-mp4-'));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox','--disable-gpu','--disable-accelerated-2d-canvas']});
try{
 const page=await browser.newPage();await page.setViewport({width:1440,height:900});
 const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>void d.accept());
 await page.evaluateOnNewDocument(forceVP8=>{
   sessionStorage.setItem('GE_BACKROOM_PUBLISH_SESSION_V1','fixture-only');
   if(forceVP8&&window.VideoEncoder){const original=VideoEncoder.isConfigSupported.bind(VideoEncoder);VideoEncoder.isConfigSupported=config=>config.codec.startsWith('avc1')?Promise.resolve({supported:false,config}):original(config);}
 },process.env.GE_TEST_FORCE_VP8==='1');
 await page.setRequestInterception(true);
 page.on('request',r=>{
   const url=r.url();
   if(url.startsWith('https://ge-radio-sync.grandelement.workers.dev/v1/dj-proxy/')||url.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/')){
     if(r.method()==='POST')writes.push(url);
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-GE-DJ-Key','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
     const data={ok:true,config,settings:config,items:[],now:{slot:'fixture',title:'Fixture'},public_master:{ok:true}};
     return void r.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
   }
   // Pinned same engine as production, loaded from the official package in QA.
   // This checks the encoder itself, not availability of the production CDN.
   const match=url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/@ffmpeg\/core@0\.12\.10\/dist\/umd\/(ffmpeg-core\.(?:js|wasm))$/);
   if(match){const file=path.join('node_modules/@ffmpeg/core/dist/umd',match[1]);return void r.respond({status:200,headers:{'Access-Control-Allow-Origin':'*'},contentType:match[1].endsWith('.wasm')?'application/wasm':'text/javascript',body:fs.readFileSync(file)});}
   const allowed=(url.startsWith(root)&&!url.includes('/ge-music/'))||url.startsWith('blob:')||url.startsWith('data:');
   return void(allowed?r.continue():r.abort());
 });
 await page.goto(root+'studio/#video',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#brVideoControls:not([disabled])')&&document.querySelector('#brVideoTracks input'),{timeout:40000});
 const client=await page.createCDPSession();
 await client.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:fixture,eventsEnabled:true});
 // Set local original audio and artwork through actual file inputs.
 await page.evaluate(async(fps,songSeconds,width,height)=>{
   document.querySelector('#brVideoTracks input').click();
   const put=(id,f)=>{const d=new DataTransfer();d.items.add(f);const el=document.getElementById(id);el.files=d.files;el.dispatchEvent(new Event('change',{bubbles:true}))};
   const set=(id,v)=>{const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))};
   const rate=48000,count=Math.round(rate*songSeconds),b=new ArrayBuffer(44+count*2),d=new DataView(b),str=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i))};
   str(0,'RIFF');d.setUint32(4,36+count*2,true);str(8,'WAVE');str(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,rate,true);d.setUint32(28,rate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);str(36,'data');d.setUint32(40,count*2,true);
   for(let i=0;i<count;i++)d.setInt16(44+i*2,Math.round(10000*Math.sin(2*Math.PI*997*i/rate)),true);
   put('brVideoAudioFiles',new File([b],'fixture.wav',{type:'audio/wav'}));
   const c=document.createElement('canvas');c.width=width;c.height=height;const x=c.getContext('2d');x.fillStyle='#071b32';x.fillRect(0,0,c.width,c.height);x.fillStyle='#27b4ff';x.beginPath();x.arc(width/2,height/2,60,0,Math.PI*2);x.fill();
   const image=await new Promise(r=>c.toBlob(r,'image/png'));
   set('brVideoBackground','local');put('brVideoBackgroundFile',new File([image],'fixture.png',{type:'image/png'}));
   set('brVideoIcon','local');put('brVideoLogoFile',new File([image],'icon.png',{type:'image/png'}));
   set('brVideoIntro','0');set('brVideoOutroMode','manual');set('brVideoOutro','0.1');set('brVideoSize',width+'x'+height);set('brVideoFps',String(fps));set('brVideoFormat','mp4');
   const u=document.getElementById('brVideoUniverse');u.checked=false;u.dispatchEvent(new Event('change',{bubbles:true}));
 },fps,songSeconds,width,height);
 // CREATE VIDEO is intentionally not a real-time screen recording.
 assert(await page.$eval('#brVideoPreview',e=>e.hidden&&getComputedStyle(e).display==='none'),'Studio automatic preview must remain disabled');
 await page.click('#brVideoCreate');
 try{await page.waitForFunction(()=>document.getElementById('brVideoStatus').textContent.includes('COMPLETE ·'),{timeout:songSeconds>1?480000:180000});}catch(e){throw Error('MP4 creation did not finish: '+await page.$eval('#brVideoStatus',x=>x.textContent)+' / '+await page.$eval('#brVideoPreviewStatus',x=>x.textContent)+' / '+errors.join('; '));}
 let file;
 for(let i=0;i<100;i++){file=fs.readdirSync(fixture).find(x=>x.endsWith('.mp4'));if(file)break;await new Promise(r=>setTimeout(r,100));}
 assert(file,'No playable MP4 downloaded');
 assert(await page.$eval('#brVideoPreview',e=>e.hidden&&getComputedStyle(e).display==='none'),'Render must not display preview');
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path.join(fixture,file)],{encoding:'utf8'}));
 const v=info.streams.find(s=>s.codec_type==='video'),a=info.streams.find(s=>s.codec_type==='audio');
 assert(v&&a,JSON.stringify(info));assert.equal(v.width,width);assert.equal(v.height,height);assert.equal(v.codec_name,'h264');assert.equal(a.codec_name,'aac');assert.equal(v.avg_frame_rate,fps+'/1',JSON.stringify(v));assert.equal(v.r_frame_rate,fps+'/1');
 assert(Math.abs(Number(info.format.duration)-(songSeconds+.1))<.12,JSON.stringify(info.format));
 const expected=Math.round((songSeconds+.1)*fps)+1;
 assert.equal(Number(v.nb_frames),expected,JSON.stringify(v));
 assert.equal(v.time_base,'1/90000');assert.equal(Number(v.duration_ts),expected*90000/fps);
 const packets=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_packets','-of','json',path.join(fixture,file)],{encoding:'utf8'})).packets;
 assert.equal(packets.length,expected);
 const ordered=packets.map(p=>({pts:Number(p.pts),duration:Number(p.duration)})).sort((a,b)=>a.pts-b.pts);
 for(let i=0;i<expected;i++){assert.equal(ordered[i].pts,i*90000/fps,'non-contiguous presentation timestamp at '+i);assert.equal(ordered[i].duration,90000/fps,'incorrect duration at '+i);}
 assert.equal(writes.length,0);
 console.log('PASS: real Studio CREATE VIDEO with CPU/software encoding, actual H.264+AAC MP4 download, '+width+'x'+height+' '+fps+' FPS, exact packet timestamps; duration '+info.format.duration+'s, '+v.nb_frames+' frames; no external media or live writes.');
}finally{await browser.close();fs.rmSync(fixture,{recursive:true,force:true})}
