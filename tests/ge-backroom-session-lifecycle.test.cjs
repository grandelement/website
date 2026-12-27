const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('backroom/index.html','utf8');
const block=html.slice(html.indexOf('let backroomBootPromise=null;'),html.indexOf('async function bootBackroomOnce(){'));
const lock={disabled:false};let calls=0,resolve,reject;
const sandbox={console:{error(){}},setStatus(){},$:()=>lock,bootBackroomOnce(){calls++;return new Promise((ok,fail)=>{resolve=ok;reject=fail;})}};
vm.createContext(sandbox);vm.runInContext(block+'\nthis.boot=bootBackroom;',sandbox);
(async()=>{
 const first=sandbox.boot();assert.equal(lock.disabled,true);assert.equal(sandbox.boot(),first);assert.equal(calls,1);
 resolve();await first;assert.equal(lock.disabled,false);
 const second=sandbox.boot();assert.notEqual(second,first);assert.equal(calls,2);
 reject(Error('fixture failure'));await assert.rejects(second,/fixture failure/);assert.equal(lock.disabled,false);
 const third=sandbox.boot();assert.equal(calls,3);resolve();await third;
 console.log('PASS: concurrent startup deduplicated; authenticated re-entry and failed-start retry perform new boots');
})().catch(error=>{console.error(error);process.exitCode=1});
