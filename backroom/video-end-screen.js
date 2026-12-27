/* Branded, silent YouTube end scene. The same canvas is used by preview and recording.
   The public orbit geometry is shared; video framing is deliberately separate. */
(function(g){
 'use strict';
 const TAU=Math.PI*2,IMG='/ge-images/images/',clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
 const num=(n,d,lo,hi)=>n==null||!Number.isFinite(Number(n))?d:clamp(Number(n),lo,hi);
 // Read the original Radio stylesheet instead of maintaining a second windshield.
 function shipGeometry(css){
   const mask=css.match(/--ge-ship-window-mask:\s*polygon\(([^)]+)\)/);
   const ratio=css.match(/--ship-ratio:\s*([\d.]+)/);
   if(!mask||!ratio)throw Error('Original Radio windshield geometry unavailable.');
   const points=mask[1].split(',').map(p=>p.trim().match(/^([\d.]+)%\s+([\d.]+)%$/)?.slice(1).map(n=>Number(n)/100));
   if(points.length<3||points.some(p=>!p||p.some(n=>n<0||n>1))||!(Number(ratio[1])>0))throw Error('Original Radio windshield geometry is invalid.');
   return {points,ratio:Number(ratio[1])};
 }
 const rect=(x,y,w,h)=>({x,y,w,h});
 function contains(points,x,y){
   let inside=false;
   for(let i=0,j=points.length-1;i<points.length;j=i++){
     const [a,b]=points[i],[c,d]=points[j];
     if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
   }
   return inside;
 }
 function fitsMask(box,points,W,H){
   // Test the entire perimeter, not merely the bounding box or its center.
   for(let i=0;i<=100;i++){const u=i/100;
     for(const [x,y] of [[box.x+box.w*u,box.y],[box.x+box.w*u,box.y+box.h],[box.x,box.y+box.h*u],[box.x+box.w,box.y+box.h*u]])if(!contains(points,x/W,y/H))return false;
   }
   return true;
 }
 function layout(width,height,end={},geometry=null){
   const count=[0,2,4,6,8].includes(Number(end.tiles))?Number(end.tiles):0,ship=end.view==='ship';
   let stage=rect(0,0,width,height);
   if(ship){
     if(!geometry)throw Error('Ship layout requires original Radio windshield geometry.');
     const w=Math.min(width,height*geometry.ratio),h=w/geometry.ratio;
     stage=rect((width-w)/2,(height-h)/2,w,h);
   }
   const W=stage.w,H=stage.h,tiles=[];
   let scene=rect(0,0,W,H),strip=null;
   const add=(x,y,w,h)=>tiles.push(rect(x,y,w,h));
   if(ship){
     if(count){
       const rows=count/2,tw=W*({1:.25,2:.20,3:.126,4:.093}[rows]),th=tw*9/16;
       const left=W*(rows===1?.18:.21),right=W-left-tw;
       const y0=H*(rows===1?.13:.105),dy=rows===2?H*.21:th+H*.012;
       for(const x of [left,right])for(let i=0;i<rows;i++)add(x,y0+i*dy,tw,th);
       const gap=W*.008;
       scene=rect(left+tw+gap,H*.107,right-left-tw-gap*2,H*.405);
     }else scene=rect(W*.21,H*.105,W*.58,H*.412);
     if(![...tiles,scene].every(b=>fitsMask(b,geometry.points,W,H)))throw Error('Original windshield changed. End screen does not fit; no video was rendered.');
   }else if(count){
     const rows=count/2,portrait=H>W;
     if(portrait){
       const gap=H*.012,band=H*.43,tw=Math.min(W*.44,(band-gap*(rows-1))/rows*16/9),th=tw*9/16;
       const y0=H*.56+(band-(rows*th+(rows-1)*gap))/2;
       for(const x of [W*.04,W*.96-tw])for(let i=0;i<rows;i++)add(x,y0+i*(th+gap),tw,th);
       scene=rect(W*.035,H*.025,W*.93,H*.365);strip=rect(W*.025,H*.395,W*.95,H*.15);
     }else{
       const gap=H*.025,band=H*.62,tw=Math.min(W*.26,(band-gap*(rows-1))/rows*16/9),th=tw*9/16;
       const x0=W*.035,y0=H*.035+(band-(rows*th+(rows-1)*gap))/2;
       for(const x of [x0,W-x0-tw])for(let i=0;i<rows;i++)add(x,y0+i*(th+gap),tw,th);
       const margin=W*.018;
       scene=rect(x0+tw+margin,H*.025,W-2*(x0+tw+margin),H*.64);
       strip=rect(W*.02,H*.68,W*.96,H*.30);
     }
   }
   return {ship,count,stage,scene,strip,tiles,points:geometry?.points};
 }
 // The full moon orbit must clear the sun, including in a narrow cockpit
 // scene between video windows. Scale the artwork, never jump the orbit phase.
 function foregroundGeometry(L){
   const W=L.scene.w,H=L.scene.h,S=Math.min(W,H),ratio=120/220,gap=S*.018;
   const anchor={x:W*.49,y:H*(H>W?.27:.29)};
   const room=Math.min(anchor.x-S*.045,W-anchor.x-S*.045,anchor.y-S*.025,H-anchor.y-S*.15);
   const sunR=Math.min(S*(L.ship&&L.count?.24:.118),(room-gap)/(1+2*ratio),(W*.29-gap)/(1+ratio));
   const moonR=sunR*ratio;
   const moonRx=Math.min(W*.29,anchor.x-moonR-S*.045,W-anchor.x-moonR-S*.045);
   const moonRy=Math.min(sunR+moonR*3,anchor.y-moonR-S*.025,H-anchor.y-moonR-S*.15);
   return {sunR,moonR,anchor,moonRx,moonRy};
 }
 function maskPath(ctx,geometry,W,H){
   ctx.beginPath();geometry.points.forEach(([x,y],i)=>i?ctx.lineTo(x*W,y*H):ctx.moveTo(x*W,y*H));ctx.closePath();ctx.clip();
 }
 async function loadShipGeometry(signal){
   const res=await fetch('/radio/radio-base.css',{cache:'no-cache',signal});
   if(!res.ok)throw Error('Original Radio windshield stylesheet unavailable.');
   return shipGeometry(await res.text());
 }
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
 function linkLabel(ctx,body,lines,qr,W,H,S,obstacles){
   const gap=S*.018,pad=S*.012,maxWidth=Math.min(W*.43,S*.40);
   const metrics=lines.map(([value,size])=>{ctx.save();ctx.font='700 '+size+'px system-ui, sans-serif';const measured=ctx.measureText(value).width;const fitted=Math.min(size,size*maxWidth/Math.max(1,measured));ctx.restore();return {value,size:fitted,w:Math.min(maxWidth,measured)};});
   // Integral pixels and four white modules on every side, including at 720p.
   const unit=qr?Math.max(1,Math.floor(S*.19/(qr.length+8))):0;
   const qrSize=qr?(qr.length+8)*unit:0;
   const w=Math.max(qrSize,...metrics.map(m=>m.w))+pad*2,h=qrSize+metrics.reduce((a,m)=>a+m.size*1.22,0)+pad*3;
   const {x,y,r}=body;
   const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
   const candidates=[];
   for(const dx of [-1,0,1])for(const dy of [-1,0,1]){
     if(!dx&&!dy)continue;
     candidates.push({x:x-w/2+dx*(r+gap+w/2),y:y-h/2+dy*(r+gap+h/2)});
   }
   // Include safe-frame alternatives if objects end up close together.
   for(const px of [pad,(W-w)/2,W-pad-w])for(const py of [pad,(H-h)/2,H-pad-h])candidates.push({x:px,y:py});
   const boxes=candidates.map((p,i)=>{
     const rect={x:clamp(p.x,pad,W-pad-w),y:clamp(p.y,pad,H-pad-h),w,h};
     let score=Math.hypot(rect.x+w/2-x,rect.y+h/2-y)*S+i*S*S*.00001;
     for(const b of obstacles)score+=overlap(rect,{x:b.x-b.r-gap,y:b.y-b.r-gap,w:2*(b.r+gap),h:2*(b.r+gap)})*120;

     return {rect,score};
   });
   return {body,metrics,qr,qrSize,unit,pad,maxWidth,boxes:boxes.sort((a,b)=>a.score-b.score),w,h};
 }
 function drawQR(ctx,qr,x,y,unit){
   if(!qr||unit<1)return;
   const size=(qr.length+8)*unit;
   ctx.save();ctx.fillStyle='#fff';ctx.fillRect(x,y,size,size);ctx.fillStyle='#000';
   for(let row=0;row<qr.length;row++)for(let col=0;col<qr.length;col++)if(qr[row][col])ctx.fillRect(x+(col+4)*unit,y+(row+4)*unit,unit,unit);
   ctx.restore();
 }
 function drawLabels(ctx,groups,S){
   const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
   let best=Infinity,layout;
   for(const a of groups[0].boxes)for(const b of groups[1].boxes)for(const c of groups[2].boxes){const score=a.score+b.score+c.score+200*(overlap(a.rect,b.rect)+overlap(a.rect,c.rect)+overlap(b.rect,c.rect));if(score<best){best=score;layout=[a.rect,b.rect,c.rect];}}
   // Draw all connectors under the panels, never through QR modules.
   groups.forEach(({body,w,h},i)=>{const box=layout[i],{x,y,r}=body;
   // Thin connector makes the destination unambiguous even when the orbit is near another body.
   const ex=clamp(x,box.x,box.x+w),ey=clamp(y,box.y,box.y+h),a=Math.atan2(ey-y,ex-x);
   ctx.save();ctx.strokeStyle='rgba(160,220,255,.65)';ctx.lineWidth=Math.max(1,S*.0015);ctx.beginPath();ctx.moveTo(x+Math.cos(a)*r,y+Math.sin(a)*r);ctx.lineTo(ex,ey);ctx.stroke();ctx.restore();});
   groups.forEach(({body,metrics,qr,qrSize,unit,pad,maxWidth,w,h},i)=>{const box=layout[i];
   ctx.save();ctx.fillStyle='rgba(0,7,18,.80)';ctx.fillRect(box.x,box.y,w,h);ctx.restore();
   let cy=box.y+pad;
   for(const m of metrics){cy+=m.size*.61;title(ctx,m.value,box.x+w/2,cy,m.size,maxWidth);cy+=m.size*.61;}
   if(qr){
     const qx=Math.round(box.x+(w-qrSize)/2),qy=Math.round(cy+pad/2);
     drawQR(ctx,qr,qx,qy,unit);
   }
   });
 }
 // Dedicated destination panels never cross a video window or cover a planet.
 function drawDestinationStrip(ctx,box,groups,S){
   const gap=S*.018,w=(box.w-gap*2)/3,pad=Math.min(S*.012,box.h*.04);
   ctx.save();
   groups.forEach((item,i)=>{
     const x=box.x+(w+gap)*i,y=box.y;
     ctx.fillStyle='rgba(0,7,18,.86)';ctx.fillRect(x,y,w,box.h);
     const fs=Math.min(S*.033,box.h*.12),sub=Math.min(S*.026,box.h*.105);
     title(ctx,item.name,x+w/2,y+pad+fs*.5,fs,w-pad*2);
     title(ctx,item.url,x+w/2,y+pad+fs+sub*.6,sub,w-pad*2);
     if(item.qr){
       const available=Math.min(w-pad*2,box.h-pad*3-fs-sub*1.25,S*.23);
       const unit=Math.floor(available/(item.qr.length+8)),size=(item.qr.length+8)*unit;
       drawQR(ctx,item.qr,Math.round(x+(w-size)/2),Math.round(y+pad*2+fs+sub*1.25),unit);
     }
   });
   ctx.restore();
 }
 function drawTiles(ctx,tiles,guides,S){
   ctx.save();ctx.lineWidth=Math.max(1,S*.0014);ctx.textAlign='center';ctx.textBaseline='middle';
   for(const [i,b] of tiles.entries()){
     ctx.fillStyle='rgba(4,12,24,.89)';ctx.fillRect(b.x,b.y,b.w,b.h);
     ctx.strokeStyle='rgba(124,202,233,.66)';ctx.strokeRect(b.x+ctx.lineWidth/2,b.y+ctx.lineWidth/2,b.w-ctx.lineWidth,b.h-ctx.lineWidth);
     if(guides){ctx.font='700 '+Math.max(10,Math.min(S*.025,b.h*.20))+'px system-ui, sans-serif';ctx.fillStyle='#e5faff';ctx.fillText('VIDEO '+(i+1),b.x+b.w/2,b.y+b.h/2);}
   }ctx.restore();
 }
 function urlText(url){return url?new URL(url).host+new URL(url).pathname.replace(/\/$/,''):'';}
 function random(seed){let a=seed>>>0;return()=>{a=(1664525*a+1013904223)>>>0;return a/4294967296;};}
 function albumInfo(name){return g.GEMusicRouting.albumLink(g.GEMusicRouting.albumSlug(name));}
 function destinations(track){return {website:new URL('/',location.origin).href,radio:new URL('/radio/',location.origin).href,album:albumInfo(track.album)?new URL(albumInfo(track.album).path,location.origin).href:''};}
 async function prepare({track,settings,canvas,signal}){
   const O=g.GEUniverseOrbits,Souls=g.GEUniverseSouls;if(!O||!Souls)throw Error('Shared universe artwork modules unavailable. Reload Back Room.');
   const fullW=canvas.width,fullH=canvas.height,ctx=canvas.getContext('2d',{alpha:false});
   const end=settings.universe||{},speed=num(end.speed,2,.25,6),duration=num(end.duration,20,5,20);
   const geometry=end.view==='ship'?await loadShipGeometry(signal):null,L=layout(fullW,fullH,end,geometry);
   const {stage,scene}=L,W=scene.w,H=scene.h,S=Math.min(W,H),portrait=H>W,stageS=Math.min(stage.w,stage.h);
   const cockpit=L.ship?await image('/radio/cockpit-landscape.png',signal):null;
   const qrEnabled=end.qr!==false&&!L.ship;
   const moving=end.motion!==false;
   const featured=albumInfo(track.album),published=Array.isArray(end.visible)?end.visible:O.order;
   const visible=new Set(published);
   const names=O.order.filter(n=>visible.has(n)&&n!==track.album);
   // Keep the selected album even if it is not visible on the public universe.
   const planetNames=names;
   const art=await Promise.all([image(IMG+'stars%20backgrounds/1.jpeg',signal),image(asset('ge-logo-2.jpg'),signal),image(asset('ge-radio-logo.png'),signal),image(asset('ge-logo-4-cutout.png'),signal),image(asset('ge-logo 3.png'),signal),image(featured?.cover||track.albumCover,signal),...planetNames.map(name=>image(albumInfo(name).cover,signal))]);
   const [bg,sun,moon,ship,comet,album,...covers]=art;
   const seed=Array.from(track.title||track.album).reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,2166136261),rng=random(seed);
   const phase=TAU*rng(),{sunR,moonR,anchor,moonRx,moonRy}=foregroundGeometry(L),featuredR=sunR*.42,planetR=sunR*(38.5/220);
   const albumAnchor={x:W*(portrait?.25:.24),y:H*(portrait?.67:.64)};
   const moonPeriod=num(end.moonPeriod,60,10,600);
   const links=destinations(track),hold=end.holdLinks===true,holdAt=Math.max(0,duration-10);
   // Start on the same continuous orbit so the natural stopping point is
   // in the lower-right of the loose triangle, rather than relocating the
   // Moon at the moment that the YouTube link hold begins.
   const moonPhase=.32+.35*phase/TAU-(moving?(hold?holdAt:duration)*speed/moonPeriod*TAU:0);
   if(qrEnabled&&!g.GEVideoQR)throw Error("QR encoder unavailable. Reload Back Room.");
   const qr=Object.fromEntries(Object.entries(links).map(([key,url])=>[key,url&&qrEnabled?g.GEVideoQR.matrix(url):null]));
   const planets=planetNames.map((name,j)=>{
     const i=O.order.indexOf(name),bp=O.blueprints[i],r=planetR*(.88+(i%4)*.075);
     const cx=W*bp.cx,cy=H*bp.cy,axis=bp.deg*Math.PI/180;
     const fit=O.fitEllipse(cx,cy,W*bp.rx,H*bp.ry,axis,r,W,H,S*.055);
     return {i,r,img:covers[j],cx,cy,axis,...fit,dir:bp.dir,phase:rng()*TAU,period:num(end.basePeriod,O.BASE_SECONDS,30,900)+i*num(end.stepPeriod,O.STEP_SECONDS,3,900),harmonic:.018+((i*17)%7)*.006,wobblePhase:i*.73};
   });
   const fi=Math.max(0,O.order.indexOf(track.album)),bp=O.blueprints[fi],featuredOrbit={cx:W*bp.cx,cy:H*bp.cy,axis:bp.deg*Math.PI/180,rx:W*.20,ry:H*.15,harmonic:.025,wobblePhase:fi*.73};
   // Work in the same CSS-pixel reference space as the website, then scale to the output.
   const scale=stageS/936,vw=stage.w/scale,vh=stage.h/scale;
   const rand=(a,b)=>a+(b-a)*rng();
   const wrap=(v,m)=>((v%m)+m)%m;
   // Two independent distant Souls and one closer Soul that enters the moving Body.
   const flyers=[2,5].map(level=>{const angle=rand(0,TAU),v=(18+level*7.2)*rand(.72,1.28);return{x:rng()*vw,y:rng()*vh,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,r:.70+level*.85,depthScale:1,depth:level===2?'far':'back',trailLife:rand(2600,4600)};});
   const encounter=duration*.5,framed=L.ship||L.count;
   // In the cockpit and layouts with video windows, keep the encounter in
   // the actual visible scene. The old bottom-of-frame path was underneath
   // the dashboard or QR cards, so a viewer could miss it entirely.
   const lane=framed?{x:scene.x/scale,y:scene.y/scale,w:scene.w/scale,h:scene.h/scale}:{x:0,y:0,w:vw,h:vh};
   const bodyAt=t=>({x:lane.x+lane.w*(framed?.30+.40*t/duration:.38+.019*t),y:lane.y+lane.h*((framed?.89:.88)+(framed?.018:.035)*Math.sin(t*.65))});
   const entryStart=Math.max(0,encounter-4.5);
   const soulAt=t=>{const b=bodyAt(t),u=clamp((encounter-t)/Math.max(.001,encounter-entryStart),0,1);return{x:b.x-lane.w*.21*u,y:b.y-lane.h*.10*u};};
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
     ctx.restore();
   }
   function bodyEncounter(time){
     ctx.save();ctx.scale(scale,scale);
     const b=bodyAt(time),factor=framed?Math.min(.12,lane.w*.16/ship.naturalWidth,lane.h*.13/ship.naturalHeight):.12;
     const w=ship.naturalWidth*factor,h=ship.naturalHeight*factor;
     if(time<encounter){
       const p=soulAt(time),now=time*1000,trail=[];
       for(let age=1800;age>=0;age-=75){const q=soulAt(Math.max(0,time-age/1000));trail.push([q.x,q.y,now-age]);}
       Souls.draw.call({x:p.x,y:p.y,r:6.7,depthScale:1,depth:'plane',trailLife:1800,trail},ctx,comet,now);
     }
     const flash=time>=encounter?Math.exp(-(time-encounter)*3):0;
     ctx.save();ctx.translate(b.x,b.y);ctx.rotate(Math.PI);if(flash>.01){ctx.shadowColor='#5acfff';ctx.shadowBlur=40*flash;}ctx.drawImage(ship,-w*.5,-h*.5,w,h);ctx.restore();
     ctx.restore();
   }
   function draw(seconds,{guides=false}={}){
     const t=clamp(seconds,0,duration),motion=moving?t*speed:0;
     // Freeze at the natural orbital position when the link hold begins.
     const ma=moonPhase+(moving?(hold?Math.min(t,holdAt):t):0)*speed/moonPeriod*TAU;
     const mx=anchor.x+Math.cos(ma)*moonRx,my=anchor.y+Math.sin(ma)*moonRy;
     ctx.save();ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,fullW,fullH);ctx.translate(stage.x,stage.y);
     ctx.save();if(L.ship)maskPath(ctx,geometry,stage.w,stage.h);
     if(L.ship){
       // Controlled drift, not an animated GIF. Every export frame has a deterministic timestamp.
       const dx=stage.w*.012*Math.sin(t*speed*.25),dy=stage.h*.012*Math.cos(t*speed*.21);
       cover(ctx,bg,-stage.w*.04+dx,-stage.h*.04+dy,stage.w*1.08,stage.h*1.08);
     }else cover(ctx,bg,0,0,stage.w,stage.h);
     ambient(t);
     if(!framed)bodyEncounter(t);
     ctx.save();ctx.translate(scene.x,scene.y);ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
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
     const from=O.point(featuredOrbit,phase+bp.dir*motion/(O.BASE_SECONDS+fi*O.STEP_SECONDS)*TAU),joinTime=Math.min(3,duration*.4,hold?holdAt:Infinity),join=!moving||joinTime===0?1:smooth(t/joinTime);
     const ar=planetR+(featuredR-planetR)*join,ax=clamp(from.x+(albumAnchor.x-from.x)*join,ar,W-ar),ay=clamp(from.y+(albumAnchor.y-from.y)*join,ar,H-ar);
     circle(ctx,album,ax,ay,planetR+(featuredR-planetR)*join,'rgba(166,209,255,.82)');
     // The labels and readable destination URLs follow their own bodies.
     // When the optional hold is selected, their final positions stay fixed
     // while background Souls, Bodies, planets and radio pulses keep moving.
     const fs=S*.034,sub=S*.075,caption=S*.022;
     const sunBody={x:anchor.x,y:anchor.y,r:sunR},moonBody={x:mx,y:my,r:moonR},albumBody={x:ax,y:ay,r:planetR+(featuredR-planetR)*join};
     const bodies=[sunBody,moonBody,albumBody];
     if(!L.ship&&!L.count){
       const sunLabel=linkLabel(ctx,sunBody,[['WEBSITE',fs],[urlText(links.website),sub]],qr.website,W,H,S,bodies);
       const moonLabel=linkLabel(ctx,moonBody,[['RADIO',fs],[urlText(links.radio),sub]],qr.radio,W,H,S,bodies);
       const albumLines=[[track.album,fs],['LISTEN TO THE ALBUM',caption]];
       if(links.album)albumLines.push([urlText(links.album),sub]);
       const albumLabel=linkLabel(ctx,albumBody,albumLines,qr.album,W,H,S,bodies);
       drawLabels(ctx,[sunLabel,moonLabel,albumLabel],S);
     }else if(!L.ship){
       // Labels follow actual planets inside their dedicated non-video scene.
       // Destination cards below are fixed and use the same names.
       for(const [body,name] of [[sunBody,'WEBSITE'],[moonBody,'RADIO'],[albumBody,track.album]]){
         const size=Math.max(10,S*.036),y=clamp(body.y+body.r+size*.8,size*.6,H-size*.7);
         title(ctx,name,clamp(body.x,S*.13,W-S*.13),y,size,S*.32);
       }
     }
     ctx.restore(); // foreground scene
     if(framed)bodyEncounter(t);
     drawTiles(ctx,L.tiles,guides,stageS);
     if(L.strip)drawDestinationStrip(ctx,L.strip,[
       {name:track.album,url:urlText(links.album),qr:qr.album},
       {name:'WEBSITE',url:urlText(links.website),qr:qr.website},
       {name:'RADIO',url:urlText(links.radio),qr:qr.radio}
     ],stageS);
     ctx.restore(); // windshield clip
     if(cockpit)ctx.drawImage(cockpit,0,0,stage.w,stage.h);
     ctx.restore(); // stage placement
     if(t<.65){ctx.save();ctx.globalAlpha=1-smooth(t/.65);ctx.fillStyle='#000';ctx.fillRect(0,0,fullW,fullH);ctx.restore();}
   }
   return {duration,draw,layout:L};
 }
 g.GEVideoEndScreen={prepare,destinations,layout,shipGeometry,fitsMask,foregroundGeometry};
})(window);

