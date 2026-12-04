import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const router=await readFile(new URL('../backroom/music-router.js',import.meta.url),'utf8');
const found=router.match(/const changed=\(\)=>\s*([^;]+);/);
assert.ok(found,'Music routing must declare a change detector');
const expression=found[1];
// Execute the actual change expression against both pre- and post-load state.
const detect=new Function('loaded','snapshot','baseSignature','return Boolean('+expression+');');
let called=0;
const snapshot=()=>{called++;return '{"radioSongPaths":["song-a"]}';};
assert.equal(detect(false,snapshot,''),false,'first page load has no unsaved changes');
assert.equal(called,0,'the startup guard must not compare a non-existent published baseline');
const saved='{"radioSongPaths":["song-a"]}';
assert.equal(detect(true,snapshot,saved),false,'unchanged, loaded settings must remain clean');
assert.equal(detect(true,snapshot,'{"radioSongPaths":[]}'),true,
 'after loading, a genuinely changed checkbox must remain protected');
assert.match(router,/if\(changed\(\)&&!force&&!confirm\('Discard unsaved master checkboxes and refresh\?'\)\)return;/,
 'unsaved checkbox changes must still require confirmation on deliberate refresh');
assert.match(router,/if\(token\(\)&&!loaded\)void load\(\);/,
 'a stored session must still initialize the master data automatically');
const html=await readFile(new URL('../backroom/index.html',import.meta.url),'utf8');
const manifest=JSON.parse(await readFile(new URL('../radio/manifest.json',import.meta.url),'utf8'));
assert.equal((html.match(/id="brRouteRefresh"/g)||[]).length,1);
assert.doesNotMatch(html,/id="brRouteRebuild"|id="brRouteRefreshSection"/);
assert.ok(html.indexOf('id="brRouteRefresh"')>html.indexOf('id="brRouteSongSection"')&&html.indexOf('id="brRouteRefresh"')<html.indexOf('id="brRouteMatrix"'));
assert.match(router,/ownerApi\('POST',\{action:'rebuild_manifest'\}\)/);
assert.match(router,/readManifest\(result.commit\|\|'main',false,Number\(result.count\)\)/);
assert.match(router,/if\(await load\(true,manifest\)&&serverReady\)/);
assert.match(router,/audio.currentTime=cue.start_ms\/1000/);
assert.match(router,/audio.currentTime>=cueEnd/);
const source=Object.keys(manifest.cueTracks).find(path=>path.endsWith('/Aether_01-The Journey.mp3'));
assert.ok(manifest.files.includes(source));
const cueFunction=router.slice(router.indexOf('function readCues('),router.indexOf('async function readManifest('));
const readCues=new Function(cueFunction+';return readCues')();
assert.deepEqual(readCues(manifest,source).map(c=>c.start_ms),[0,347250,653250]);
assert.deepEqual(readCues(manifest,'missing.mp3'),[]);
assert.deepEqual(readCues({cueTracks:{[source]:[{title:'I',start_ms:0},{title:'II',start_ms:0}]}},source),[]);
console.log('PASS: one catalog refresh, GitHub revision readback, preserved dirty settings, and verified Journey cue markers');
