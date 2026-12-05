import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const native=await readFile('radio-backend/dj.html','utf8');
for(const alias of ['dj/index.html','radio/dj/index.html','radio/ge-dj.html']){
 const html=await readFile(alias,'utf8');
 assert.match(html,/url=https:\/\/radio\.grandelement\.blitz\.cloud\/dj\//);
 assert.doesNotMatch(html,/<iframe|function api\(/);
}
assert.match(native,/const API=location\.origin;/);
assert.doesNotMatch(native,/GE_DJ_CONTROL_BRIDGE|GE_DJ_PUBLISHER|GE WEB ·/);
assert.match(native,/X-GE-DJ-Key/);
assert.match(native,/X-GE-DJ-Device-Token/);
assert.match(native,/id="crossDown"/);
assert.match(native,/id="crossUp"/);
assert.match(native,/let crossSeconds=8/);
assert.match(native,/function syncCrossfadeFromRadio/);
assert.match(native,/\/control\/playlists\/save/);
assert.match(native,/\/control\/custom-mix/);
for(const m of native.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))
 if(!/\bsrc\s*=/.test(m[1])&&m[2].trim())new Function(m[2]);
console.log('PASS: one original BLITZ DJ, three legacy redirects, direct auth and approved crossfade/playlist controls');
