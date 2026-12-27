'use strict';
const assert=require('node:assert/strict'),{analyze}=require('../backroom/video-eq-worker.js');
const N=48000, silence=new Float32Array(N),tone=Float32Array.from({length:N},(_,i)=>.5*Math.sin(2*Math.PI*1500*i/N));
const empty=analyze([silence],N);assert.equal(empty.data.length,60*1024);assert(empty.data.every(v=>v===0));
const measured=analyze([tone],N), bins=measured.data.subarray(30*1024,31*1024),peak=bins.indexOf(Math.max(...bins));
assert(Math.abs(peak-64)<=1);assert(bins[64]>210);assert(bins[200]<20);
assert.deepEqual(analyze([tone,Float32Array.from(tone,x=>-x)],N).data,empty.data);
assert.deepEqual(analyze([tone],N).data,measured.data);
console.log('PASS: FFT silence, signal frequency, downmix and deterministic repeat');
let frames=[];
global.window=global;global.VideoFrame=class{constructor(canvas,timing){this.timing=timing;}close(){}};
global.VideoEncoder=class{
  static async isConfigSupported(c){return {supported:c.codec==='vp8'};}
  constructor(handlers){this.handlers=handlers;this.state='configured';this.encodeQueueSize=0;}
  configure(c){assert([30,60].includes(c.framerate));}
  encode(frame){frames.push(frame.timing);this.handlers.output({timestamp:frame.timing.timestamp,byteLength:3,copyTo(buf){buf.set([1,2,3]);}});}
  async flush(){}
  close(){this.state='closed';}
};
require('../backroom/video-fixed-encoder.js');
(async()=>{
 const encoder=await GEVideoFixedEncoder.open({width:1280,height:720,fps:60,format:'webm'});
 for(let i=0;i<121;i++)await encoder.add({},new AbortController().signal);
 const result=await encoder.finish();encoder.close();
 assert.equal(result.frames,121);assert.equal(frames[120].timestamp,2000000);
 for(let i=1;i<frames.length;i++)assert.equal(frames[i-1].timestamp+frames[i-1].duration,frames[i].timestamp);
 const bytes=new Uint8Array(await result.blob.arrayBuffer()),view=new DataView(bytes.buffer);
 assert.equal(Buffer.from(bytes.subarray(0,4)).toString(),'DKIF');assert.equal(view.getUint32(24,true),121);
 for(let i=0;i<121;i++)assert.equal(view.getBigUint64(32+i*15+4,true),BigInt(i));
 console.log('PASS: all 121 frames encoded with exact contiguous 60 fps timestamps and IVF headers');
 frames=[];
 const thirty=await GEVideoFixedEncoder.open({width:1280,height:720,fps:30,format:'webm'});
 for(let i=0;i<61;i++)await thirty.add({},new AbortController().signal);
 const low=await thirty.finish();thirty.close();assert.equal(low.frames,61);assert.equal(frames.at(-1).timestamp,2000000);
 for(let i=1;i<frames.length;i++)assert.equal(frames[i-1].timestamp+frames[i-1].duration,frames[i].timestamp);
 console.log('PASS: 30 fps timing also exact with no duplicated or dropped frames');
})().catch(e=>{console.error(e);process.exitCode=1;});

// Integration contract of the actual renderer with a deliberately slow fake
// compositor. The real browser bridge is covered by the separate browser QA.
const vm=require('node:vm'),fs=require('node:fs');
async function rendererContract(){
 const listeners=new Set(),timestamps=[],frames=[],paint={drawImage(){}};
 const canvas={getContext:()=>paint};
 const window={addEventListener:(_,fn)=>listeners.add(fn),removeEventListener:(_,fn)=>listeners.delete(fn),
   GEVideoAnalysis:{prepare:async()=>({duration:1,sampleRate:48000}),view:(_,time)=>time>=0&&time<1?new Uint8Array(1024).fill(7):null},
   GEVideoFixedEncoder:{open:async()=>({add:async()=>{await new Promise(r=>setTimeout(r,3));frames.push(timestamps.at(-1));},finish:async()=>({frames:frames.length,fps:60}),close(){}})}};
 function makeFrame(){
   const iframe={style:{},setAttribute(){},remove(){},contentWindow:{postMessage(msg){
     if(msg.action==='frame')timestamps.push(msg.frame.ms);
     setTimeout(()=>dispatch(iframe,msg.action==='prepare'?{id:msg.id,width:320,height:180,controls:{}}:{id:msg.id,bitmap:{close(){}},state:{tail:false}}),2);
   }}};
   return iframe;
 }
 function dispatch(iframe,msg){for(const cb of listeners)cb({source:iframe.contentWindow,origin:'null',data:{channel:'ge-video-frame',...msg}});}
 class Reader{readAsDataURL(){this.result='data:image/png;base64,AA==';this.onload();}}
 const document={body:{append:iframe=>setTimeout(()=>dispatch(iframe,{}),0)},createElement:tag=>{
   if(tag==='iframe')return makeFrame();
   if(tag==='canvas')return {getContext:()=>paint};
   if(tag==='video')return {videoWidth:320,videoHeight:180,duration:frames.length/60,
     set src(v){setTimeout(()=>this.onloadedmetadata(),0);},removeAttribute(){},load(){}};
 },hidden:false};
 vm.runInNewContext(fs.readFileSync(require.resolve('../backroom/video-renderer.js'),'utf8'),{window,document,DOMException,FileReader:Reader,Uint8Array,Array,Number,Math,Blob,URL,setTimeout,clearTimeout,structuredClone,Error});
 const image={type:'image/png'},signal=new AbortController().signal;
 const result=await window.GEVideoRenderer.create({audioFile:{},track:{title:'QA'},settings:{width:320,height:180,fps:60,intro:1,outro:1,title_seconds:1},format:'mp4',canvas,signal,status:()=>{},progress:()=>{},backgroundFile:image,logoFile:image,
   mux:async({first,duration,encoded})=>{assert.equal(first,0);assert.equal(duration,encoded.frames/60);return new Blob(['test']);}});
 assert.equal(result.frames,181);assert.equal(timestamps.length,181);
 timestamps.forEach((t,i)=>assert(Math.abs(t-i*1000/60)<1e-9));
 console.log('PASS: actual timeline renders all 181 composition frames even with a slow compositor');
}
rendererContract().catch(e=>{console.error(e);process.exitCode=1;});
