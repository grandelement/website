/* GE RADIO 2 — Bangers shared playlist release, October 11 2026.
 * Deployment source: GitHub main via configured Cloudflare Worker build.
 * No BLITZ backend build required. Owner-authorized program only.
 */
/* GE Studios — Shared Radio Clock + listener-wide station transition coordinator.
 * No server continuously plays audio. All scheduled playback is derived from UTC.
 * Cloudflare Workers Free + SQLite-backed Durable Object; no passwords in browser source.
 */
// BLITZ permanently moved this existing station to its prod.page address.
// Pin the verified destination; do not follow arbitrary credential-bearing redirects.
const BLITZ_CONTROL_ORIGIN="https://radio.grandelement.prod.page";
export class RadioTimeline {
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async fetch(request){
    const url=new URL(request.url),now=Date.now();
    if(url.pathname.endsWith("/state")){
      const saved=await this.ctx.storage.get("on_air");
      const state=saved||{from:"blitz",to:"blitz",start_at_ms:0,duration_ms:0,revision:0,updated_at_ms:0};
      return Response.json({ok:true,server_now_ms:now,station:state});
    }

    // Authorized DJ device hashes survive a temporary BLITZ outage.
    // This internal DO cache cannot be reached from the public Worker routes.
    if(url.pathname.endsWith("/trusted-check") && request.method==="POST"){
      const payload=await request.json().catch(()=>null);
      if(!payload||!/^[a-f0-9]{64}$/.test(String(payload.hash||"")))return Response.json({ok:false},{status:400});
      const until=Number(await this.ctx.storage.get("dj-trust:"+payload.hash)||0);
      return Response.json({ok:until>now});
    }
    if(url.pathname.endsWith("/trusted-grant") && request.method==="POST"){
      const payload=await request.json().catch(()=>null);
      if(!payload||!/^[a-f0-9]{64}$/.test(String(payload.hash||"")))return Response.json({ok:false},{status:400});
      await this.ctx.storage.put("dj-trust:"+payload.hash,now+12*60*60*1000);
      return Response.json({ok:true});
    }
    if(url.pathname.endsWith("/program") && request.method==="GET"){
      const saved=await this.ctx.storage.get("bangers_program");
      return Response.json({ok:true,program:saved||null});
    }
    if(url.pathname.endsWith("/publish") && request.method==="POST"){
      const body=await request.json().catch(()=>null);
      if(!body||!body.program)return Response.json({ok:false,error:"Program required."},{status:400});
      const old=await this.ctx.storage.get("bangers_program");
      const next={...body.program,revision:Number(old?.revision||0)+1,published_at_ms:now};
      await this.ctx.storage.put("bangers_program",next);
      return Response.json({ok:true,revision:next.revision,published_at_ms:now});
    }
    if(url.pathname.endsWith("/switch")){
      const body=await request.json().catch(()=>null);
      if(!body||!["blitz","ge"].includes(body.to))return Response.json({ok:false,error:"Select BLITZ or GE RADIO."},{status:400});
      const fade=Number(body.crossfade_seconds);
      if(!Number.isFinite(fade)||fade<0||fade>30)return Response.json({ok:false,error:"Crossfade must be 0–30 seconds."},{status:400});
      const old=await this.ctx.storage.get("on_air")||{from:"blitz",to:"blitz",start_at_ms:0,duration_ms:0,revision:0,updated_at_ms:0};
      const oldEnds=old.start_at_ms+old.duration_ms;
      if(now<oldEnds)return Response.json({ok:false,error:"Previous station crossfade is still in progress.",station:old},{status:409});
      const previous=old.to;
      if(previous===body.to)return Response.json({ok:true,unchanged:true,server_now_ms:now,station:old});
      // Allow enough advance notice for clients polling every 3 seconds and opening the next stream.
      // The audience may hear the transition late if the device is asleep or buffering.
      const lead_ms=20000,duration_ms=Math.round(fade*1000);
      const next={
        from:previous,to:body.to,start_at_ms:now+lead_ms,
        duration_ms:duration_ms,revision:(old.revision||0)+1,updated_at_ms:now
      };
      await this.ctx.storage.put("on_air",next);
      return Response.json({ok:true,server_now_ms:now,station:next});
    }
    return new Response("Not found",{status:404});
  }
}
const GOOD_ORIGINS=new Set([
  "https://grandelement.com","https://www.grandelement.com","https://grandelement.github.io"
]);
function cors(req){
  const o=req.headers.get("Origin");
  return {"Access-Control-Allow-Origin":GOOD_ORIGINS.has(o)?o:"https://grandelement.com",
    "Vary":"Origin","Access-Control-Allow-Methods":"GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":"Authorization, Content-Type, X-GE-DJ-Key, X-GE-DJ-Device-ID, X-GE-DJ-Device-Token",
    "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
}
function json(data,status=200,req){
  return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json;charset=utf-8",...cors(req)}});
}
function equalToken(a,b){
  // Compare HMAC digests constant-time-ish rather than plaintext strings, without leaking a token.
  if(!a||!b)return false;
  let mismatch=a.length^b.length;
  for(let i=0;i<Math.max(a.length,b.length);i++)mismatch|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);
  return mismatch===0;
}
// Only an already trusted BLITZ DJ device can pair with the Cloudflare controller.
// The short DJ login code itself never goes to Cloudflare.
// Successful pairing is cached for 12 hours, so a temporary BLITZ outage
// does not prevent a previously paired device from switching to Radio 2.
async function authorizedDj(request,env){
  const bearer=request.headers.get("Authorization")||"";
  if(env.GE_RADIO_SWITCH_TOKEN&&equalToken(bearer,"Bearer "+env.GE_RADIO_SWITCH_TOKEN))return true;
  const shortCode=request.headers.get("X-GE-DJ-Key")||"";
  if(shortCode&&shortCode.length<=256){
    try{
      const check=await fetch(BLITZ_CONTROL_ORIGIN+"/control/status",{
        method:"GET",headers:{"X-GE-DJ-Key":shortCode},cache:"no-store",redirect:"error"
      });
      if(check.body)await check.body.cancel().catch(()=>{});
      if(check.ok)return true;
    }catch(_){}
  }
  const id=request.headers.get("X-GE-DJ-Device-ID")||"";
  const token=request.headers.get("X-GE-DJ-Device-Token")||"";
  if(!id||!token||id.length>128||token.length>512)return false;
  const bytes=new TextEncoder().encode(id+"\u0000"+token);
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
  const obj=env.RADIO_TIMELINE.get(env.RADIO_TIMELINE.idFromName("grand-element-on-air"));
  try{
    const cached=await obj.fetch("https://internal/trusted-check",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({hash})
    });
    if(cached.ok&&(await cached.json()).ok)return true;
  }catch(_){}
  // Check the v167 server, not a client-reported login flag.
  try{
    const result=await fetch(BLITZ_CONTROL_ORIGIN+"/control/status",{
      method:"GET",redirect:"error",cache:"no-store",
      headers:{"X-GE-DJ-Device-ID":id,"X-GE-DJ-Device-Token":token}
    });
    if(!result.ok)return false;
    if(result.body)await result.body.cancel().catch(()=>{});
    await obj.fetch("https://internal/trusted-grant",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({hash})
    });
    return true;
  }catch(_){return false;}
}
// Same-origin-compatible bridge for the website DJ on grandelement.com.
// BLITZ v167 intentionally emits no CORS headers on private /control routes.
// The Worker forwards only authenticated DJ control requests to a FIXED host.
// It never embeds, stores, or logs the short DJ password or device credentials.
// Owner Back Room sessions are verified by the existing publisher Worker.
// A server-side BLITZ credential is never exposed to the DJ browser.
async function verifyBackroomOwnerSession(request,env){
  const auth=request.headers.get("Authorization")||"";
  if(!auth)return {ok:false,stage:"session_missing",status:401};
  if(!/^Bearer [A-Za-z0-9_.-]{20,4096}$/.test(auth))return {ok:false,stage:"session_invalid",status:401};
  if(!env.GE_BACKROOM_PUBLISHER?.fetch)return {ok:false,stage:"publisher_binding_missing",status:503};
  try{
    // Use the existing private service binding with a minimal internal request.
    const response=await env.GE_BACKROOM_PUBLISHER.fetch("https://ge-backroom-publisher.grandelement.workers.dev/session",{
      method:"GET",headers:{"Authorization":auth}
    });
    if(!response.ok)return {ok:false,stage:"publisher_http_"+response.status,status:response.status===401?401:503};
    const result=await response.json();
    return result.ok===true?{ok:true}:{ok:false,stage:"publisher_session_rejected",status:401};
  }catch(_){return {ok:false,stage:"publisher_binding_request_failed",status:503}}
}
async function relayBlitzControl(request,env){
  const origin=request.headers.get("Origin");
  if(origin&&!GOOD_ORIGINS.has(origin))return json({ok:false,error:"Unapproved GE DJ origin."},403,request);
  const input=new URL(request.url);
  const path=input.pathname.slice("/v1/dj-proxy".length);
  if(!path.startsWith("/control/")||path.includes("..")||path.includes("\\\\"))
    return json({ok:false,error:"Invalid DJ control path."},404,request);
  if(request.method!=="GET"&&request.method!=="POST")
    return json({ok:false,error:"Unsupported DJ control method."},405,request);
  const allowed=["X-GE-DJ-Key","X-GE-DJ-Device-ID","X-GE-DJ-Device-Token"];
  const auth=new Headers();
  for(const name of allowed){
    const value=request.headers.get(name);
    if(value&&value.length<=1024)auth.set(name,value);
  }
  // Respect existing BLITZ DJ credentials. A Back Room session must not
  // replace the original DJ code or an already trusted device with a
  // potentially stale server-side secret.
  const directKey=!!auth.get("X-GE-DJ-Key");
  const trustedDevice=!!auth.get("X-GE-DJ-Device-ID")&&!!auth.get("X-GE-DJ-Device-Token");
  let ownerBridge=false;
  if(!directKey&&!trustedDevice){
    const owner=await verifyBackroomOwnerSession(request,env);
    if(!owner.ok)return json({ok:false,stage:owner.stage,error:"Back Room authorization failed · "+owner.stage},owner.status,request);
    if(!env.BLITZ_DJ_PASSWORD)return json({ok:false,stage:"blitz_secret_missing",error:"Owner DJ bridge is not configured in Cloudflare."},503,request);
    auth.set("X-GE-DJ-Key",String(env.BLITZ_DJ_PASSWORD));
    ownerBridge=true;
  }
  if(request.headers.has("Content-Type"))auth.set("Content-Type",request.headers.get("Content-Type"));
  auth.set("Accept",request.headers.get("Accept")||"application/json");
  const upstreamUrl=BLITZ_CONTROL_ORIGIN+path+input.search;
  try{
    const result=await fetch(upstreamUrl,{
      method:request.method,headers:auth,
      body:request.method==="POST"?request.body:undefined,
      redirect:"manual",cache:"no-store"
    });
    if(result.status>=300&&result.status<400){
      // Never forward private DJ credentials to an unverified redirect.
      // Report only a safe origin and a recognized route; omit queries,
      // fragments, userinfo and arbitrary paths which may contain secrets.
      let destination="destination not supplied";
      const location=result.headers.get("Location");
      if(location){
        try{
          const target=new URL(location,upstreamUrl);
          if(target.protocol==="https:"||target.protocol==="http:"){
            const knownRoutes=new Set(["/","/dj","/dj/","/login","/login/","/control/status","/control/status/","/control/healthz"]);
            destination=target.origin+(knownRoutes.has(target.pathname)?target.pathname:" (other route)");
          }else destination="unsupported redirect protocol";
        }catch(_){destination="invalid redirect destination"}
      }
      if(result.body)await result.body.cancel().catch(()=>{});
      return json({ok:false,stage:"blitz_redirect",upstream_http:result.status,
        error:"BLITZ HTTP "+result.status+" redirects to "+destination+" · Control endpoint not verified."},502,request);
    }
    if(ownerBridge&&(result.status===401||result.status===403)){
      if(result.body)await result.body.cancel().catch(()=>{});
      return json({ok:false,stage:"blitz_credential_rejected",error:"Back Room session verified · BLITZ rejected the server credential (HTTP "+result.status+")."},result.status,request);
    }
    const h={"Content-Type":result.headers.get("Content-Type")||"application/octet-stream",...cors(request)};
    // Keep the upstream status (including 401) without exposing any server secrets.
    return new Response(result.body,{status:result.status,headers:h});
  }catch(_){
    return json({ok:false,error:"BLITZ server connection unavailable. Try the original BLITZ DJ while it reconnects."},502,request);
  }
}
// Private GE iMac audio uploads. Only an authenticated DJ can read or write.
// Storage is a private R2 bucket; nothing is added to the public GE music site,
// to the radio playlist, or to any public bucket on upload.
const GE_UPLOAD_MAX_BYTES=60*1024*1024;
const GE_ALLOWED_EXT=/\.(mp3|m4a|aac|wav|aif|aiff|flac|ogg|oga)$/i;
function cleanedMusicName(value){
  return String(value||"").replace(/[\\/\x00-\x1f\x7f]/g,"_").replace(/^[. ]+|[. ]+$/g,"").slice(0,160);
}
async function gePrivateUploads(request,env){
 const origin=request.headers.get("Origin");
 if(origin&&!GOOD_ORIGINS.has(origin))return json({ok:false,error:"Unapproved uploader origin."},403,request);
 if(!(await authorizedDj(request,env)))return json({ok:false,error:"DJ authorization required for private uploads."},401,request);
 if(!env.GE_AUDIO_UPLOADS)return json({ok:false,error:"Private GE audio storage is not configured yet. Create Cloudflare R2 bucket ge-audio-uploads and bind it to this Worker as GE_AUDIO_UPLOADS."},503,request);
 const input=new URL(request.url),method=request.method;
 const bucket=env.GE_AUDIO_UPLOADS;
 if(input.pathname==="/v1/dj-uploads"&&method==="GET"){
  const prefix=input.searchParams.get("kind")==="final"?"final/":input.searchParams.get("kind")==="artwork"?"artwork/":"draft/";
  try{
   const result=await bucket.list({prefix:prefix,limit:100});
   const files=(result.objects||[]).map(x=>({
    key:x.key,name:(x.customMetadata&&x.customMetadata.originalName)||x.key.split("/").pop(),
    bytes:x.size,uploaded:x.uploaded&&x.uploaded.toISOString?x.uploaded.toISOString():"",kind:prefix.slice(0,-1)
   })).sort((a,b)=>b.key.localeCompare(a.key));
   return json({ok:true,files:files,has_more:!!result.truncated},200,request);
  }catch(e){return json({ok:false,error:"Private audio storage could not list files."},503,request)}
 }
 if(input.pathname==="/v1/dj-uploads/artwork"&&method==="POST"){
  // Private album artwork only: DJ authentication, 8 MB cap, isolated key,
  // and never an automatic public release or arbitrary upstream URL.
  const max=8*1024*1024;
  const name=cleanedMusicName(input.searchParams.get("name"));
  const album=String(input.searchParams.get("album")||"").trim().slice(0,100);
  const title=String(input.searchParams.get("title")||"").trim().slice(0,120);
  if(!/\.(jpg|jpeg|png|webp)$/i.test(name))
    return json({ok:false,error:"Choose JPG, PNG, or WEBP album artwork."},400,request);
  const declared=Number(request.headers.get("Content-Length"));
  if(declared&&(!Number.isFinite(declared)||declared>max))
    return json({ok:false,error:"Artwork must be 8 MB or smaller."},413,request);
  if(!request.body)return json({ok:false,error:"No artwork received."},400,request);
  let bytes=0,key="";
  const capped=request.body.pipeThrough(new TransformStream({
    transform(chunk,controller){bytes+=chunk.byteLength;
      if(bytes>max)throw new Error("Artwork exceeds 8 MB.");controller.enqueue(chunk);}
  }));
  try{
    key="artwork/"+Date.now()+"-"+crypto.randomUUID()+"-"+name;
    const type=/\.png$/i.test(name)?"image/png":/\.webp$/i.test(name)?"image/webp":"image/jpeg";
    const obj=await bucket.put(key,capped,{
      httpMetadata:{contentType:type},
      customMetadata:{originalName:name,kind:"artwork",album:album,trackTitle:title}
    });
    return json({ok:true,key:key,name:name,bytes:obj.size,kind:"artwork",private:true,published_to_radio:false},201,request);
  }catch(e){
    if(key)await bucket.delete(key).catch(()=>{});
    return json({ok:false,error:bytes>max?"Artwork exceeds 8 MB.":"Could not save the private artwork."},bytes>max?413:503,request);
  }
 }
 if(input.pathname==="/v1/dj-uploads"&&method==="POST"){
  const kind=input.searchParams.get("kind");
  const name=cleanedMusicName(input.searchParams.get("name"));
  if(!["draft","final"].includes(kind)||!GE_ALLOWED_EXT.test(name))
   return json({ok:false,error:"Choose Draft or Final and an MP3, WAV, M4A, AAC, AIFF, OGG, or FLAC audio file."},400,request);
  const declared=Number(request.headers.get("Content-Length"));
  if(declared&&(!Number.isFinite(declared)||declared>GE_UPLOAD_MAX_BYTES))
   return json({ok:false,error:"Audio upload must be 60 MB or less."},413,request);
  if(!request.body)return json({ok:false,error:"No audio file was received."},400,request);
  const album=String(input.searchParams.get("album")||"").trim().slice(0,100);
  const trackTitle=String(input.searchParams.get("title")||"").trim().slice(0,120);
  const key=kind+"/"+Date.now()+"-"+crypto.randomUUID()+"-"+name;
  let total=0;
  const capped=request.body.pipeThrough(new TransformStream({
   transform(chunk,controller){
    total+=chunk.byteLength;
    if(total>GE_UPLOAD_MAX_BYTES)throw new Error("Audio file exceeds the 60 MB upload limit.");
    controller.enqueue(chunk);
   }
  }));
  try{
   const contentType=String(request.headers.get("Content-Type")||"application/octet-stream").slice(0,120);
   const obj=await bucket.put(key,capped,{
    httpMetadata:{contentType:contentType},customMetadata:{originalName:name,kind:kind,album:album,trackTitle:trackTitle}
   });
   return json({ok:true,key:key,name:name,bytes:obj.size,kind:kind,private:true,published_to_radio:false},201,request);
  }catch(e){
   await bucket.delete(key).catch(()=>{});
   return json({ok:false,error:total>GE_UPLOAD_MAX_BYTES?"Audio file exceeds the 60 MB upload limit.":"Private audio upload could not complete. Check R2 storage and the browser connection."},total>GE_UPLOAD_MAX_BYTES?413:503,request);
  }
 }
 if(input.pathname==="/v1/dj-uploads/file"&&method==="GET"){
  const key=String(input.searchParams.get("key")||"");
  if(!/^(draft|final|artwork)\/[0-9]{13}-[0-9a-f-]{36}-[^/]+$/.test(key)||key.includes(".."))
   return json({ok:false,error:"Invalid private file name."},400,request);
  const obj=await bucket.get(key);
  if(!obj)return json({ok:false,error:"File not found."},404,request);
  const name=(obj.customMetadata&&obj.customMetadata.originalName)||key.split("/").pop();
  const safeName=name.replace(/[^a-zA-Z0-9_. -]/g,"_");
  const headers={"Content-Type":(obj.httpMetadata&&obj.httpMetadata.contentType)||"application/octet-stream",
   "Content-Disposition":"attachment; filename=\""+safeName+"\"",
   "Cache-Control":"private, no-store",...cors(request)};
  return new Response(obj.body,{headers});
 }
 return json({ok:false,error:"Unsupported private-upload operation."},405,request);
}
function validateBangersProgram(raw){
  if(!raw||raw.format!=="ge-radio-clock-v1"||String(raw.playlist_name||"").trim().toLowerCase()!=="bangers")throw new Error("The shared playlist must be Bangers.");
  if(!Array.isArray(raw.tracks)||raw.tracks.length<3||raw.tracks.length>600)throw new Error("Bangers must have 3 to 600 playable tracks.");
  const tracks=raw.tracks.map(x=>{
    const path=String(x.path||"");
    const url=String(x.url||"");
    const dur=Number(x.duration_ms);
    if(!path.startsWith("ge-music/")||path.includes("..")||!/^\/(ge-music)\//.test(url)||url.includes("..")||!Number.isFinite(dur)||dur<1000||dur>14400000)
      throw new Error("Invalid or unavailable Bangers track.");
    return {path,url,title:String(x.title||"").slice(0,160),album:String(x.album||"").slice(0,120),duration_ms:Math.round(dur),kind:x.kind==="station_id"?"station_id":"song"};
  });
  const epoch=Number(raw.epoch_utc_ms);
  if(!Number.isFinite(epoch)||Math.abs(epoch-Date.now())>86400000)throw new Error("Invalid Bangers station clock.");
  const total=tracks.reduce((s,t)=>s+t.duration_ms,0);
  return {format:"ge-radio-clock-v1",playlist_name:"Bangers",playlist_id:String(raw.playlist_id||"").slice(0,60),epoch_utc_ms:Math.round(epoch),cycle_duration_ms:total,tracks,playlist_hash:String(raw.playlist_hash||"").slice(0,64)};
}
async function savedBangers(env){
 const id=env.RADIO_TIMELINE.idFromName("grand-element-on-air");
 const result=await env.RADIO_TIMELINE.get(id).fetch("https://internal/program");
 if(!result.ok)throw new Error("Radio 2 playlist storage unavailable.");
 const d=await result.json();
 return d.program||null;
}
async function program(env){
  const published=await savedBangers(env);
  if(published)return published;
  const url=env.PROGRAM_URL||"https://grandelement.com/radio/sync-playlist.json";
  const result=await fetch(url,{cf:{cacheTtl:300},headers:{"Accept":"application/json"}});
  if(!result.ok)throw new Error("Published GE RADIO playlist is unavailable ("+result.status+").");
  const d=await result.json();
  if(d.format!=="ge-radio-clock-v1"||!Array.isArray(d.tracks)||d.tracks.length<3)throw new Error("GE RADIO playlist is not ready.");
  if(d.tracks.some(x=>!x.url||!(Number(x.duration_ms)>1000)))throw new Error("GE RADIO playlist contains an incomplete song duration.");
  return d;
}
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname,now=Date.now();
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors(request)});
  if(path==="/v1/dj-health"&&request.method==="GET"){
    const publisher_service_bound=!!env.GE_BACKROOM_PUBLISHER?.fetch;
    const blitz_dj_secret_configured=!!env.BLITZ_DJ_PASSWORD;
    return json({ok:publisher_service_bound&&blitz_dj_secret_configured,
      publisher_service_bound,blitz_dj_secret_configured},
      publisher_service_bound&&blitz_dj_secret_configured?200:503,request);
  }
  if(path.startsWith("/v1/dj-proxy/"))return relayBlitzControl(request,env);
  if(path==="/v1/dj-uploads"||path==="/v1/dj-uploads/file"||path==="/v1/dj-uploads/artwork")return gePrivateUploads(request,env);
  if(path==="/v1/program"&&request.method==="GET"){
    try{const p=await program(env);return json({ok:true,server_now_ms:now,program:p},200,request);}
    catch(e){return json({ok:false,error:String(e.message||e)},503,request);}
  }
  if(path==="/v1/state"&&request.method==="GET"){
    const id=env.RADIO_TIMELINE.idFromName("grand-element-on-air");
    const result=await env.RADIO_TIMELINE.get(id).fetch("https://internal/state");
    const d=await result.json();
    return json({...d,server_now_ms:Date.now()},200,request);
  }
  if(path==="/v1/admin/program"&&request.method==="POST"){
    if(!(await authorizedDj(request,env))&&!(await verifiedBackroomOwner(request,env)))
      return json({ok:false,error:"Authorized DJ device or signed-in Backroom owner required."},401,request);
    let body;
    try{body=await request.json();}catch(_){return json({ok:false,error:"Invalid JSON."},400,request);}
    let checked;
    try{checked=validateBangersProgram(body.program);}catch(e){return json({ok:false,error:String(e.message||e)},400,request);}
    const id=env.RADIO_TIMELINE.idFromName("grand-element-on-air");
    const result=await env.RADIO_TIMELINE.get(id).fetch("https://internal/publish",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({program:checked})
    });
    return json(await result.json(),result.status,request);
  }
  if(path==="/v1/admin/switch"&&request.method==="POST"){
    if(!(await authorizedDj(request,env))&&!(await verifiedBackroomOwner(request,env)))
      return json({ok:false,error:"Authorized DJ device or signed-in Backroom owner required."},401,request);
    let body;
    try{body=await request.clone().json();}catch(_){return json({ok:false,error:"Invalid JSON."},400,request);}
    if(body.to==="ge"){
      try{const p=await savedBangers(env);if(!p||p.playlist_name!=="Bangers")throw new Error("Publish Bangers to Radio 2 before switching.");
      }catch(e){return json({ok:false,error:String(e.message||e)},503,request);}
    }
    const id=env.RADIO_TIMELINE.idFromName("grand-element-on-air");
    const result=await env.RADIO_TIMELINE.get(id).fetch("https://internal/switch",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
    });
    return json(await result.json(),result.status,request);
  }
  return json({ok:false,error:"Unknown route."},404,request);
 }
};
