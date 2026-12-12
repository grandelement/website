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

test('second tap starts HUD fade without stopping returning Sun',()=>{
 const start=html.indexOf('    if(sunReturning){\n      // A second single tap');
 const finish=html.indexOf('\n    if(!body.classList.contains',start);
 assert.ok(start>=0&&finish>start);
 const branch=html.slice(start,finish);
 const tokens=new Set();let cancelled=0,fade='';
 const run=Function('body','cancelAnimationFrame','HUD_FADE_MS','let sunReturning=true,hudRevealFrame=7,lastActivity=0;'+branch);
 run({style:{setProperty:(k,v)=>{fade=v}},classList:{add:x=>tokens.add(x)}},()=>cancelled++,2000);
 assert.ok(tokens.has('hud-revealing'));assert.equal(cancelled,1);assert.equal(fade,'2000ms');
 assert.doesNotMatch(branch,/stopSunMotion|revealHUD\(|setSunBox|syncHiddenSunEffects/);
 assert.match(html,/if\(g.returning\)\{[\s\S]*?classifyGesture\([\s\S]*?==='return'\)window.GEHUD\?\.returnSun\(\)/);
});
