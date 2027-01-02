import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync(new URL('../video-studio/ge-messenger-collector.user.js',import.meta.url),'utf8');
const range=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const store=new Map(),posts=[],messages=[];
const c={id:'fixture',source_url:'https://www.facebook.com/reel/123/',media_sha256:'a'.repeat(64),radio_sha256:'b'.repeat(64),radio_status:'complete',destination_choice:'both',display_title:'Fixture video',download_status:'complete'};
const runtime={GM_getValue:(k,d)=>store.get(k)??d,GM_setValue:(k,v)=>store.set(k,v),crypto,Date,Map,Set,Error,confirm:()=>true,
 transcribing:false,archiveBusy:false,finished:()=>true,supported:()=>true,studioRecords:rows=>rows.flatMap(r=>r.studio_destination==='both'?[{kind:'audio'},{kind:'video'}]:[{kind:r.studio_destination}]),
 indexCatalog:()=>{},localRequest:async(method,path,body)=>{posts.push({method,path,body});return {count:2}},persist:()=>{},render:()=>{},
 GM_openInTab:()=>{throw Error('Unexpected browser navigation')},setStatus:t=>messages.push(t),setInterval:()=>1,clearInterval:()=>{},clips:[c],receipts:()=>({}),verified:{}};
vm.createContext(runtime);vm.runInContext(range("  const STUDIO_QUEUE=","  let transcribing=false;")+";this.send=sendStudio;this.readQueue=studioQueue;this.remove=dequeueStudio",runtime);
await runtime.send([c]);assert.equal(posts.length,1);assert.equal(posts[0].path,'/studio');assert.equal(runtime.readQueue().length,1);const ticket=runtime.readQueue()[0],job=store.get(ticket);assert.equal(job.done,false);assert.equal(job.queue[0].target,'both');assert.equal(c.studio_sent_at,undefined);
let imported=[];Object.assign(runtime,{busy:false,document:{getElementById:()=>({disabled:false})},navigator:{locks:{request:async(n,o,cb)=>cb({})}},query:{},list:{},schedule:()=>{},importTicket:async(key,job)=>{imported.push(key);store.set(key,{...job,done:true})}});
vm.runInContext(range('    async function drainStudio(){','    setInterval(()=>drainStudio()')+';this.drain=drainStudio',runtime);
await runtime.drain();assert.deepEqual(imported,[ticket]);assert.equal(runtime.readQueue().length,0);
store.set(ticket,{...job,done:false,retryAt:Date.now()+60000});store.set('ge_studio_import_queue_v1',[ticket]);await runtime.drain();assert.equal(imported.length,1);assert.equal(runtime.readQueue().length,1);
class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};}setAttribute(){}replaceChildren(...args){this.children=args}}
const progressRuntime={Map,document:{createElement:t=>new Element(t),querySelectorAll:()=>[]},fullyPrepared:x=>x.complete,finished:x=>x.download_status==='complete',GM_getValue:(k,d)=>d};
vm.createContext(progressRuntime);vm.runInContext(range('  let displayMode=','  let selectionAnchor=')+';this.draw=drawProgress;this.update=updateCardProgress;this.progress=cardProgress',progressRuntime);
const node=new Element('div');
progressRuntime.draw(node,{complete:true});assert.equal(node.children[0].value,1);assert.equal(node.dataset.progress,'complete');
progressRuntime.update({progress:[{id:'one',stage:'Downloading'},{id:'two',stage:'Checked',download_status:'complete',radio_status:'failed',error:true}]},[{id:'one'},{id:'two'}]);
progressRuntime.draw(node,{},progressRuntime.progress.get('one'));assert.equal(node.children[0].value,undefined);assert.equal(node.dataset.progress,'working');
progressRuntime.draw(node,{},progressRuntime.progress.get('two'));assert.equal(node.dataset.progress,'error');
progressRuntime.update({status:'Processing'},[{id:'old'}]);assert.match(progressRuntime.progress.get('old').label,/Batch/);
assert.match(source,/overlay\.append\(box,side,caption\)/);assert.match(source,/visual\.append\(preview,overlay,state\)/);assert.match(source,/caption\.append\(titleLine,durationLine\)/);
assert.match(source,/\.ge-card-state\{position:absolute;bottom:0/);assert.match(source,/\.ge-card-overlay>input\{position:absolute;top:7px;left:7px/);assert.match(source,/\.ge-thumb img\{width:100%;height:100%;object-fit:contain/);
assert.match(source,/for\(const v of \['Grid','List'\]\)/);assert.doesNotMatch(source,/ge-micro-visual|ge_display_mode.*'Micro'/);
assert.doesNotMatch(source,/GM_openInTab\(['"]https:\/\/grandelement\.com\/(?:studio|backroom)/);
assert.match(source,/stored=await exists\(\);\}while\(!stored&&Date.now\(\)<deadline\)/);
const service=readFileSync(new URL('../video-studio/ge_transcription_service.py',import.meta.url),'utf8');assert.match(service,/result\["progress"\]=\[dict\(id=c\.get\("id"\),stage=c\.get\("stage"\)/);
console.log('PASS: durable import queue without navigation, authenticated Studio drain and retry, full-preview overlay, download status, standard Grid/List.');

assert.match(source,/if\(grid\)\{caption\.append\(titleLine,durationLine\)/);
assert.match(source,/else\{overlay\.append\(box\);info\.prepend\(titleLine\)/);
assert.match(source,/expanded\.className='ge-grid-details';expanded\.append\(label,right\)/);
assert.match(source,/min\(var\(--ge-preview\),33cqw\)/);
assert.match(source,/Rename saved files/);
