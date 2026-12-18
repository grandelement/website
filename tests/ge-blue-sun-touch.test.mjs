import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html=fs.readFileSync(new URL('../radio/index.html',import.meta.url),'utf8');
const source=html.match(/function classifyGesture\(count,dx,dy,spread,elapsed\)\{[\s\S]*?\n\}/)?.[0];
assert.ok(source,'one gesture classifier');
const classify=Function(source+';return classifyGesture')();
for(const c of [[1,0,0,0,100,"return"],[2,0,0,0,100,"controls"],[2,90,2,0,200,"next"],[2,-90,3,0,200,"previous"],[2,0,-80,0,200,"volumeUp"],[2,0,80,0,200,"volumeDown"],[3,1,1,0,100,"effects"],[4,0,0,0,100,"help"],[2,4,4,60,250,"pinch"],[2,60,60,0,250,"none"],[2,0,0,0,900,"none"],[3,90,2,0,200,"backgroundNext"],[3,-90,3,0,200,"backgroundPrevious"],[3,0,-80,0,200,"effects"],[3,0,80,0,200,"effectPrevious"],[3,60,60,0,250,"none"],[4,80,0,0,200,"none"],[3,0,0,0,900,"none"]])test(c.at(-1)+' '+c.slice(0,-1).join(','),()=>assert.equal(classify(...c.slice(0,-1)),c.at(-1)));
const cycle=html.match(/window\.GECycleSunEffect=\(direction=1\)=>\{[\s\S]*?\n  \};/)?.[0];
test('EQ effect cycles forward and backward with wraparound',()=>{assert.ok(cycle);const getCycle=Function("let sunEnabledModes=new Set(['spectrum']),sunSpectrumBlend=0;const window={};const initializeSunEnabled=()=>{},recordSunUndo=()=>{},isSpectrumMode=m=>m==='spectrum'||m==='rainbow',changeSunEnabled=(m,on)=>on?sunEnabledModes.add(m):sunEnabledModes.delete(m),setSunSpectrumBlend=v=>sunSpectrumBlend=v,modeLabel=m=>m;"+cycle+";return window.GECycleSunEffect")();for(const expected of ["Spectrum — Rainbow","aurora","glow","waterfall","Spectrum — Water"])assert.equal(getCycle(1),expected);for(const expected of ["waterfall","glow","aurora","Spectrum — Rainbow","Spectrum — Water"])assert.equal(getCycle(-1),expected);});

