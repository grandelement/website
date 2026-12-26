// Regression: repeated writes of an existing boolean attribute generate
// mutation records even when its reflected value didn't change.
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||'backroom/save-center.js','utf8');
const observers=[],queue=[];
class Element {
 constructor(id,disabled=false){this.id=id;this.attrs=new Map();if(disabled)this.attrs.set('disabled','');this.dataset={};this.textContent='';this.handlers={};}
 get disabled(){return this.attrs.has('disabled');}
 set disabled(value){if(value)this.setAttribute('disabled','');else if(this.attrs.has('disabled')){this.attrs.delete('disabled');this.notify('disabled');}}
 getAttribute(k){return this.attrs.get(k)??null;}
 setAttribute(k,v){this.attrs.set(k,String(v));this.notify(k);}
 notify(attributeName){for(const o of observers)if(o.options?.attributeFilter?.includes(attributeName))queue.push({o,target:this,attributeName});}
 matches(s){return s.includes('button[data-tab]')&&(this.id==='nav'||this.id==='musicNav');}
 addEventListener(k,fn){this.handlers[k]=fn;}
 click(){this.handlers.click?.();}
}
class Observer {constructor(callback){this.callback=callback;}observe(root,options){this.root=root;this.options=options;observers.push(this);}}
const els=Object.fromEntries(['backroomMain','brTopPublish','brTopSave','brCentralSaveStatus','brTopUndo','brVideoUndo','nav','musicNav'].map(id=>[id,new Element(id,id.endsWith('Undo'))]));
els.nav.dataset.tab='radio';let mode='songs',undo=0;
els.brVideoUndo.handlers.click=()=>{undo++;els.brVideoUndo.disabled=true};
const document={getElementById:id=>els[id]??null,querySelector:()=>els.nav};
const window={GE_BACKROOM_RADIO_SECTION:()=>mode};
vm.runInNewContext(source,{window,document,MutationObserver:Observer,setTimeout:()=>{},confirm:()=>true});
function flush(){
 let rounds=0;
 while(queue.length){
   assert(++rounds<50,'MutationObserver feedback loop prevents event loop from settling');
   const records=queue.splice(0);for(const o of observers){const batch=records.filter(r=>r.o===o);if(batch.length)o.callback(batch);}
 }
 return rounds;
}
flush();assert.equal(els.brTopUndo.disabled,true);assert.equal(els.brTopPublish.disabled,false);
for(const [tab,section] of [['access','songs'],['fans','songs'],['finance','songs'],['radio','video'],['website','songs'],['radio','video']]){
 els.nav.dataset.tab=tab;mode=section;els.nav.setAttribute('aria-selected','true');els.musicNav.setAttribute('aria-selected','true');
 flush();assert.equal(els.brTopPublish.disabled,['access','fans','finance'].includes(tab));assert.equal(els.brTopUndo.disabled,true);
}
els.brVideoUndo.disabled=false;flush();assert.equal(els.brTopUndo.disabled,false);
els.brTopUndo.click();flush();assert.equal(undo,1);assert.equal(els.brTopUndo.disabled,true);
// Header attributes and unrelated field changes must not re-trigger writes.
for(let i=0;i<1000;i++){els.brTopUndo.disabled=true;els.brTopPublish.disabled=false;}
assert(flush()<=1);
console.log('PASS: header starts and settles; all navigation save/undo states; no observer feedback even under repeated attribute mutations.');
