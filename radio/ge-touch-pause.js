/* GE_TOUCH_PAUSE_V1 — one two-finger double-tap recognizer per player.
 * A short stationary two-finger tap remains available to the Sun.
 * Only two consecutive valid taps pause; no gesture ever starts playback.
 */
(function(root){
'use strict';
const PAIR_MS=550, TAP_MS=600, MOVE_PX=16, SPREAD_PX=18;
function create({pause,now=()=>performance.now(),setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id)}){
 const bound=new WeakSet(),handled=new WeakSet();
 let gesture=null,pending=null;
 const list=t=>Array.from(t||[]);
 const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
 function finishPending(run){
  const first=pending;pending=null;
  if(first){clearTimer(first.timer);if(run)first.single?.();}
 }
 function track(g,touches,changed=[]){
  for(const t of [...touches,...changed]){
   const old=g.points.get(t.identifier);
   if(old){if(distance(old,t)>MOVE_PX)g.invalid=true;}
   else g.points.set(t.identifier,{clientX:t.clientX,clientY:t.clientY});
  }
  g.max=Math.max(g.max,touches.length);
  if(g.points.size>2||g.max>2)g.invalid=true;
  if(touches.length===2){
   const spread=distance(touches[0],touches[1]);
   if(g.spread===null)g.spread=spread;
   else if(Math.abs(spread-g.spread)>SPREAD_PX)g.invalid=true;
  }
 }
 function start(e){
  const touches=list(e.touches);
  if(!touches.length)return;
  if(!gesture||gesture.doc!==e.currentTarget){
   if(gesture)finishPending(false);
   gesture={doc:e.currentTarget,at:now(),points:new Map(),max:0,spread:null,invalid:false};
  }
  track(gesture,touches);
 }
 function move(e){if(gesture?.doc===e.currentTarget)track(gesture,list(e.touches),list(e.changedTouches));}
 function end(e){
  const g=gesture;if(!g||g.doc!==e.currentTarget)return;
  const touches=list(e.touches);
  track(g,touches,list(e.changedTouches));
  const valid=g.max===2&&g.points.size===2&&!g.invalid&&now()-g.at<=TAP_MS;
  // Do not generate a click on an album, button or song from either release.
  // Leave propagation intact so existing pinch/drag cleanup still runs.
  if(valid){handled.add(e);if(e.cancelable)e.preventDefault();}
  if(touches.length)return;
  gesture=null;
  if(!valid){finishPending(true);return;}
  if(pending&&now()-pending.at<=PAIR_MS){
   finishPending(false);pause();return;
  }
  finishPending(true);
  const first={at:now(),event:e,single:null,timer:null};
  pending=first;first.timer=setTimer(()=>{if(pending===first)finishPending(true);},PAIR_MS);
 }
 function cancel(){gesture=null;finishPending(false);}
 function bind(doc){
  if(!doc||bound.has(doc))return;bound.add(doc);
  doc.addEventListener('touchstart',start,{capture:true,passive:true});
  doc.addEventListener('touchmove',move,{capture:true,passive:true});
  doc.addEventListener('touchend',end,{capture:true,passive:false});
  doc.addEventListener('touchcancel',cancel,{capture:true,passive:true});
 }
 function deferSingle(event,fn){if(pending?.event===event)pending.single=fn;}
 return {bind,deferSingle,multi:()=>!!gesture&&gesture.max>1,handled:event=>handled.has(event)};
}
root.GETouchPause={create};
})(window);
