/* Private browser renderer: receives user-selected local audio files only.
   Encodes the original Radio EQ's frames, never contacts BLITZ, never uploads
   audio/video, and never creates a second public Radio transport. */
(()=>{
 'use strict';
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
   const wait=(id,send,limit=25000,transfer=[])=>new Promise((resolve,reject)=>{
     if(done||signal?.aborted)return reject(abortError());
     if(pending)return reject(Error('Renderer already processing a frame.'));
     pending={id,resolve,reject,timer:setTimeout(()=>{pending=null;reject(Error('Radio EQ renderer timed out.'));},limit)};
     if(send)iframe.contentWindow.postMessage(send,'*',transfer); // opaque sandbox, verified source on every reply
   });
   window.addEventListener('message',receive);signal?.addEventListener('abort',dispose,{once:true});
   const ready=wait(undefined,null);
   iframe.src='../radio/?geVideoRender=1&v=20261226-motion-source';document.body.append(iframe);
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
     if(!Number.isFinite(video.duration)||Math.abs(video.duration-expectedDuration)>.2+expectedDuration*.0001)throw Error('Video duration differs from the original audio timeline; this export is not reliable.');
   }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
 }
 // Decode only the selected local source. Its sound is never connected.
 async function motionArtwork(file,signal){
   if(!file||!(/^video\//.test(file.type)||/\.(mp4|mov|webm|m4v)$/i.test(file.name||'')))return null;
   const video=document.createElement('video');video.muted=true;video.preload='auto';video.playsInline=true;
   const url=URL.createObjectURL(file);
   function dispose(){video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
   function waitEvent(event,action){return new Promise((resolve,reject)=>{
     const clean=()=>{clearTimeout(timer);video.removeEventListener(event,done);video.removeEventListener('error',fail);signal?.removeEventListener('abort',abort)};
     const done=()=>{clean();resolve()},fail=()=>{clean();reject(Error('Local background video could not decode.'))},abort=()=>{clean();reject(abortError())};
     const timer=setTimeout(fail,15000);video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true});signal?.addEventListener('abort',abort,{once:true});try{check(signal);action()}catch(e){clean();reject(e)}
   })}
   try{
     await waitEvent('loadeddata',()=>video.src=url);
     if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth)throw Error('Invalid background video dimensions/duration.');
     const poster=document.createElement('canvas');poster.width=Math.min(1280,video.videoWidth);poster.height=Math.round(poster.width*video.videoHeight/video.videoWidth);poster.getContext('2d').drawImage(video,0,0,poster.width,poster.height);
     return {poster:poster.toDataURL('image/jpeg',.9),dispose,async frame(seconds){check(signal);const t=Math.min(video.duration-.001,Math.max(0,seconds%video.duration));if(Math.abs(video.currentTime-t)>.0005)await waitEvent('seeked',()=>video.currentTime=t);check(signal);return createImageBitmap(video)}};
   }catch(e){dispose();throw e}
 }
 async function prepareFrame({track,settings,backgroundFile,logoFile,canvas,signal,status,onControls,getLive,onAutomation}){
   const {width,height}=settings;
   status('Reading selected artwork…');
   const motion=await motionArtwork(backgroundFile,signal);let background,logo;try{[background,logo]=await Promise.all([motion?Promise.resolve(motion.poster):artwork(backgroundFile,track.background,signal),artwork(logoFile,track.logo,signal)]);}catch(e){motion?.dispose();throw e;}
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
     const zeros=new Uint8Array(1024);
     async function capture(ms,bins,titleProgress,sampleRate,outroElapsed=-1,automationSongSeconds=null,showIntro=true){
       const current=getLive?.();let edits;
       const songTime=automationSongSeconds==null?Math.max(0,ms/1000-settings.intro-Math.max(0,outroElapsed)):Math.max(0,automationSongSeconds);
       if(morphActive&&current&&current.revision!==initialRevision)morphActive=false;
       if(morphActive){
         const p=window.GEVideoEQPresets.progress(songTime,morph.duration,morph.repeat);
         edits=window.GEVideoEQPresets.interpolate(morph.start,morph.target,p,prepared.controls);
         if(Math.abs(songTime-lastAutoTime)>=.08||lastAutoTime===-Infinity){lastAutoTime=songTime;onAutomation?.(edits);}
       }else if(current&&current.revision!==revision){edits=current;revision=current.revision;}
       const hueRotation=automation.hueSeconds>0?(songTime/automation.hueSeconds*360)%360:0;
       const fade=Math.min(settings.intro,Math.max(0,Number(settings.introFade)||0));
       const introOpacity=showIntro&&fade>0?Math.max(0,Math.min(1,ms/1000/fade)):1;
       const motionFrame=await motion?.frame(ms/1000);let r;try{r=await frame.request('frame',{frame:{introOpacity,ms,bins:Array.from(bins||zeros),sampleRate,titleProgress,outroElapsed,edits,hueRotation},motionFrame},15000,motionFrame?[motionFrame]:[]);}finally{try{motionFrame?.close()}catch(_){}}
       if(!r.bitmap)throw Error('Video frame unavailable.');
       try{check(signal);paint.drawImage(r.bitmap,0,0,width,height);}finally{r.bitmap.close();}
       return r.state;
     }
     return {dispose(){frame.dispose();motion?.dispose()},capture};
   }catch(e){frame.dispose();motion?.dispose();throw e;}
 }
 const analysis=()=>window.GEVideoAnalysis;
 function connectAudio(ctx,buffer,destination){
   const source=ctx.createBufferSource();source.buffer=buffer;source.connect(destination);return source;
 }
 const timedEnding=settings=>['logo','fade','settle'].includes(settings.outro);
 const outroDuration=settings=>settings.outro==='logo'?settings.ending.zoom+settings.ending.hold+settings.ending.fade:settings.outro==='fade'?settings.ending.fade:settings.outro==='settle'?settings.ending.settle+1:settings.outro==='auto'?0:settings.outro;
 const outroDone=(settings,elapsed,state)=>elapsed>=0&&(timedEnding(settings)?state.finished:settings.outro==='auto'?!state.tail:elapsed+1e-8>=settings.outro);
 async function prepareUniverse(track,settings,canvas,signal,status){
   if(!settings.universe)return null;
   if(!window.GEVideoEndScreen)throw Error('End screen module unavailable. Reload Back Room.');
   status('Loading GE end screen artwork…');
   return window.GEVideoEndScreen.prepare({track,settings,canvas,signal});
 }
 async function previewUniverse({track,settings,canvas,signal,status}){
   if(!settings.universe)throw Error('Enable the end screen first.');
   canvas.width=settings.width;canvas.height=settings.height;canvas.hidden=false;
   const scene=await prepareUniverse(track,settings,canvas,signal,status),start=performance.now();
   while(true){
     check(signal);const t=Math.min(scene.duration,(performance.now()-start)/1000);
     scene.draw(t,{guides:true});status('End screen preview · '+t.toFixed(1)+' / '+scene.duration+'s');
     if(t>=scene.duration)break;
     await wait(1000/settings.fps,signal);
   }
 }
 async function preview({track,settings,backgroundFile,logoFile,canvas,audioFile,audioContext,mode="still",signal,status,onControls}){
   let frame=null,source=null;
   try{
     frame=await prepareFrame({track,settings,backgroundFile,logoFile,canvas,signal,status,onControls});
     const scene=mode==='end'?await prepareUniverse(track,settings,canvas,signal,status):null;
     const rate=analysis().RATE;
     await frame.capture(0,null,mode==='start'?0:-1,rate,-1,null,mode==='start');
     if(mode==='still')return;
     if(!audioFile&&mode!=='end')throw Error('Choose an original audio file.');
     const spectrum=audioFile?await analysis().prepare(audioFile,{signal,progress:p=>status("Analyzing EQ · "+Math.round(p*100)+"%")}):null;
     const buffer=audioFile?await analysis().decode(audioFile):null;check(signal);
     const ending=mode==='end',intro=ending?0:settings.intro,playTime=buffer?Math.min(ending?5:10,buffer.duration):0;
     const songEnd=intro+playTime,start=audioContext.currentTime+.065;
     if(buffer){source=connectAudio(audioContext,buffer,audioContext.destination);source.start(start+intro,ending?buffer.duration-playTime:0,playTime);}
     let lastMs=0,endStarted=null;
     while(true){
       check(signal);const time=Math.max(0,audioContext.currentTime-start),ms=Math.max(lastMs+.001,time*1000);
       const active=time>=intro&&time<songEnd,elapsed=ending?time-songEnd:-1;
       if(endStarted!==null){
         const t=Math.min(scene.duration,time-endStarted);scene.draw(t,{guides:true});status('End screen preview · '+t.toFixed(1)+'s');
         if(t>=scene.duration)break;
         await wait(1000/settings.fps,signal);continue;
       }
       const automationTime=ending?(buffer?Math.max(0,buffer.duration-playTime)+Math.min(playTime,time):0):Math.max(0,time-intro);
       const state=await frame.capture(ms,active?analysis().view(spectrum,automationTime):null,!ending&&time<songEnd?time/settings.title_seconds:-1,rate,elapsed,automationTime,!ending);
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
 // A single composition timeline drives live playback and fixed exports.
 function timeline(settings,spectrum,scene,frame){
   const audioEnd=settings.intro+spectrum.duration,expected=audioEnd+outroDuration(settings)+(scene?.duration||0);
   let endStarted=null,finished=false;
   return {expected,async draw(time){
     if(finished)return true;
     if(endStarted!==null){
       scene.draw(Math.min(scene.duration,time-endStarted));
       return finished=time-endStarted+1e-8>=scene.duration;
     }
     const songTime=time-settings.intro;
     const state=await frame.capture(time*1000,analysis().view(spectrum,songTime),time<audioEnd?time/settings.title_seconds:-1,spectrum.sampleRate,time-audioEnd);
     if(outroDone(settings,time-audioEnd,state)){
       if(scene){endStarted=time;scene.draw(0);frame.dispose();}
       else finished=true;
     }
     if(!finished&&endStarted===null&&time>audioEnd+600)throw Error('Effects take over 10 minutes to finish. Set a manual outro.');
     return finished;
   }};
 }
 async function create(args){
   const {audioFile,track,settings,format,canvas,audioContext:ctx,signal,status,progress,directory,onControls,getLive,onAutomation,session,mux,prepareMux}=args;
   check(signal);if(!audioFile)throw Error('Select the original song file from your computer.');
   const spectrum=await analysis().prepare(audioFile,{signal,progress:p=>status('Analyzing EQ · '+Math.round(p*100)+'%')});
   check(signal);const {width,height,fps}=settings;
   let first=0,last=Infinity,frame=null,source=null,encoder=null;
   const edits=[];let seenRevision;
   // Listening and manual mixing are real-time only. Record the changes,
   // not the potentially dropped canvas frames, for the final export.
   if(session){
     try{
       const underlying=getLive?.();
       if(underlying){edits.push({time:0,value:structuredClone(underlying)});seenRevision=underlying.revision;}
       frame=await prepareFrame({...args,getLive:()=>edits[edits.length-1]?.value});
       const scene=await prepareUniverse(track,settings,canvas,signal,status),plan=timeline(settings,spectrum,scene,frame);
       const buffer=await analysis().decode(audioFile);check(signal);
       source=connectAudio(ctx,buffer,ctx.destination);
       if(ctx.state!=='running')await ctx.resume();
       if(ctx.state!=='running')throw Error('Audio engine is suspended. Click preview again.');
       const start=ctx.currentTime+.065;
       source.start(start+settings.intro);session.ready=true;session.active=!!session.record;session.changed?.();
       let lastTime=-1,done=false;
       while(!done){
         check(signal);if(document.hidden)throw Error('Keep the Back Room visible during live mixing.');
         const time=Math.max(0,ctx.currentTime-start);
         if(session.record&&!session.active){first=Math.floor(time*fps)/fps;session.active=true;session.changed?.();}
         const current=getLive?.();
         if(current&&current.revision!==seenRevision){edits.push({time,value:structuredClone(current)});seenRevision=current.revision;}
         if(session.stop){last=Math.max(first+1/fps,time);break;}
         if(time>lastTime){done=await plan.draw(time);lastTime=time;}
         progress(time,Math.max(plan.expected,time));
         if(!done)await wait(Math.max(1,1000/fps-(ctx.currentTime-start-time)*1000),signal);
       }
       if(!session.active)return {preview:true};
       if(!done&&last===Infinity)last=lastTime;
     }finally{try{source?.stop();source?.disconnect();}catch(_){}frame?.dispose();frame=null;}
     session.rendering=true;session.ready=false;session.active=false;session.changed?.();
   }
   // Fail before rendering thousands of frames if an encoder is unavailable.
   status('Preparing local video encoder…');await prepareMux?.();check(signal);
   encoder=await window.GEVideoFixedEncoder.open({width,height,fps,format});
   let writer=null;
   try{
     status('Preparing fixed-frame export…');
     let cursor=0;
     const replay=edits.length?()=>edits[cursor].value:undefined;
     const exportCanvas=document.createElement("canvas");
     frame=await prepareFrame({...args,canvas:exportCanvas,getLive:replay,onAutomation:undefined});
     const scene=await prepareUniverse(track,settings,exportCanvas,signal,status),plan=timeline(settings,spectrum,scene,frame);
     let count=0;
     for(let i=0;;i++){
       check(signal);
       const time=i/fps;
       while(cursor+1<edits.length&&edits[cursor+1].time<=time)cursor++;
       const done=await plan.draw(time);
       if(time+1e-7>=first){
         await encoder.add(exportCanvas,signal);count++;
         if(count===1||count%15===0){const total=Math.min(last,Math.max(plan.expected,time));progress(time-first,Math.max(1/fps,total-first));status('Rendering fixed frames · '+count+' · '+Math.min(95,Math.round((time-first)/Math.max(1/fps,total-first)*95))+'%');}
       }
       if((done&&count)||time+1/fps>=last&&count)break;
       if(done&&!count)throw Error('Recording began after the composition finished.');
     }
     frame.dispose();frame=null;status('Encoding final frames…');const encoded=await encoder.finish(signal);
     const duration=encoded.frames/fps;
     status('Combining original audio and video…');
     const blob=await mux({encoded,audioFile,format,first,duration,intro:settings.intro,songDuration:spectrum.duration,signal,status});
     check(signal);status('Verifying completed video…');await verifyBlob(blob,width,height,duration);
     const filename=cleanName(track.title)+(session?' - Live':'')+'.'+format;
     if(directory){const saved=await uniqueHandle(directory,filename);writer=await saved.handle.createWritable();await writer.write(blob);check(signal);await writer.close();writer=null;return {filename:saved.name,folder:true,duration,frames:encoded.frames};}
     return {filename,blob,duration,frames:encoded.frames};
   }finally{encoder?.close();frame?.dispose();if(writer)try{await writer.abort();}catch(_){}}
 }
 window.GEVideoRenderer={create,preview,previewUniverse};
})();
