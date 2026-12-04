/* Shared DJ control transport: one authoritative implementation for both consoles. */
(function(root){
 'use strict';
 function sourceId(boardId){
  const id=String(boardId||'').trim().toLowerCase().replace(/[^a-z0-9._:-]/g,'-').slice(0,77);
  if(!id)throw new Error('Missing DJ board identity.');
  return 'dj:'+id;
 }
 function createControlSender(send,canSend,onError){
  let pending={},inFlight=false,airStartExpires=0;
  function push(values){
   Object.assign(pending,values||{});
   if(values&&values.line_air===true){if(!canSend()){delete pending.line_air;airStartExpires=0;}else airStartExpires=Date.now()+10000;}
   else if(values&&values.line_air===false)airStartExpires=0;
  }
  async function flush(){
   if(pending.line_air===true&&Date.now()>=airStartExpires)delete pending.line_air;
   if(inFlight||!canSend()||!Object.keys(pending).length)return false;
   inFlight=true;
   const values=pending;pending={};
   try{
    await send(values);
    return true;
   }catch(error){
    // A newer local adjustment wins. Never silently lose a failed write.
    // Do not automatically replay a failed request to start a live broadcast.
    if(values.line_air===true)delete values.line_air;
    pending=Object.assign({},values,pending);
    if(onError)onError(error);
    return false;
   }finally{inFlight=false;}
  }
  return {push,flush,hasPending:()=>Object.keys(pending).length>0,isBusy:()=>inFlight};
 }
 root.GEDjControlSync={sourceId,createControlSender};
})(typeof globalThis!=='undefined'?globalThis:this);
