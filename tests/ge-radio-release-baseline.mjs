import {spawn,spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

// Compare the existing release checks against the actual parent of the release.
// This does not replace or waive any of the original workflow checks. A newly
// failing assertion is a regression, even if its suite already failed on MAIN.
const baseline=resolve(process.argv[2]||'.ge-main-baseline');
const candidate=process.cwd();
const checks=[
 ['Radio protected standard','tests/ge-radio-standard-guard.test.mjs'],
 ['Access Code to Music chain','tests/ge-unified-playlist-library.test.mjs'],
 ['Gate accepted-code animation','tests/ge-gate-accepted-code-animation.test.mjs'],
 ['Exact music selection','tests/ge-music-exact-selection.test.mjs',true],
 ['Album layout modes','tests/ge-radio-album-layout-modes.test.mjs'],
 ['Reviewed controls','tests/ge-radio-controls-20261117.test.mjs'],
 ['Radio gate startup','tests/radio-gate-boot.test.mjs'],
 ['BLITZ and Radio 2 contract','tests/radio2-failover.test.mjs'],
 ['Removed controls','tests/ge-radio-controls-removed.test.mjs'],
 ['Back Room admin','tests/backroom-admin.test.mjs'],
 ['Website-only gate','.github/scripts/ge-site-qa.mjs'],
 ['Site control integrity','tests/ge-site-control-integrity.test.mjs'],
 ['Live Sun EQ','tests/ge-live-sun-eq.test.mjs'],
 ['Offline engine','tests/ge-music-offline-engine.test.mjs',true]
];
function signatures(output){
 const lines=output.split(/\r?\n/),failures=[];
 for(let i=0;i<lines.length;i++){
  const l=lines[i].trim();
  if(/^not ok \d+ - /.test(l)){
   const title=l.replace(/^not ok \d+ - /,'');
   const body=lines.slice(i+1,i+15);
   const detail=body.find(x=>/^\s*error: /.test(x))?.trim()||'';
   const message=detail==='error: |-'?body.slice(body.indexOf(body.find(x=>x.trim()===detail))+1).find(x=>x.trim())?.trim()||'':detail;
   failures.push(title+' | '+message.replace(/\. Input:.*$/,'').replace(/\/home\/runner\/work\/[^ ]+/g,'[checkout]'));
  }else if(/^AssertionError \[ERR_ASSERTION\]:/.test(l)||/^Error: GE QA FAILURE:/.test(l)||/^TypeError:/.test(l)||/^SyntaxError:/.test(l)||/^Error: Cannot find module/.test(l)){
   failures.push(l.replace(/\. Input:.*$/,'').replace(/\/home\/runner\/work\/[^ ]+/g,'[checkout]'));
  }
 }
 return [...new Set(failures)];
}
async function serverFor(directory){
 const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1','--directory',directory],{stdio:'ignore'});
 try{
  for(let i=0;i<60;i++){
   try{const r=await fetch('http://127.0.0.1:8765/radio/manifest.json');if(r.ok)return server}catch(_){}
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('Local QA server did not start');
 }catch(e){server.kill();throw e}
}
async function run(directory){
 const server=await serverFor(directory);
 const results={};
 try{
  for(const [name,path,tap] of checks){
   const r=spawnSync(process.execPath,[...(tap?['--test']:[]),path],{cwd:directory,encoding:'utf8',timeout:120000,maxBuffer:40*1024*1024});
   const output=(r.stdout||'')+'\n'+(r.stderr||'');
   results[name]={status:r.status,errors:signatures(output),infrastructure:r.error?.message||null};
   console.log(JSON.stringify({name,...results[name]}));
  }
 }finally{
  await new Promise(resolve=>{server.once('exit',resolve);server.kill();});
 }
 return results;
}
console.log('MAIN baseline results');
const before=await run(baseline);
console.log('Release candidate results');
const after=await run(candidate);
const regressions=[];
for(const [name] of checks){
 const a=before[name],b=after[name];
 if(b.status===0){console.log('PASS '+name);continue;}
 if(b.infrastructure||a.infrastructure||a.status===0||!b.errors.length||b.errors.some(x=>!a.errors.includes(x))){
  regressions.push({name,before:a,after:b});
 }else console.log('PRE-EXISTING '+name+': '+b.errors.join('; '));
}
assert.deepEqual(regressions,[],'Release candidate introduces new failures');
console.log('PASS no newly failing assertions in the compared existing checks');
