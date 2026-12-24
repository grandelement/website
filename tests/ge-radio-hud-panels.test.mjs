import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('radio/index.html'),css=read('radio/radio-base.css'),worker=read('radio/sw.js');
const fade=css.match(/body\.view-player :is\([^\n]+\)\{\s*transition:opacity[^}]+\}/)?.[0];
const hidden=css.match(/body\.view-player\.hud-hidden:not\(\.hud-revealing\) :is\([^\n]+\)\{[^}]+\}/)?.[0];
assert.ok(fade&&hidden,'one shared HUD fade contract');
for(const rule of [fade,hidden]){
 assert.ok(rule.includes('#geDesktopUtilityStrip > *'),'painted panels fade instead of only individual buttons');
 assert.ok(rule.includes('.wrap > :not(header,#geDesktopUtilityStrip)'));
 assert.ok(!rule.includes('#geFloatingSun'),'preserve the floating Sun');
}
assert.match(hidden,/opacity:0!important;visibility:hidden!important;pointer-events:none!important/);
assert.match(hidden,/transition-delay:0s,var\(--ge-hud-fade-duration,2s\)/);
assert.match(fade,/visibility 0s linear/);
assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\s*body\.view-player :is\([^\n]+\)\{\s*transition-duration:0s!important;transition-delay:0s!important/);
const strip=html.slice(html.indexOf('<div id="geDesktopUtilityStrip">'),html.indexOf('<!-- geDesktopUtilityStrip;'));
for(const id of ['geBgQuickRow','bgGroup','bottomActions','geRadioDataBar'])assert.ok(strip.includes('id="'+id+'"'));
assert.match(html,/radio-base\.css\?v=20261224-hud-panels/);
assert.match(worker,/const VERSION='\d{4}\.\d{2}\.\d{2}-radio-[\w-]+'/);
assert.match(read('radio/radio-layout.css'),/\.ge-sun-motion-trace\{/);
assert.match(html,/function clearTrail\(\)/);
console.log('PASS: complete HUD panel fade and paint removal, reduced motion, reveal geometry, and intentional Sun tracer contract.');
