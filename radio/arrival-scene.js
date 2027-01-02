/* GE_ARRIVAL_SCENE_V1 — one top-level Radio entrance, no audio element. */
(function(root){
'use strict';
const clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,p)=>a+(b-a)*p;
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const arrivalFields={"stars":[1800,0,10000],"sunFade":[1800,100,10000],"sunEnd":[18000,1000,60000],"approach":[20400,1000,90000],"enter":[2500,100,15000],"sunScale":[0.76,0.1,3],"sunTravel":[0.64,0.1,2],"bank":[0.72,0.1,0.95],"planetScale":[0.85,0.1,3],"planetFade":[700,100,10000],"panelFade":[1200,100,10000],"panelOut":[500,100,10000]};
function arrivalSettings(input={}){const out={};for(const [k,[d,min,max]] of Object.entries(arrivalFields)){const v=input[k]??d;if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid '+k);out[k]=v;}if(out.sunEnd<=out.stars+out.sunFade||out.approach<out.sunEnd)throw Error('Sun movement must finish before approach ends');return out;}
let cfg=arrivalSettings(),STARS=cfg.stars,SUN_FADE=cfg.sunFade,SUN_MOVE=STARS+SUN_FADE,SUN_END=cfg.sunEnd,PLANET_START=0,APPROACH_END=cfg.approach,ENTER_MS=cfg.enter;
function applyArrival(v){cfg=arrivalSettings(v);STARS=cfg.stars;SUN_FADE=cfg.sunFade;SUN_MOVE=STARS+SUN_FADE;SUN_END=cfg.sunEnd;APPROACH_END=cfg.approach;ENTER_MS=cfg.enter;}
function geometry(w,h){
 const v=Math.min(w,h);
 const sunBase=Math.min(.5*v,430),planetBase=Math.min(.29*v,255);
 return {w,h,sunBase,planetBase,sunGoal:Math.min(15,Math.max(9,2800/sunBase)),
  introGoal:Math.min(.86*v,720)/planetBase,enterGoal:Math.min(17.5,Math.max(w,h)*1.3/planetBase)};
}
const transform=(x,y,s)=>'translate3d(-50%,-50%,0) translate3d('+x.toFixed(3)+'px,'+y.toFixed(3)+'px,0) scale3d('+s.toFixed(7)+','+s.toFixed(7)+',1)';
function sunAt(g,t){
 const p=clamp((t-SUN_MOVE)/(SUN_END-SUN_MOVE)),scale=cfg.sunScale*Math.pow(g.sunGoal/cfg.sunScale,p);
 const radius=g.sunBase*scale/2;
 // Bank around the solid Sun: translate its entire visible limb past the
 // left edge BEFORE fading. The distant album must never show through it.
 const bankStart=clamp(Math.log(Math.max(cfg.sunScale,g.introGoal*g.planetBase/g.sunBase)/cfg.sunScale)/Math.log(g.sunGoal/cfg.sunScale));
 const x=-(g.w*cfg.sunTravel+radius)*smooth((p-bankStart)/Math.max(.05,cfg.bank-bankStart));
 const clear=x+radius<=-g.w/2;
 const alpha=smooth((t-STARS)/SUN_FADE)*(clear?1-smooth((p-cfg.bank)/(1-cfg.bank)):1);
 return {transform:transform(x,0,scale),opacity:alpha,scale,x};
}
function planetAt(g,t,album){
 const p=clamp((t-PLANET_START)/(APPROACH_END-PLANET_START));
 const goal=album?g.introGoal:Math.max(g.introGoal,Math.min(g.enterGoal,g.introGoal*1.6));
 const initial=album?cfg.planetScale:.27;
 const scale=initial*Math.pow(goal/initial,p);
 // The planet is centered before the Sun's limb reveals it and never drifts sideways.
 return {transform:transform(0,0,scale),opacity:smooth((t-SUN_MOVE)/cfg.planetFade),scale,x:0};
}
function frames(duration,at,marks=[]){
 const times=new Set([0,duration,...marks]);
 for(let t=0;t<duration;t+=120)times.add(t);
 return [...times].filter(t=>t>=0&&t<=duration).sort((a,b)=>a-b).map(t=>{const f=at(t);return {offset:t/duration,transform:f.transform,opacity:f.opacity};});
}
// The same pure geometry is used in the actual native compositor and regression tests.
const motion=Object.freeze({geometry,sunAt,planetAt,frames,STARS,SUN_END,PLANET_START,APPROACH_END,ENTER_MS});
root.GEArrivalMotion=motion;
if(!root.document||!root.location)return;
const params=new URLSearchParams(root.location.search);
const playlistArrival=(params.has('mix')&&['playlist','user','selection'].includes(params.get('kind'))&&params.get('intro')!=='0');
if(!playlistArrival&&(params.get('intro')!=='1'||params.get('qr')!=='1'))return;
const routing=root.GEMusicRouting,album=playlistArrival?{name:(params.get('name')||'Shared playlist').slice(0,80),slug:'singles',cover:routing?.albumLink('singles')?.cover||'../ge-images/images/Grand%20Element%20-%20Singles.jpg'}:routing?.albumLink(routing.albumSlug(params.get('album')));
const doc=root.document;
const scene=doc.createElement('dialog');scene.id='geArrivalScene';scene.setAttribute('aria-label',album?album.name+' album introduction':'Entering Grand Element Radio');
scene.innerHTML='<div class="geArrivalSpace"></div><div class="geArrivalBody" id="geArrivalSun" aria-hidden="true"><img src="../ge-images/images/favicon-square.jpg" alt=""></div><div class="geArrivalBody" id="geArrivalPlanet"><img alt=""></div><div class="geArrivalPanel" hidden><div class="geArrivalHeading"><h1></h1></div><button class="geArrivalPlay" type="button" disabled>PREPARING MUSIC…</button><div class="geArrivalText"><p class="geArrivalStatus" role="status"></p><div class="geArrivalBio"></div></div></div><button class="geArrivalExit" type="button" hidden>OPEN RADIO</button>';
const q=s=>scene.querySelector(s),sun=q('#geArrivalSun'),planet=q('#geArrivalPlanet'),picture=q('#geArrivalPlanet img'),panel=q('.geArrivalPanel'),play=q('.geArrivalPlay'),exit=q('.geArrivalExit'),status=q('.geArrivalStatus');
picture.src=album?album.cover:'../ge-images/images/ge-radio-logo.png';
picture.alt=album?album.name+' album artwork':'Grand Element Radio';
q('h1').textContent=album?.name||'Grand Element Radio';
if(album)doc.title=album.name+' · Grand Element Radio';
let requested=false,starting=false;
let phase='flight',ready=false,finished=false,radioStart=null,queueError='',animations=[],timer=0,meterFrame=0,albumHandoff=false;
const reduce=root.matchMedia('(prefers-reduced-motion: reduce)').matches;
const getGeometry=()=>geometry(Math.max(1,root.innerWidth),Math.max(1,root.innerHeight));
function recordAnimation(element,keyframes,options){
 const a=element.animate(keyframes,options);animations.push(a);return a;
}
function stopAnimations(){for(const a of animations){a.onfinish=null;a.cancel();}animations=[];}
function setPhase(value){phase=value;scene.dataset.phase=value;}
function setInfo(bios,path){
 if(!album||playlistArrival)return;
 const key=album.name.toLowerCase().replace(/[^a-z0-9]/g,'');
 const entry=bios?.[key]||{};
 q('.geArrivalBio').textContent=typeof entry.bio==='string'?entry.bio:'';
}
function syncReady(){
 play.disabled=!(album?ready:!!radioStart)||phase!=='intro'||starting;
 play.textContent=ready?'▶':queueError?'!':'…';
 play.setAttribute('aria-label',ready?(playlistArrival?'Play playlist':'Play album'):queueError?'Album unavailable':'Preparing music');
 status.textContent=queueError||(!ready?'Preparing the Radio player.':'');
 exit.hidden=!queueError;
}
function markReady({available=true,message='',path=''}={}){
 ready=!!available;queueError=available?'':String(message||'Album unavailable. Open Radio to continue.');
 if(path)setInfo(root.GEArrivalAlbumBios,path);
 syncReady();
 if(requested&&ready)attemptStart();
}
function finish(){
 if(finished)return;
 finished=true;setPhase('done');clearTimeout(timer);if(meterFrame)cancelAnimationFrame(meterFrame);
 // Keep the existing document and its prepared native audio. Replace only the
 // introductory URL; do not navigate or reload once music has started.
 try{
  const target=new URL('./',root.location.href);
  // Remove entrance flags, retain album identity so reload cannot start live Radio.
  if(playlistArrival){for(const [k,v] of params)target.searchParams.set(k,v);target.searchParams.set('intro','0');target.searchParams.delete('qr');}else if(album){target.searchParams.set('album_id',album.slug);target.searchParams.set('album',album.name);}
  root.history.replaceState({geAlbumArrival:album?.slug||null},'',target.href);
 }catch(_e){}
 stopAnimations();
 try{scene.close();}catch(_e){}
 scene.remove();doc.documentElement.classList.remove('geArrivalBoot');
 if(!albumHandoff)root.GEHUD?.show();
 root.dispatchEvent(new Event('ge-album-arrival-complete'));
 
}
function enter(albumPlaying=false){
 if(finished||phase==='entering')return;
 const wasFlight=phase==='flight';
 setPhase('entering');exit.hidden=true;
 if(wasFlight){for(const a of animations)a.pause();doc.documentElement.classList.remove('geArrivalBoot');if(reduce||!scene.animate){finish();return;}const fade=recordAnimation(scene,[{opacity:1},{opacity:0}],{duration:ENTER_MS,fill:'forwards',easing:'ease-in-out'});fade.onfinish=finish;return;}
 const g=getGeometry(),from=planetAt(g,APPROACH_END,!!album);
 stopAnimations();sun.hidden=true;planet.style.opacity='1';planet.style.transform=from.transform;
 doc.documentElement.classList.remove('geArrivalBoot');
 const target=album&&albumPlaying?root.GEHUD?.enterAlbumScreensaver?.(picture.src,planet.getBoundingClientRect(),reduce?0:ENTER_MS):null;
 albumHandoff=!!target;
 if(reduce||!scene.animate){finish();return;}
 // The confirmed album remains a planet in space. Match its motion to the
 // underlying live screensaver rather than zoom through it to a Blue Sun.
 const endScale=target?target.width/g.planetBase:album?Math.min(from.scale,.76*g.sunBase/g.planetBase):g.enterGoal;
 if(!panel.hidden)recordAnimation(panel,[{opacity:1},{opacity:0}],{duration:cfg.panelOut,fill:'forwards'});
 recordAnimation(planet,[{transform:from.transform,opacity:1},{transform:transform(0,0,endScale),opacity:1}],{duration:ENTER_MS,fill:'forwards',easing:album?'ease-in-out':'linear'});
 const fade=recordAnimation(scene,album?[{opacity:1,offset:0},{opacity:0,offset:1}]:[{opacity:1,offset:0},{opacity:1,offset:.46},{opacity:0,offset:1}],{duration:ENTER_MS,fill:'forwards',easing:'linear'});
 fade.onfinish=finish;
}
function showIntroduction(){
 if(finished||phase!=='flight')return;
 const g=getGeometry(),f=planetAt(g,APPROACH_END,!!album);
 stopAnimations();sun.hidden=true;planet.style.opacity='1';planet.style.transform=f.transform;
 setPhase('intro');panel.hidden=false;syncReady();
 if(!reduce&&panel.animate)recordAnimation(panel,[{opacity:0},{opacity:1}],{duration:cfg.panelFade,fill:'both',easing:'ease-in-out'});
 if(ready)play.focus({preventScroll:true});
 // Only this deliberate reading screen may remain stationary.
 timer=setTimeout(()=>{if(!ready&&phase==='intro'){queueError='The album is taking longer to prepare.';syncReady();}},20000);
}
function startFlight(){
 if(finished||phase!=='flight')return;
 if(reduce||!sun.animate){showIntroduction();return;}
 const g=getGeometry(),opts={duration:APPROACH_END,fill:'forwards',easing:'linear'};
 // Sun scale grows strictly while visible; planet scale grows independently.
 const sunFrames=frames(APPROACH_END,t=>sunAt(g,t),[STARS,SUN_MOVE,SUN_END]);
 const planetFrames=frames(APPROACH_END,t=>planetAt(g,t,!!album),[PLANET_START]);
 const a=recordAnimation(sun,sunFrames,opts),b=recordAnimation(planet,planetFrames,opts);
 b.onfinish=showIntroduction;
 // Release the large Sun surface only when its fade has reached zero.
 setTimeout(()=>{if(phase==='flight'){a.onfinish=null;a.cancel();sun.hidden=true;}},SUN_END+50);
}
function attemptStart(){
 if(finished||phase==='entering'||starting)return;
 requested=true;
 if(!album){if(!radioStart)return;const start=radioStart;radioStart=null;start();enter();return;}
 if(!ready)return;
 starting=true;play.disabled=true;play.textContent='…';
 const retry=()=>{starting=false;requested=false;if(phase==='flight')showIntroduction();syncReady();status.textContent='Music did not start. Tap PLAY again.';};
 try{Promise.resolve(root.GEStartSharedAlbum?.({userGesture:true})).then(ok=>{if(ok)enter(true);else retry();}).catch(retry);}catch(_e){retry();}
}
scene.addEventListener('click',event=>{if(event.isTrusted&&!event.target.closest('.geArrivalExit'))attemptStart();});
exit.addEventListener('click',()=>{if(album)enter();else finish();});
scene.addEventListener('cancel',e=>{e.preventDefault();});
root.GEArrivalScene=Object.freeze({active:()=>!finished,album:()=>album,ready:markReady,setInfo,onRadioStart:fn=>{if(finished)return;radioStart=fn;syncReady();if(requested&&!album)attemptStart();}});
doc.body.append(scene);setPhase('flight');
try{scene.showModal();}catch(_e){scene.setAttribute('open','');}
setInfo(root.GEArrivalAlbumBios);
if(params.get('fps')==='1'){
 const label=doc.createElement('output');label.className='geArrivalMeter';scene.append(label);
 let count=0,last=0;
 const fps=now=>{if(finished)return;if(!last)last=now;count++;if(now-last>=700){label.textContent='QR FPS '+Math.round(count*1000/(now-last));last=now;count=0;}meterFrame=requestAnimationFrame(fps);};
 meterFrame=requestAnimationFrame(fps);
}
// Decode before starting visible movement. A slow image never freezes an
// already-visible planet, and the player prepares concurrently behind it.
let started=false;const begin=()=>{if(started)return;started=true;startFlight();};
const settingsReady=album?fetch('https://ge-backroom-publisher.grandelement.workers.dev/public/arrival-settings?album='+encodeURIComponent(playlistArrival?'Singles':album.name),{cache:'no-store',signal:AbortSignal.timeout(2000)}).then(r=>{if(!r.ok)throw Error('settings unavailable');return r.json()}).then(r=>applyArrival(r.settings)).catch(()=>{}):Promise.resolve();
settingsReady.then(()=>{if(reduce)begin();else{
 const decode=img=>img.decode?img.decode().catch(()=>{}):Promise.resolve();
 Promise.all([decode(q('#geArrivalSun img')),decode(picture)]).then(begin);
 setTimeout(begin,2500);
}});
})(window);
