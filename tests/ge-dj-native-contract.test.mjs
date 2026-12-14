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
assert.match(native,/id="idCrossDown"/);
assert.match(native,/id="idCrossUp"/);
assert.match(native,/station_id_seconds/);
const backend=await readFile('radio-backend/control-server.py','utf8');
const startup=await readFile('radio-backend/start-radio.sh','utf8');
const backroom=await readFile('backroom/index.html','utf8');
assert.match(backend,/station_id_crossfade_seconds/);
assert.match(startup,/crossfade\(duration=8\., fade_in=8\., fade_out=8\., smart=false/);
assert.match(backroom,/id="brCatalogLiveRadio"/);
assert.match(backroom,/geDJApi\('\/control\/crossfade'/);
assert.match(backroom,/geDJApi\('\/control\/reorder'/);
assert.match(backroom,/geDJApi\('\/control\/replace'/);
assert.match(native,/let crossSeconds=8/);
assert.match(native,/function syncCrossfadeFromRadio/);
assert.match(native,/\/control\/playlists\/save/);
assert.match(native,/\/control\/custom-mix/);
for(const m of native.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi))
 if(!/\bsrc\s*=/.test(m[1])&&m[2].trim())new Function(m[2]);
console.log('PASS: one original BLITZ DJ, three legacy redirects, direct auth and approved crossfade/playlist controls');
