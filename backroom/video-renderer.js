/* Private browser renderer: receives user-selected local audio files only.
   Encodes the original Radio EQ's frames, never contacts BLITZ, never uploads
   audio/video, and never creates a second public Radio transport. */
(()=>{
 'use strict';
 const types={
   mp4:['video/mp4;codecs=avc1.42E028,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4'],
   webm:['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus']
 };
 const typeFor=format=>(types[format]||[]).find(x=>window.MediaRecorder?.isTypeSupported(x));
 const abortError=()=>new DOMException('Video creation cancelled.','AbortError');
 function check(signal){if(signal?.aborted)throw abortError();}
 function openFrame(width,height,signal){
   const iframe=document.createElement('iframe');
   iframe.setAttribute('sandbox','allow-scripts');iframe.setAttribute('aria-hidden','true');
   iframe.title='Private isolated Radio visualizer';iframe.tabIndex=-1;
   Object.assign(iframe.style,{position:'fixed',left:'-10000px',top:'0',width:width+'px',height:height+'px',border:'0',pointerEvents:'none',opacity:'0'});
   let seq=0,pending=null,done=false;
   function dispose(){if(done)return;done=true;window.removeEventListener('message',receive);signal?.removeEventListener('abort',dispose);iframe.remove();if(pending){clearTimeout(pending.timer);pending.reject(abortError());pending=null;}}
   function receive(e){
     if(e.source!==iframe.contentWindow||e.origin!=='null'||e.data?.channel!=='ge-video-frame')return;
     const msg=e.data;
     if(!pending||msg.id!==pending.id){msg.bitmap?.close();return;}
     const p=pending;pending=null;clearTimeout(p.timer);
     if(msg.error){msg.bitmap?.close();p.reject(Error(msg.error));}else p.resolve(msg);
   }
   const wait=(id,send,limit=25000)=>new Promise((resolve,reject)=>{
     if(done||signal?.aborted)return reject(abortError());
     if(pending)return reject(Error('Renderer already processing a frame.'));
     pending={id,resolve,reject,timer:setTimeout(()=>{pending=null;reject(Error('Radio EQ renderer timed out.'));},limit)};
     if(send)iframe.contentWindow.postMessage(send,'*'); // opaque sandbox, verified source on every reply
   });
   window.addEventListener('message',receive);signal?.addEventListener('abort',dispose,{once:true});
   const ready=wait(undefined,null);
   iframe.src='../radio/?geVideoRender=1&v=20261225-eq-presets';document.body.append(iframe);
   return {ready,dispose,request(action,data,limit){const id=++seq;return wait(id,{channel:'ge-video-frame',id,action,...data},limit);}};
 }
 const imageData=blob=>new Promise((resolve,reject)=>{
   if(!blob||!blob.type.startsWith('image/'))return reject(Error('Choose a valid image.'));
   const read=new FileReader();read.onload=()=>resolve(read.result);read.onerror=()=>reject(Error('Cannot read artwork.'));read.readAsDataURL(blob);
 });
 async function artwork(file,path,signal){
   if(file)return imageData(file);
   const url=new URL(path,location.origin);
   if(url.origin!==location.origin||!url.pathname.startsWith('/ge-images/'))throw Error('Unexpected artwork path.');
   const r=await fetch(url.href,{credentials:'same-origin',signal});if(!r.ok)throw Error('Default artwork unavailable. Select an image file.');
   return imageData(await r.blob());
 }
 function wait(ms,signal){return new Promise((resolve,reject)=>{
   if(signal?.aborted)return reject(abortError());
   const ab=()=>{clearTimeout(timer);reject(abortError());};
   const timer=setTimeout(()=>{signal?.removeEventListener('abort',ab);resolve();},ms);
   signal?.addEventListener('abort',ab,{once:true});
 });}
 function cleanName(s){return String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[ .]+$/,'').slice(0,100)||'GE Video';}
 async function uniqueHandle(dir,name){
   const dot=name.lastIndexOf('.'),stem=name.slice(0,dot),ext=name.slice(dot);
   for(let i=1;i<10000;i++){
     const n=i===1?name:stem+' ('+i+')'+ext;
     try{await dir.getFileHandle(n);}catch(e){if(e.name==='NotFoundError')return {name:n,handle:await dir.getFileHandle(n,{create:true})};throw e;}
   }throw Error('No available output filename.');
 }
 async function verifyBlob(blob,width,height,expectedDuration){
   if(!blob.size)throw Error('The completed file was empty.');
   const video=document.createElement('video'),url=URL.createObjectURL(blob);
   try{
     // Check the resulting container is playable in this browser before
     // offering the owner a download; no remote or automatic playback.
     await new Promise((resolve,reject)=>{
       const timer=setTimeout(()=>reject(Error('Video could not be verified.')),10000);
       video.onloadedmetadata=()=>{clearTimeout(timer);resolve();};
       video.onerror=()=>{clearTimeout(timer);reject(Error('The exported video could not be opened.'));};
       video.preload='metadata';video.muted=true;video.src=url;
     });
     if(video.videoWidth!==width||video.videoHeight!==height)throw Error('Video dimensions do not match the requested resolution.');
     if(Number.isFinite(video.duration)&&Math.abs(video.duration-expectedDuration)>.45+expectedDuration*.002)throw Error('Video duration differs from the original audio timeline; this export is not reliable.');
   }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
 }
 async function prepareFrame({track,settings,backgroundFile,logoFile,canvas,signal,status,onControls,getLive,onAutomation}){
   const {width,height}=settings;
   status('Reading selected artwork…');
   const [background,logo]=await Promise.all([artwork(backgroundFile,track.background,signal),artwork(logoFile,track.logo,signal)]);
   check(signal);
   canvas.width=width;canvas.height=height;canvas.hidden=false;
   const paint=canvas.getContext('2d',{alpha:false});if(!paint)throw Error('Video canvas unavailable.');
   const frame=openFrame(width,height,signal);
   try{
     await frame.ready;
     const prepared=await frame.request('prepare',{options:{effect:settings.effect,reach:settings.reach,profile:settings.profile,overrides:settings.overrides,blend:settings.blend,background,logo,fit:settings.fit,roundLogo:settings.roundLogo,iconScale:settings.iconScale,title:settings.title?track.title:'',ending:timedEnding(settings)?{...settings.ending,mode:settings.outro}:null}});
     if(prepared.width!==width||prepared.height!==height)throw Error('Requested video dimensions are unavailable.');
     onControls?.(prepared.controls);let revision=-1,lastAutoTime=-Infinity;
     const automation=settings.automation||{},morph=automation.morph;let morphActive=!!morph;
     const initialRevision=settings.liveRevision??getLive?.()?.revision;
     const zeros=new Uint8Array(1024),bins=new Uint8Array(1024);
     async function capture(ms,analyser,titleProgress,sampleRate,outroElapsed=-1,automationSongSeconds=null){
       if(analyser)analyser.getByteFrequencyData(bins);
       const current=getLive?.();let edits;
       const songTime=automationSongSeconds==null?Math.max(0,ms/1000-settings.intro-Math.max(0,outroElapsed)):Math.max(0,automationSongSeconds);
       if(morphActive&&current&&current.revision!==initialRevision)morphActive=false;
       if(morphActive){
         if(Math.abs(songTime-lastAutoTime)>=.08||lastAutoTime===-Infinity){
           const p=window.GEVideoEQPresets.progress(songTime,morph.duration,morph.repeat);
           edits=window.GEVideoEQPresets.interpolate(morph.start,morph.target,p,prepared.controls);
           lastAutoTime=songTime;onAutomation?.(edits);
         }
       }else if(current&&current.revision!==revision){edits=current;revision=current.revision;}
       const hueRotation=automation.hueSeconds>0?(songTime/automation.hueSeconds*360)%360:0;
       const r=await frame.request('frame',{frame:{ms,bins:Array.from(analyser?bins:zeros),sampleRate,titleProgress,outroElapsed,edits,hueRotation}},10000);
       if(!r.bitmap)throw Error('Video frame unavailable.');
       try{check(signal);paint.drawImage(r.bitmap,0,0,width,height);}finally{r.bitmap.close();}
       return r.state;
     }
     return {dispose:frame.dispose,capture};
   }catch(e){frame.dispose();throw e;}
 }
 function connectAudio(ctx,buffer,destination){
   const analyser=ctx.createAnalyser();analyser.fftSize=2048;analyser.minDecibels=-95;analyser.maxDecibels=-24;analyser.smoothingTimeConstant=.25;
   const source=ctx.createBufferSource();source.buffer=buffer;
   source.playbackRate.value=1;source.detune.value=0;
   source.connect(analyser);analyser.connect(destination);
   return {source,analyser};
 }
 const timedEnding=settings=>['logo','fade','settle'].includes(settings.outro);
 const outroDuration=settings=>settings.outro==='logo'?settings.ending.zoom+settings.ending.hold+settings.ending.fade:settings.outro==='fade'?settings.ending.fade:settings.outro==='settle'?settings.ending.settle+1:settings.outro==='auto'?0:settings.outro;
 const outroDone=(settings,elapsed,state)=>elapsed>=0&&(timedEnding(settings)?state.finished:settings.outro==='auto'?!state.tail:elapsed>=settings.outro);
 async function prepareUniverse(track,settings,canvas,signal,status){
   if(!settings.universe)return null;
   if(!window.GEVideoEndScreen)throw Error('End screen module unavailable. Reload Back Room.');
   status('Loading GE universe artwork…');
   return window.GEVideoEndScreen.prepare({track,settings,canvas,signal});
 }
 async function previewUniverse({track,settings,canvas,signal,status}){
   if(!settings.universe)throw Error('Enable the orbiting end screen first.');
   canvas.width=settings.width;canvas.height=settings.height;canvas.hidden=false;
   const scene=await prepareUniverse(track,settings,canvas,signal,status),start=performance.now();
   while(true){
     check(signal);const t=Math.min(scene.duration,(performance.now()-start)/1000);
     scene.draw(t);status('End screen preview · '+t.toFixed(1)+' / '+scene.duration+'s');
     if(t>=scene.duration)break;
     await wait(1000/settings.fps,signal);
   }
 }
 async function preview({track,settings,backgroundFile,logoFile,canvas,audioFile,audioContext,mode="still",signal,status,onControls}){
   let frame=null,source=null;
   try{
     frame=await prepareFrame({track,settings,backgroundFile,logoFile,canvas,signal,status,onControls});
     const scene=mode==='end'?await prepareUniverse(track,settings,canvas,signal,status):null;
     const rate=audioContext?.sampleRate||48000;
     await frame.capture(0,null,mode==='start'?0:-1,rate);
     if(mode==='still')return;
     if(!audioFile&&mode!=='end')throw Error('Choose an original audio file.');
     const buffer=audioFile?await audioContext.decodeAudioData(await audioFile.arrayBuffer()):null;check(signal);
     const ending=mode==='end',intro=ending?0:settings.intro,playTime=buffer?Math.min(ending?5:10,buffer.duration):0;
     const songEnd=intro+playTime,start=audioContext.currentTime+.065;
     let analyser=null;
     if(buffer){const audio=connectAudio(audioContext,buffer,audioContext.destination);source=audio.source;analyser=audio.analyser;source.start(start+intro,ending?buffer.duration-playTime:0,playTime);}
     let lastMs=0,endStarted=null;
     while(true){
       check(signal);const time=Math.max(0,audioContext.currentTime-start),ms=Math.max(lastMs+.001,time*1000);
       const active=time>=intro&&time<songEnd,elapsed=ending?time-songEnd:-1;
       if(endStarted!==null){
         const t=Math.min(scene.duration,time-endStarted);scene.draw(t);status('End screen preview · '+t.toFixed(1)+'s');
         if(t>=scene.duration)break;
         await wait(1000/settings.fps,signal);continue;
       }
       const automationTime=ending?(buffer?Math.max(0,buffer.duration-playTime)+Math.min(playTime,time):0):Math.max(0,time-intro);
       const state=await frame.capture(ms,active?analyser:null,!ending&&time<songEnd?time/settings.title_seconds:-1,rate,elapsed,automationTime);
       lastMs=ms;
       status((ending?'Ending preview':'Playing preview')+' · '+Math.max(0,time-intro).toFixed(1)+'s');
       if(ending?outroDone(settings,elapsed,state):time>=songEnd){
         if(scene){endStarted=time;scene.draw(0);frame.dispose();}
         else break;
       }
       if(endStarted===null&&ending&&elapsed>Math.max(185,outroDuration(settings)+5))throw Error('Ending preview exceeded 3 minutes. Choose a timed fade.');
       await wait(Math.max(1,1000/settings.fps-(audioContext.currentTime-start-time)*1000),signal);
     }
   }finally{try{source?.stop();}catch(_){}try{source?.disconnect();}catch(_){}frame?.dispose();}
 }
 async function create({audioFile,track,settings,backgroundFile,logoFile,format,canvas,audioContext,signal,status,progress,directory,onControls,getLive,onAutomation,session}){
   check(signal);
   const mimeType=typeFor(format);
   if(!mimeType&&!session)throw Error(format.toUpperCase()+' encoding is unavailable in this browser. Choose a supported format or use desktop Chrome/Edge.');
   if(!audioFile)throw Error('Select the original song file from your computer.');
   if(document.hidden)throw Error('Keep the Back Room visible while rendering.');
   const ctx=audioContext;
   let frame=null,source=null,stream=null,recorder=null,destination=null,writer=null,saved=null,recorded=null,writeError=null;
   const chunks=[];let writes=Promise.resolve(),audioEnd=0,videoStart=0,recordStart=0;
   try{
     status('Reading original audio and artwork…');
     const buffer=await audioFile.arrayBuffer().then(b=>ctx.decodeAudioData(b));
     check(signal);if(!buffer.duration||!Number.isFinite(buffer.duration))throw Error('The audio file could not be decoded.');
     const {width,height,fps}=settings;
     frame=await prepareFrame({track,settings,backgroundFile,logoFile,canvas,signal,status,onControls,getLive,onAutomation});
     const scene=await prepareUniverse(track,settings,canvas,signal,status);
     destination=ctx.createMediaStreamDestination();
     const audio=connectAudio(ctx,buffer,destination);source=audio.source;if(session)audio.analyser.connect(ctx.destination);
     // The original recording is played once at exactly 1x through the native audio clock.
     await frame.capture(0,null,0,ctx.sampleRate);check(signal);
     if(ctx.state!=='running')await ctx.resume();
     if(ctx.state!=='running')throw Error('Audio engine is suspended. Click CREATE VIDEO again.');
     const filename=cleanName(track.title)+(session?' - Live':'')+'.'+format;
     async function startRecording(){
       if(recorder)return;
       if(!mimeType)throw Error('Choose a supported recording format.');
       stream=canvas.captureStream(fps);destination.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
       const bitrate=width*height>=1920*1080?10000000:6000000;
       for(const candidate of types[format]){
         if(!MediaRecorder.isTypeSupported(candidate))continue;
         try{recorder=new MediaRecorder(stream,{mimeType:candidate,videoBitsPerSecond:bitrate,audioBitsPerSecond:256000});break;}catch(_){}
       }
       if(!recorder)throw Error('The requested video encoder is not available on this computer.');
       if(directory){saved=await uniqueHandle(directory,filename);writer=await saved.handle.createWritable();}
       recorded=new Promise((resolve,reject)=>{
         recorder.ondataavailable=e=>{if(!e.data.size)return;if(writer){writes=writes.then(()=>writer.write(e.data)).catch(err=>{writeError=err;});}else chunks.push(e.data);};
         recorder.onstop=resolve;recorder.onerror=e=>reject(e.error||Error('Recording failed.'));
       });
       recorded.catch(()=>{});
       recordStart=ctx.currentTime;recorder.start(1000);
       if(session){session.active=true;session.changed?.();}
     }
     if(!session||session.record)await startRecording();
     // Align video frame times, intro and analysis to the same audio clock.
     videoStart=ctx.currentTime+.065;const wallStart=performance.now()+65;audioEnd=settings.intro+buffer.duration;
     source.start(videoStart+settings.intro);if(session){session.ready=true;session.changed?.();}
     let state={tail:false},lastMs=0,lastProgress=0,late=0,frames=0,endStarted=null;
     status((session?'Playing ':'Creating ')+track.title+' · keep this tab open');
     while(true){
       check(signal);if(document.hidden)throw Error('Video interrupted because the tab was hidden. Keep the Back Room open and try again.');
       if(writeError)throw writeError;if(recorder?.state==='inactive')throw Error('Video encoder stopped unexpectedly.');
       if(session?.record&&!recorder)await startRecording();
       if(session?.stop)break;
       const time=Math.max(0,ctx.currentTime-videoStart),ms=Math.max(lastMs+.001,time*1000);
       if(time>3&&Math.abs((performance.now()-wallStart)/1000-time)>.35+time*.001)throw Error('Audio clock and video clock diverged. Try another browser or lower resolution.');
       const inSong=time>=settings.intro&&time<audioEnd;
       if(endStarted!==null){scene.draw(Math.min(scene.duration,time-endStarted));}
       else{
         state=await frame.capture(ms,inSong?audio.analyser:null,time<audioEnd?time/settings.title_seconds:-1,ctx.sampleRate,time-audioEnd);
         if(outroDone(settings,time-audioEnd,state)){
           if(scene){endStarted=time;scene.draw(0);frame.dispose();}
           else break;
         }
       }
       lastMs=ms;frames++;
       const expected=endStarted!==null?endStarted+scene.duration:audioEnd+outroDuration(settings)+(scene?.duration||0);
       if(time-lastProgress>=.25){progress(time,expected);lastProgress=time;}
       if(endStarted!==null&&time-endStarted>=scene.duration)break;
       if(endStarted===null&&time>audioEnd+600)throw Error('Effects take over 10 minutes to finish. Set a manual outro.');
       const behind=ctx.currentTime-videoStart-time;
       late=behind>.13?late+1:Math.max(0,late-1);
       if(late>25)throw Error('This computer cannot keep up at this resolution. Choose 720p and try again.');
       await wait(Math.max(1,1000/fps-behind*1000),signal);
     }
     if(!recorder)return {preview:true};
     await wait(2*1000/fps,signal);const expectedDuration=ctx.currentTime-recordStart;recorder.stop();await recorded;await writes;check(signal);
     if(writeError)throw writeError;
     if(writer){await writer.close();writer=null;await verifyBlob(await saved.handle.getFile(),width,height,expectedDuration);return {filename:saved.name,folder:true,duration:ctx.currentTime-videoStart,frames};}
     const blob=new Blob(chunks,{type:recorder.mimeType.split(';')[0]});
     if(!blob.size||frames<1)throw Error('No playable video was produced.');await verifyBlob(blob,width,height,expectedDuration);
     return {filename,blob,duration:ctx.currentTime-videoStart,frames};
   }finally{
     if(recorder?.state&&recorder.state!=='inactive'){try{recorder.stop();await recorded;}catch(_){}}
     try{source?.stop();}catch(_){}try{source?.disconnect();}catch(_){}
     stream?.getTracks().forEach(t=>t.stop());destination?.stream.getTracks().forEach(t=>t.stop());
     frame?.dispose();
     if(writer){await writes.catch(()=>{});try{await writer.abort();}catch(_){}}
   }
 }
 window.GEVideoRenderer={create,preview,previewUniverse,typeFor};
})();
