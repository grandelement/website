import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=await readFile(new URL('../backroom/publisher-worker.js',import.meta.url),'utf8');
const publisher=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const {SampleRemoteRelay}=publisher;
const sockets=[];
class Socket{
 constructor(role,client,expires=Date.now()+60000){this.readyState=1;this.attachment={role,client,expires};this.sent=[]}
 deserializeAttachment(){return this.attachment}
 send(raw){this.sent.push(JSON.parse(raw))}
 close(){this.readyState=3}
}
const ctx={getWebSockets:role=>sockets.filter(s=>s.attachment.role===role)};
const relay=new SampleRemoteRelay(ctx),host=new Socket('host','h'),phone=new Socket('remote','p'),other=new Socket('remote','o');
sockets.push(host,phone,other);
const command=(action,value,id='test-1')=>JSON.stringify({type:'command',id,action,value});
relay.webSocketMessage(phone,command('select',7));assert.equal(host.sent.at(-1).value,7);assert.equal(host.sent.at(-1).client,'p');
relay.webSocketMessage(phone,command('level',151));assert.equal(phone.sent.at(-1).type,'error');
relay.webSocketMessage(phone,command('play',null));assert.equal(host.sent.at(-1).action,'play');
relay.webSocketMessage(host,JSON.stringify({type:'ack',id:'test-1',client:'p',ok:true}));assert.equal(phone.sent.at(-1).ok,true);assert.equal(other.sent.length,0);
relay.webSocketMessage(host,JSON.stringify({type:'state',playing:true}));assert.equal(other.sent.at(-1).playing,true);
relay.webSocketMessage(phone,JSON.stringify({type:'snapshot'}));assert.equal(host.sent.at(-1).type,'snapshot');
relay.webSocketMessage(phone,JSON.stringify({type:'state',playing:true}));assert.equal(phone.sent.at(-1).type,'error');
host.close();relay.webSocketClose(host);assert.equal(other.sent.at(-1).online,false);
relay.webSocketMessage(phone,command('stop'));assert.equal(phone.sent.at(-1).ok,false);
const expired=new Socket('remote','e',Date.now()-1);relay.webSocketMessage(expired,command('play'));assert.equal(expired.readyState,3);
const env={BACKROOM_PASSWORD:'test',SESSION_SECRET:'test-secret',GITHUB_TOKEN:'unused'};
let response=await publisher.default.fetch(new Request('https://worker/manage/sample-remote?role=remote',{headers:{Origin:'https://grandelement.com'}}),env);
assert.equal(response.status,401);
response=await publisher.default.fetch(new Request('https://worker/manage/sample-remote?role=remote',{headers:{Origin:'https://evil.example'}}),env);assert.equal(response.status,403);
const login=await publisher.default.fetch(new Request('https://worker/login',{method:'POST',headers:{Origin:'https://grandelement.com','Content-Type':'application/json'},body:JSON.stringify({password:'test'})}),env);assert.equal(login.status,200);
const {token}=await login.json();
const bound={...env,SAMPLE_REMOTE:{idFromName:n=>n,get:id=>({fetch:r=>{assert.equal(id,'studio-owner');assert.equal(r.headers.get('X-GE-Remote-Role'),'remote');assert.ok(Number(r.headers.get('X-GE-Remote-Expires'))>Date.now());assert.equal(r.headers.get('Authorization'),null);return new Response('relay reached')}})}};
response=await publisher.default.fetch(new Request('https://worker/manage/sample-remote?role=remote',{headers:{Origin:'https://grandelement.com',Upgrade:'websocket','Sec-WebSocket-Protocol':'ge-samples-v1, '+token}}),bound);
assert.equal(await response.text(),'relay reached');
const samples=await readFile(new URL('../studio/samples.js',import.meta.url),'utf8'),html=await readFile(new URL('../studio/index.html',import.meta.url),'utf8');
const start=samples.indexOf('async function hostCommand('),end=samples.indexOf('function endHost(',start);
const calls=[],acks=[],media={paused:true},socket={};
let ctxState='running',onAir=false;
const runtime={hostSocket:socket,hostBusy:false,autoEnabled:true,autoPlaying:null,Date,Error,
 A:{remoteAirReady:()=>onAir,context:()=>({state:ctxState}),channelSettings:()=>({}),applyFX:()=>{}},
 sampleOn:true,media,records:[{sampleNumber:7,id:'seven'}],playable:()=>true,
 syncQuick:()=>{},loadSample:async id=>calls.push(id),adjacent:async d=>calls.push(d),
 play:async()=>{media.paused=!media.paused;calls.push('play')},stop:()=>{media.paused=true;calls.push('stop')},
 setLevel:v=>calls.push(v),syncFX:()=>{},hostSnapshot:()=>{},hostSend:a=>acks.push(a)};
vm.createContext(runtime);vm.runInContext(samples.slice(start,end)+';this.command=hostCommand',runtime);
const run=(action,value)=>runtime.command({action,value,expires:Date.now()+10000,client:'p',id:'id'},socket);
await run('play');assert.equal(acks.at(-1).ok,false);assert.equal(calls.length,0);
onAir=true;await run('select',7);assert.equal(calls.at(-1),'seven');await run('play');assert.equal(media.paused,false);assert.equal(acks.at(-1).ok,true);
await run('play');assert.equal(media.paused,false);await run('pause');assert.equal(media.paused,true);await run('level',54);assert.equal(calls.at(-1),54);
await run('stop');assert.equal(calls.at(-1),'stop');ctxState='suspended';await run('play');assert.equal(acks.at(-1).ok,false);
assert.match(html,/if\(REMOTE_MODE\)\{document\.body\.classList\.add\('sampleRemoteMode'\).*?openRemote\(\);return\}/s);
assert.match(html,/sampleRemoteMode \.nav,body\.sampleRemoteMode \.bottom\{display:none\}/);
const remote=samples.slice(samples.indexOf('let controllerSocket='),samples.indexOf('function setup(){'));
assert.doesNotMatch(remote,/\.play\(|new Audio\(|loadSample\(|syncDrive\(|fetch\(/);
for(const id of ['Connection','Status','Title','Retry','Number','Go','Prev','Play','Stop','Next','Level','Comp','FX','EQ','Search','Count','List'])assert.ok(html.includes('id="remote'+id+'"'),id);
console.log('PASS: authenticated relay, host command/ack, offline, limits, on-air guard, no remote media path, UI wiring');
