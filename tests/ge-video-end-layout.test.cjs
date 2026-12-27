const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const sandbox={window:{}};vm.runInNewContext(fs.readFileSync('backroom/video-end-screen.js','utf8'),sandbox);
const {layout,shipGeometry,fitsMask,foregroundGeometry}=sandbox.window.GEVideoEndScreen;
const geometry=shipGeometry(fs.readFileSync('radio/radio-base.css','utf8'));
const intersect=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>1e-6&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>1e-6;
let tested=0;
for(const [w,h] of [[1280,720],[1920,1080],[3840,2160],[1080,1920]])for(const view of ['universe','ship'])for(const count of [0,2,4,6,8]){
 const L=layout(w,h,{view,tiles:count},geometry),{stage,tiles,scene,strip}=L;
 assert.equal(tiles.length,count);
 assert(stage.x>=-1e-6&&stage.y>=-1e-6&&stage.x+stage.w<=w+1e-6&&stage.y+stage.h<=h+1e-6);
 const all=[...tiles,scene,...(strip?[strip]:[])];
 for(const [i,b] of all.entries()){
   assert(b.w>0&&b.h>0&&b.x>=0&&b.y>=0&&b.x+b.w<=stage.w+1e-6&&b.y+b.h<=stage.h+1e-6);
   assert(all.slice(i+1).every(other=>!intersect(b,other)),'Scene, QR strip and video windows must never overlap');
   if(view==='ship')assert(fitsMask(b,geometry.points,stage.w,stage.h),'Entire rectangle must stay inside the actual windshield');
   if(i<tiles.length)assert(Math.abs(b.w/b.h-16/9)<1e-6,'Video window aspect must be 16:9');
 }
 const {sunR,moonR,moonRx,moonRy}=foregroundGeometry(L);
 assert(sunR>moonR&&moonR>0);
 assert(Math.min(moonRx,moonRy)>sunR+moonR,'Moon must never cross the sun');
 tested++;
}
assert.throws(()=>layout(1920,1080,{view:'ship',tiles:4}),/geometry/);
console.log('PASS: '+tested+' resolution/layout combinations; exact original windshield, video boundaries, QR separation, unobstructed moon orbit');
