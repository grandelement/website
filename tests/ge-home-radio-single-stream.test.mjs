import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext} from 'node:vm';
const home=readFileSync('index.html','utf8');
const radio=readFileSync('radio/website-live.js','utf8');
const begin=home.indexOf('<script id="ge-moon-live-meter-v1">');
const end=home.indexOf('</script>',begin);
assert.ok(begin>=0&&end>begin,'Canonical Moon controller not found');
const moonSource=home.slice(begin+'<script id="ge-moon-live-meter-v1">'.length,end);
new Script(radio,{filename:'website-live.js'});
new Script(moonSource,{filename:'moon-live-meter.js'});
assert.doesNotMatch(radio,/fetch\s*\(\s*STREAM/,'Homepage must not open a second cross-origin stream probe');
assert.doesNotMatch(radio,/probeSignal/,'Do not reconnect using independent fetch-based probes');
assert.doesNotMatch(moonSource,/createElement\s*\(\s*['"]audio/,'Moon must never open a separate BLITZ stream');
assert.doesNotMatch(moonSource,/createMediaElementSource|new AudioContext|new AudioCtx/,'Audio graph must not hijack native uncorsed Icecast playback');
assert.match(moonSource,/eq\/spectrum\.json/,'Real reactive Moon must use existing BLITZ FFT telemetry');
assert.doesNotMatch(moonSource,/fetch\s*\(\s*['\"]https:\/\/radio\.grandelement\.blitz\.cloud\/stream\.mp3/,'Moon must never fetch another audio stream');
assert.match(radio,/if\(allowed\(\)\)start\(\)/,'Preserve arrival connection attempt');
assert.match(radio,/return STREAM;/,'Preserve original BLITZ MP3 source');

function cls(){
 const active=new Set();return {
  add(name){active.add(name)},remove(name){active.delete(name)},
  toggle(name,on){if(on===undefined? !active.has(name):on)active.add(name);else active.delete(name)},
  contains(name){return active.has(name)}
 };
}
function item(){
 const events=new Map(),attrs=new Map();
 return {
  events,attrs,classList:cls(),dataset:{},style:{properties:{},setProperty(k,v){this.properties[k]=v}},
  textContent:'',disabled:false,paused:true,currentTime:0,src:'',currentSrc:'',
  addEventListener(name,fn){const group=events.get(name)||[];group.push(fn);events.set(name,group)},
  emit(name){for(const fn of events.get(name)||[])fn({type:name})},
  setAttribute(name,value){attrs.set(name,value)},
  removeAttribute(name){attrs.delete(name);if(name==='src')this.src=''},
  load(){},play(){this.paused=false;this.currentSrc=this.src;return Promise.resolve()},
  pause(){this.paused=true;this.emit('pause')}
 };
}
const audio=item(),play=item(),stop=item(),label=item(),status=item(),moon=item();
const elements={gePlayer:audio,play,geHomeStop:stop,geHomeRadioLink:label,geHomeRadioStatus:status,moon};
let unexpectedNetwork=0,unexpectedAudioElement=0;
const body={classList:cls()};
const document={
 body,hidden:false,
 getElementById(id){return elements[id]||null},
 addEventListener(){},
 createElement(tag){if(tag==='audio')unexpectedAudioElement++;return item()}
};
const timers=new Map();let tid=0;
const ctx=createContext({
 document,window:{},navigator:{onLine:true},location:{href:'https://grandelement.com/'},
 Date,Math,URL,console,
 fetch(){unexpectedNetwork++;throw Error('Homepage radio must not perform an extra probe')},
 setTimeout(fn){const id=++tid;timers.set(id,fn);return id},
 clearTimeout(id){timers.delete(id)},
 setInterval(){return ++tid},clearInterval(){},
 addEventListener(){}
});
new Script(radio,{filename:'website-live.js'}).runInContext(ctx);
assert.equal(audio.src,'https://radio.grandelement.blitz.cloud/stream.mp3');
assert.match(status.textContent,/CONNECTING TO BLITZ/);
assert.equal(body.classList.contains('ge-home-radio-connected'),false);
assert.equal(unexpectedNetwork,0);

audio.emit('canplay');audio.emit('playing');
assert.equal(body.classList.contains('ge-home-radio-ready'),false,
 'Buffer or playing event alone cannot claim verified live audio');
audio.currentTime=1;audio.emit('timeupdate');
audio.currentTime=1.5;audio.emit('timeupdate');
assert.equal(body.classList.contains('ge-home-radio-connected'),true);
assert.equal(body.classList.contains('ge-home-radio-ready'),true);
assert.match(status.textContent,/LIVE ON BLITZ/);

new Script(moonSource,{filename:'moon-live-meter.js'}).runInContext(ctx);
assert.equal(unexpectedAudioElement,0,'Moon opened another stream connection');
assert.equal(unexpectedNetwork,0,'Moon attempted a second network request');
const meter=ctx.window.GE_MOON_RADIO_METER;
assert.equal(typeof meter?.set,'function');
assert.equal(meter.getState().connected,true);
meter.set(.6,true);
assert.equal(moon.dataset.radioMeter,'live');
audio.emit('error');
assert.equal(body.classList.contains('ge-home-radio-ready'),false,'Failed stream cannot appear connected');
assert.match(status.textContent,/BLITZ STREAM NOT DELIVERING AUDIO/);
assert.ok(timers.size>0,'Failure must schedule retry');
stop.emit('click');
assert.equal(ctx.window.GE_HOME_RADIO.playing(),false);
meter.reconnect();
assert.equal(moon.dataset.radioMeter,'fallback');
assert.equal(unexpectedNetwork,0);
console.log('PASS: blue-planet radio connects using one native MP3 player, no independent probes/Moon stream, actual progress gates LIVE, honest retry and STOP.');
