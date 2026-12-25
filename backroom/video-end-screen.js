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
 // Labels use the actual object coordinates on every frame. Keep them inside
 // the safe frame and avoid the other foreground objects and their labels.
 function linkLabel(ctx,body,lines,W,H,S,obstacles,placed){
   const gap=S*.014,pad=S*.018,maxWidth=S*.43;
   const metrics=lines.map(([value,size])=>{ctx.save();ctx.font='700 '+size+'px system-ui, sans-serif';const w=Math.min(maxWidth,ctx.measureText(value).width);ctx.restore();return {value,size,w};});
   const w=Math.max(...metrics.map(m=>m.w))+pad*2,h=metrics.reduce((a,m)=>a+m.size*1.22,0)+pad;
   const x=body.x,y=body.y,r=body.r;
   const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
   const boxes=[{x:x-w/2,y:y+r+gap},{x:x-w/2,y:y-r-gap-h},{x:x+r+gap,y:y-h/2},{x:x-r-gap-w,y:y-h/2}].map((p,i)=>{
     const rect={x:clamp(p.x,pad,W-pad-w),y:clamp(p.y,pad,H-pad-h),w,h};
     let score=(Math.abs(rect.x-p.x)+Math.abs(rect.y-p.y))*S+i*S*S*.00008;
     for(const b of obstacles)score+=overlap(rect,{x:b.x-b.r-gap,y:b.y-b.r-gap,w:2*(b.r+gap),h:2*(b.r+gap)})*10;
     for(const b of placed)score+=overlap(rect,b)*15;
     return {rect,score};
   });
   const box=boxes.sort((a,b)=>a.score-b.score)[0].rect;placed.push(box);
   let cy=box.y+pad/2;
   for(const m of metrics){cy+=m.size*.61;title(ctx,m.value,box.x+w/2,cy,m.size,maxWidth);cy+=m.size*.61;}
 }
 function urlText(url){return url?new URL(url).host+new URL(url).pathname.replace(/\/$/,''):'';}
 function random(seed){let a=seed>>>0;return()=>{a=(1664525*a+1013904223)>>>0;return a/4294967296;};}
 function albumInfo(name){return g.GEMusicRouting.albumLink(g.GEMusicRouting.albumSlug(name));}
 function destinations(track){return {website:new URL('/',location.origin).href,radio:new URL('/radio/',location.origin).href,album:albumInfo(track.album)?new URL(albumInfo(track.album).path,location.origin).href:''};}
 async function prepare({track,settings,canvas,signal}){
   const O=g.GEUniverseOrbits,Souls=g.GEUniverseSouls;if(!O||!Souls)throw Error('Shared universe artwork modules unavailable. Reload Back Room.');
   const W=canvas.width,H=canvas.height,S=Math.min(W,H),portrait=H>W,ctx=canvas.getContext('2d',{alpha:false});
   const end=settings.universe||{},speed=num(end.speed,2,.25,6),duration=num(end.duration,20,5,20);
   const featured=albumInfo(track.album),published=Array.isArray(end.visible)?end.visible:O.order;
   const visible=new Set(published);
   const names=O.order.filter(n=>visible.has(n)&&n!==track.album);
   // Keep the selected album even if it is not visible on the public universe.
   const planetNames=names;
   const art=await Promise.all([image(IMG+'stars%20backgrounds/1.jpeg',signal),image(asset('ge-logo-2.jpg'),signal),image(asset('ge-radio-logo.png'),signal),image(asset('ge-logo-4-cutout.png'),signal),image(asset('ge-logo 3.png'),signal),image(featured?.cover||track.albumCover,signal),...planetNames.map(name=>image(albumInfo(name).cover,signal))]);
   const [bg,sun,moon,ship,comet,album,...covers]=art;
   const seed=Array.from(track.title||track.album).reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,2166136261),rng=random(seed);
   const phase=TAU*rng(),sunR=S*.118,moonR=sunR*(120/220),featuredR=sunR*.42,planetR=sunR*(38.5/220);
   const anchor={x:W*.49,y:H*(portrait?.27:.29)};
   const albumAnchor={x:W*(portrait?.25:.24),y:H*(portrait?.67:.64)};
   const moonAnchor={x:W*(portrait?.76:.75),y:H*(portrait?.59:.57)};
   const moonRx=Math.min(W*.29,anchor.x-moonR-S*.045,W-anchor.x-moonR-S*.045);
   const moonRy=Math.min(sunR+moonR*3,anchor.y-moonR-S*.025,H-anchor.y-moonR-S*.15);
   const moonPeriod=num(end.moonPeriod,60,10,600);
   const links=destinations(track),hold=end.holdLinks===true,holdAt=Math.max(0,duration-5),settleStart=Math.max(0,holdAt-2.5);
   const arrivalAngle=Math.atan2((moonAnchor.y-anchor.y)/moonRy,(moonAnchor.x-anchor.x)/moonRx),startAngle=phase+settleStart*speed/moonPeriod*TAU;
   const holdAngle=arrivalAngle+TAU*Math.round((startAngle-arrivalAngle)/TAU);
   const planets=planetNames.map((name,j)=>{
     const i=O.order.indexOf(name),bp=O.blueprints[i],r=planetR*(.88+(i%4)*.075);
     const cx=W*bp.cx,cy=H*bp.cy,axis=bp.deg*Math.PI/180;
     const fit=O.fitEllipse(cx,cy,W*bp.rx,H*bp.ry,axis,r,W,H,S*.055);
     return {i,r,img:covers[j],cx,cy,axis,...fit,dir:bp.dir,phase:rng()*TAU,period:num(end.basePeriod,O.BASE_SECONDS,30,900)+i*num(end.stepPeriod,O.STEP_SECONDS,3,900),harmonic:.018+((i*17)%7)*.006,wobblePhase:i*.73};
   });
   const fi=Math.max(0,O.order.indexOf(track.album)),bp=O.blueprints[fi],featuredOrbit={cx:W*bp.cx,cy:H*bp.cy,axis:bp.deg*Math.PI/180,rx:W*.20,ry:H*.15,harmonic:.025,wobblePhase:fi*.73};
   // Work in the same CSS-pixel reference space as the website, then scale to the output.
   const scale=S/936,vw=W/scale,vh=H/scale;
   const rand=(a,b)=>a+(b-a)*rng();
   const wrap=(v,m)=>((v%m)+m)%m;
   const depthWeights=[40,22,13,8,6,4,3,2,1.3,.7];
   function depth(){let n=rng()*depthWeights.reduce((a,b)=>a+b,0);for(let i=0;i<10;i++){n-=depthWeights[i];if(n<=0)return i+1;}return 1;}
   const flyers=Array.from({length:4},(_,i)=>{const level=i===3?Math.min(depth(),5):Math.min(depth(),3),angle=rand(0,TAU),base=18+level*7.2,v=base*rand(.72,1.28),life=rand(2600,4600);return{x:rng()*vw,y:rng()*vh,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,r:.70+level*.85,depthScale:1,depth:level<=3?'far':level<=5?'back':level<=8?'plane':'front',trailLife:life};});
   const bodies=Array.from({length:1},()=>{const angle=rand(0,TAU),v=rand(42,95);return{x:rng()*vw,y:rng()*vh,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v};});
   const stars=Array.from({length:Math.min(220,Math.round(vw*vh/8750))},()=>({x:rng()*vw,y:rng()*vh,vx:rand(-1.8,1.8),vy:rand(-1.8,1.8)}));
   function ambient(time){
     ctx.save();ctx.scale(scale,scale);
     const pts=stars.map(p=>({x:wrap(p.x+p.vx*time,vw),y:wrap(p.y+p.vy*time,vh)}));
     ctx.globalAlpha=.22;ctx.strokeStyle='#9ec8ff';ctx.lineWidth=1;
     for(let i=0;i<pts.length;i++){const a=pts[i];let links=0;for(let j=i+1;j<pts.length&&links<10;j++){const b=pts[j];if((a.x-b.x)**2+(a.y-b.y)**2<36**2){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();links++;}}}
     ctx.globalAlpha=.7;ctx.fillStyle='#cfe9ff';for(const p of pts){ctx.beginPath();ctx.arc(p.x,p.y,.7,0,TAU);ctx.fill();}
     ctx.globalAlpha=1;
     for(const fly of flyers){
       const pad=140,x=wrap(fly.x+fly.vx*time+pad,vw+2*pad)-pad,y=wrap(fly.y+fly.vy*time+pad,vh+2*pad)-pad,now=time*1000,trail=[];
       for(let age=Math.floor(fly.trailLife/75)*75;age>=0;age-=75){const tx=x-fly.vx*age/1000,ty=y-fly.vy*age/1000;if(tx>=-pad&&tx<=vw+pad&&ty>=-pad&&ty<=vh+pad)trail.push([tx,ty,now-age]);}
       Souls.draw.call({...fly,x,y,trail},ctx,comet,now);
     }
     for(const b of bodies){const x=wrap(b.x+b.vx*time+60,vw+120)-60,y=wrap(b.y+b.vy*time+60,vh+120)-60;const w=ship.naturalWidth*.12,h=ship.naturalHeight*.12;ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(b.vy,b.vx)+Math.PI);ctx.drawImage(ship,-w*.3,-h*.5,w,h);ctx.restore();}
     ctx.restore();
   }
   function draw(seconds){
     const t=clamp(seconds,0,duration),motion=t*speed;
     const orbitAngle=phase+motion/moonPeriod*TAU,settle=hold?(holdAt===0?1:clamp((t-settleStart)/Math.max(.001,holdAt-settleStart),0,1)):0;
     // First turn toward the landing angle, then expand along that ray to the final triangle.
     const turn=smooth(settle*2),land=smooth(settle*2-1),ma=orbitAngle+(holdAngle-orbitAngle)*turn;
     const ox=anchor.x+Math.cos(ma)*moonRx,oy=anchor.y+Math.sin(ma)*moonRy;
     const mx=ox+(moonAnchor.x-ox)*land,my=oy+(moonAnchor.y-oy)*land;
     ctx.save();ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);cover(ctx,bg,0,0,W,H);
     ambient(t);
     for(const p of planets){
       const a=p.phase+p.dir*motion/p.period*TAU,pos=O.point(p,a);
       const x=clamp(pos.x,p.r+S*.03,W-p.r-S*.03),y=clamp(pos.y,p.r+S*.03,H-p.r-S*.03);
       // Keep foreground link targets free of competing planets.
       const ds=Math.hypot(x-anchor.x,y-anchor.y),da=Math.hypot(x-albumAnchor.x,y-albumAnchor.y),dm=Math.hypot(x-mx,y-my);
       const alpha=Math.min(smooth((ds-sunR)/p.r),smooth((da-featuredR-S*.025)/p.r),smooth((dm-moonR-S*.025)/p.r));
       if(alpha>.015)circle(ctx,p.img,x,y,p.r,'rgba(205,227,255,.25)',alpha);
     }
     const pulse=(1+Math.sin(t*TAU/3.6))/2;
     for(let i=0;i<2;i++){
       const q=(t/4.8+i*.5)%1;ctx.save();ctx.beginPath();ctx.arc(mx,my,moonR*(.96+1.39*q),0,TAU);ctx.strokeStyle='rgba(185,235,255,'+(.85*Math.sin(Math.PI*q)*(1-q))+')';ctx.shadowColor='#6bcfff';ctx.shadowBlur=moonR*.45;ctx.lineWidth=S*.002;ctx.stroke();ctx.restore();
     }
     circle(ctx,sun,anchor.x,anchor.y,sunR,'rgba(76,164,255,.27)');
     const halo=ctx.createRadialGradient(mx,my,moonR*.8,mx,my,moonR*1.85);halo.addColorStop(0,'rgba(225,248,255,.7)');halo.addColorStop(.45,'rgba(80,195,255,'+(.18+.20*pulse)+')');halo.addColorStop(1,'rgba(80,180,255,0)');ctx.fillStyle=halo;ctx.beginPath();ctx.arc(mx,my,moonR*1.85,0,TAU);ctx.fill();
     circle(ctx,moon,mx,my,moonR,'rgba(135,215,255,'+(.35+.4*pulse)+')');
     const from=O.point(featuredOrbit,phase+bp.dir*motion/(O.BASE_SECONDS+fi*O.STEP_SECONDS)*TAU),joinTime=Math.min(3,duration*.4,hold?holdAt:Infinity),join=joinTime===0?1:smooth(t/joinTime);
     const ax=from.x+(albumAnchor.x-from.x)*join,ay=from.y+(albumAnchor.y-from.y)*join;
     circle(ctx,album,ax,ay,planetR+(featuredR-planetR)*join,'rgba(166,209,255,.82)');
     // The labels and readable destination URLs follow their own bodies.
     // When the optional hold is selected, their final positions stay fixed
     // while background Souls, Bodies, planets and radio pulses keep moving.
     const fs=S*.031,sub=S*.021,caption=S*.019;
     const sunBody={x:anchor.x,y:anchor.y,r:sunR},moonBody={x:mx,y:my,r:moonR},albumBody={x:ax,y:ay,r:planetR+(featuredR-planetR)*join};
     const bodies=[sunBody,moonBody,albumBody],placed=[];
     linkLabel(ctx,sunBody,[['WEBSITE',fs],[urlText(links.website),sub]],W,H,S,bodies,placed);
     linkLabel(ctx,moonBody,[['RADIO',fs],[urlText(links.radio),sub]],W,H,S,bodies,placed);
     const albumLines=[[track.album,fs],['LISTEN TO THE ALBUM',caption]];
     if(links.album)albumLines.push([urlText(links.album),sub]);
     linkLabel(ctx,albumBody,albumLines,W,H,S,bodies,placed);
     if(t<.65){ctx.globalAlpha=1-smooth(t/.65);ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);}
     ctx.restore();
   }
   return {duration,draw};
 }
 g.GEVideoEndScreen={prepare,destinations};
})(window);
