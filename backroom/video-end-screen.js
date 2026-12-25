/* Branded, silent YouTube end scene. The same canvas is used by preview and recording.
   The public orbit geometry is shared; video framing is deliberately separate. */
(function(g){
 'use strict';
 const TAU=Math.PI*2,IMG='/ge-images/images/',clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
 const num=(n,d,lo,hi)=>n==null||!Number.isFinite(Number(n))?d:clamp(Number(n),lo,hi);
 function asset(name){return IMG+encodeURIComponent(name);}
 function image(url,signal){
   return new Promise((resolve,reject)=>{
     if(signal?.aborted)return reject(new DOMException('Cancelled','AbortError'));
     const img=new Image();
     const cleanup=()=>{clearTimeout(timer);img.onload=img.onerror=null;signal?.removeEventListener('abort',abort);};
     const fail=()=>{cleanup();img.src='';reject(Error('End screen artwork unavailable: '+url));};
     const abort=()=>{cleanup();img.src='';reject(new DOMException('Cancelled','AbortError'));};
     const timer=setTimeout(fail,12000);
     img.onload=()=>{cleanup();resolve(img);};img.onerror=fail;signal?.addEventListener('abort',abort,{once:true});img.src=url;
   });
 }
 function cover(ctx,img,x,y,w,h){
   const scale=Math.max(w/img.naturalWidth,h/img.naturalHeight),iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;
   ctx.drawImage(img,x+(w-iw)/2,y+(h-ih)/2,iw,ih);
 }
 function circle(ctx,img,x,y,r,glow,alpha=1){
   ctx.save();ctx.globalAlpha=alpha;
   if(glow){ctx.shadowColor=glow;ctx.shadowBlur=r*.42;ctx.fillStyle=glow;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill();ctx.shadowBlur=0;}
   ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.clip();cover(ctx,img,x-r,y-r,r*2,r*2);ctx.restore();
 }
 function title(ctx,text,x,y,size,maxWidth){
   ctx.save();ctx.fillStyle='#f4faff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.shadowColor='#020711';ctx.shadowBlur=size*.45;
   ctx.font='700 '+size+'px system-ui, sans-serif';
   const measured=ctx.measureText(text).width;
   if(measured>maxWidth)ctx.font='700 '+Math.max(10,size*maxWidth/measured)+'px system-ui, sans-serif';
   ctx.fillText(text,x,y);ctx.restore();
 }
 function random(seed){let a=seed>>>0;return()=>{a=(1664525*a+1013904223)>>>0;return a/4294967296;};}
 function albumInfo(name){return g.GEMusicRouting.albumLink(g.GEMusicRouting.albumSlug(name));}
 function destinations(track){return {website:new URL('/',location.origin).href,radio:new URL('/radio/',location.origin).href,album:albumInfo(track.album)?new URL(albumInfo(track.album).path,location.origin).href:''};}
 async function prepare({track,settings,canvas,signal}){
   const O=g.GEUniverseOrbits;if(!O)throw Error('Shared universe orbit module unavailable. Reload Back Room.');
   const W=canvas.width,H=canvas.height,S=Math.min(W,H),portrait=H>W,ctx=canvas.getContext('2d',{alpha:false});
   const end=settings.universe||{},speed=num(end.speed,2,.25,6),duration=num(end.duration,20,5,20);
   const featured=albumInfo(track.album),published=Array.isArray(end.visible)?end.visible:O.order;
   const visible=new Set([...published,'Aether']);
   const names=O.order.filter(n=>visible.has(n)&&n!==track.album);
   // Keep the selected album even if it is not visible on the public universe.
   const planetNames=names.length?names:O.order.filter(n=>n!==track.album);
   const art=await Promise.all([image(IMG+'stars%20backgrounds/1.jpeg',signal),image(asset('ge-logo-2.jpg'),signal),image(asset('ge-radio-logo.png'),signal),image(asset('ge-logo-4-cutout.png'),signal),image(asset('ge-logo-3-transparent.png'),signal),image(featured?.cover||track.albumCover,signal),...planetNames.map(name=>image(albumInfo(name).cover,signal))]);
   const [bg,sun,moon,ship,comet,album,...covers]=art;
   const seed=Array.from(track.title||track.album).reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,2166136261),rng=random(seed);
   const phase=TAU*rng(),sunR=S*(portrait?.135:.135),moonR=sunR*.58,featuredR=sunR*.52,planetR=sunR*.35;
   const anchor=portrait?{x:W*.58,y:H*.31}:{x:W*.75,y:H*.43};
   const albumAnchor=portrait?{x:W*.35,y:H*.71}:{x:W*.23,y:H*.48};
   const moonRx=sunR+moonR+S*.035,moonRy=moonRx*.76;
   const moonPeriod=num(end.moonPeriod,60,10,600);
   const planets=planetNames.map((name,j)=>{
     const i=O.order.indexOf(name),bp=O.blueprints[i],r=planetR*(.88+(i%4)*.075);
     const cx=W*bp.cx,cy=H*bp.cy,axis=bp.deg*Math.PI/180;
     const fit=O.fitEllipse(cx,cy,W*bp.rx,H*bp.ry,axis,r,W,H,S*.055);
     return {i,r,img:covers[j],cx,cy,axis,...fit,dir:bp.dir,phase:rng()*TAU,period:num(end.basePeriod,O.BASE_SECONDS,30,900)+i*num(end.stepPeriod,O.STEP_SECONDS,3,900),harmonic:.018+((i*17)%7)*.006,wobblePhase:i*.73};
   });
   const fi=Math.max(0,O.order.indexOf(track.album)),bp=O.blueprints[fi],featuredOrbit={cx:W*bp.cx,cy:H*bp.cy,axis:bp.deg*Math.PI/180,rx:W*.20,ry:H*.15,harmonic:.025,wobblePhase:fi*.73};
   const flyers=Array.from({length:4},(_,i)=>({img:i%2?ship:comet,dir:i%2?-1:1,offset:rng(),y:.12+rng()*.75,tilt:(rng()-.5)*.24,period:7+rng()*9,size:S*(.045+rng()*.025)}));
   function draw(seconds){
     const t=clamp(seconds,0,duration),motion=t*speed;
     ctx.save();ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);cover(ctx,bg,0,0,W,H);
     ctx.fillStyle='rgba(0,5,14,.19)';ctx.fillRect(0,0,W,H);
     for(const fly of flyers){
       const u=((motion/fly.period+fly.offset)%1+1)%1,x=fly.dir>0?-fly.size+u*(W+fly.size*2):W+fly.size-u*(W+fly.size*2),y=H*fly.y+Math.sin(u*TAU)*S*.04;
       if(fly.img===comet){
         const trail=fly.size*2.8,g=ctx.createLinearGradient(x,y,x-fly.dir*trail,y);
         g.addColorStop(0,'rgba(105,205,255,.6)');g.addColorStop(1,'rgba(105,205,255,0)');ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-fly.dir*trail,y);ctx.strokeStyle=g;ctx.lineWidth=Math.max(1,S*.002);ctx.stroke();
       }
       ctx.save();ctx.translate(x,y);ctx.rotate(fly.tilt+(fly.dir<0?Math.PI:0));ctx.globalAlpha=.78;ctx.drawImage(fly.img,-fly.size/2,-fly.size/2,fly.size,fly.size);ctx.restore();
     }
     for(const p of planets){
       const a=p.phase+p.dir*motion/p.period*TAU,pos=O.point(p,a);
       const x=clamp(pos.x,p.r+S*.03,W-p.r-S*.03),y=clamp(pos.y,p.r+S*.03,H-p.r-S*.03);
       // Keep foreground link targets free of competing planets.
       const ds=Math.hypot(x-anchor.x,y-anchor.y),da=Math.hypot(x-albumAnchor.x,y-albumAnchor.y);
       const alpha=.92*Math.min(smooth((ds-sunR-moonR*.5)/p.r),smooth((da-featuredR)/p.r));
       const footerFade=smooth((Math.abs(y-H*.925)-S*.026)/p.r);
       if(alpha*footerFade>.015)circle(ctx,p.img,x,y,p.r,'rgba(125,181,255,.5)',alpha*footerFade);
     }
     const ma=phase+motion/moonPeriod*TAU,mx=anchor.x+Math.cos(ma)*moonRx,my=anchor.y+Math.sin(ma)*moonRy;
     const pulse=(1+Math.sin(t*TAU/3.6))/2;
     for(let i=0;i<2;i++){
       const q=(t/4.8+i*.5)%1;ctx.beginPath();ctx.arc(mx,my,moonR*(1+.7*q),0,TAU);ctx.strokeStyle='rgba(135,215,255,'+(.65*(1-q))+')';ctx.lineWidth=S*.003;ctx.stroke();
     }
     circle(ctx,sun,anchor.x,anchor.y,sunR,'rgba(76,164,255,.66)');
     circle(ctx,moon,mx,my,moonR,'rgba(135,215,255,'+(.55+.4*pulse)+')');
     const from=O.point(featuredOrbit,phase+bp.dir*motion/(O.BASE_SECONDS+fi*O.STEP_SECONDS)*TAU),join=smooth(t/Math.min(3,duration*.4));
     const ax=from.x+(albumAnchor.x-from.x)*join,ay=from.y+(albumAnchor.y-from.y)*join;
     circle(ctx,album,ax,ay,planetR+(featuredR-planetR)*join,'rgba(166,209,255,.82)');
     // Fixed text positions support YouTube Studio overlays after the intro motion.
     const fs=S*.035,sub=S*.022;
     const linkY=portrait?H*.49:H*.77;
     title(ctx,'WEBSITE',anchor.x,linkY,fs,W*.30);
     title(ctx,'RADIO',anchor.x,linkY+fs*1.15,sub*1.27,W*.24);
     if(join>.98){title(ctx,track.album,albumAnchor.x,albumAnchor.y+featuredR+fs*.85,fs,W*.42);title(ctx,'LISTEN TO THE ALBUM',albumAnchor.x,albumAnchor.y+featuredR+fs*1.85,sub,W*.44);}
     title(ctx,location.hostname,W*.5,H*.925,sub,W*.78);
     if(t<.65){ctx.globalAlpha=1-smooth(t/.65);ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);}
     ctx.restore();
   }
   return {duration,draw};
 }
 g.GEVideoEndScreen={prepare,destinations};
})(window);
