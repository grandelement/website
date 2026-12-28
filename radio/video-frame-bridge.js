/* The actual Radio renderer stays in radio/index.html. This adapter only
   composites its already-painted DOM layers into recordable video frames. */
(()=>{
 'use strict';
 if(window.__GE_VIDEO_RENDER_SANDBOX__!==true||self===parent||self.origin!=='null')return;
 const id=x=>document.getElementById(x),out=document.createElement('canvas'),ctx=out.getContext('2d',{alpha:false});
 const origin=location.origin;
 let ready=false,locked=false,roundCenter=true;
 function opacity(node){const n=Number(getComputedStyle(node).opacity);return Number.isFinite(n)?n:1;}
 function drawImage(img,round=false,source=img){
   if(!img||!(source.naturalWidth||source.width)||img.hidden)return;
   const r=img.getBoundingClientRect(),s=getComputedStyle(img);if(!r.width||!r.height||s.display==='none')return;
   const fit=!round&&s.objectFit==='contain'?'contain':'cover',iw=source.naturalWidth||source.width,ih=source.naturalHeight||source.height;
   const scale=(fit==='contain'?Math.min:Math.max)(r.width/iw,r.height/ih),w=iw*scale,h=ih*scale;
   const position=s.objectPosition.split(' ').map(x=>x.endsWith('%')?parseFloat(x)/100:.5);
   ctx.save();ctx.globalAlpha=opacity(img);
   if(round){ctx.beginPath();ctx.arc(r.x+r.width/2,r.y+r.height/2,Math.min(r.width,r.height)/2,0,Math.PI*2);
     ctx.shadowColor='rgba(63,190,255,.38)';ctx.shadowBlur=18;ctx.fillStyle='#071322';ctx.fill();ctx.shadowBlur=0;ctx.clip();}
   else {ctx.beginPath();ctx.rect(r.x,r.y,r.width,r.height);ctx.clip();}
   if(s.filter!=='none')ctx.filter=s.filter;
   ctx.drawImage(source,r.x+(r.width-w)*(position[0]??.5),r.y+(r.height-h)*(position[1]??.5),w,h);ctx.restore();
 }
 function compose(hueRotation=0,motionFrame=null){
   const hue=Number.isFinite(hueRotation)?((hueRotation%360)+360)%360:0;
   if(hue!==0&&typeof ctx.filter!=='string')throw Error('EQ color drift is unavailable in this browser. Disable color rotation.');
   ctx.fillStyle='#000';ctx.fillRect(0,0,out.width,out.height);
   if(document.body.classList.contains('ge-bg-fit'))drawImage(id('bgFitBackdrop'),false,motionFrame||id('bgFitBackdrop'));
   drawImage(id('bgImage'),false,motionFrame||id('bgImage'));
   // Render the very same canvases that are painted on the website, at their
   // actual layout bounds and published transparency. No separate EQ algorithm.
   for(const canvas of id('sunEQAura').querySelectorAll('canvas.sun-spectrum-field')){
     const layer=canvas.closest('.ge-sun-effect-layer'),r=canvas.getBoundingClientRect();
     if(!r.width||!r.height)continue;
     ctx.save();ctx.globalAlpha=opacity(canvas)*opacity(layer)*opacity(id('sunEQAura'));
     const blend=getComputedStyle(canvas).mixBlendMode;
     ctx.globalCompositeOperation=blend==='screen'?'screen':'source-over';
     if(hue)ctx.filter='hue-rotate('+hue+'deg)';
     ctx.drawImage(canvas,r.x,r.y,r.width,r.height);ctx.restore();
   }
   const img=id('geFloatingSunImg');drawImage(img,roundCenter);
   const title=id('geVideoTitle');
   if(title&&!title.hidden){
     const s=getComputedStyle(title),matrix=new DOMMatrix(s.transform),zoom=Math.abs(matrix.a);
     ctx.save();ctx.translate(out.width/2,out.height/2);ctx.scale(zoom,zoom);ctx.globalAlpha=opacity(title);
     ctx.globalCompositeOperation='screen';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=s.font;
     if('letterSpacing' in ctx)ctx.letterSpacing=s.letterSpacing;
     ctx.fillStyle=s.color;ctx.shadowColor='rgba(108,188,255,.70)';ctx.shadowBlur=parseFloat(s.fontSize)*.2;
     if(s.filter!=='none')ctx.filter=s.filter;ctx.fillText(title.textContent,0,0);ctx.restore();
   }
   const fade=id('geVideoFade');
   if(fade){ctx.save();ctx.globalAlpha=opacity(fade);ctx.fillStyle='#000';ctx.fillRect(0,0,out.width,out.height);ctx.restore();}
   return createImageBitmap(out);
 }
 function reply(data,transfer=[]){parent.postMessage(data,origin,transfer);}
 window.addEventListener('message',async event=>{
   if(event.source!==parent||event.origin!==origin||event.data?.channel!=='ge-video-frame')return;
   const {id:seq,action,options,frame,motionFrame}=event.data;
   if(locked){motionFrame?.close?.();reply({channel:'ge-video-frame',id:seq,error:'Renderer is busy'});return;}
   locked=true;
   try{
     if(action==='prepare'){
       if(ready)throw Error('Renderer already prepared.');
       // Only private data images are allowed; no URLs, media, or credentials.
       if(![options.background,options.logo].every(x=>typeof x==='string'&&x.startsWith('data:image/')))throw Error('Invalid render artwork');
       out.width=innerWidth;out.height=innerHeight;
       roundCenter=options.roundLogo!==false;const controls=await window.GEVideoFrame.prepare(options);ready=true;
       reply({channel:'ge-video-frame',id:seq,ready:true,width:out.width,height:out.height,controls});
     }else if(action==='frame'&&ready){
       const state=window.GEVideoFrame.frame(frame),bitmap=await compose(frame.hueRotation,motionFrame);
       reply({channel:'ge-video-frame',id:seq,state,bitmap},[bitmap]);
     }else throw Error('Video renderer is not ready.');
   }catch(e){reply({channel:'ge-video-frame',id:seq,error:e.message||String(e)});}
   finally{motionFrame?.close?.();locked=false}
 });
 // GEVideoFrame and the same FFT mapper may finish initializing at different times.
 const start=performance.now();
 const timer=setInterval(()=>{
   if(window.GEVideoFrame&&window.GELiveAudioEQ){clearInterval(timer);reply({channel:'ge-video-frame',ready:true});}
   else if(performance.now()-start>20000){clearInterval(timer);reply({channel:'ge-video-frame',error:'Radio EQ did not initialize'});}
 },50);
})();
