import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const manifest=JSON.parse(fs.readFileSync('radio/manifest.json','utf8'));
const durations=JSON.parse(fs.readFileSync('radio/track-durations.json','utf8')).tracks;
const config=JSON.parse(fs.readFileSync('config/site-live.json','utf8'));
const window={};
vm.runInNewContext(fs.readFileSync('config/music-routing.js','utf8'),{window});
const routing=window.GEMusicRouting;
routing.setCueManifest(manifest);
const master=Object.keys(manifest.cueTracks).find(path=>path.endsWith('Aether_01-The Journey.mp3'));
const parts=manifest.cueTracks[master].map(c=>c.store_path);
test('The Journey switches titles at exact markers without separate player paths',()=>{
 for(const [seconds,title] of [[0,'The Journey I'],[347.249,'The Journey I'],[347.25,'The Journey II'],[653.249,'The Journey II'],[653.25,'The Journey III'],[969.22,'The Journey III']])assert.equal(routing.cueAt(master,seconds).title,title);
 assert.deepEqual(Array.from(routing.playerPaths([master,...parts])),[master]);
});
test('Store products are retained, and only Part II is enabled in the Radio Master selection',()=>{
 for(const part of parts){assert(config.music.catalogRouting.storeSongPaths.includes(part));assert(!config.music.catalogRouting.playerSongPaths.includes(part));}
 assert(config.music.catalogRouting.playerSongPaths.includes(master));
 assert(config.music.radioMasterSongPaths.includes(parts[1]));
 assert(!config.music.radioMasterSongPaths.includes(parts[0]));assert(!config.music.radioMasterSongPaths.includes(parts[2]));
 const cue=routing.radioCue(parts[1],path=>durations.find(t=>t.path===path)?.duration_ms);
 assert.equal(cue.master_path,master);assert.equal(cue.cue_start_ms,347250);assert.equal(cue.cue_end_ms,653250);assert.equal(cue.duration_ms,306000);
});
