import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../studio/samples.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../studio/index.html',import.meta.url),'utf8');
const elements=new Map();
const el=id=>{if(!elements.has(id))elements.set(id,{style:{},textContent:'',value:'',checked:false});return elements.get(id)};
let air=false,cue=false,radio=false,plays=0;
class Media extends EventTarget{
 constructor(){super();this.paused=true;this.currentTime=0;this.duration=2;this.ended=false}
 play(){this.paused=false;this.ended=false;plays++;this.dispatchEvent(new Event('play'));return Promise.resolve()}
 pause(){this.paused=true;this.dispatchEvent(new Event('pause'))}
}
const fixture={id:'fixture',title:'Owned synthetic test clip',hasMedia:true,trimStart:.25,trimEnd:null,rights:'unreviewed'};
const context=vm.createContext({window:{GEStudioAudio:{onAir:()=>air,cueOn:()=>cue,radioListening:()=>radio}},document:{getElementById:el},localStorage:{getItem:()=>null,setItem(){}},Event,console,Promise});
const injected=source.replace(/\}\)\(\);\s*$/, `window.test={init:(record,m)=>{records=[record];loaded=record;mix.lastId=record.id;media=m;localMonitor={gain:{value:1}};ensureGraph=async()=>{};},play,stop,syncSampleAir,monitor:()=>localMonitor.gain.value};})();`);
vm.runInContext(injected,context);
const t=context.window.test,m=new Media();t.init(fixture,m);
await t.play();assert.equal(plays,1);assert.equal(t.monitor(),1);
m.pause();m.ended=true;m.currentTime=2;await t.play();assert.equal(plays,2);assert.equal(m.currentTime,.25);
t.stop();assert.equal(m.currentTime,.25);await t.play();assert.equal(plays,3);
t.stop();air=true;radio=true;t.syncSampleAir();assert.equal(t.monitor(),0);await t.play();assert.equal(plays,4,'No metadata clearance gate on live playback');
radio=false;t.syncSampleAir();assert.equal(t.monitor(),1);
cue=true;t.syncSampleAir();assert.equal(t.monitor(),0);
for(const id of ['sampleLinkPermission','sampleMetaToken','sampleSelectPage','sampleSort','sampleRadioRights'])assert(!source.includes('id="'+id+'"'));
const fx=html.slice(html.indexOf('id="view-effects"'),html.indexOf('id="view-drop"'));
assert.equal((fx.match(/class="fxvf"/g)||[]).length,9);
assert.equal((fx.match(/data-fxslot=/g)||[]).length,4);
for(const name of ['eq','filter','phaser','delay','reverb'])assert(fx.includes('data-fxtoggle="'+name+'"'));
assert(fx.includes('id="fxBalanceLock"'));
console.log('PASS: first play, replay from end, stop/replay, on-air transport without catalog permission, independent monitor routing, original 9-strip rack and removed controls (mock media).');
