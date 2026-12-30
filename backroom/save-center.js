/* GE Back Room single SAVE control. Each action goes to its existing
   authenticated source. Never silently publish a DJ/on-air queue from
   a general GitHub save and never report success before source readback. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const publish=$('brTopPublish'),undo=$('brTopUndo'),button=$('brTopSave'),display=$('brCentralSaveStatus');
 if(!button||!display)return;
 let busy=false;
 // Secondary tabs are moved out of #backroomTabs into MORE TOOLS.
 // Read the selected tab from the full Back Room, not just the top nav.
 const tab=()=>document.querySelector('#backroomMain button[data-tab][aria-selected="true"]')?.dataset.tab||'radio';
 const draftTabs=['welcome','about','universe','games','moon','gate'];
 const syncLabel=()=>{
   const privateTab=['access','fans'].includes(tab());
   const video=tab()==='radio'&&window.GE_BACKROOM_RADIO_SECTION?.()==='video';
   const label='SAVE',blocked=privateTab||tab()==='finance';if(publish&&publish.disabled!==blocked)publish.disabled=blocked;
   if(button.textContent!==label)button.textContent=label;
   const aria=label+' for the selected Back Room section';if(button.getAttribute('aria-label')!==aria)button.setAttribute('aria-label',aria);
   button.title=video?'Save public video catalog draft locally; publish separately':privateTab?'Save this selected private record to the GE Vault':
     draftTabs.includes(tab())?'Save website draft on this device; publish separately':'Use PUBLISH TO GITHUB for shared settings';
 };
 const syncUndo=()=>{const disabled=busy||tab()!=='radio'||window.GE_BACKROOM_RADIO_SECTION?.()!=='video'||!$('brVideoUndo')||$('brVideoUndo').disabled;if(undo&&undo.disabled!==disabled)undo.disabled=disabled;};
 if(undo)undo.addEventListener('click',()=>{syncUndo();if(!undo.disabled)$('brVideoUndo').click();syncUndo();});
 const root=$('backroomMain');
 // Only selected navigation and source undo/save state can change these controls.
 // Ignore mutations made by the header's own sync, avoiding an endless microtask loop.
 if(root)new MutationObserver(records=>{
   if(!records.some(({target,attributeName})=>
     (attributeName==='aria-selected'&&target.matches('button[data-tab],button[data-br-music-section]'))||
     (attributeName==='disabled'&&(target===button||target===$('brVideoUndo')))))return;
   syncLabel();syncUndo();
 }).observe(root,{subtree:true,attributes:true,attributeFilter:['aria-selected','disabled']});
 syncLabel();syncUndo();
 const show=(message,kind='info')=>{
   display.hidden=false;display.dataset.kind=kind;display.textContent=message;
 };
 const trigger=(id,label,source,statusId)=>{
   const target=$(id);
   if(!target){show(label+' is not connected to its original save handler. Nothing was saved.','error');return false;}
   if(target.disabled){show(label+' is busy or needs a connection. Nothing was saved.','error');return false;}
   show('SAVE REQUESTED · '+label+' → '+source+'. Check confirmation below before leaving this screen.');
   const status=$(statusId);
   // Capture final status from the ORIGINAL record save. This central button
   // cannot claim a GitHub commit unless that publisher verifies it.
   let observer=null,alive=true;
   if(status){
     const original=status.textContent;
     observer=new MutationObserver(()=>{
       const content=(status.textContent||'').trim();
       if(!alive||!content||content===original)return;
       const noChange=/^NO CHANGES\.?$|^ALREADY SAVED\b|^GITHUB · ALL WEBSITE SETTINGS ARE ALREADY SAVED/i.test(content);
       const failed=/CANNOT SAVE|COULD NOT SAVE|NOT SAVED|NOT LOADED|READ ONLY|AUTHORIZATION REJECTED|HTTP 401|HTTP 403|FAILED|UNAVAILABLE|ERROR|BLOCKED|REFUS|SIGN.IN|NEEDS|CANCELLED|NOT VERIFIED|NO GITHUB/i.test(content);
       const success=/PUBLISHED|SAVED|VERIFIED|UPDATED/i.test(content)&&!failed&&!noChange;
       if(failed||success||noChange){
         show(noChange?'NO CHANGES TO SAVE · '+label:
           (success?'CONFIRMED · ':'NOT SAVED · ')+label+' · '+content,
           failed?'error':success?'success':'info');
         if(success&&source==='GITHUB'&&/GITHUB VERIFIED|SAVED.*GITHUB|GITHUB COMMIT/i.test(content)){
           const github=$('brGithubConnection');
           if(github){github.textContent='GITHUB · WRITE VERIFIED · '+content.slice(0,115);github.style.color='#9cf4cc';}
         }
         observer.disconnect();alive=false;
       }
     });
     observer.observe(status,{childList:true,subtree:true,characterData:true});
     setTimeout(()=>{
       if(!alive)return;
       observer?.disconnect();alive=false;
       show('SAVE NOT VERIFIED · '+label+' · No final confirmation was received. Check the original section before trying again.','error');
     },45000);
   }
   target.click();
   return true;
 };
 const watchFanResult=()=>{
   const status=$('brFanVaultSaveStatus');
   if(!status)return;
   const observer=new MutationObserver(()=>{
     const content=(status.textContent||'').trim();
     if(!/SAVED IN GE VAULT|NEW FAN PROFILE SAVED IN GE VAULT|NOT SAVED|FAN PROFILE NOT SAVED|NOT VERIFIED/i.test(content))return;
     const failed=/NOT SAVED|NOT VERIFIED/i.test(content);
     show((failed?'NOT SAVED · ':'VAULT VERIFIED · ')+content,failed?'error':'success');
     observer.disconnect();
   });
   observer.observe(status,{childList:true,subtree:true,characterData:true});
   setTimeout(()=>observer.disconnect(),45000);
 };
 const selectedSave=(publishPublic=false)=>{
   const current=tab();
   if(current==='radio'&&window.GE_BACKROOM_RADIO_SECTION?.()==='video'){
     if(busy)return;
     if(!window.GE_VIDEO_CATALOG_ADMIN?.publish){show('Video catalog unavailable. Nothing saved.','error');return;}
     busy=true;button.disabled=true;show(publishPublic?'PUBLISHING PUBLIC VIDEO CATALOG…':'SAVING VIDEO CATALOG DRAFT…');
     Promise.resolve().then(()=>publishPublic?window.GE_VIDEO_CATALOG_ADMIN.publish():window.GE_VIDEO_CATALOG_ADMIN.saveDraft()).then(result=>{
       if(result?.ok)show(result.commit?'VIDEO CATALOG GITHUB VERIFIED · '+result.commit.slice(0,12)+'. Deployment not yet verified.':'VIDEO CATALOG DRAFT SAVED ON THIS DEVICE','success');
       else if(!result?.cancelled)show('VIDEO CATALOG SAVE NOT VERIFIED.','error');
     }).catch(error=>show('NOT SAVED · '+String(error.message||error),'error'))
       .finally(()=>{busy=false;button.disabled=false});
     return;
   }
   if(!publishPublic&&draftTabs.includes(current)){
     try{
       if(window.GE_BACKROOM_SAVE_WEBSITE_DRAFT?.()!==true)throw Error('Website draft saver unavailable');
       show('WEBSITE DRAFT SAVED ON THIS DEVICE · Not published to GitHub','success');
     }catch(error){show('NOT SAVED · '+String(error.message||error),'error');}
     return;
   }
   if(!publishPublic&&!['access','fans'].includes(current)){show('Use PUBLISH TO GITHUB for this section. Local draft saving is not available here.');return;}
   if(current==='radio'&&window.GE_BACKROOM_RADIO_SECTION?.()==='playlists')
     return trigger('brPlaylistSave','GE PLAYLIST','GITHUB','brPlaylistStatus');
   if(current==='gear'){
     if(busy)return;
     if(typeof window.GE_BACKROOM_SAVE_GEAR!=='function'){show('GEAR publisher unavailable. Nothing saved.','error');return;}
     busy=true;button.disabled=true;show('SAVING GEAR…');
     Promise.resolve().then(()=>window.GE_BACKROOM_SAVE_GEAR()).then(result=>{
       if(result?.unchanged)show('GEAR · NO CHANGES · published values verified.');
       else if(result?.ok&&result.commit){
         show('GITHUB VERIFIED · GEAR · '+result.commit.slice(0,12),'success');
         const github=$('brGithubConnection');if(github){github.textContent='GITHUB · WRITE VERIFIED · COMMIT '+result.commit.slice(0,12);github.style.color='#9cf4cc';}
       }else show('NOT SAVED · '+(result?.error||'No verified Gear commit.'),'error');
     }).catch(error=>show('NOT SAVED · '+String(error.message||error),'error')).finally(()=>{busy=false;button.disabled=false;});
     return;
   }
   if(current==='finance'){show('FINANCE records are recorded by the private payment service, not GitHub.');return;}
   const albumLayout=window.GE_BACKROOM_MORE_TOOLS_DIRTY?.()===true;
   if(current==='radio'&&$('brRadioOpening')?.open&&window.GE_BACKROOM_RADIO_OPENING_DIRTY?.()&&!window.GE_BACKROOM_ROUTER_DIRTY?.())return trigger('brOpeningSave','RADIO OPENING','GITHUB','brOpeningStatus');
   if(current==='website'&&!albumLayout)
     return trigger('brPublicPlayerSave','PUBLIC PLAYER PROFILE','GITHUB','brPublicPlayerStatus');
   if(albumLayout||['welcome','about','universe','hiddentext','games','moon','gate'].includes(current)||(current==='radio'&&window.GE_BACKROOM_RADIO_SECTION?.()!=='playlists'&&!window.GE_BACKROOM_ROUTER_DIRTY?.()&&window.GE_BACKROOM_ALBUM_LAYOUT_DIRTY?.())){
     if(typeof window.GE_BACKROOM_SAVE_PUBLIC_SETTINGS!=='function'){
       show('Website GitHub publisher did not initialize. Nothing saved.','error');return;
     }
     if(busy)return;
     busy=true;button.disabled=true;
     show('CHECKING WEBSITE CHANGES BEFORE GITHUB SAVE…');
     Promise.resolve().then(()=>window.GE_BACKROOM_SAVE_PUBLIC_SETTINGS(albumLayout?'albumLayout':current==='hiddentext'?'hiddenText':current==='about'?'about':undefined)).then(result=>{
       if(result?.cancelled)show('SAVE CANCELLED · No settings changed.');
       else if(result?.unchanged)show('NO WEBSITE CHANGES · No GitHub write was needed or attempted.','info');
       else if(result?.ok){
         show('GITHUB VERIFIED · '+result.commit.slice(0,12)+' · '+result.paths.join(', ').toUpperCase()+
           '. No private Vault records or live DJ queue changed.','success');
         const github=$('brGithubConnection');
         if(github){github.textContent='GITHUB · WRITE VERIFIED · COMMIT '+result.commit.slice(0,12);github.style.color='#9cf4cc';}
       }else show('SAVE NOT VERIFIED · Publisher returned no confirmed GitHub commit.','error');
     }).catch(error=>show('NOT SAVED · '+String(error.message||error),'error'))
       .finally(()=>{busy=false;button.disabled=false});
     return;
   }
   if(current==='radio'){
     return trigger('brRouteSave','MUSIC CATALOG ROUTING','GITHUB','brRouteStatus');
   }
   if(current==='access'){
     if($('brAccessEditor')?.hidden){
       show('CHOOSE OR CREATE AN ACCESS CODE FIRST. Review the permissions, then press SAVE. No code was issued.','error');
       return;
     }
     // One Access Codes SAVE path. The primary workbench handler resolves
     // duplicate names, new versus existing keys and confirmed Vault updates.
     // Bypassing it through the old hidden issue/edit controls could select
     // the wrong record or attempt to reissue an existing secret.
     return trigger('brAccessSavePrimary',
       'ACCESS CODE','PRIVATE VAULT','brAccessStatus');
   }
   if(current==='fans'){
     const profile=$('brFanActiveProfile');
     const panel=$('brCodeFansPanel');
     if(!panel?.open){panel?.setAttribute('open','');show('OPEN FANS, load a profile or enter a new fan name, then press SAVE.','error');return;}
     const allButtons=[...panel.querySelectorAll('button')];
     const fanAction=(label)=>allButtons.find(x=>x.textContent.trim()===label&&!x.disabled);
     if(profile&&!profile.hidden){
       const target=fanAction('SAVE FAN CODE');
       if(!target){show('No loaded fan code save control. Nothing saved.','error');return}
       if(!confirm('Save this fan’s selected access-code assignment to PRIVATE VAULT?'))return;
       show('SAVING FAN CODE LINK TO PRIVATE VAULT…');watchFanResult();target.click();return;
     }
     const name=$('brFanProfileSearch')?.value.trim()||'';
     if(name){
       const target=fanAction('NEW / SAVE');
       if(!target){show('New fan profile control unavailable. Nothing saved.','error');return}
       if(!confirm('Create a new PRIVATE VAULT fan profile named "'+name.slice(0,80)+'"?'))return;
       show('CREATING FAN IN PRIVATE VAULT…');watchFanResult();target.click();return;
     }
     show('CHOOSE AN EXISTING FAN OR ENTER A NEW NAME BEFORE SAVING. No records changed.','error');
     return;
   }
   show('This section has no editable record to save. Select RADIO, ACCESS CODES, FANS or a website setting.','error');
 };
 button.addEventListener('click',()=>selectedSave(false));
 if(publish)publish.addEventListener('click',()=>{if(!['access','fans','finance'].includes(tab()))selectedSave(true);});
 window.GE_BACKROOM_SAVE_ACTIVE=selectedSave;
})();
