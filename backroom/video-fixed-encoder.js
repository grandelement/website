/* Fixed-rate video frames, never a MediaRecorder clock. IVF is an
   intermediate container consumed by the existing local FFmpeg engine. */
(()=>{
 'use strict';
 const MAX_BYTES=350*1024*1024,STALL_MS=120000;
 function header(width,height,fps,count,fourcc){
   const b=new Uint8Array(32),d=new DataView(b.buffer);
   b.set([68,75,73,70],0);d.setUint16(6,32,true);b.set(Array.from(fourcc,c=>c.charCodeAt(0)),8);
   d.setUint16(12,width,true);d.setUint16(14,height,true);d.setUint32(16,fps,true);d.setUint32(20,1,true);d.setUint32(24,count,true);return b;
 }
 function packet(chunk,index){
   const b=new Uint8Array(12+chunk.byteLength),d=new DataView(b.buffer);
   d.setUint32(0,chunk.byteLength,true);d.setBigUint64(4,BigInt(index),true);chunk.copyTo(b.subarray(12));return b;
 }
 async function open({width,height,fps,format}){
   if(!window.VideoEncoder||!window.VideoFrame)throw Error('Fixed-frame video encoding is not supported by this browser. Use a current Chrome or Edge, or the desktop render settings export.');
   let config=null,fourcc;
   for(const [codec,fcc] of (format==='mp4'?[['avc1.420034','H264'],['vp8','VP80']]:[['vp8','VP80']])){
     const candidate={codec,width,height,framerate:fps,bitrate:width*height>=3840*2160?24000000:width*height>=1920*1080?10000000:6000000,latencyMode:'quality',...(fcc==='H264'?{avc:{format:'annexb'}}:{})};
     try{if((await VideoEncoder.isConfigSupported(candidate)).supported){config=candidate;fourcc=fcc;break;}}catch(_){}
   }
   if(!config)throw Error('No supported fixed-frame encoder at this resolution. Try 720p or another browser.');
   const parts=[];let failure=null,bytes=0,submitted=0,received=0;
   const encoder=new VideoEncoder({output(chunk){
     try{
       const index=Math.round(chunk.timestamp*fps/1000000);
       if(index!==received++)throw Error('Video encoder returned an out-of-order or missing frame.');
       bytes+=chunk.byteLength+12;if(bytes>MAX_BYTES)throw Error('Video is too large for the browser muxer. Try 720p or the desktop renderer.');
       if(fourcc==='H264'){const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);parts.push(data);}
       else parts.push(packet(chunk,index));
     }catch(e){failure=e;}
   },error:e=>{failure=e;}});
   encoder.configure(config);
   const check=signal=>{if(signal?.aborted)throw new DOMException('Video creation cancelled.','AbortError');if(failure)throw failure;};
   return {
     async add(canvas,signal){
       check(signal);
       const queuedAt=Date.now();while(encoder.encodeQueueSize>=4){await new Promise(r=>setTimeout(r,5));check(signal);if(Date.now()-queuedAt>STALL_MS)throw Error('Video encoder stalled. Try 1080p / 30 FPS or another browser.');}
       const i=submitted++,timestamp=Math.round(i*1000000/fps),duration=Math.round((i+1)*1000000/fps)-timestamp;
       const frame=new VideoFrame(canvas,{timestamp,duration});
       try{encoder.encode(frame,{keyFrame:i%(fps*2)===0});}finally{frame.close();}
     },
     async finish(signal){
       let timer,abort;
       try{await Promise.race([encoder.flush(),new Promise((_,reject)=>{
         timer=setTimeout(()=>reject(Error('Video encoder did not finish within two minutes. Try 1080p / 30 FPS.')),STALL_MS);
         abort=()=>reject(new DOMException('Video creation cancelled.','AbortError'));signal?.addEventListener('abort',abort,{once:true});
       })]);}finally{clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);}
       check(signal);
       if(!received||received!==submitted)throw Error('Encoder did not return all rendered frames.');
       return {blob:new Blob(fourcc==='H264'?parts:[header(width,height,fps,received,fourcc),...parts]),extension:fourcc==='H264'?'h264':'ivf',frames:received,fps};
     },
     close(){if(encoder.state!=='closed')encoder.close();}
   };
 }
 window.GEVideoFixedEncoder={open};
 if(typeof module!=='undefined')module.exports={header,packet};
})();
