import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script,createContext} from 'node:vm';

const router=await readFile(new URL('../backroom/music-router.js',import.meta.url),'utf8');
const backroom=await readFile(new URL('../backroom/index.html',import.meta.url),'utf8');
const css=await readFile(new URL('../backroom/music-router.css',import.meta.url),'utf8');
const manifest=JSON.parse(await readFile(new URL('../radio/manifest.json',import.meta.url),'utf8'));
const publisher=await readFile(new URL('../backroom/publisher-worker.js',import.meta.url),'utf8');
new Script(router,{filename:'music-router.js'});
assert.match(backroom,/id="brPlaylistName"/);
assert.match(backroom,/id="brPlaylistSongs" open><summary id="brPlaylistSongsSummary" class="brVisuallyHidden">SONGS/);
assert.match(backroom,/id="brPlaylistSave"/);
assert.match(backroom,/id="brPlaylistOpenList"/);
assert.doesNotMatch(backroom,/id="brRoutePlaylistQuick"|id="brRoutePlaylistColumn"/);
assert.match(css,/brPlaylistAlbumExpand/);
assert.match(router,/line\.className='brPlaylistSongRow'/,'Catalog and Playlist share song rows');
assert.match(router,/head\.className='brPlaylistAlbumHead'/,'Catalog and Playlist share album rows');
assert.match(router,/master\.className='brPlaylistAlbumHead brPlaylistMaster'/,'Catalog uses the same master row');
assert.match(router,/head\.append\(title,routingCheckbox/,'Catalog checkbox follows album title');
assert.match(router,/line\.append\(label,routingCheckbox/,'Catalog checkbox follows song title');
assert.match(router,/viewFields=\{radio:'radioSongPaths',player:'playerSongPaths',store:'storeSongPaths',storeAlbums:'storeAlbums',front:'frontAlbums'\}/,'Every existing destination remains independently editable');
assert.doesNotMatch(backroom,/#backroomMain #brGeneralPublicAccess\{\s*display:block!important/,'No conflicting rule exposes unrelated controls');
assert.match(publisher,/if\(action==='save'\)/);
assert.match(backroom,/async function githubPlaylistAction/);
assert.match(backroom,/const reloaded=await refreshPlaylists\(true\)/);
assert.match(router,/\.sort\(songOrder\)/);

const required=(pattern,label)=>{
 const m=router.match(pattern);assert.ok(m,'Missing '+label);return m[0];
};
const comparatorParts=[
 required(/const ORDER=\[[^\n]+\];/,'album order'),
 required(/const order=\(a,b\)=>\{[^\n]+\};/,'album comparator'),
 required(/const trackNumber=path=>\{[\s\S]*?\n\};/,'track number parser'),
 required(/const songOrder=\(a,b\)=>[\s\S]*?;/,'song comparator')
].join('\n');
const compare=new Function('rows',comparatorParts+'\nreturn rows.sort(songOrder);');
const files=manifest.files.filter(p=>p.startsWith('ge-music/music/'));
const rows=files.map(path=>{
 const album=(path.split('/')[2]||'').replace(/^Grand Element - (?:\d{4} - )?/,'');
 return {path,album,title:path.split('/').pop()};
});
const ordered=compare([...rows].reverse());
const albums=[...new Set(ordered.map(r=>r.album))];
assert.equal(albums[0],'Fundamental Groove','first album is earliest');
assert.equal(albums.at(-1),'Singles','non-chronological Singles stays last');
assert.ok(albums.indexOf('Intergy')<albums.indexOf('Love'));
assert.ok(albums.indexOf('Love')<albums.indexOf('Aether'));
const intergy=ordered.filter(r=>r.album==='Intergy').map(r=>r.path);
assert.ok(intergy.length>=10,'Intergy songs are in the published manifest');
const trackNums=intergy.map(p=>Number(p.split('/').pop().match(/_(\d+)[_-]/)?.[1]||0));
assert.deepEqual(trackNums,[...trackNums].sort((a,b)=>a-b),
 'Intergy track titles must display in numbered album order, not alphabetically');
assert.ok(ordered.findIndex(r=>r.path.includes('Intergy_02_Intergy'))<
 ordered.findIndex(r=>r.path.includes('Intergy_09_Creature')));
const triples=ordered.filter(r=>r.album==='Fundamental Groove').slice(0,3).map(r=>r.title);
assert.deepEqual(triples,[
 'Fundamental Groove_01_Intro.mp3',
 'Fundamental Groove_02_Prelude.mp3',
 'Fundamental Groove_03_Daydream.mp3'
]);

// Execute the existing independent playlist save with an inert GitHub backend.
const a=backroom.indexOf('  async function savePlaylist(){');
const b=backroom.indexOf('  async function deletePlaylist(',a);
assert.ok(a>0&&b>a);
const selected=ordered.filter(r=>r.album==='Intergy').slice(0,3).map(r=>r.path);
const fields={brPlaylistName:{value:'Album Sequence Test'},brPlaylistSongs:{open:false},brPlaylistSave:{disabled:false}};
let status='',writes=0,reads=0,saved=null;
const ctx=createContext({
 console,Set,JSON,
 playlists:[],playlistTracks:selected.map(track_path=>({track_path,track_title:track_path,album:'Intergy'})),
 playlistEditingId:'',selectedViewPlaylistId:'',
 $:id=>fields[id],authReady:()=>true,confirm:()=>true,
 playlistStatus:message=>{status=message},
 editPlaylist:()=>{},renderPlaylistViewer:()=>{},renderTrackList:()=>{},renderDJAlbumChoices:()=>{},
 window:{},
 githubPlaylistAction:async body=>{
  writes++;assert.equal(body.action,'save');assert.equal(body.playlist.public,false);
  assert.deepEqual(Array.from(body.playlist.tracks,t=>t.track_path),selected);
  saved={id:'playlist_fixture',name:body.playlist.name,metadata_json:JSON.stringify({public:false}),tracks:body.playlist.tracks};
  return {id:saved.id,commit_sha:'commit_saved'};
 },
 refreshPlaylists:async preferPublisher=>{
  reads++;assert.equal(preferPublisher,true);ctx.playlists=[saved];return true;
 }
});
new Script(backroom.slice(a,b)+'\nthis.performSave=savePlaylist;').runInContext(ctx);
await ctx.performSave();
assert.equal(writes,1);assert.equal(reads,1);
assert.match(status,/SAVED & VERIFIED IN GITHUB/);
assert.equal(ctx.playlistEditingId,'playlist_fixture');
assert.match(backroom,/expandedPlaylistAlbums\.has\(album\)/);
assert.match(backroom,/albumBox\.indeterminate=count>0&&count<allAlbum\.length/);
assert.match(backroom,/if\(next\)expandedPlaylistAlbums\.add\(album\);else expandedPlaylistAlbums\.delete\(album\)/);
assert.doesNotMatch(router,/function saveCheckedPlaylist|function loadSavedPlaylistIntoCheckboxes/);
console.log('PASS: chronological album and numbered song order, dedicated save/readback, collapsed album picker, no competing playlist editor');

 
// Visibility is a metadata change, not a load, delete or a draft replacement.
const vStart=backroom.indexOf('  async function updatePlaylistVisibility(');
const vEnd=backroom.indexOf('  function renderPlaylistChooser()',vStart);
const rStart=backroom.indexOf('  async function refreshPlaylists(');
const rEnd=backroom.indexOf('  async function savePlaylist()',rStart);
const source={id:'relax-fixture',name:'Relax',tracks:selected.map(track_path=>({track_path})),metadata_json:'{"public":false}'};
let registry=[source],draft=['unsaved-song'],loads=0,draws=0,ownerReads=0,directReads=0,visibilityWrites=0,failRead=false;
const chooser={hidden:false},choiceFields={brPlaylistChoices:chooser,brDJPlaylistStatus:{textContent:''}};
const vctx=createContext({
 console,Set,JSON,playlistVisibilityBusy:false,playlistReadGeneration:0,playlists:[source],
 playlistEditingId:'',playlistLoaded:true,accessDJLoaded:true,accessDJError:'',
 $:id=>choiceFields[id],authReady:()=>true,confirm:()=>true,playlistStatus:m=>{status=m},
 playlistCopy:p=>({...p,public:JSON.parse(p.metadata_json).public}),
 showPlaylistChoices:()=>{draws++},renderPlaylistChooser:()=>{draws++},
 playlistHasUnsavedEdits:()=>true,editPlaylist:()=>{loads++;draft=[]},
 renderPlaylistViewer:()=>{},renderCatalog:()=>{},renderDJAlbumChoices:()=>{},
 accessPlaylistOptions:()=>{},renderAccessCodes:()=>{},applyDJAccessPlaylists:()=>{},window:{},
 directGithubPlaylistRead:async()=>{directReads++;return {items:[]}},
 githubPlaylistAction:async body=>{
   if(body){visibilityWrites++;assert.equal(body.action,'save');assert.equal(body.playlist.id,source.id);
     assert.deepEqual(Array.from(body.playlist.tracks,t=>t.track_path),selected);
     registry=[{...source,metadata_json:JSON.stringify({public:body.playlist.public})}];
     return {id:source.id,commit_sha:'visibility_commit'};
   }
   ownerReads++;if(failRead)throw Error('Owner read offline');return {items:registry};
 }
});
new Script(backroom.slice(vStart,vEnd)+backroom.slice(rStart,rEnd)+'\nthis.changeVisibility=updatePlaylistVisibility;this.reload=refreshPlaylists;').runInContext(vctx);
assert.equal(await vctx.changeVisibility(source.id,true),true);
assert.equal(JSON.parse(vctx.playlists[0].metadata_json).public,true);
assert.equal(vctx.playlists[0].id,source.id);assert.equal(vctx.playlists[0].tracks.length,selected.length);
assert.equal(loads,0);assert.deepEqual(draft,['unsaved-song']);assert.equal(chooser.hidden,false);
assert.ok(draws>0);assert.equal(ownerReads,1);assert.equal(directReads,0);
assert.equal(await vctx.reload(),true);assert.equal(vctx.playlists.length,1);assert.equal(directReads,0);
failRead=true;
assert.equal(await vctx.reload(),false);assert.equal(vctx.playlists.length,1);assert.equal(chooser.hidden,false);
assert.equal(visibilityWrites,1);
console.log('PASS: visibility save uses owner readback, keeps playlist ID and track order, preserves draft/chooser and retains registry during read failure');

// Execute the canonical draft order helper, including unavailable duration data.
const sortA=backroom.indexOf('  function orderPlaylistDraft('),sortB=backroom.indexOf('  async function arrangePlaylist(',sortA);
const sortDraft=new Function(backroom.slice(sortA,sortB)+';return orderPlaylistDraft')();
const mix=[{track_path:'b',album:'A',track_title:'Beta'},{track_path:'c',album:'A',track_title:'Gamma',_excluded:true},{track_path:'a',album:'B',track_title:'Alpha'}];
assert.deepEqual(sortDraft(mix,'album',new Map([['a',0],['b',1],['c',2]])).map(t=>t.track_path),['a','b','c']);
assert.deepEqual(sortDraft(mix,'title',new Map()).map(t=>t.track_path),['a','b','c']);
assert.deepEqual(sortDraft(mix,'title-desc',new Map()).map(t=>t.track_path),['c','b','a']);
assert.match(backroom,/<option value="title-desc">TITLE Z–A<\/option>/);
assert.deepEqual(sortDraft(mix,'duration-desc',new Map(),new Map([['a',100],['b',200]])).map(t=>t.track_path),['b','a','c']);
assert.deepEqual(sortDraft(mix,'variety',new Map()).map(t=>t.album),['A','B','A']);
assert.equal(mix[1]._excluded,true);assert.equal(mix[0].track_path,'b');
assert.match(backroom,/id="brPlaylistEdit"/);assert.doesNotMatch(backroom,/id="brMusicSongView"/);
console.log('PASS: one EDIT mode, arrangement commands preserve draft membership and unknown durations');