test('second tap instantly reveals HUD without stopping returning Sun',()=>{
 const start=html.indexOf('    if(sunReturning){\n      // A second single tap');
 const finish=html.indexOf('\n    if(!body.classList.contains',start);
 assert.ok(start>=0&&finish>start);
 const branch=html.slice(start,finish);
 const tokens=new Set();let cancelled=0,fade='';
 const run=Function('body','cancelAnimationFrame','HUD_FADE_MS','let sunReturning=true,hudRevealFrame=7,lastActivity=0;'+branch);
 run({style:{setProperty:(k,v)=>{fade=v}},classList:{add:x=>tokens.add(x)}},()=>cancelled++,2000);
 assert.ok(tokens.has('hud-revealing'));assert.equal(cancelled,1);assert.equal(fade,'0ms');
 assert.doesNotMatch(branch,/stopSunMotion|revealHUD\(|setSunBox|syncHiddenSunEffects/);
 assert.match(html,/if\(g.returning\)\{[\s\S]*?classifyGesture\([\s\S]*?==='return'\)window.GEHUD\?\.returnSun\(\)/);
});

const touchCore=Function('window',fs.readFileSync(new URL('../radio/ge-touch-pause.js',import.meta.url),'utf8')+';return window.GETouchPause')({});
function touchHarness(){
 let at=0,id=0,pauses=0,singles=0;
 const timers=new Map();
 const createDoc=()=>{const events=new Map();return {addEventListener(type,fn){if(!events.has(type))events.set(type,[]);events.get(type).push(fn);},emit(type,touches=[],changedTouches=[]){const e={currentTarget:this,touches,changedTouches,cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};for(const fn of events.get(type)||[])fn(e);return e;}}};
 const clock=ms=>{at+=ms;for(const [key,t] of [...timers])if(t.at<=at&&timers.has(key)){timers.delete(key);t.fn();}};
 const api=touchCore.create({pause:()=>pauses++,now:()=>at,setTimer:(fn,ms)=>{timers.set(++id,{at:at+ms,fn});return id;},clearTimer:key=>timers.delete(key)});
 const doc=createDoc(),frame=createDoc();api.bind(doc);api.bind(doc);api.bind(frame);
 const p=(identifier,x=0,y=0)=>({identifier,clientX:x,clientY:y});
 const tap=(target=doc,sun=false)=>{const a=p(1),b=p(2,50);target.emit('touchstart',[a]);target.emit('touchstart',[a,b]);clock(60);const partial=target.emit('touchend',[b],[a]);clock(20);const e=target.emit('touchend',[],[b]);if(sun)api.deferSingle(e,()=>singles++);assert.equal(partial.defaultPrevented,true);assert.equal(e.defaultPrevented,true);return e;};
 return {api,doc,frame,p,tap,clock,counts:()=>[pauses,singles]};
}
test('single two-finger Sun tap retains controls after pair window',()=>{const h=touchHarness();h.tap(h.doc,true);assert.deepEqual(h.counts(),[0,0]);h.clock(560);assert.deepEqual(h.counts(),[0,1]);});
test('two quick two-finger taps pause exactly once and do not open Sun controls',()=>{const h=touchHarness();h.tap(h.doc,true);h.clock(100);h.tap(h.doc,true);h.clock(600);assert.deepEqual(h.counts(),[1,0]);h.tap();h.clock(100);h.tap();assert.deepEqual(h.counts(),[2,0]);});
test('same gesture works in MUSIC document and shares pair state',()=>{const h=touchHarness();h.tap(h.doc);h.clock(100);h.tap(h.frame);assert.deepEqual(h.counts(),[1,0]);h.clock(600);h.tap(h.frame);h.clock(100);h.tap(h.frame);assert.deepEqual(h.counts(),[2,0]);});
test('ordinary single-finger taps and long-separated two-finger taps do not pause',()=>{const h=touchHarness();h.tap();h.clock(600);h.tap();const a=h.p(1);h.doc.emit('touchstart',[a]);assert.equal(h.doc.emit('touchend',[],[a]).defaultPrevented,false);h.tap();h.clock(600);assert.deepEqual(h.counts(),[0,0]);});
test('pinch, swipe, long hold, third finger and cancellation do not pause',()=>{for(const kind of ['pinch','swipe','hold','third','cancel']){const h=touchHarness();h.tap();h.clock(30);let a=h.p(1),b=h.p(2,50);h.doc.emit('touchstart',[a,b]);if(kind==='pinch'){b=h.p(2,85);h.doc.emit('touchmove',[a,b]);}if(kind==='swipe'){a=h.p(1,60);b=h.p(2,110);h.doc.emit('touchmove',[a,b]);}if(kind==='hold')h.clock(700);if(kind==='third')h.doc.emit('touchstart',[a,b,h.p(3,100)]);if(kind==='cancel')h.doc.emit('touchcancel');else h.doc.emit('touchend',[],[a,b]);h.clock(600);assert.deepEqual(h.counts(),[0,0]);}});
test('Radio and Lite route pause through their existing native transports',()=>{assert.match(html,/function requestActiveMusicPause\(\)\{[\s\S]*?requestUserPause\(\);[\s\S]*?geInlineMusicSend\('pause'\)/);assert.match(html,/GERadioTouchPause\?\.bind\(geInlineMusicFrame\.contentDocument\)/);assert.match(html,/touchPause\.deferSingle\(e,\(\)=>action\(kind\)\)/);const lite=fs.readFileSync(new URL('../radio/offline-lite.html',import.meta.url),'utf8');assert.match(lite,/create\(\{pause:pauseMusic\}\)/);assert.match(lite,/pauseStamp===pauseEpoch/);});


test('Center taps select artwork; outside taps still use the existing return flight',()=>{
 assert.match(html,/end\(\);if\(tapped\)window\.GEHUD\?\.centerTap\(\)/);
 assert.match(html,/if\(kind==='return'&&g\.onSun\)\{window\.GEHUD\?\.centerTap\(\);return;\}/);
 assert.match(html,/function centerTap\(\)[\s\S]*?cycleCenterMode\(\)/);
 assert.match(html,/const floatingSunImg=\$\('geFloatingSunImg'\)/);assert.doesNotMatch(html,/geFloatingSunNextImg/);
 assert.match(html,/centerFadeTimer=setTimeout\(show,520\)/,'Only one artwork fades before its source changes');
 const style=fs.readFileSync(new URL('../radio/radio-base.css',import.meta.url),'utf8');
 assert.match(style,/#geFloatingSun img\[data-current="true"\]\{opacity:1\}/);
 assert.match(style,/transition:opacity 500ms ease-in-out/);
});
test('Album entrance reuses live HUD effects and does not reveal the ordinary player',()=>{
 const arrival=fs.readFileSync(new URL('../radio/arrival-scene.js',import.meta.url),'utf8');
 assert.match(arrival,/enterAlbumScreensaver\?\.\(picture\.src,planet\.getBoundingClientRect\(\)/);
 assert.match(arrival,/if\(!albumHandoff\)root\.GEHUD\?\.show\(\)/);
 assert.match(html,/function enterAlbumScreensaver\(cover,rect,duration\)\{[\s\S]*?centerArtworkMode='album'[\s\S]*?body\.classList\.add\('hud-hidden'\);syncHiddenSunEffects\(\)/);
});


test('Center scaling affects artwork and origin, not live effect container',()=>{
 assert.match(html,/sun\.style\.setProperty\('--ge-center-art-scale',String\(scale\)\)/);
 assert.match(html,/centerOriginScale\(\)/);
 assert.match(html,/const baseRadius=46\*centerRadiusFactor\(\)/);
 assert.match(html,/centerModes=\['album','sun','body','comet','effects'\]/);
 assert.match(html,/if\(scale<\.015\)scale=0/);assert.match(html,/if\(g\.max===2&&!g\.returning&&g\.spread>0\)/);
});

 test('Actual center cycle wraps through five approved states including no image',()=>{
 const s=html.slice(html.indexOf('const centerModes='),html.indexOf('  function syncCenterArtwork(){'));
 const run=new Function('syncCenterArtwork',"let centerArtworkMode='album';"+s+";return cycleCenterMode;")(()=>{});
 assert.deepEqual(Array.from({length:5},()=>run()),['Blue Sun','GE body / ship','Soul comet','No image / Pure EQ','Album artwork']);
 });

 test('Removed rectangular artwork, reachable close and explicit single-tap instructions',()=>{assert.doesNotMatch(html.slice(html.indexOf('const centerCutouts='),html.indexOf('function centerOriginScale()')), /ge-images\/img\/logo\.png/);assert.match(html,/id="geSunTouchHelpClose" aria-label="Close Blue Sun controls"/);assert.match(html,/Single tap center: change artwork/);});

test('Empty artwork is hidden and transparent logos are not clipped',()=>{assert.match(html,/img\.hidden=true;img\.removeAttribute\('src'\);delete img\.dataset\.artMode/);assert.match(html,/ge-logo-3-transparent\.png/);const style=fs.readFileSync(new URL('../radio/radio-base.css',import.meta.url),'utf8');assert.match(style,/object-fit:contain;border-radius:0;box-shadow:none/);});
