import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = p => fs.readFileSync(new URL('../'+p, import.meta.url),'utf8');
const html = read('radio/index.html');
const base = read('radio/radio-base.css');
const shipCss = read('radio/ship-control-repair.css');
const allCss = [base, shipCss, read('radio/radio-components.css'), read('radio/radio-layout.css'), read('ge-accessibility.css')].join('\n');
const right = html.match(/<div id="shipRightControls"[\s\S]*?<div id="shipHideControl"/)[0];
assert.deepEqual([...right.matchAll(/data-proxy="([^"]+)"/g)].map(m => m[1]),
 ['nextBtn','prevBtn','shuffleBtn','liveBtn','geMusicV5Button','shareBtn']);
assert.match(right,/data-proxy="geMusicV5Button"[^>]*>MUSIC<\/button>/);
assert.match(html,/id="geMusicV5Button"[^>]*aria-expanded="false"/);
assert.match(base,/\.ship-side\{[^}]*grid-auto-rows:minmax\(0,1fr\)/);
assert.doesNotMatch(allCss,/#shipRightControls[^{}]*\{[^}]*grid-(?:row|template-rows)\s*:/);
assert.doesNotMatch(html+allCss,/shipGateTestBtn|shipOwnerActions|shipSunLabBtn/);
assert.match(html,/gateTestBtn\?\.addEventListener\('click',\(\)=>\{\s*if\(!geRadioLocalTestAccess\(\)\)return;/);
assert.match(html,/id="sunLabAdvancedTools" hidden/);
assert.doesNotMatch(allCss,/ge-offline-entitled[^{}]*#accessLaunchBtn\s*\{\s*display:none/);
assert.match(base,/body\.view-ship:not\(\.hud-hidden\):not\(\.ge-eq-overlay\)\s+#bgImage\{display:none\}/);
assert.match(base,/body\.view-ship\{background:#000!important\}/);
assert.match(base,/#shipWindowViewport\{[^}]*overflow:hidden[^}]*clip-path:var\(--ge-ship-window-mask\)/);
assert.match(base,/body\.view-ship #shipStage\{[^}]*aspect-ratio:1672\/941;overflow:hidden/);
assert.doesNotMatch(allCss,/ge-mobile-device[^{}]*#shipWindowBg\{[^}]*display:none/);
assert.match(base,/body\.view-ship\.ge-bg-hidden #shipWindowBg\{visibility:hidden\}/);

// Exercise the actual sync function with a mock mobile/cockpit switch.
const sync = html.match(/function syncBackground\(\)\{[\s\S]*?\n  \}/)[0];
let inShip = false;
const source = {src:'https://example.test/first.gif'}, stageBg={src:''};
const context = vm.createContext({document:{body:{classList:{contains:() => inShip}}}, $:id=>id==='bgImage'?source:null,stageBg});
vm.runInContext(sync,context);
context.syncBackground();
assert.equal(stageBg.src,'');
inShip=true;context.syncBackground();
assert.equal(stageBg.src,source.src);
source.src='https://example.test/second.gif';context.syncBackground();
assert.equal(stageBg.src,source.src);

// Verify the existing single proxy dispatch calls the actual MUSIC control.
const proxyLine = html.split('\n').find(l => l.includes("#shipStage [data-proxy]')")&&l.includes('addEventListener'));
let click,opened=0,synced=0;
const proxy={dataset:{proxy:'geMusicV5Button'},addEventListener:(event,fn)=>{assert.equal(event,'click');click=fn;}};
vm.runInNewContext(proxyLine,{document:{querySelectorAll:()=>[proxy]},$:id=>({click:()=>{assert.equal(id,'geMusicV5Button');opened++;}}),setTimeout:fn=>fn(),syncProxyStates:()=>synced++});
click();assert.equal(opened,1);assert.equal(synced,1);
console.log('Ship controls, permission, clipped background and shared Music proxy contracts passed.');
