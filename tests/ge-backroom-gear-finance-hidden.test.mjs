import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script,createContext,runInContext} from 'node:vm';
const read=p=>readFileSync(p,'utf8');
const back=read('backroom/index.html'),home=read('index.html'),store=read('support/index.html'),save=read('backroom/save-center.js'),pub=read('backroom/publisher-worker.js'),pay=read('support/payments/worker.js'),schema=read('support/payments/schema.sql');
const ctx=createContext({});
runInContext(read('modules/hidden-text-config.js'),ctx);
const api=ctx.GE_HIDDEN_TEXT_CONFIG,legacy=api.legacy(read('data/hidden.txt'));
assert.equal(legacy.length,28,'preserve all original hidden text entries');
assert.equal(legacy[0].text,'everything is energy');
assert.equal(api.normalize({entries:[]},legacy).entries.length,0,'explicit empty list must not revive legacy phrases');
assert.equal(api.normalize({enabled:false,desktopCount:0,entries:legacy}).desktopCount,0);
assert.equal(api.normalize({entries:[{text:'hello, world',enabled:false}]}).entries[0].enabled,false);
assert.match(back,/data-tab="gear"/);
assert.match(back,/data-tab="finance"/);
assert.match(back,/data-tab="hiddentext"/);
assert.match(back,/data-open-br="finance">AQUA/);
assert.match(back,/moreTools\.appendChild\(albumView\)/);
assert.match(back,/cfg=localDraft\(\)\|\|\(publisherBase\?clone\(publisherBase\):null\)/);
assert.match(save,/GE_BACKROOM_SAVE_GEAR/);
assert.match(save,/current==='hiddentext'\?'hiddenText'/);
assert.match(pub,/hiddenText.*music\.startupEnabled/);
assert.match(pub,/env\.GE_FINANCE\.fetch/);
assert.match(home,/\.\/support\/\?section=merch/);
assert.match(store,/data-section="merch">GEAR/);
assert.match(pay,/FINANCIAL_RECORDS_AUDITED==="true"/);
assert.match(pay,/AQUA_RECEIVING_VERIFIED==="true"/);
assert.match(pay,/INSERT OR IGNORE INTO orders/);
assert.match(pay,/invoice_setup_uncertain/);
assert.match(schema,/financial_events_no_update/);
assert.match(schema,/financial_events_no_delete/);
assert.equal(JSON.parse(read('support/checkout-config.json')).live_payments_enabled,false);
for(const [name,source] of [['backroom',back],['home',home],['store',store]]){
 for(const [i,m] of [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].entries()){
  if(/\bsrc\s*=|application\/json|application\/ld\+json|type=["']module/.test(m[1]))continue;
  new Script(m[2],{filename:name+'-'+i+'.js'});
 }
}
for(const [name,source] of [['save-center',save],['publisher',pub],['payments',pay]])new Script(source.replace('export default {','const __testExport = {'),{filename:name+'.js'});
console.log('PASS: Gear and hidden text scopes; original phrase migration; finance fail-closed gates; canonical store route and source syntax.');
