import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import puppeteer from 'puppeteer-core';

// Exercise the ACTUAL Back Room navigation initializer, not a hand-arranged
// four-button fixture. That fixture missed SAVE being stranded before FANS.
const back=readFileSync('backroom/index.html','utf8');
const center=readFileSync('backroom/save-center.js','utf8');
// Regression: a second inline SAVE listener once reported a conflicting
// no-change result while the actual Radio/Access save was still running.
assert.doesNotMatch(back,/\$\('brTopSave'\)\.addEventListener\('click'/,
  'The central Save control must have exactly one owner: save-center.js.');
assert.match(back,/if\(authReady\(\)\)void reconnectAllSources\(\)/,
  'Back Room sign-in must automatically verify Vault and GitHub playlists.');
const css=readFileSync('backroom/save-center.css','utf8');
const nav=(back.match(/<nav id="backroomTabs"[^>]*>[\s\S]*?<\/nav>/)||[])[0];
const start=back.indexOf('function installBackroomTabs(){');
const stop=back.indexOf('\ninstallBackroomTabs();',start);
assert.ok(nav&&start>=0&&stop>start,'Actual Back Room navigation source must be present.');
const initialize='const $=id=>document.getElementById(id);\n'+back.slice(start,stop)+'\ninstallBackroomTabs();';
const legacyCss=[...back.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(m=>m[1]).join('\n');
assert.equal((legacyCss.match(/#backroomMain\s+\.backroomTabs\s*\{/g)||[]).length,0,
  'Historical navigation grid patches must be consolidated.');
const tabs=['radio','access','fans','website','welcome','about','universe','hiddentext','gear','finance','vault','games','moon','gate','scores'];
const children=tabs.map(tab=>{
 const contents=tab==='radio'
   ?'<button id="brRouteSave">SAVE ROUTING</button><p id="brRouteStatus"></p>'+
    '<button id="brPlaylistSave">SAVE PLAYLIST</button><p id="brPlaylistStatus"></p><section id="brAlbumUniverseSettings">ALBUM VIEW</section>'
   :tab==='website'
    ?'<button id="brPublicPlayerSave">SAVE PROFILE</button><p id="brPublicPlayerStatus"></p>'
   :tab==='finance'
   ?'<nav data-subnav><button data-subpage="aqua" aria-selected="true">AQUA</button><button data-subpage="orders">ORDERS</button></nav><div data-subpanel="aqua">Wallet</div><div data-subpanel="orders" hidden>Orders</div>'
   :tab==='access'
   ?'<div id="brAccessEditor"></div><button id="brAccessSavePrimary">SAVE NEW</button>'+
     '<button id="brAccessSave" hidden>SAVE EDIT</button><p id="brAccessStatus"></p>'
   :tab==='fans'
   ?'<details id="brCodeFansPanel" open><div id="brFanActiveProfile" hidden></div>'+
     '<input id="brFanProfileSearch"><button id="brCreateFan">NEW / SAVE</button>'+
     '<button id="brSaveFanCode">SAVE FAN CODE</button></details>'
   :'';
 return '<section data-br-tab="'+tab+'"><h2>'+tab.toUpperCase()+'</h2>'+contents+'</section>';
}).join('');
const document='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+
 '<style>'+legacyCss+'</style><style>'+css+'</style></head><body>'+
 '<main id="backroomMain"><header><div id="brCentralSaveStatus" hidden></div></header>'+
 nav+children+'</main></body></html>';
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,
 args:['--no-sandbox','--disable-setuid-sandbox']
});
try{
 const page=await browser.newPage();
 page.on('dialog',dialog=>void dialog.accept());
 await page.setViewport({width:1280,height:800,isMobile:true,deviceScaleFactor:2});
 await page.setContent(document,{waitUntil:'domcontentloaded',timeout:15000});
 await page.addScriptTag({content:initialize});
 await page.evaluate(()=>{
   window.__calls={github:0,radio:0,profile:0,access:0,fan:0,gear:0,hidden:0,album:0};
   window.GE_BACKROOM_SAVE_GEAR=async()=>{window.__calls.gear++;return {ok:true,commit:'gear-verified-12345',paths:['merchandise']}};
   window.GE_BACKROOM_SAVE_PUBLIC_SETTINGS=async(scope)=>{
     if(scope==='hiddenText')window.__calls.hidden++;
     else if(scope==='albumLayout')window.__calls.album++;
     else window.__calls.github++;
     return {ok:true,commit:'123456789abcdef',paths:[scope||'welcome']};
   };
   document.getElementById('brRouteSave').addEventListener('click',()=>window.__calls.radio++);
   document.getElementById('brPublicPlayerSave').addEventListener('click',()=>{window.__calls.profile++;document.getElementById('brPublicPlayerStatus').textContent='CANNOT SAVE · Current published settings have not loaded. Repair the Publisher connection to GitHub, then REFRESH.';});
   document.getElementById('brAccessSavePrimary').addEventListener('click',()=>window.__calls.access++);
   document.getElementById('brSaveFanCode').addEventListener('click',()=>window.__calls.fan++);
 });
 await page.addScriptTag({content:center});
 const navState=await page.evaluate(()=>({
   ids:[...document.querySelector('#backroomTabs').children].map(n=>n.id),
   legacyHidden:document.getElementById('brLegacyTabMount')?.hidden,
   text:document.getElementById('brTopSave')?.textContent,
   fansRect:document.getElementById('brTabFans')?.getBoundingClientRect().toJSON(),
   saveRect:document.getElementById('brTopSave')?.getBoundingClientRect().toJSON()
 }));
 assert.deepEqual(navState.ids,['brTabWebsite','brTabRadio','brTabGear','brTabFinance','brTabAccess','brTabFans','brTabVault','brTopSave'],
   'The eight main controls preserve Website first and a single contextual SAVE.');
 assert.equal(navState.legacyHidden,true);
 assert.equal(navState.text,'SAVE TO GITHUB');
 assert.equal(navState.fansRect.y,navState.saveRect.y);
 assert.ok(navState.saveRect.x>navState.fansRect.x,'SAVE must appear to the right of FANS.');
 await page.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:2});
 const mobile=await page.evaluate(()=>{
   const save=document.getElementById('brTopSave'),fans=document.getElementById('brTabFans');
   const sr=save.getBoundingClientRect(),fr=fans.getBoundingClientRect();
   return {hit:document.elementFromPoint(sr.x+sr.width/2,sr.y+sr.height/2)?.id,
     saveY:sr.y,fansY:fr.y,saveX:sr.x,fansX:fr.x,height:sr.height};
 });
 assert.equal(mobile.hit,'brTopSave','SAVE must not be covered by an old CSS overlay');
 assert.ok(mobile.saveY>mobile.fansY&&mobile.height>=54,'SAVE stays visible after FANS and VAULT on a phone.');
 await page.click('#brTopSave');
 assert.equal(await page.evaluate(()=>window.__calls.radio),1);
 await page.click('#brTabAccess');
 await page.waitForFunction(()=>document.getElementById('brTopSave')?.textContent==='SAVE TO VAULT');
 await page.click('#brTopSave');
 assert.equal(await page.evaluate(()=>window.__calls.access),1);
 await page.click('#brTabFans');
 await page.evaluate(()=>document.getElementById('brFanActiveProfile').hidden=false);
 await page.click('#brTopSave');
 assert.equal(await page.evaluate(()=>window.__calls.fan),1);
 await page.click('#brTabGear');
 await page.click('#brTopSave');
 await page.waitForFunction(()=>window.__calls.gear===1&&!document.getElementById('brTopSave').disabled);
 assert.match(await page.$eval('#brCentralSaveStatus',e=>e.textContent),/GITHUB VERIFIED · GEAR/);
 await page.click('#brTabFinance');
 assert.equal(await page.$eval('#brPanel-finance',e=>e.hidden),false);
 await page.click('#brPanel-finance [data-subpage="orders"]');
 assert.equal(await page.$eval('#brPanel-finance [data-subpanel="orders"]',e=>e.hidden),false);
 assert.equal(await page.$eval('#brPanel-finance [data-subpanel="aqua"]',e=>e.hidden),true);
 await page.click('#brTabVault');
 assert.equal(await page.$eval('#brPanel-vault',e=>e.hidden),false);
 await page.click('#brTabWebsite');
 await page.click('#brTopSave');
 assert.equal(await page.evaluate(()=>window.__calls.profile),1);
 await page.waitForFunction(()=>document.getElementById('brCentralSaveStatus').textContent.includes('NOT SAVED · PUBLIC PLAYER PROFILE'));
 assert.doesNotMatch(await page.$eval('#brCentralSaveStatus',e=>e.textContent),/CONFIRMED/);
 await page.click('#brMoreTools > summary');
 assert.equal(await page.$eval('#brAlbumUniverseSettings',e=>e.closest('#brMoreTools')?.id),'brMoreTools');
 await page.evaluate(()=>window.GE_BACKROOM_MORE_TOOLS_DIRTY=()=>true);
 await page.click('#brTopSave');
 await page.waitForFunction(()=>window.__calls.album===1&&!document.getElementById('brTopSave').disabled);
 await page.evaluate(()=>window.GE_BACKROOM_MORE_TOOLS_DIRTY=()=>false);
 await page.click('#brTabHiddentext');
 assert.equal(await page.$eval('#brPanel-hiddentext',e=>e.hidden),false);
 await page.click('#brTopSave');
 await page.waitForFunction(()=>window.__calls.hidden===1&&!document.getElementById('brTopSave').disabled);
 await page.click('#brTabWelcome');
 await page.waitForFunction(()=>document.getElementById('brTopSave')?.textContent==='SAVE TO GITHUB');
 await page.click('#brTopSave');
 await page.waitForFunction(()=>window.__calls.github===1);
 assert.match(await page.$eval('#brCentralSaveStatus',e=>e.textContent),/GITHUB VERIFIED/);
 console.log('PASS: actual Back Room init places SAVE right of FANS on desktop and mobile; eight main controls; scoped Gear and hidden text save, exclusive Finance views and Vault navigation, More Tools and existing dispatch correct.');
}finally{await browser.close()}
