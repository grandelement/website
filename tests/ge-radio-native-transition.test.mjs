import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const gain=fs.readFileSync('radio/ge-gate-audio.js','utf8'),html=fs.readFileSync('radio/index.html','utf8');
const fn=gain.match(/function trackEnvelope\(time,duration,seconds\)\{[\s\S]*?\n  \}/)[0];
const envelope=Function(fn+';return trackEnvelope')();
for(const a of [[0,100,4,0],[2,100,4,0.5],[4,100,4,1],[96,100,4,1],[98,100,4,0.5],[100,100,4,0],[2,4,4,1],[5,100,0,1]])test('Native edge envelope '+a.join(','),()=>assert.equal(envelope(...a.slice(0,3)),a[3]));
test('Native master advances only on ended and wraps',()=>{const fn=html.match(/function radio2PlaybackSlot\(advance=false\)\{[\s\S]*?\n\}/)[0];const x=Function("const radio2={kind:'master',index:1,program:{tracks:[{title:'A'},{title:'B'},{title:'C'}]}},audio={currentTime:42},radio2Current=()=>({index:0,seconds:12});"+fn+";return {radio2,calc:radio2PlaybackSlot}")();assert.equal(x.calc().index,1);assert.equal(x.calc().seconds,42);assert.equal(x.calc(true).index,2);assert.equal(x.calc(true).seconds,0);x.radio2.index=2;assert.equal(x.calc(true).index,0);});
