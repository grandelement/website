// Shared FFmpeg WASM factory for private audio/video processing in the browser.
// A factory gives each independent job an isolated filesystem and cancellation.
const LIB='/backroom/vendor/ffmpeg/ffmpeg.js?v=0.12.15';
const CORE='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
let library;
function script(){
 if(window.FFmpegWASM?.FFmpeg)return Promise.resolve();
 if(!library)library=new Promise((resolve,reject)=>{
   const el=document.createElement('script');el.src=LIB;el.onload=resolve;el.onerror=()=>reject(Error('FFmpeg engine script could not be downloaded.'));document.head.append(el);
 }).catch(e=>{library=null;throw e});
 return library;
}
export async function createFFmpeg(signal){
 const controller=new AbortController(),cancel=()=>controller.abort();
 if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
 const timeout=setTimeout(cancel,180000);
 let engine,coreURL,wasmURL;
 try{
   await script();if(controller.signal.aborted)throw Error('FFmpeg engine download cancelled.');
   engine=new window.FFmpegWASM.FFmpeg();
   const blobURL=async(name,type)=>{
     const response=await fetch(CORE+name,{mode:'cors',signal:controller.signal});
     if(!response.ok)throw Error('FFmpeg engine download failed ('+response.status+').');
     return URL.createObjectURL(new Blob([await response.arrayBuffer()],{type}));
   };
   coreURL=await blobURL('ffmpeg-core.js','text/javascript');
   wasmURL=await blobURL('ffmpeg-core.wasm','application/wasm');
   const stop=()=>engine.terminate();
   controller.signal.addEventListener('abort',stop,{once:true});
   try{if(controller.signal.aborted)throw Error('FFmpeg engine download cancelled.');await engine.load({coreURL,wasmURL});}
   finally{controller.signal.removeEventListener('abort',stop);}
   return engine;
 }catch(e){engine?.terminate();throw e}
 finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);if(coreURL)URL.revokeObjectURL(coreURL);if(wasmURL)URL.revokeObjectURL(wasmURL)}
}
