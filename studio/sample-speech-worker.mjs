// On-device Whisper. Network is used only to download model/runtime, never to send audio.
self.onmessage=async({data})=>{
 const progress=message=>self.postMessage({type:'progress',message});
 try{
  const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js');
  env.allowLocalModels=false;env.useBrowserCache=true;
  if(env.backends?.onnx?.wasm)env.backends.onnx.wasm.numThreads=1;
  const asr=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{device:'wasm',dtype:'q8',progress_callback:p=>{if(p.status==='progress'&&p.file)progress('Downloading '+p.file+' '+Math.round(p.progress||0)+'%')}});
  progress('Transcribing speech locally');
  const options={chunk_length_s:28,stride_length_s:4,return_timestamps:true,task:'transcribe'};
  const result=await asr(data.pcm,options);
  progress('Translating speech to English locally');
  const translated=await asr(data.pcm,{...options,task:'translate'});
  const duration=data.pcm.length/16000;
  const segments=(result.chunks||[]).filter(x=>x.text?.trim()&&Array.isArray(x.timestamp)&&Number.isFinite(x.timestamp[0])).map(x=>({start:x.timestamp[0],end:x.timestamp[1]??duration,text:x.text.trim()}));
  self.postMessage({type:'result',text:result.text||'',translation:translated.text||'',segments});
 }catch(e){self.postMessage({type:'error',message:'Speech recognition failed: '+(e.message||String(e))})}
};
