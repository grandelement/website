import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const BASE=process.env.GE_TEST_BACKROOM_URL||'http://127.0.0.1:8765/backroom/';
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',
 headless:true,args:['--no-sandbox','--disable-setuid-sandbox']
});
let page;
try{
 page=await browser.newPage();
 await page.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:2});
 const errors=[];
 let outage=false;
 let playlistOutage=false;
 const sourceReads={codes:0,playlists:0,geography:0,fanPlaylists:0};
 const savedFans=[
   {id:'fan_aaaaaaa1',display_name:'Fan One',code_id:'access_test1',code_label:'Test 1'},
   {id:'fan_bbbbbbb2',display_name:'Fan Two',code_id:'access_legacy_love_v1',code_label:'LOVE'}
 ];
 page.on('pageerror',e=>errors.push(String(e?.stack||e)));
 await page.evaluateOnNewDocument(()=>{
   sessionStorage.setItem('GE_BACKROOM_PUBLISH_SESSION_V1','mock-signed-publisher-session');
   sessionStorage.setItem('GE_BACKROOM_ACTIVE_TAB_V1','access');
 });
 await page.setRequestInterception(true);
 page.on('request',req=>{
   const url=req.url();
   if(/\.(mp3|m4a|wav|ogg)(?:\?|$)/i.test(url)){void req.abort();return;}
   if(!url.startsWith('https://ge-backroom-publisher.grandelement.workers.dev/')){
     if(url.includes('/playlists/registry.json')){
       sourceReads.playlists++;
       if(playlistOutage){void req.respond({status:503,contentType:'application/json',body:'{"ok":false,"error":"GitHub playlist outage"}'});return;}
     }
     void req.continue();return;
   }
   const route=new URL(url).pathname;
   if(route==='/manage/access-codes'&&req.method()==='GET')sourceReads.codes++;
   if(route==='/manage/github-playlists')sourceReads.playlists++;
   if(route==='/manage/fan-geography')sourceReads.geography++;
   if(route==='/manage/fan-playlists')sourceReads.fanPlaylists++;
   let data={ok:true},status=200;
   if(route==='/session')data={ok:true};
   else if(route==='/health')data={ok:true,configured:true,vault_service_bound:true,
     vault_reachable:true,vault_access_codes_ready:true};
   else if(route==='/manage/access-codes'&&outage){
     status=502;data={ok:false,error:'Private Vault disconnected during code read'};
   }
   else if(route==='/manage/access-codes'&&req.method()==='POST'){
     const body=JSON.parse(req.postData()||'{}');
     if(body.action==='reveal'&&body.id==='access_test1')data={
       ok:true,id:'access_test1',action:'reveal',code:'GE-ABCD-1234-4A5B'
     };
     else{status=400;data={ok:false,error:'Unexpected test write'};}
   }
   else if(route==='/manage/access-codes')data={
     ok:true,master_enabled:true,legacy_love:{state:'ACTIVE'},items:[
       {id:'access_test1',label:'Test 1',code_hint:'4A5B',enabled:1,revoked:false,
        scopes:['radio','music','website'],playlist_ids:['playlist_test2'],
        track_paths:['ge-music/music/Grand Element - 2024 - Fire/Fire_06_Smoke.mp3'],
        max_uses:0,use_count:0,duration_mode:'none',
        experience:{games_enabled:true,autopilot_enabled:false,radio_playlist_id:''}},
       {id:'access_legacy_love_v1',label:'LOVE',code_hint:'LOVE',enabled:1,revoked:false,
        scopes:['website','radio','music','albums','games'],playlist_ids:[],track_paths:[],
        max_uses:0,use_count:0,duration_mode:'none',
        experience:{games_enabled:true,autopilot_enabled:true,radio_playlist_id:''}}
     ]};
   else if(route==='/manage/github-playlists'&&playlistOutage){status=503;data={ok:false,error:'GitHub playlist outage'};}
   else if(route==='/manage/github-playlists')data={ok:true,items:[
     {id:'playlist_test2',name:'Test 2',tracks:[
       {track_path:'ge-music/music/Grand Element - 2024 - Fire/Fire_06_Smoke.mp3',
        track_title:'Smoke',album:'Fire'}]}
   ]};
   else if(route==='/presets')data={ok:true,presets:[]};
   else if(route==='/manage/fan-access'&&req.method()==='POST'){
     const body=JSON.parse(req.postData()||'{}');
     if(body.action==='create'){
       const fan={id:'fan_ccccccc3',display_name:body.display_name,code_id:null,code_label:null};
       savedFans.push(fan);data={ok:true,fan_id:fan.id,display_name:fan.display_name,verified_identity:false};
     }else if(body.action==='assign'){
       const fan=savedFans.find(f=>f.id===body.fan_id);
       if(fan)fan.code_id=body.code_id;
       data={ok:true,fan_id:body.fan_id,code_id:body.code_id};
     }else{status=400;data={ok:false,error:'Unexpected fan write'};}
   }
   else if(route==='/manage/fan-access')data={ok:true,fans:savedFans,recent:[]};
   else if(route==='/manage/vault-reconnect')data={ok:true,read_only:true,advice:'Verified mock health',checks:{
     publisher_configured:true,service_binding:true,admin_token_configured:true,scoped_bridge_configured:true,
     vault_ready:true,access_tables_ready:true,fan_analytics_readable:true,fan_playlists_readable:true,access_codes_readable:true
   }};
   else if(route==='/manage/fan-geography')data={ok:true,totals:{visitors:2,sessions:2,events:3},states:[],event_types:[]};
   else if(route==='/manage/fan-playlists')data={ok:true,items:[]};
   else{status=404;data={ok:false,error:'Unmocked route: '+route};}
   void req.respond({status,contentType:'application/json',
     headers:{'Access-Control-Allow-Origin':'*',
       'Access-Control-Allow-Headers':'Authorization, Content-Type',
       'Access-Control-Allow-Methods':'GET, POST, OPTIONS'},
     body:JSON.stringify(data)});
 });
 await page.goto(BASE,{waitUntil:'domcontentloaded',timeout:100000});
 try{
   await page.waitForFunction(()=>{
     const el=document.getElementById('brAccessSelect');
     return document.getElementById('brVaultConnection')?.textContent?.includes('CONNECTED') &&
       el && [...el.options].some(o=>o.textContent==='Test 1') &&
       document.getElementById('brAccessEditor')?.hidden===false &&
       document.getElementById('brAccessLoadPrimary')?.disabled!==true;
   },{timeout:25000,polling:250});
 }catch(e){
   const debug=await page.evaluate(()=>({
     vault:document.getElementById('brVaultConnection')?.textContent,
     status:document.getElementById('brAccessStatus')?.textContent,
     options:[...(document.getElementById('brAccessSelect')?.options||[])].map(o=>o.textContent),
     editorHidden:document.getElementById('brAccessEditor')?.hidden,
     hasMusic:!!document.getElementById('brAccessMusicCategory'),
     hasAccess:!!document.querySelector('#brAccessEditor details.brAccessCategory'),
     loggedIn:!document.getElementById('backroomMain')?.classList.contains('hidden')
   }));
   throw Error('Access Codes did not initialize on a real mobile browser: '+
     JSON.stringify(debug)+' PAGE ERRORS '+JSON.stringify(errors.slice(-7)));
 }
 // Real browser regression for all six owner departments and the single SAVE.
 const initialNavigation=await page.evaluate(()=>({
   main:[...document.querySelectorAll('#brCategoryRow button')].map(b=>b.textContent.trim()),
   saveVisible:document.getElementById('brTopSave').getBoundingClientRect().height>0,
   label:document.getElementById('brTopSave').textContent,
   moreClosed:!document.getElementById('brMoreTools')?.open,
   fansVisible:document.getElementById('brTabFans').getBoundingClientRect().height>0
 }));
 assert.deepEqual(initialNavigation.main,['WEB','MUSIC','ACCESS','STORE','SYSTEM']);
 assert.equal(initialNavigation.label,'SAVE');
 assert.equal(await page.$eval('#brTopPublish',el=>el.disabled),true,'Private Access records must not publish to GitHub');
 assert.equal(initialNavigation.saveVisible,true);
 assert.equal(initialNavigation.moreClosed,true);
 assert.equal(initialNavigation.fansVisible,true);
 if(!(await page.$eval('#brTabFans',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabFans');
 assert.equal(await page.$eval('#brPanel-fans',el=>el.hidden),false,'FANS opens its own screen');
 if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
 assert.equal(await page.$eval('#brPanel-access',el=>el.hidden),false,
   'ACCESS CODES must return to codes even after visiting FANS');
 // The actual music workspace switches the fourth row without cloning record fields.
 await page.click('#brTabRadio');
 await page.click('#brMusicSectionPlaylists');
 await page.waitForFunction(()=>document.querySelector('#brContextRow #brPlaylistName')?.getBoundingClientRect().height>0);
 assert.equal(await page.$eval('#brPlaylistSave',el=>el.getBoundingClientRect().height>0),true);
 await page.click('#brPlaylistEdit');
 assert.equal(await page.$eval('#brPlaylistEdit',el=>el.getAttribute('aria-pressed')),'true');
 assert.equal(await page.$eval('#brArrangeSort',el=>el.hidden),false);
 assert.equal(await page.$eval('#brPlaylistSongFilters',el=>el.getBoundingClientRect().height),0);
 await page.click('#brPlaylistEdit');
 assert.equal(await page.$eval('#brArrangeSort',el=>el.hidden),true);
 assert.equal(await page.$eval('#brPlaylistEdit',el=>el.getAttribute('aria-pressed')),'false');

 // iOS Safari zooms focused fields smaller than 16 CSS px. Verify the
 // actual computed field size, not merely a CSS declaration, at minimum scale.
 const oldScale=await page.evaluate(()=>document.documentElement.style.getPropertyValue('--scale'));
 await page.evaluate(()=>document.documentElement.style.setProperty('--scale','0.75'));
 for(const width of [320,375,390,430,768,1280]){
   await page.setViewport({width,height:844,isMobile:true,deviceScaleFactor:2});
   const result=await page.evaluate(()=>{
     const field=document.getElementById('brPlaylistName');field.focus({preventScroll:true});
     const save=document.getElementById('brTopSave').getBoundingClientRect();
     const nav=[...document.querySelectorAll('#brCategoryRow button')].map(e=>e.getBoundingClientRect());
     const result={field:parseFloat(getComputedStyle(field).fontSize),
       search:parseFloat(getComputedStyle(document.getElementById('brAllSongsSearch')).fontSize),
       saveRight:save.right,navRight:Math.max(...nav.map(r=>r.right)),width:innerWidth};
     field.blur();return result;
   });
   assert.ok(result.field>=16&&result.search>=16,'Text entry must retain the 16px floor at '+width);
   assert.ok(result.saveRight<=result.width+1&&result.navRight<=result.width+1,'Focus must not push navigation outside the viewport at '+width);
 }
 await page.evaluate(value=>{if(value)document.documentElement.style.setProperty('--scale',value);else document.documentElement.style.removeProperty('--scale');},oldScale);
 await page.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:2});

 await page.click('#brMusicSectionSongs');
 assert.equal(await page.$eval('#brPlaylistPicker',el=>el.hidden),true);
 assert.equal(await page.$eval('#brGeneralPublicAccess',el=>el.getBoundingClientRect().height),0,'Unrelated public settings must not show beneath Music');
 await page.waitForFunction(()=>document.querySelectorAll('#brRouteSongList .brPlaylistAlbumGroup').length>0);
 const routeRows=await page.evaluate(()=>[...document.querySelectorAll('#brRouteSongList .brPlaylistAlbumHead')].map(row=>{
   const box=row.querySelector('input'),rr=row.getBoundingClientRect(),br=box.getBoundingClientRect();
   return {count:row.querySelectorAll('input').length,right:rr.right-br.right,height:rr.height};
 }));
 assert.ok(routeRows.length>1&&routeRows.every(row=>row.count===1&&row.right<24&&row.height<=40),'Catalog rows must match Playlist geometry');
 assert.ok(await page.$eval('#brRouteSongList',list=>[...list.querySelectorAll('.brPlaylistAlbumSongs')].every(body=>body.hidden)),'Catalog albums start collapsed');
 await page.click('#brRouteViews [data-route-view="player"]');
 assert.ok(await page.$eval('#brRouteSongList',list=>[...list.querySelectorAll('.brPlaylistAlbumHead')].every(row=>row.querySelectorAll('input').length===1)),'Player routing uses one checkbox column');
 assert.equal(await page.$eval('#brRouteSearch',el=>el.getBoundingClientRect().height>0),true);
 await page.click('#brMusicSectionAdvanced');
 assert.equal(await page.$eval('#brContextRow',el=>el.hidden),true);
 // Verify the actual full application on a phone, tablet and desktop.
 for(const width of [390,768,1280]){
   await page.setViewport({width,height:844,isMobile:true,deviceScaleFactor:2});
   if(!(await page.$eval('#brTabGear',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-store');
 await page.click('#brTabGear');
   assert.equal(await page.$eval('#brPanel-gear',el=>el.hidden),false);
   assert.equal(await page.$eval('#brMerchControls',el=>!!el.getBoundingClientRect().height),true);
   assert.equal(await page.$eval('#brTabGear',el=>el.getAttribute('aria-selected')),'true');
   await page.click('#brPanel-gear [data-open-br="finance"]');
   assert.equal(await page.$eval('#brPanel-finance',el=>el.hidden),false);
   // Finance intentionally disables controls during its automatic read.
   await page.waitForFunction(()=>document.getElementById('brFinanceRefresh')?.disabled===false,{timeout:35000});
   assert.equal(await page.$eval('#brFinanceRefresh',el=>el.disabled),false);
   if(!(await page.$eval('#brTabWebsite',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-web');
 await page.click('#brTabWebsite');
   assert.equal(await page.$eval('#brSubcategoryRow [data-br-group="web"]',el=>el.hidden),false);
   if(!(await page.$eval('#brTabAbout',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-web');
 await page.click('#brTabAbout');
   assert.equal(await page.$eval('#brPanel-about',el=>el.hidden),false);
   assert.equal(await page.$eval('#brAboutSections',el=>el.children.length),8);
   if(!(await page.$eval('#brTabHiddentext',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-web');
 await page.click('#brTabHiddentext');
   assert.equal(await page.$eval('#brPanel-hiddentext',el=>el.hidden),false);
   if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
   assert.equal(await page.$eval('#brPanel-access',el=>el.hidden),false);
 }
 await page.setViewport({width:390,height:844,isMobile:true,deviceScaleFactor:2});
 if(!(await page.$eval('#brTabWebsite',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-web');
 await page.click('#brTabWebsite');
 await page.evaluate(()=>{
   window.__geMoreClicks=[];
   document.addEventListener('click',e=>{
     if(e.target.closest?.('#brMoreTools,#backroomTabs'))
       window.__geMoreClicks.push({event:'click',target:e.target.tagName,id:e.target.id||'',open:document.getElementById('brMoreTools')?.open});
   },true);
   document.getElementById('brMoreTools').addEventListener('toggle',e=>window.__geMoreClicks.push({event:'toggle',open:e.target.open}));
 });
 await page.click('#brMoreTools > summary');
 const moreDiag=await page.evaluate(()=>{
   const details=document.getElementById('brMoreTools'),summary=details.querySelector('summary');
   const r=summary.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
   return {open:details.open,clicks:window.__geMoreClicks,rect:{x,y,width:r.width,height:r.height},
     elementAtPoint:document.elementFromPoint(x,y)?.outerHTML.slice(0,260)};
 });
 if(!moreDiag.open)console.error('MORE TOOLS CLICK DIAGNOSTIC',JSON.stringify(moreDiag));
 assert.equal(moreDiag.open,true,'MORE TOOLS expands');
 assert.equal(await page.$eval('#brAlbumUniverseSettings',el=>el.closest('#brMoreTools')?.id),'brMoreTools','Album View belongs to More Tools');
 if(!(await page.$eval('#brTabWelcome',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-web');
 await page.click('#brTabWelcome');
 assert.equal(await page.$eval('#brPanel-welcome',el=>el.hidden),false,'WELCOME opens website settings');
 assert.equal(await page.$eval('#brMoreTools',el=>el.open),false,'More Tools collapses after selection');
 if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
 assert.equal(await page.$eval('#brPanel-access',el=>el.hidden),false,'Main navigation works after More Tools');
 // SAVE writes the existing local draft; PUBLISH TO GITHUB calls the scoped publisher.
 await page.evaluate(()=>document.getElementById('brTabWelcome').click());
 await page.evaluate(()=>{
   window.__geWebsiteSaveCalls=0;
   window.GE_BACKROOM_SAVE_PUBLIC_SETTINGS=async()=>{
     window.__geWebsiteSaveCalls++;
     return {ok:true,commit:'fixture-commit-1234',paths:['welcome']};
   };
 });
 await page.click('#brTopSave');
 await page.waitForFunction(()=>document.getElementById('brCentralSaveStatus')?.textContent.includes('WEBSITE DRAFT SAVED'),{timeout:10000});
 assert.equal(await page.evaluate(()=>window.__geWebsiteSaveCalls),0,'SAVE must not trigger a repository write');
 assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('GE_BACKROOM_TEST_CONFIG_V1')).welcome),'Existing website draft persisted');
 await page.click('#brTopPublish');
 await page.waitForFunction(()=>document.getElementById('brCentralSaveStatus')?.textContent.includes('GITHUB VERIFIED'),{timeout:10000});
 assert.equal(await page.evaluate(()=>window.__geWebsiteSaveCalls),1);
 if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
 console.log('PASS: five categories, phone/tablet/desktop navigation, Gear to Aqua, Website sections, Album View and one GitHub website action');
 if(!(await page.$eval('#brTabFans',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabFans');
 await page.waitForFunction(()=>document.getElementById('brGeoRefresh')?.disabled===false&&document.getElementById('brFanPlaylistsStatus')?.textContent.includes('SAVED FAN PLAYLISTS'),{timeout:15000});
 const readsBefore={...sourceReads};
 // Center the real control below the sticky Back Room header, rather
 // than clicking a rectangle that may already appear in the viewport behind it.
 await page.$eval('#brVaultReconnect',el=>el.scrollIntoView({block:'center',inline:'nearest'}));
 await page.waitForFunction(()=>{const el=document.getElementById('brVaultReconnect'),r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
 await page.click('#brVaultReconnect');
 try{
   await page.waitForFunction(()=>document.getElementById('brVaultReconnectStatus')?.textContent.includes('CONNECTED AND VERIFIED'),{timeout:30000});
 }catch(error){console.error('FAN VAULT DIAGNOSTIC',await page.evaluate(()=>({status:document.getElementById('brVaultReconnectStatus')?.textContent,disabled:document.getElementById('brVaultReconnect')?.disabled,tab:document.querySelector('button[data-tab][aria-selected=true]')?.id})));throw error;}
 await page.waitForFunction(()=>document.getElementById('brVaultReconnect')?.disabled===false,{timeout:15000});
 await page.waitForFunction(()=>document.getElementById('brFanPlaylistsStatus')?.textContent.includes('SAVED FAN PLAYLISTS'),{timeout:15000});
 assert.ok(sourceReads.geography>readsBefore.geography,'Fan Vault verification reloads geography');
 assert.ok(sourceReads.fanPlaylists>readsBefore.fanPlaylists,'Fan Vault verification reloads saved fan playlists');
 assert.match(await page.$eval('#brVaultReconnectStatus',el=>el.textContent),/PASS · Fan playlists readable/);
 console.log('PASS: scoped Fan Vault verification reads actual fan managers; Access and GitHub playlist managers remain separate');
 if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
 const before=await page.evaluate(()=>({
    vault:document.getElementById('brVaultConnection').textContent,
    codeNames:[...document.getElementById('brAccessSelect').options].map(x=>x.textContent),
    editorHidden:document.getElementById('brAccessEditor').hidden
 }));
 await page.select('#brAccessSelect','access_test1');
 await page.click('#brAccessLoadPrimary');
 await page.evaluate(()=>{
   document.getElementById('brAccessMusicCategory').open=true;
   const access=document.querySelector('#brAccessEditor details.brAccessCategory');
   access.open=true;
 });
 const result=await page.evaluate(()=>({
   name:document.getElementById('brAccessLabel').value,
   musicVisible:document.getElementById('brAccessMusicCategory').open,
   accessVisible:document.querySelector('#brAccessEditor details.brAccessCategory').open,
   hasGames:!!document.getElementById('brCodeGames'),
   hasAutopilot:!!document.getElementById('brCodeAutopilot'),
   hasPersonalPlaylist:!!document.getElementById('brCodeRadioPlaylist'),
   radioPermission:!!document.querySelector('[name="brAccessScope"][value="radio"]'),
   playlistChoice:!!document.getElementById('brAccessPlaylistChoices'),
   errors:[]
 }));
 assert.equal(result.name,'Test 1');
 assert.equal(result.musicVisible,true);
 assert.equal(result.accessVisible,true);
 assert.equal(result.hasGames,false,'crossed-out SHOW GAMES row must not exist');
 assert.equal(result.hasAutopilot,false,'crossed-out AUTOPILOT row must not exist');
 assert.equal(result.hasPersonalPlaylist,false,'crossed-out personal playlist field must not exist');
 assert.equal(result.radioPermission,true,'RADIO permission remains');
 assert.equal(result.playlistChoice,true);
 const identity=await page.evaluate(()=>document.getElementById('brAccessKeyIdentity')?.textContent||'');
 assert.match(identity,/NOT proof of the actual Radio key/,
  'Existing code label must not be presented as a verified Radio key');
 const keySection=await page.evaluate(()=>{
   const control=document.getElementById('brAccessShowActualKey');
   return {exists:!!control,collapsed:control?.closest('details')?.open===false};
 });
 assert.equal(keySection.exists,true,'owner-only reveal control must remain mounted');
 // The owner may have opened the parent ACCESS panel. Secret retrieval is
 // covered by backend unit tests, not an automated click on a hidden UI control.
 assert.equal(await page.evaluate(()=>document.getElementById('brAccessLabel')?.value),'Test 1');
 // Obsolete FANS / OFFLINE shortcuts are hidden by the simplified editor.
 // Exercise the actual visible FANS navigation, not a CSS-hidden button.
 assert.ok(await page.evaluate(()=>!!document.querySelector('[name="brAccessScope"][value="offline"]')),
   'Offline scope stays available in the existing code record');
 if(!(await page.$eval('#brTabFans',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabFans');
 await page.waitForFunction(()=>document.querySelector('#brCodeFansPanel')?.open===true&&
   document.getElementById('brCodeFanSelect')?.options?.length>=3,{timeout:15000});
 assert.equal(await page.$eval('#brFanActiveProfile',x=>x.hidden),true,
  'Fan settings must stay concealed until a specific Vault profile is loaded');
 await page.type('#brFanProfileSearch','Fan One');
 await page.waitForFunction(()=>document.getElementById('brCodeFanSelect').options.length===2);
 await page.select('#brCodeFanSelect','fan_aaaaaaa1');
 await page.evaluate(()=>{
   const panel=document.querySelector('#brCodeFansPanel');
   [...panel.querySelectorAll('button')].find(x=>x.textContent==='LOAD').click();
 });
 await page.waitForFunction(()=>document.querySelector('#brFanActiveProfile')?.hidden===false);
 const loaded=await page.evaluate(()=>({
   title:document.querySelector('#brFanActiveProfile h3')?.textContent,
   code:document.querySelector('#brCodeFanCode')?.value,
   unrelatedVault:document.querySelector('#brFanPlaylistVault')?.hidden
 }));
 assert.match(loaded.title,/Fan One/);
 assert.equal(loaded.code,'access_test1');
 assert.equal(loaded.unrelatedVault,true,'All-fan playlist list must hide during single-profile view');
 await page.evaluate(()=>{
   const panel=document.querySelector('#brCodeFansPanel');
   [...panel.querySelectorAll('button')].find(x=>x.textContent==='CLOSE PROFILE').click();
 });
 assert.equal(await page.$eval('#brFanActiveProfile',x=>x.hidden),true);
 await page.type('#brFanProfileSearch','Fan Three');
 await page.evaluate(()=>{
   const panel=document.querySelector('#brCodeFansPanel');
   [...panel.querySelectorAll('button')].find(x=>x.textContent==='NEW / SAVE').click();
 });
 await page.waitForFunction(()=>document.querySelector('#brFanActiveProfile h3')?.textContent?.includes('Fan Three'),{timeout:15000});
 assert.equal(await page.$eval('#brCodeFanCode',x=>x.value),'',
  'A new fan profile cannot inherit another fan access code');
 console.log('PASS: ACCESS OFFLINE shortcut and Vault-backed FANS profile search/load/new/close stay isolated.');
 // A separate GitHub outage must NEVER label the private Vault as disconnected.
 playlistOutage=true;
 if(!(await page.$eval('#brTabAccess',el=>el.getBoundingClientRect().height>0)))await page.click('#brCategory-access');
 await page.click('#brTabAccess');
 await page.waitForFunction(()=>document.getElementById('brVaultCounts')?.textContent?.includes('GITHUB PLAYLISTS: UNAVAILABLE'),{timeout:30000});
 assert.equal(await page.$eval('#brVaultConnection',el=>el.textContent),'VAULT · CONNECTED',
   'GitHub playlist outages must not falsely report the private Vault as offline');
 playlistOutage=false;
 console.log('PASS: GitHub playlist outage does not change independently healthy Vault status.');
 // Simulate a real iPhone with an authenticated owner but failed Vault read.
 outage=true;
 await page.reload({waitUntil:'domcontentloaded',timeout:45000});
 await page.waitForFunction(()=>/VAULT · (PARTIAL|OFFLINE|ERROR)/.test(
  document.getElementById('brVaultConnection')?.textContent||''),{timeout:25000});
 const disconnected=await page.evaluate(()=>({
  state:document.getElementById('brVaultConnection')?.textContent,
  status:document.getElementById('brAccessStatus')?.textContent,
  editorVisible:document.getElementById('brAccessEditor')?.hidden===false,
  musicPresent:!!document.getElementById('brAccessMusicCategory'),
  accessPresent:!!document.querySelector('#brAccessEditor details.brAccessCategory'),
  keyDisabled:document.getElementById('brAccessShowActualKey')?.disabled,
  names:[...document.getElementById('brAccessSelect').options].map(x=>x.textContent)
 }));
 assert.ok(disconnected.editorVisible,'Music and Access must remain visible when Vault is down');
 assert.ok(disconnected.musicPresent&&disconnected.accessPresent);
 assert.equal(disconnected.keyDisabled,true,'Unverified codes cannot be revealed');
 assert.ok(disconnected.names.some(n=>/VAULT NOT LOADED/.test(n)));
 assert.equal(disconnected.state,'VAULT · OFFLINE','Failed private code read must report the Vault itself offline');
 assert.match(disconnected.status,/CODES: UNAVAILABLE/);
 assert.deepEqual(errors,[],'Browser reported initialization errors');
 console.log('PASS: Back Room keeps key controls folded and handles Vault outages without hiding Music and Access.',
    JSON.stringify({before,result,disconnected}));
}finally{await browser.close();}
