import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(readFileSync('backroom/publisher-worker.js','utf8')).toString('base64'));
const env={BACKROOM_PASSWORD:'fixture-password',SESSION_SECRET:'fixture-signing-secret',GITHUB_TOKEN:'fixture-github-secret'};
const url='https://www.facebook.com/reel/123';
const req=(path,body,token)=>new Request('https://publisher.example'+path,{method:'POST',headers:{Origin:'https://grandelement.com','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
const {token}=await (await worker.fetch(req('/login',{password:env.BACKROOM_PASSWORD}),env)).json();
const route='/manage/sample-link',body={authorized:true,url};
assert.equal((await worker.fetch(req(route,body),env)).status,401);
assert.equal((await worker.fetch(req(route,{...body,authorized:false},token),env)).status,400);
assert.equal((await worker.fetch(req(route,body,token),env)).status,428);
assert.equal((await worker.fetch(req(route,{...body,url:'https://facebook.com.evil.test/reel/123'},token),env)).status,400);
let calls=[];const original=globalThis.fetch;
let source='https://video.fbcdn.net/fixture.mp4',redirect=false,oversize=false;
globalThis.fetch=async(u,opt)=>{
 calls.push([u,opt.headers, opt.redirect]);
 if(u.startsWith('https://graph.facebook.com/')){
  assert.equal(opt.headers.Authorization,'Bearer test-meta-token');
  return Response.json({id:'123',name:'Synthetic speech',from:{name:'Fixture creator'},source});
 }
 assert.equal(u,source);
 assert(!opt.headers.Authorization);
 if(redirect)return new Response(null,{status:302,headers:{Location:'https://127.0.0.1/private'}});
 return new Response(new Uint8Array([0,0,0,20,102,116,121,112]),{headers:{'Content-Type':'video/mp4','Content-Length':oversize?String(25*1024*1024):'8'}});
};
try{
 let response=await worker.fetch(req(route,{...body,metaToken:'test-meta-token'},token),env);
 assert.equal(response.status,200);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 assert.equal(JSON.parse(Buffer.from(response.headers.get('X-GE-Sample-Metadata'),'base64')).creator,'Fixture creator');
 assert.equal((await response.arrayBuffer()).byteLength,8);
 assert.equal(calls.length,2);assert(calls.every(c=>c[2]==='manual'));
 source='https://notfacebook.example/secret';calls=[];
 assert.equal((await worker.fetch(req(route,{...body,metaToken:'test-meta-token'},token),env)).status,422);assert.equal(calls.length,1);
 source='https://video.fbcdn.net/fixture.mp4';redirect=true;calls=[];
 assert.equal((await worker.fetch(req(route,{...body,metaToken:'test-meta-token'},token),env)).status,422);assert.equal(calls.length,2);
 redirect=false;oversize=true;
 assert.equal((await worker.fetch(req(route,{...body,metaToken:'test-meta-token'},token),env)).status,413);
}finally{globalThis.fetch=original}
console.log('PASS owner authentication, consent, Meta token required, allowed-host routing, metadata, bounded streaming, redirect denial, size limit.');

