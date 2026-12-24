import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('radio/index.html'),base=read('radio/radio-base.css'),css=read('radio/radio-components.css'),music=read('radio/ge-music-v5.js');
const source=html.slice(html.indexOf('  function clearCenterArtworkFade(){'),html.indexOf('  function centerHit('));
function harness({reduced=false}={}){
 const loads=[],frames=[],timers=new Map(),children=[];let seq=0;
 function image(src=''){
  const attrs=new Map(src?[['src',src],['id','geFloatingSunImg']]:[]);
  return {dataset:{current:src?'true':'false',artMode:'album'},hidden:!src,
   get src(){return attrs.get('src')||''},set src(v){attrs.set('src',v)},
   getAttribute:k=>attrs.get(k)||null,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),
   cloneNode(){const c=image(this.src);c.dataset={...this.dataset};return c;},
   remove(){const i=children.indexOf(this);if(i>=0)children.splice(i,1);}
  };
 }
 const url='https://example.test/album.jpg',img=image(url);children.push(img);
 const floatingSun={dataset:{},insertBefore(out,anchor){children.splice(children.indexOf(anchor),0,out)}};
 const ctx={floatingSun,floatingSunImg:img,sunArt:image('https://example.test/sun.jpg'),
  centerCutouts:{body:'https://example.test/body.png',comet:'https://example.test/comet.png'},
  centerArtworkMode:'album',centerArtworkPending:'',centerArtworkSettled:'album|'+url,centerArtworkRevision:0,
  centerFadeTimer:0,centerArtworkOutgoing:null,centerArtworkTransitioning:false,
  currentAlbumCover:()=>url,URL,location:{href:'https://example.test/radio/'},document:{hidden:false},
  matchMedia:()=>({matches:reduced}),getComputedStyle:()=>({getPropertyValue:()=> '650ms'}),
  Image:class{set src(v){loads.push(this);this.url=v;}},
  requestAnimationFrame:f=>frames.push(f),setTimeout:(f,ms)=>{assert.equal(ms,710);timers.set(++seq,f);return seq;},clearTimeout:i=>timers.delete(i)};
 vm.runInNewContext(source,ctx);
 return {ctx,img,children,loads,select(mode){ctx.centerArtworkMode=mode;ctx.syncCenterArtwork();},frames(){while(frames.length)frames.shift()();},
  finish(){const callbacks=[...timers.values()];timers.clear();callbacks.forEach(f=>f());}};
}
let h=harness();
h.select('sun');assert.equal(h.img.src,'https://example.test/album.jpg','keep previous art while loading');
h.loads[0].onload();assert.equal(h.children.length,2);assert.equal(h.children[0].dataset.current,'true');
assert.equal(h.children[0].getAttribute('id'),null,'no duplicate authoritative DOM ID');
assert.equal(h.img.dataset.preparing,'true');
h.frames();assert.equal(h.img.dataset.current,'true');assert.equal(h.children[0].dataset.current,'false','both sides fade on the same frame');
h.select('body');h.select('comet');assert.equal(h.loads.length,1,'rapid requests coalesce instead of accumulating layers');
h.finish();assert.equal(h.children.length,1);assert.equal(h.loads[1].url,'https://example.test/comet.png');
h.loads[1].onload();h.frames();h.finish();assert.equal(h.img.src,'https://example.test/comet.png');assert.equal(h.children.length,1);
h.select('effects');h.frames();assert.equal(h.img.dataset.current,'false');assert.equal(h.img.hidden,false,'fade before hiding');
h.finish();assert.equal(h.img.hidden,true);assert.equal(h.img.src,'');
h.select('body');h.loads.at(-1).onerror();assert.equal(h.img.hidden,true,'failed image never paints broken icon');
h=harness();h.select('sun');h.loads[0].onload();h.frames();h.ctx.clearCenterArtworkFade();h.finish();assert.equal(h.children.length,1,'HUD reveal removes outgoing art');
h=harness({reduced:true});h.select('sun');h.loads[0].onload();assert.equal(h.children.length,1);assert.equal(h.img.src,'https://example.test/sun.jpg');
h=harness();h.select('sun');h.loads[0].onerror();assert.equal(h.img.src,'https://example.test/album.jpg','failed load keeps healthy icon');
assert.match(base,/--ge-icon-fade:650ms/);
assert.match(base,/data-current="true"\]\{opacity:var\(--ge-sun-art-opacity,1\)\}/);
const transparency=read('radio/sun-lab-transparency.css');
assert.doesNotMatch(transparency,/#geFloatingSunImg\s*\{[^}]*opacity:/,'transparency must not override the artwork fade');
assert.match(transparency,/#geFloatingSun > img\{position:absolute;z-index:4/,'both artwork layers align on the same plane');assert.match(base,/data-preparing="true"\]\{opacity:0;transition:none\}/);
assert.doesNotMatch(base,/geSunControlReveal/,'no competing staggered control fade');
assert.match(css,/--ge-dialog-fade:320ms/);assert.match(css,/display var\(--ge-dialog-fade\) allow-discrete,overlay/);
assert.match(css,/@starting-style\{/);assert.match(css,/\[open\]::backdrop\{opacity:1\}/);
assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{:root\{--ge-dialog-fade:0ms\}\}/);
assert.match(css,/body:not\(\.ge-music-v5-open\) #geMusicV5Host\{pointer-events:none\}/);
assert.match(music,/host\.style\.display='block';host\.inert=false/);assert.match(music,/host\.inert=true;host\.style\.display='none'/);
assert.match(music,/musicWindow\.inert=albumUniverseActive/);assert.match(music,/universe\.inert=!albumUniverseActive/);
assert.match(html,/\[role="dialog"\]\[aria-modal="true"\]:not\(\[hidden\]\):not\(\[inert\]\)/,'closed persistent preview is not a foreground modal');
assert.match(html,/radio-base\.css\?v=20261224-smooth-fades/);assert.match(html,/radio-components\.css\?v=20261224-smooth-fades/);assert.match(html,/ge-music-v5\.js\?v=20261224-smooth-fades/);
assert.match(html,/sun-lab-transparency\.css\?v=20261224-smooth-fades/);
assert.match(read('radio/sw.js'),/2026\.12\.24-radio-smooth-fades/);
console.log('PASS: preloaded overlap, latest-request coalescing, no-image and failure handling, cleanup, reduced motion and shared dialog state transitions.');
