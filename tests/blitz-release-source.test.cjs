const fs=require('node:fs'),assert=require('node:assert/strict'),{Script}=require('node:vm');
let parsed=0;
for(const path of ['radio/index.html','radio/ge-dj.html','radio-backend/dj.html','radio-backend/dj-lite.html','backroom/index.html','dj/imac.html']){
 for(const m of fs.readFileSync(path,'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
  if(/\bsrc\s*=|application\/(?:ld\+)?json|type=["']module/.test(m[1]))continue;
  new Script(m[2],{filename:path+':'+(++parsed)});
 }
}
for(const path of ['radio/dj-control-sync.js','radio/ge-imac-studio.js','dj/imac-mixer.js'])new Script(fs.readFileSync(path,'utf8'),{filename:path});
const radio=fs.readFileSync('radio/index.html','utf8');
assert.match(radio,/const GE_STATIC_RADIO_PRIMARY=false/);
assert.match(radio,/const GE_RADIO2_DISABLED=false/);
assert.match(radio,/fetch\(RADIO2_PROGRAM/);
const dj=fs.readFileSync('radio/ge-dj.html','utf8');
assert.match(dj,/target_board_id:target/);
assert.match(dj,/GEDjControlSync\.sourceId\(GE_BOARD_ID\)/);
assert.doesNotMatch(dj,/owner:'dj'/);
assert.match(fs.readFileSync('radio-backend/dj-lite.html','utf8'),/target_board_id:home\.id/);
assert.match(fs.readFileSync('dj/imac-mixer.js','utf8'),/if\(overlay\)return null/);
console.log('PASS: '+parsed+' inline scripts compiled and integration contracts matched.');
