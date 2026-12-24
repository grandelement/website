import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const read = p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const lite=read('radio/offline-lite.html'),preview=read('radio/preview-lab.html');
assert.match(lite,/<h1>Grand Element Radio<\/h1>/);
assert.doesNotMatch(lite,/RADIO \/ MUSIC|ON THIS DEVICE|<select id="songs"/);
assert.match(lite,/main\{width:100%/);
assert.match(lite,/main\[data-picker\]>\.controls/);
assert.match(lite,/id="savedSongs"/);
assert.match(lite,/picker\(\);controls\(\);void load\(i,true\)/);
assert.match(lite,/preview-lab\.html\?embed=lite/);
assert.match(lite,/ge-radio-music-playback-started'\)picker\(\)/);
assert.match(preview,/if\(GE_LITE_MUSIC_EMBED\)void loadLiteMusicCatalog\(\);\s*else\{void loadCompleteMusicCatalog\(\);void loadPublicPlaylists\(\);\}/);
assert.match(preview,/window\.GEPlayLibraryQueue\(queue,path,list\.name\)/);
assert.match(preview,/grant\?\.restricted\?list\.paths\.filter\(p=>grant\.allowed\.includes\(p\)\)/);
assert.doesNotMatch(preview,/<select id="liteSong"/);
assert.match(preview,/if\(GE_LITE_MUSIC_EMBED\)\{try\{window\.parent\.GELiteMusic\?\.beforePlay/);
// Execute the catalog selector with synthetic names and test the existing protected queue handoff.
const code=preview.slice(preview.indexOf('async function loadLiteMusicCatalog(){'),preview.indexOf('if(GE_LITE_MUSIC_EMBED)void loadLiteMusicCatalog();'));
function node(){return {children:[],value:'',disabled:true,events:{},replaceChildren(...items){this.children=items;this.value=items[0]?.value||''},append(x){this.children.push(x)},addEventListener(e,fn){this.events[e]=fn}}}
const nodes={litePlaylist:node(),liteSongRows:node(),liteOrder:node()};
const [a,b,c]=['a','b','c'].map(s=>'ge-music/music/Example/'+s+'.mp3');
const manifest={files:[a,b,c]},registry={playlists:[{id:'1',name:'Bangers',visibility:'public',songs:[b,a]},{id:'2',name:'Private',visibility:'private',songs:[c]}]};
let grant=null;const plays=[];
const context=vm.createContext({
 window:{parent:{GELiteMusic:{manifest:async()=>manifest}},GESetMusicQueueShuffle(){},GEPlayLibraryQueue:(...args)=>plays.push(args)},
 fetch:async p=>({ok:true,json:async()=>p.includes('site-live')?{music:{catalogRouting:{playerSongPaths:[a,b]}}}:registry}),
 cueRouting:()=>({setCueManifest(){},isStoreOnly:()=>false,resolve:routing=>({routing})}),cleanMusicPath:x=>x,
 trackFromMusicPath:path=>({path,title:path.slice(-5),album:'Example'}),valid:()=>true,catalogTrackByPath:null,
 readPersonalPlaylists:()=>[],musicSession:()=>grant,musicNotice(){},geRadioEmbedNotify(){},
 $:id=>nodes[id],Option:class{constructor(text,value){this.text=text;this.value=value}},document:{createElement:node}
});
vm.runInContext(code,context);
await context.loadLiteMusicCatalog();
assert.equal(nodes.litePlaylist.value,'public:1');
assert.equal(nodes.liteSongRows.children.length,2);
assert.equal(nodes.litePlaylist.children.length,2);
nodes.liteSongRows.children[0].events.click();
assert.equal(plays[0][1],b);
assert.equal(plays[0][0].join(','),[b,a].join(','));
grant={restricted:true,allowed:[a]};
nodes.liteSongRows.children[0].events.click();
assert.equal(plays.length,1);
nodes.liteSongRows.children[1].events.click();
assert.equal(plays[1][0].join(','),a);
console.log('PASS: compact Lite list, shared protected playlist selection, restricted queue and return-to-player contracts.');
