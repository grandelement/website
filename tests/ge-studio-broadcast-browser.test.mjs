// Actual AudioContext + sample + simulated mic + PCM worklet, fixture-only
// BLITZ control responses and WebSocket. No public stream or external audio.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const root='http://127.0.0.1:8765/';
const browser=await puppeteer.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-setuid-sandbox','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage(),writes=[],errorList=[];
 let active=true,owner='dj',handoff=false;
 page.on('pageerror',e=>errorList.push(e.message));page.on('dialog',d=>void d.accept());
 await page.evaluateOnNewDocument(()=>{
  window.__gePcm=[];window.__geSockets=[];
  class LocalSocket {
    static OPEN=1;
    constructor(url){this.url=url;this.readyState=0;this.bufferedAmount=0;window.__geSockets.push(url);setTimeout(()=>{this.readyState=1;this.onopen?.()},0)}
    send(data){const pcm=new Int16Array(data),rate=48000;let a=0,b=0,c=0,d=0,peak=0;for(let i=0;i<pcm.length/2;i++){const x=pcm[i*2]/32768,t=i/rate;a+=x*Math.cos(2*Math.PI*613*t);b+=x*Math.sin(2*Math.PI*613*t);c+=x*Math.cos(2*Math.PI*997*t);d+=x*Math.sin(2*Math.PI*997*t);peak=Math.max(peak,Math.abs(x))}if(window.__gePcm.length<500)window.__gePcm.push({mic:Math.hypot(a,b)/(pcm.length/2),sample:Math.hypot(c,d)/(pcm.length/2),peak})}
    close(){this.readyState=3;this.onclose?.()}
  }
  window.WebSocket=LocalSocket;
  // Supply a synthetic input stream, not the account owner's microphone.
  navigator.mediaDevices.getUserMedia=async()=>{
    const ctx=new AudioContext({sampleRate:48000}),output=ctx.createMediaStreamDestination(),osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=613;gain.gain.value=.16;osc.connect(gain).connect(output);osc.start();await ctx.resume();window.__geMic={ctx,osc,output};return output.stream;
  };
 });
 await page.setRequestInterception(true);
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, X-GE-DJ-Key','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
 page.on('request',r=>{
  const u=r.url(),method=r.method(),reply=d=>void r.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(d)});
  if(u.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/'))return reply({ok:true,token:'fixture-owner'});
  if(u.startsWith('https://ge-radio-sync.grandelement.workers.dev/v1/dj-proxy/')){
   const route=new URL(u).pathname.split('/dj-proxy')[1];
   if(method==='OPTIONS')return reply({ok:true});
   if(method==='GET'&&route==='/control/status')return reply({ok:true,now:{slot:'fixture',title:'Fixture radio'},broadcast:{active,owner,frames_received:active&&owner==='studio'?10:0,last_chunk_age:.2},source_ingest:{realtime_configured:true,realtime:{owner:owner==='dj'?'dj':'none'}},public_master:{ok:true}});
   if(method==='POST'){
     const body=JSON.parse(r.postData()||'{}');writes.push({route,body});
     if(route==='/control/broadcast/session')return reply({ok:true,owner:body.owner||'dj',token:'fixture-only'});
     if(route==='/control/broadcast/start'){active=true;owner=body.owner;return reply({ok:true,broadcast:{active,owner}})}
     if(route==='/control/drop/start'){handoff=body.mode==='top'&&body.owner==='studio';return reply({ok:handoff,error:'Invalid mode or owner'})}
     if(route==='/control/drop/stop'){handoff=false;return reply({ok:true})}
     if(route==='/control/broadcast/stop'){if(owner===body.owner){active=false;owner='none'}return reply({ok:true,broadcast:{active,owner}})}
     return reply({ok:false,error:'Unexpected fixture write'});
   }
   return reply({ok:false});
  }
  return void(u.startsWith(root)&&!u.includes('/ge-music/')||u.startsWith('blob:')||u.startsWith('data:')?r.continue():r.abort());
 });
 await page.setViewport({width:1440,height:900});await page.goto(root+'studio/',{waitUntil:'domcontentloaded'});await page.type('#password','fixture');await page.click('#enter');
 await page.waitForFunction(()=>document.getElementById('radioStatus').textContent==='RADIO CONNECTED');
 const drop=async()=>{await page.click('#bottomDrop');await page.click('[data-drop="top"]')};
 // Existing DJ owner must not be touched.
 await drop();
 await page.waitForFunction(()=>document.getElementById('dropState').textContent.includes('already owned'));
 assert.equal(writes.length,0,'Studio must not write when original DJ owns the live input');
 active=false;owner='none';
 // Import and explicitly approve a synthetic sample. Never approve real content automatically.
 await page.click('[data-view="samples"]');await page.waitForSelector('#sampleFiles');
 await page.evaluate(()=>{
   const n=48000*5,b=new ArrayBuffer(44+n*2),v=new DataView(b),put=(o,str)=>{for(let i=0;i<str.length;i++)v.setUint8(o+i,str.charCodeAt(i))};
   put(0,'RIFF');v.setUint32(4,36+n*2,true);put(8,'WAVE');put(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,48000,true);v.setUint32(28,96000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,n*2,true);
   for(let i=0;i<n;i++)v.setInt16(44+i*2,Math.round(9000*Math.sin(2*Math.PI*997*i/48000)),true);
   const data=new DataTransfer();data.items.add(new File([b],'sample-fixture.wav',{type:'audio/wav'}));const el=document.getElementById('sampleFiles');el.files=data.files;el.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await page.waitForFunction(()=>document.getElementById('sampleStatus').textContent.includes('new/updated'));
 assert.equal(await page.$eval('#mixSampleName',e=>e.textContent),'sample-fixture');
 assert(await page.$eval('#sampleDrop',e=>e.disabled));
 await page.click('#sampleRadioRights');
 await page.waitForSelector('#sampleDetails textarea');
 await page.evaluate(()=>{
  const d=document.getElementById('sampleDetails');for(const label of d.querySelectorAll('label')){
    if(label.textContent.startsWith('Original creator / speaker'))label.querySelector('input').value='Fixture';
    if(label.textContent.startsWith('Rights evidence'))label.querySelector('textarea').value='Synthetic test tone generated for this test';
    if(label.textContent.startsWith('Permission status'))label.querySelector('select').value='owned';
  }[...d.querySelectorAll('button')].find(b=>b.textContent==='SAVE METADATA').click();
 });
 await page.waitForFunction(()=>GESamples.list().some(r=>r.rights==='owned'));
 await page.waitForFunction(()=>!document.getElementById('sampleDrop').disabled);
 await page.click('#sampleDrop');await page.waitForFunction(()=>document.querySelector('#dropModal').classList.contains('show'));await page.click('[data-drop="cancel"]');
 assert.equal(await page.$eval('#mixSampleName',e=>e.textContent),'sample-fixture');
 await page.click('#bottomAir');await page.waitForFunction(()=>document.getElementById('bottomMic').textContent==='MIC READY');
 await page.waitForFunction(()=>document.getElementById('bottomDrop').textContent==='STOP DROP');
 assert(handoff);assert.deepEqual(writes.slice(0,3).map(x=>x.route),['/control/broadcast/session','/control/broadcast/start','/control/drop/start']);
 assert.equal(writes[0].body.owner,'studio');assert.equal(writes[2].body.mode,'top');assert(!writes.some(x=>x.route.includes('/realtime/')));
 await page.click('[data-view="samples"]');await page.click('#samplePlay');
 await page.waitForFunction(()=>window.__gePcm.some(p=>p.mic>.005&&p.sample>.005),{timeout:15000});
 // Simulate takeover by another live owner; no global drop/stop or force.
 owner='dj';active=true;
 await page.waitForFunction(()=>document.getElementById('bottomDrop').textContent==='DROP',{timeout:10000});
 for(let i=0;i<50&&!writes.some(x=>x.route==='/control/broadcast/stop');i++)await new Promise(r=>setTimeout(r,100));
 assert(!writes.some(x=>x.route==='/control/drop/stop'),'Global station mixer must not be stopped after owner changes');
 assert(writes.some(x=>x.route==='/control/broadcast/stop'&&x.body.owner==='studio'&&x.body.force===false));
 assert(!errorList.length,errorList.join('\n'));
 console.log('PASS: original DJ ownership protection, Studio-owned WebSocket token, correct top mode, actual mixed microphone + sample PCM through worklet, no force/global stop after takeover (mock BLITZ, no live writes).');
}finally{await browser.close()}
