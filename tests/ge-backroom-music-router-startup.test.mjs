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
// Execute the actual refresh controller: canceled, successful and failed.
const refreshCode=router.slice(router.indexOf('async function refreshCatalog(){'),router.indexOf('// Existing station and playlist controls'));
assert.ok(refreshCode.startsWith('async function refreshCatalog(){'));
const controls={brRouteRefresh:{disabled:false},brRouteSave:{disabled:false}};
let dirty=true,allowDiscard=false,publisherCalls=0,readCalls=0,loadCalls=0,fail=false,lastStatus='',preserved=false;
const fixture={files:['ge-music/music/fixture.mp3']};
const harness=new Function('$','changed','confirm','ownerApi','readManifest','closeCuePreview','load','status','updateCount','entries',
 'let busy=false,serverReady=true;'+refreshCode+';return {refresh:refreshCatalog,state:()=>({busy,serverReady})};')(
 id=>controls[id],()=>dirty,()=>allowDiscard,
 async(method,body)=>{publisherCalls++;assert.equal(method,'POST');assert.equal(body.action,'rebuild_manifest');if(fail)throw Error('Publisher unavailable');return {commit:'fixture-sha',count:1,unchanged:false};},
 async(ref,allowPublished,count)=>{readCalls++;assert.equal(ref,'fixture-sha');assert.equal(allowPublished,false);assert.equal(count,1);return fixture;},
 ()=>{},async(force,data)=>{loadCalls++;assert.equal(force,true);assert.equal(data,fixture);dirty=false;return true;},
 message=>{lastStatus=message},keep=>{preserved=keep},fixture.files
);
await harness.refresh();
assert.equal(publisherCalls,0,'canceling a dirty refresh must not contact GitHub');
assert.equal(loadCalls,0);
assert.equal(dirty,true);
allowDiscard=true;
await harness.refresh();
assert.equal(publisherCalls,1);assert.equal(readCalls,1);assert.equal(loadCalls,1);
assert.match(lastStatus,/GITHUB CATALOG UPDATED/);
assert.equal(harness.state().busy,false);
assert.equal(controls.brRouteRefresh.disabled,false);
assert.equal(preserved,true);
dirty=true;fail=true;
await harness.refresh();
assert.equal(loadCalls,1,'failed scan cannot replace visible selections');
assert.equal(dirty,true);
assert.match(lastStatus,/REFRESH FAILED.*Existing choices retained/);
assert.equal(harness.state().serverReady,false,'require re-verification before saving');
assert.equal(controls.brRouteRefresh.disabled,false);
assert.match(router,/if\(token\(\)&&!loaded\)void load\(\);/,
 'a stored session must still initialize the master data automatically');
const html=await readFile(new URL('../backroom/index.html',import.meta.url),'utf8');
const manifest=JSON.parse(await readFile(new URL('../radio/manifest.json',import.meta.url),'utf8'));
assert.equal((html.match(/id="brRouteRefresh"/g)||[]).length,1);
assert.doesNotMatch(html,/id="brRouteRebuild"|id="brRouteRefreshSection"/);
const header=html.match(/<div class="brHeaderRow">[\s\S]*?<\/header>/)[0];
assert.match(header,/<button[^>]+id="brRouteRefresh"[^>]*>UPDATE<\/button>/);
assert.doesNotMatch(html.slice(html.indexOf('id="brRouteSongSection"'),html.indexOf('id="brRouteAppearanceSection"')),/id="brRouteRefresh"/);
assert.match(html,/if\(catalogUpdate\)headerRow\.append\(catalogUpdate\);\s*if\(topSave\)headerRow\.append\(topSave\);/);
assert.doesNotMatch(html,/catalogUpdate\.hidden\s*=/);
assert.doesNotMatch(header,/<button[^>]+id="brRouteRefresh"[^>]*\bhidden\b/);
assert.match(html,/if\(id==='brRouteStatus'\)header\.append\(slot\)/);
const saveCenter=await readFile(new URL('../backroom/save-center.js',import.meta.url),'utf8');
assert.doesNotMatch(saveCenter,/button\.hidden\s*=/);
assert.doesNotMatch(saveCenter,/current==='radio'&&window\.GE_BACKROOM_RADIO_SECTION\?\.\(\)==='advanced'\)\{show\(/);
assert.match(saveCenter,/return trigger\('brRouteSave','MUSIC CATALOG ROUTING','GITHUB','brRouteStatus'\)/);
assert.match(router,/ownerApi\('POST',\{action:'rebuild_manifest'\}\)/);
assert.match(router,/readManifest\(result.commit\|\|'main',false,Number\(result.count\)\)/);
assert.match(router,/if\(await load\(true,manifest\)&&serverReady\)/);
assert.match(router,/audio.currentTime=cue.start_ms\/1000/);
assert.match(router,/audio.currentTime>=cueEnd/);
const source=Object.keys(manifest.cueTracks).find(path=>path.endsWith('/Aether_01-The Journey.mp3'));
assert.ok(manifest.files.includes(source));
const cueFunction=router.slice(router.indexOf('function readCues('),router.indexOf('async function readManifest('));
const cueWindow={};new Function('window',await readFile(new URL('../config/music-routing.js',import.meta.url),'utf8'))(cueWindow);
const readCues=new Function('shared',cueFunction+';return readCues')(cueWindow.GEMusicRouting);
assert.deepEqual(readCues(manifest,source).map(c=>c.start_ms),[0,347250,653250]);
assert.deepEqual(readCues(manifest,'missing.mp3'),[]);
assert.deepEqual(readCues({cueTracks:{[source]:[{title:'I',start_ms:0},{title:'II',start_ms:0}]}},source),[]);
console.log('PASS: one catalog refresh, GitHub revision readback, preserved dirty settings, and verified Journey cue markers');

const views=html.match(/<nav id="brRouteViews"[\s\S]*?<\/nav>/)[0];
assert.deepEqual([...views.matchAll(/data-route-view="([^"]+)"/g)].map(x=>x[1]),['radio','player','store','storeAlbums']);
const songs=html.slice(html.indexOf('id="brRouteSongSection"'),html.indexOf('id="brRouteAppearanceSection"'));
const live=html.slice(html.indexOf('id="brRouteAdvancedSection"'),html.indexOf('id="brGeneralPublicAccess"'));
assert.doesNotMatch(songs,/id="brCatalogLiveRadio"/);
assert.match(live,/id="brCatalogLiveRadio"/);
assert.doesNotMatch(live,/id="brRouteRadioAux"|id="brRoutePlaylistRadio"/);
assert.ok(songs.indexOf('id="brRoutePlaylistLoad"')<songs.indexOf('id="brRouteSearch"'));
assert.ok(songs.indexOf('id="brRoutePlaylistSave"')<songs.indexOf('id="brRouteSearch"'));
assert.match(router,/routingCheckbox\('frontAlbums',\[album\]/);
assert.match(router,/routingCheckbox\('storeAlbums',\[album\]/);
assert.match(router,/GE_BACKROOM_SAVE_CATALOG_PLAYLIST/);
