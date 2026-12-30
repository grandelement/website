// ==UserScript==
// @name         GE Studios | Messenger Video Collector
// @namespace    https://grandelement.com/video-studio
// @version      0.4.9
// @description  Collect visible Messenger video links, metadata and preview thumbnails. Export catalog and download directly accessible media with private metadata sidecars.
// @match        https://business.facebook.com/*
// @match        https://www.facebook.com/*
// @match        https://www.facebook.com/latest/*
// @match        https://www.messenger.com/*
// @match        https://messenger.com/*
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/grandelement/website/main/video-studio/ge-messenger-collector.user.js
// @downloadURL  https://raw.githubusercontent.com/grandelement/website/main/video-studio/ge-messenger-collector.user.js
// @grant        GM_setClipboard
// @grant        GM_info
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // No automated logins, private APIs, hidden network calls, CAPTCHA bypass or third-party uploads.
  // Scans only rendered/open Messenger page content. Other chat threads need opening or a Meta export.
  const inMessenger = () => /business\.facebook\.com|\/messages(?:\/|$)|messenger\.com/.test(location.host + location.pathname);

  const STORE = 'ge_studios_video_collector_v1';
  function commentText(value){
    const t=String(value||'').trim();
    if(/^(?:Enter,\s*)?Message sent\b/i.test(t)||/^(?:One|\d+) rich content attachments? attached\.?$/i.test(t)||/^(?:Go to link|Open attachment|Play)$/i.test(t))return '';
    return t;
  }
  let clips = readStore();
  if(!GM_getValue('ge_comment_cleanup_backup_041',null))GM_setValue('ge_comment_cleanup_backup_041',JSON.stringify(clips));
  for(const c of clips){for(const e of c.messenger_messages||[])e.nearby_messages=(e.nearby_messages||[]).filter(n=>n.direction==='next'&&commentText(n.text));c.comment_candidates=[...new Set((c.messenger_messages||[]).flatMap(e=>(e.nearby_messages||[]).map(n=>n.text)).filter(Boolean))];}
  const byURL = new Map(clips.map(c => [c.source_url,c]));
  let loading = false, stopRequested=false;
  let statusEl, countEl, resultsEl, searchEl, maxEl;
  let search = '';
  const VIDEO_EXT = /\.(mp4|mov|m4v|webm|gif|m3u8)(?:[?#]|$)/i;

  function clean(s, max=1400) {
    return String(s || '').replace(/\s+/g,' ').trim().slice(0, max);
  }
  function norm(raw) {
    try {
      const u = new URL(raw, location.href);
      if (!/^https?:$/.test(u.protocol)) return '';
      u.hash = '';
      ['fbclid','igshid','gclid','si','utm_source','utm_medium','utm_campaign','utm_term','utm_content'].forEach(k => u.searchParams.delete(k));
      return u.toString();
    } catch { return ''; }
  }
  function platform(u) {
    try { return new URL(u).hostname.replace(/^www\./,'').toLowerCase(); } catch { return ''; }
  }
  function isVideo(u) {
    const h = platform(u), path = (()=>{try{return new URL(u).pathname.toLowerCase()}catch{return ''}})();
    if (VIDEO_EXT.test(u)) return true;
    if (h === 'youtu.be') return true;
    if (h.endsWith('youtube.com')) return /\/(watch|shorts|live|embed)\b/.test(path);
    if (h.endsWith('instagram.com')) return /\/(reel|reels|p|tv)\//.test(path);
    if (h.endsWith('tiktok.com')) return /\/video\/|\/t\//.test(path);
    if (h.endsWith('facebook.com') || h === 'fb.watch') return h === 'fb.watch' || /\/(videos|reels?|watch)\b|\/share\/(v|r)\/|video\.php/.test(path);
    if (h.endsWith('vimeo.com') || h.endsWith('streamable.com') || h.endsWith('dailymotion.com')) return path.length > 2;
    if (h === 'x.com' || h === 'twitter.com') return /\/status\//.test(path);
    if (h.endsWith('rumble.com')) return /^\/v/.test(path);
    if (h.includes('fbcdn.net')) return /video|\.mp4|\.m4v/.test(u);
    return false;
  }
  function idFor(u) {
    let h = 2166136261;
    for (let i=0;i<u.length;i++) { h ^= u.charCodeAt(i); h = Math.imul(h,16777619); }
    return 'GEV-' + (h>>>0).toString(16).padStart(8,'0');
  }
  function readStore() {
    try { const a = JSON.parse(GM_getValue(STORE, '[]')); return Array.isArray(a) ? a.map(c=>{if(c.right_to_use?.status==='confirmed_by_GE_Studios_via_Messenger'&&!c.right_to_use?.proof_private_ref)c.right_to_use={status:'unreviewed',scope:null,proof_private_ref:null};return c}) : []; } catch { return []; }
  }
  function persist() {
    try { GM_setValue(STORE, JSON.stringify(clips)); }
    catch (e) { setStatus('Storage full: export your catalog now. ' + String(e).slice(0,70)); }
  }
  function setStatus(text) { if (statusEl) statusEl.textContent = text; }
  function timestamp(el) {
    if (!el) return null;
    const t = el.querySelector('time[datetime], abbr[data-utime], [data-utime]');
    if (t) {
      const v = t.getAttribute('datetime') || t.getAttribute('data-utime');
      const d = /^\d+$/.test(v || '') ? new Date(Number(v)*1000) : new Date(v);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    return null; // Never use today's date as an invented post/publication date.
  }
  const ROW='[role="row"],[role="listitem"],[data-message-id],[data-testid="message-container"],[data-scope="message"]';
  const MESSAGE='[aria-roledescription="message"][data-message-id]';
  function findMessage(el) {
    return el.closest(MESSAGE) || el.closest(ROW) || el.closest('[role="group"]') || el.parentElement || el;
  }
  function rawText(el) { return String(el?.innerText || '').trim(); }
  function getMeta(el) {
    const box=findMessage(el), text=rawText(box);
    const card=el.closest('a[href]') || el;
    const preview=rawText(card);
    const img=card.querySelector('img[src]')||box.querySelector('img[src]');
    const v=card.querySelector('video')||box.querySelector('video');
    const sender=box.querySelector('[data-testid="message-sender"],[data-sender-name],[data-testid="message_sender"]');
    const messageLabel=box.getAttribute('aria-label')||'';
    const labelParts=messageLabel.match(/^At (.+?), ([^:]+):\s*([\s\S]*)$/i);
    const senderName=clean(sender?.getAttribute('data-sender-name')||sender?.textContent||labelParts?.[2]||'',180)||null;
    const senderProfile=sender?.closest('a[href]')?.href||sender?.querySelector('a[href]')?.href||null;
    const label=clean(card.getAttribute('aria-label')||card.getAttribute('title')||'',180);
    const title=/^(go to link|open attachment)$/i.test(label)?null:label||null;
    const nearby=[];
    const messages=[...document.querySelectorAll(MESSAGE)].filter(n=>!n.closest('#ge-video-panel'));
    const index=messages.indexOf(box);
    const hasMedia=n=>!!n.querySelector('video')||[...n.querySelectorAll('a[href]')].some(a=>isVideo(norm(a.href)))||/open attachment|video attachment|rich content attachments? attached/i.test((n.getAttribute('aria-label')||'')+' '+rawText(n));
    for(const [direction,step] of [['next',1]]){
      if(index<0)break;
      for(let offset=1;offset<messages.length;offset++){
        const node=messages[index+step*offset];
        if(!node||hasMedia(node))break;
        const label=node.getAttribute('aria-label')||'';
        const match=label.match(/^At (.+?), ([^:]+):\s*([\s\S]*)$/i);
        const t=commentText(rawText(node))||commentText(match?.[3]);
        if(!t)continue;
        nearby.push({direction,distance:offset,text:t,message_id:node.getAttribute('data-message-id'),
          sender:match?.[2]||null,displayed_time:match?.[1]||null,shared_at:timestamp(node),association:'following_video_comment_candidate'});
      }
    }
    const previewLines=preview.split(/\n/).map(t=>t.trim()).filter(t=>t&&!/^(go to link|play|open attachment)$/i.test(t));
    const posterCandidate=previewLines[0]||null;
    const messageId=box.getAttribute('data-message-id')||null;
    return {title,source_text:text||null,preview_text:preview||null,
      message_id:messageId,nearby_messages:nearby,poster_candidate:posterCandidate,displayed_time:labelParts?.[1]||null,
      thumbnail:v?.getAttribute('poster')||img?.currentSrc||img?.src||null,
      senderName,senderProfile,shared_at:timestamp(box),
      duration_seconds:v&&Number.isFinite(v.duration)?Math.round(v.duration*100)/100:null,
      message_href:location.href};
  }
  function creatorFromLink(u) {
    try {
      const p = new URL(u), m = p.pathname.match(/\/(@[A-Za-z0-9._-]+)\/video\/|\/([A-Za-z0-9_]+)\/status\//);
      return m?.[1] || (m?.[2] ? '@'+m[2] : null);
    } catch { return null; }
  }
  function add(url, meta={}, origin='rendered_message') {
    const u = norm(url);
    if (!u || !isVideo(u)) return false;
    let x = byURL.get(u);
    if (!x) {
      const creator = creatorFromLink(u);
      x = {
        id:idFor(u), source_url:u, platform:platform(u),
        original_title:meta.title || null, creator_handle:creator,
        creator_display_name:null, creator_profile:null, copyright_owner:null,
        post_date:null, messenger_shared_at:meta.shared_at || null,
        messenger_sender:meta.senderName||null, messenger_sender_profile:meta.senderProfile||null, creator_email:null,
        added_at:new Date().toISOString(), description:meta.source_text || '',
        comments_visible:null, creator_credit:creator || null, duration_seconds:meta.duration_seconds ?? null,
        thumbnail_url:meta.thumbnail || null, direct_media_url:null, local_media_filename:null,
        occurrences:(meta.shared_at||meta.senderName)?[{shared_at:meta.shared_at||null,sender:meta.senderName||null,conversation:meta.message_href||location.href}]:[],
        right_to_use:{status:'unreviewed', scope:null, proof_private_ref:null},
        shared_from_page:meta.message_href || location.href, origins:[origin],
        selected:false, notes:''
      };
      clips.push(x);byURL.set(u,x);
      mergeMessage(x,meta);
      return true;
    }
    x.origins ||= [];
    if (!x.origins.includes(origin)) x.origins.push(origin);
    if(!x.messenger_sender&&meta.senderName)x.messenger_sender=meta.senderName;
    if(!x.messenger_sender_profile&&meta.senderProfile)x.messenger_sender_profile=meta.senderProfile;
    x.occurrences ||= [];
    if(meta.shared_at||meta.senderName){const occurrence={shared_at:meta.shared_at||null,sender:meta.senderName||null,conversation:meta.message_href||location.href};if(!x.occurrences.some(o=>JSON.stringify(o)===JSON.stringify(occurrence)))x.occurrences.push(occurrence);}
    if ((!x.original_title || /^(go to link|open attachment|https?:)/i.test(x.original_title)) && meta.title) x.original_title=meta.title;
    if (!x.thumbnail_url && meta.thumbnail) x.thumbnail_url=meta.thumbnail;
    mergeMessage(x,meta);
    if (!x.messenger_shared_at && meta.shared_at) x.messenger_shared_at=meta.shared_at;
    if (x.duration_seconds == null && meta.duration_seconds != null) x.duration_seconds=meta.duration_seconds;
    return false;
  }
  function mergeMessage(x,meta) {
    x.poster_name ??= null;
    x.poster_profile ??= null;
    x.poster_status ??= 'unverified';
    x.messenger_messages ||= [];
    if (!meta.source_text && !meta.message_id) return;
    const entry={message_id:meta.message_id||null,conversation:meta.message_href||location.href,
      sender:meta.senderName||null,shared_at:meta.shared_at||null,displayed_time:meta.displayed_time||null,text:meta.source_text,
      preview_text:meta.preview_text||null,nearby_messages:meta.nearby_messages||[],
      association:'rendered_message_context'};
    const key=e=>JSON.stringify([e.message_id,e.conversation,e.sender,e.shared_at,e.text]);
    const old=x.messenger_messages.find(e=>key(e)===key(entry));
    if(!old)x.messenger_messages.push(entry);
    else {old.nearby_messages ||= [];for(const n of entry.nearby_messages)if(!old.nearby_messages.some(v=>v.message_id&&v.message_id===n.message_id||JSON.stringify(v)===JSON.stringify(n)))old.nearby_messages.push(n);}
    const blocks=[...new Set(x.messenger_messages.map(e=>e.text).filter(Boolean))];
    x.messenger_text=blocks.join('\n\n');
    x.preview_text=meta.preview_text||x.preview_text||null;
    if(!x.description)x.description=meta.source_text;
    x.poster_candidate=meta.poster_candidate||x.poster_candidate||null;
    x.comment_candidates=[...new Set(x.messenger_messages.flatMap(e=>(e.nearby_messages||[]).filter(n=>n.direction==='next'&&commentText(n.text)).map(n=>n.text)).filter(Boolean))];
  }
  function scanOpen(area=null,quiet=false) {
    let added=0;
    // We deliberately avoid invisible scripts, API payloads, authentication tokens and unrelated account data.
    const scopes = [...document.querySelectorAll('main,[role="main"]')];
    const root = area || scopes.sort((a,b)=>(b.querySelectorAll('a[href]').length)-(a.querySelectorAll('a[href]').length))[0] || document.body;
    const anchors = [...root.querySelectorAll('a[href]')];
    for (const a of anchors) {
      if (a.closest('#ge-video-panel')) continue;
      const u = norm(a.href);
      if (!isVideo(u)) continue;
      if (add(u,getMeta(a))) added++;
      const vid=findMessage(a).querySelector('video');
      const src = vid?.currentSrc || vid?.src;
      if (src && /^https?:/.test(src) && isVideo(src)) {
        const rec=byURL.get(u);
        if (rec && !rec.direct_media_url) rec.direct_media_url=src;
      }
    }
    // Direct video files visible in the open conversation are also candidates.
    for (const v of root.querySelectorAll('video')) {
      const u=v.currentSrc || v.getAttribute('src') || v.querySelector('source[src]')?.src;
      if (u && /^https?:/.test(u) && isVideo(u)) {
        if (add(u,getMeta(v),'visible_video_player')) added++;
        const rec=byURL.get(norm(u));
        if (rec) rec.direct_media_url=u;
      }
    }
    persist();if(!quiet)render();
    if(!quiet)setStatus('Found ' + added + ' new links. Catalog total: ' + clips.length + '. Current rendered conversation only.');
  }
  async function loadOlder() {
    if (loading) {stopRequested=true;setStatus('Stopping after current scroll.');return;}
    loading=true;stopRequested=false;
    const max=Math.min(10000,Math.max(0,Number(maxEl.value)||0));
    const candidates=[...document.querySelectorAll('main *,[role="main"] *,[role="log"],[role="grid"]')]
      .filter(e=>!e.closest('#ge-video-panel')&&e.clientHeight>140&&e.scrollHeight>e.clientHeight+40&&/auto|scroll/.test(getComputedStyle(e).overflowY))
      .map(e=>({e,score:e.querySelectorAll('[role="row"],[data-testid*="message"],video').length*10000+e.clientHeight*e.clientWidth/1000}))
      .sort((a,b)=>b.score-a.score);
    const area=candidates[0]?.e;
    if(!area){scanOpen();loading=false;setStatus('No scrollable conversation detected. Open a conversation with older messages.');return;}
    const conversation=location.href;
    const fingerprint=()=>{const nodes=[...area.querySelectorAll('[role="row"],[role="listitem"],[data-testid*="message"],time,video')];const first=nodes.slice(0,6).map(n=>clean(n.textContent,220)+' '+(n.getAttribute('datetime')||'')+' '+(n.getAttribute('src')||'')).join('|');return area.scrollHeight+'|'+nodes.length+'|'+first;};
    let stagnant=0,i=0,reason='Paused by you';
    try{
      while(!stopRequested&&(!max||i<max)){
        if(!area.isConnected||location.href!==conversation){reason='Conversation changed';break;}
        scanOpen(area,true);const before=fingerprint();
        // Scan before every movement: virtualized rows can disappear while scrolling.
        const reversed=getComputedStyle(area).flexDirection==='column-reverse'||area.scrollTop<0;
        const limit=reversed?-(area.scrollHeight-area.clientHeight):0;
        area.scrollTop=Math.max(limit,area.scrollTop-Math.max(120,Math.floor(area.clientHeight*.8)));
        area.dispatchEvent(new Event('scroll',{bubbles:true}));
        await new Promise(r=>setTimeout(r,1500));
        scanOpen(area,true);i++;
        const after=fingerprint(),atStart=reversed?area.scrollTop<=-(area.scrollHeight-area.clientHeight)+3:area.scrollTop<=2;
        stagnant=atStart&&before===after?stagnant+1:0;
        setStatus('Loading conversation · '+i+' steps · '+clips.length+' links · '+stagnant+'/12 stable at oldest edge. Click again to pause.');
        if(i%8===0)renderCount();
        if(stagnant>=12){reason='No further history appeared after 18 seconds at the oldest edge; completeness is not guaranteed';break;}
      }
      if(!stopRequested&&max&&i>=max)reason='Configured step limit reached';
    }catch(e){reason='Interrupted: '+String(e.message||e);}
    finally{loading=false;persist();render();setStatus(reason+'. '+clips.length+' unique links saved. Resume if needed; use Meta All Time export for other conversations.');}
  }
  function slug(s) {
    return clean(s,140).replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').replace(/^\.+|\.+$/g,'').slice(0,85) || 'Untitled';
  }
  function basename(c) {
    const date=c.post_date || c.messenger_shared_at || 'Date not retrieved';
    return slug(date + ' ' + (c.original_title || 'Untitled video') + ' ' +
                (c.creator_handle || c.creator_display_name || 'creator unknown')) + ' ['+c.id+']';
  }
  function saveJson(name,obj) {
    const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json'});
    const a=document.createElement('a'); const u=URL.createObjectURL(blob);
    a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),60000);
  }
  const diagnosticEvents=[];
  function diagnosticEvent(event){diagnosticEvents.push({at:new Date().toISOString(),...event});if(diagnosticEvents.length>60)diagnosticEvents.shift();}
  function localRequest(method,path,data,token,probe=false){
    return new Promise((resolve,reject)=>{
      const started=Date.now(),route=path.startsWith('/jobs/')?'/jobs/:id':path;
      const finish=(kind,status=0)=>diagnosticEvent({method,route,kind,status,elapsed_ms:Date.now()-started});
      GM_xmlhttpRequest({method,url:'http://127.0.0.1:8765'+path,headers:{'Content-Type':'application/json',...(token?{'Authorization':'Bearer '+token}:{})},data:data?JSON.stringify(data):undefined,timeout:probe?5000:30000,
        onload:r=>{finish('http',r.status);if(probe){resolve(r.status);return;}try{if(r.status!==200)throw Error('Local service HTTP '+r.status);resolve(JSON.parse(r.responseText));}catch(e){reject(e);}},
        onerror:()=>{finish('network_error');reject(Error('Local service connection failed'));},
        ontimeout:()=>{finish('timeout');reject(Error('Local service timed out'));},
        onabort:()=>{finish('aborted');reject(Error('Local service request aborted'));}
      });
    });
  }
  async function copyDiagnostics(){
    setStatus('Checking local service…');
    const key=GM_getValue('ge_service_key','');
    const probe=async(token)=>{try{return await localRequest('GET','/',undefined,token,true);}catch(e){return String(e.message);}};
    const unauthenticated=await probe('');
    const authenticated=key?await probe(key):'No saved key';
    const counts=(field)=>Object.fromEntries(['complete','no_speech','failed','downloading','processing'].map(v=>[v,clips.filter(c=>c[field]===v).length]));
    const report={collector_version:GM_info.script.version,panel_version:document.querySelector('#ge-video-panel .ge-top strong')?.textContent||null,browser:navigator.userAgent,host:location.hostname,online:navigator.onLine,records:clips.length,selected:clips.filter(c=>c.selected).length,loading,transcribing,key_present:!!key,local_service:{unauthenticated,authenticated},downloads:counts('download_status'),transcripts:counts('transcript_status'),recent_requests:diagnosticEvents.slice(),timestamp:new Date().toISOString()};
    GM_setClipboard(JSON.stringify(report,null,2),'text');setStatus('Diagnostics copied. Paste into ChatGPT.');
  }
  let transcribing=false;
  async function transcribeSelected(){
    diagnosticEvent({kind:'transcribe_clicked'});
    if(transcribing){setStatus('A transcription job is already running.');return;}
    const chosen=clips.filter(c=>c.selected);
    diagnosticEvent({kind:'selection',count:chosen.length});
    if(!chosen.length){setStatus('Select videos first.');return;}
    let token=String(GM_getValue('ge_service_key','')).trim();
    if(!token){token=String(prompt('Enter the GE local transcription service key','')||'').trim();if(!token){diagnosticEvent({kind:'key_entry_cancelled'});setStatus('Service key required.');return;}GM_setValue('ge_service_key',token);}
    if(!document.getElementById('ge-download-authorized')?.checked){diagnosticEvent({kind:'authorization_required'});setStatus('Check permission to download selected videos first.');return;}
    diagnosticEvent({kind:'authorization_confirmed'});
    const request=(method,path,data)=>localRequest(method,path,data,token);
    transcribing=true;
    setStatus('Connecting to local transcription service…');
    try{
      const job=await request('POST','/jobs',{clips:chosen.map(c=>({id:c.id,source_url:c.source_url,local_media_filename:c.local_media_filename}))});
      while(true){
        const result=await request('GET','/jobs/'+job.id);
        for(const record of result.clips||[]){
          const c=clips.find(x=>x.id===record.id&&x.source_url===record.source_url);
          if(c)for(const k of ['download_status','download_error','transcript','transcript_segments','transcript_words','transcript_timing_version','transcript_language','transcript_status','transcript_engine','transcript_source_sha256','transcript_error','local_media_filename','download_source_metadata'])if(k in record)c[k]=record[k];
        }
        for(const record of result.clips||[]){const c=clips.find(x=>x.id===record.id&&x.source_url===record.source_url);const m=record.download_source_metadata;if(!c||!m)continue;if(m.title&&(!c.original_title||/^(go to link|open attachment)$/i.test(c.original_title)))c.original_title=m.title;if(m.uploader||m.channel)c.poster_name=m.uploader||m.channel;if(m.uploader_url||m.channel_url)c.poster_profile=m.uploader_url||m.channel_url;if(m.duration!=null)c.duration_seconds=m.duration;if(!c.post_date&&/^\d{8}$/.test(m.upload_date||''))c.post_date=m.upload_date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');}
        persist();if(resultsEl?.isConnected)render();
        setStatus(result.status+' · '+(result.clips||[]).filter(c=>c.transcript_status==='complete'||c.transcript_status==='no_speech').length+'/'+chosen.length+' transcribed');
        const errors=(result.clips||[]).filter(c=>c.download_error||c.transcript_error);if(errors.length)setStatus(result.status+' · '+errors.length+' errors: '+String(errors[0].download_error||errors[0].transcript_error).slice(0,500));
        if(result.done)break;
        await new Promise(r=>setTimeout(r,3000));
      }
    }finally{transcribing=false;}
  }
  function saveCsv() {
    const fields=['id','source_url','original_title','creator_handle','creator_display_name',
      'creator_profile','creator_email','messenger_sender','messenger_sender_profile','post_date','messenger_shared_at','duration_seconds','description',
      'comments_visible','creator_credit','poster_name','poster_profile','poster_status','poster_candidate','comment_candidates','preview_text','messenger_text','messenger_messages','notes','right_to_use','direct_media_url','local_media_filename','transcript','transcript_segments','transcript_language','transcript_status','transcript_engine','download_source_metadata'];
    const q=v=>'"'+String(v==null?'':typeof v==='object'?JSON.stringify(v):v).replace(/"/g,'""')+'"';
    const data=[fields.map(q).join(','),...clips.map(c=>fields.map(k=>q(c[k])).join(','))].join('\r\n');
    const u=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=u;a.download='GE-Video-Catalog.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);
  }
  function exportJson() {
    saveJson('GE-Video-Catalog.json',{
      schema_version:1,source:'GE Studios Messenger collector',
      export_time:new Date().toISOString(),
      warning:'Private Messenger metadata. Do not commit to public GitHub. Captured fields may be partial. Confirm actual rights and attribution before publication.',
      clips
    });
  }
  function createProject() {
    const chosen=clips.filter(c=>c.selected);
    saveJson('GE-Video-Project.json',{
      schema_version:1,project_name:'Grand Element Music Video',song_file:'CHOOSE_SONG',
      logo_file:'CHOOSE_ACTUAL_GE_SHIP_PNG',output:'GE-Music-Video.mp4',
      style:{motion:'smooth_slow_motion',interpolation:'optical_flow_review_required',
        transitions:['fade','dissolve','smoothleft','smoothright','circleopen','slideleft','wipeup','zoomin','radial'],
        mix:'varied',song_synced:true,logo_intro:true,logo_outro:true,
        central_ship_aura:'audio_reactive_requested'},
      clips:chosen.map(c=>({id:c.id,source_url:c.source_url,local_file:c.local_media_filename||null,
        creator_credit:c.creator_credit,notes:c.notes,transition:null}))
    });
    setStatus('Project manifest exported with '+chosen.length+' selected clips. Video renderer runs separately.');
  }
  function downloadSelected() {
    const chosen=clips.filter(c=>c.selected);
    if(!chosen.length){setStatus('Select at least one clip.');return;}
    saveJson('GE-Selected-Media.json',{schema_version:1,clips:chosen});
    setStatus('Exported '+chosen.length+' source records. Obtain authorized media files through the original account/creator; import them with this JSON into Studio.');
  }
  function textInput(value, onChange, placeholder='') {
    const i=document.createElement('input');i.value=value||'';i.placeholder=placeholder;
    i.addEventListener('change',()=>{onChange(i.value);persist();renderCount();});
    return i;
  }
  function createButton(text, click) {
    const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();try{Promise.resolve(click()).catch(e=>setStatus('Action failed: '+String(e.message||e)));}catch(e){setStatus('Action failed: '+String(e.message||e));}});return b;
  }
  function renderCount() {
    if(countEl) countEl.textContent=clips.length+' saved | '+clips.filter(x=>x.selected).length+' selected';
  }
  function render() {
    renderCount();
    resultsEl.replaceChildren();
    const filtered=clips.filter(c=>!search || [c.original_title,c.creator_handle,c.creator_display_name,c.messenger_sender,c.description,c.messenger_text,c.notes,c.poster_name,c.poster_candidate,(c.comment_candidates||[]).join(' '),c.transcript,c.source_url].join(' ').toLowerCase().includes(search));
    for (const c of filtered.slice(0,200)) {
      const row=document.createElement('div'); row.className='ge-clip';
      const box=document.createElement('input');box.type='checkbox';box.checked=!!c.selected;
      box.addEventListener('change',()=>{c.selected=box.checked;persist();renderCount()});
      const info=document.createElement('div');info.className='ge-info';
      const head=document.createElement('div');head.className='ge-head';
      const open=document.createElement('a');open.href=c.source_url;open.target='_blank';open.rel='noopener noreferrer';
      open.textContent=c.original_title&&!/^(go to link|open attachment)$/i.test(c.original_title)?c.original_title:'Untitled video / review original';
      head.append(open);
      const sub=document.createElement('div');sub.className='ge-small';
      sub.textContent=[c.post_date||c.messenger_shared_at||'undated',c.creator_handle||c.creator_display_name||c.poster_name||'Creator not retrieved',
        c.duration_seconds!=null?c.duration_seconds+'s':'Duration not retrieved'].join(' · ');
      const meta=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Edit';summary.title='Correct metadata if needed';
      const fields=[
        ['Creator title','original_title'],['Creator @tag','creator_handle'],
        ['Creator name','creator_display_name'],['Creator profile URL','creator_profile'],
        ['Creator-provided email','creator_email'],['Messenger sender','messenger_sender'],
        ['Original post date YYYY-MM-DD','post_date'],['Credit text','creator_credit'],
        ['Duration (seconds)','duration_seconds'],['Comments/description','description'],
        ['Messenger message text','messenger_text'],['Following video comments (review)','comment_candidates'],['Poster name (verify)','poster_name'],['Poster profile URL','poster_profile'],['Preview text (unverified)','preview_text'],['Notes','notes'],['Direct video URL (optional)','direct_media_url']
      ];
      meta.appendChild(summary);
      for (const [label,key] of fields) {
        const wrap=document.createElement('label');wrap.textContent=label;
        let el;
        if(key==='comment_candidates'){el=document.createElement('textarea');el.rows=3;el.readOnly=true;el.value=(c.comment_candidates||[]).join('\n\n');}
        else if (key==='description'||key==='notes'||key==='messenger_text') {
          el=document.createElement('textarea');el.rows=2;el.value=c[key]||'';
          el.addEventListener('change',()=>{c[key]=el.value;persist();});
        } else {
          el=textInput(c[key],val=>{c[key]=key==='duration_seconds'?(val?Number(val):null):val;},label);
        }
        wrap.appendChild(el);meta.appendChild(wrap);
      }
      info.append(head,sub);
      if(c.poster_name||c.poster_candidate){
        const poster=document.createElement('div');poster.className='ge-small';
        poster.textContent='Poster: '+(c.poster_name||c.poster_candidate)+' (review)';info.append(poster);
      }
      const comments=(c.comment_candidates||[]);
      if(comments.length){
        const block=document.createElement('div');block.className='ge-comments';
        for(const comment of comments){
          const line=document.createElement('div');line.append('Comment: ');
          const value=String(comment),pos=search?value.toLowerCase().indexOf(search):-1;
          if(pos>=0){line.append(value.slice(0,pos));const mark=document.createElement('mark');mark.textContent=value.slice(pos,pos+search.length);line.append(mark,value.slice(pos+search.length));}
          else line.append(value);
          block.append(line);
        }
        info.append(block);
      }
      if(c.download_status||c.transcript_status){const st=document.createElement('div');st.className='ge-small';st.textContent=[c.download_status,c.transcript_status,c.download_error,c.transcript_error].filter(Boolean).join(' · ');info.append(st);}
      if(c.transcript){const t=document.createElement('details');const h=document.createElement('summary');h.textContent='Transcript';const p=document.createElement('div');p.textContent=c.transcript;t.append(h,p);if(search&&c.transcript.toLowerCase().includes(search))t.open=true;info.append(t);}
      info.append(meta);
      const thumbnail=document.createElement('div');thumbnail.className='ge-thumb';
      if (c.thumbnail_url && /^https?:/.test(c.thumbnail_url)) {
        const im=document.createElement('img');im.src=c.thumbnail_url;im.loading='lazy';im.referrerPolicy='no-referrer';im.alt='Source preview';thumbnail.appendChild(im);
      } else thumbnail.textContent='NO PREVIEW';
      row.append(box,thumbnail,info);resultsEl.appendChild(row);
    }
    if(filtered.length>200) {
      const more=document.createElement('p');more.textContent='Showing first 200 matches. Filter to see additional clips; the full catalog is retained.';resultsEl.appendChild(more);
    }
  }
  let styled=false;
  function initUI() {
    if(document.getElementById('ge-video-panel'))return;
    if(!styled){GM_addStyle([
      '#ge-video-panel{position:fixed;right:12px;bottom:12px;z-index:2147483646;width:420px;max-width:94vw;max-height:80vh;background:#0d1824;color:#eaf7ff;border:1px solid #56b9ed;border-radius:12px;font:12px Arial,sans-serif;box-shadow:0 8px 30px #000b;display:flex;flex-direction:column;overflow:hidden}',
      '#ge-video-panel *{box-sizing:border-box}#ge-video-panel .ge-top{background:#12273a;padding:10px;display:flex;align-items:center;gap:8px}#ge-video-panel .ge-top strong{font-size:14px;flex:1}',
      '#ge-video-panel button{background:#15577c;color:white;border:1px solid #46b9ed;padding:6px;border-radius:5px;cursor:pointer;font:inherit}',
      '#ge-video-panel button:hover{background:#27769d}#ge-video-panel input:not([type=checkbox]),#ge-video-panel textarea{background:#0e2637;border:1px solid #456777;border-radius:4px;color:white;padding:5px;width:100%;font:inherit}',
      '#ge-video-panel .ge-controls{padding:9px;display:grid;gap:6px}#ge-video-panel .ge-buttons{display:flex;flex-wrap:wrap;gap:5px}',
      '#ge-video-panel .ge-results{overflow-y:auto;padding:7px;min-height:60px;max-height:45vh}#ge-video-panel .ge-clip{display:grid;grid-template-columns:20px 74px 1fr;gap:6px;border-bottom:1px solid #33516a;padding:7px 1px}',
      '#ge-video-panel .ge-clip a{color:#8bdfff;text-decoration:underline}#ge-video-panel .ge-thumb{height:58px;background:#1c3446;color:#7994a3;display:grid;place-items:center;font-size:9px;text-align:center}',
      '#ge-video-panel .ge-thumb img{width:100%;height:100%;object-fit:cover}#ge-video-panel .ge-head{font-weight:bold}#ge-video-panel .ge-small{font-size:10px;color:#aac9d5;margin:4px 0}',
      '#ge-video-panel label{display:block;color:#c6dfe8;margin-top:5px}#ge-video-panel label input,#ge-video-panel label textarea{display:block;margin-top:2px}',
      '#ge-video-panel .ge-comments{white-space:pre-wrap;overflow-wrap:anywhere;color:#eaf7ff;font-size:12px;margin:4px 0}#ge-video-panel .ge-comments mark{background:#ffe27a;color:#14202b;border-radius:2px}',
      '#ge-video-panel .ge-status{padding:8px;color:#a7c9da;background:#0b2434;font-size:11px}#ge-video-panel summary{cursor:pointer;color:#87d1fa}',
      '#ge-video-panel.ge-collapsed .ge-controls,#ge-video-panel.ge-collapsed .ge-results,#ge-video-panel.ge-collapsed .ge-status{display:none}'
    ].join('\n'));styled=true;}
    const panel=document.createElement('section');panel.id='ge-video-panel';
    const top=document.createElement('div');top.className='ge-top';
    const label=document.createElement('strong');label.textContent='GE VIDEO COLLECTOR v'+(typeof GM_info!=='undefined'&&GM_info.script?.version||'0.4.9');
    countEl=document.createElement('span');
    const toggle=createButton('−',()=>{panel.classList.toggle('ge-collapsed');toggle.textContent=panel.classList.contains('ge-collapsed')?'+':'−';});
    top.append(label,countEl,toggle);
    const controls=document.createElement('div');controls.className='ge-controls';
    const buttons=document.createElement('div');buttons.className='ge-buttons';
    buttons.append(createButton('SCAN OPEN CHAT',scanOpen),createButton('LOAD OLDER + SCAN',loadOlder));
    maxEl=document.createElement('input');maxEl.type='number';maxEl.min='0';maxEl.max='10000';maxEl.value='0';maxEl.style.maxWidth='56px';maxEl.title='0 = continue until oldest edge appears stable; otherwise step limit';
    buttons.append(maxEl);
    const manual=document.createElement('div');manual.style.display='flex';manual.style.gap='5px';
    const linkInput=document.createElement('input');linkInput.placeholder='Paste direct video/share URL…';
    manual.append(linkInput,createButton('ADD',()=>{
      if (!isVideo(norm(linkInput.value))) {setStatus('Not a recognized video share link.');return;}
      add(linkInput.value,{title:null,source_text:'',message_href:'Manually supplied'},'manual_link');
      linkInput.value='';persist();render();setStatus('Link added.');
    }));
    const actions=document.createElement('div');actions.className='ge-buttons';
    actions.append(createButton('SELECT ALL SHOWN',()=>{
      const matching=clips.filter(c=>!search || [c.original_title,c.creator_handle,c.creator_display_name,c.messenger_sender,c.description,c.messenger_text,c.notes,c.poster_name,c.poster_candidate,(c.comment_candidates||[]).join(' '),c.transcript,c.source_url].join(' ').toLowerCase().includes(search));
      matching.forEach(c=>c.selected=true);persist();render();
    }),createButton('CLEAR SELECTION',()=>{clips.forEach(c=>c.selected=false);persist();render()}));
    const exports=document.createElement('div');exports.className='ge-buttons';
    exports.append(createButton('EXPORT JSON',exportJson),createButton('CSV',saveCsv),
      createButton('EXPORT SELECTED SIDECARS',downloadSelected),createButton('VIDEO PROJECT',createProject),createButton('TRANSCRIBE SELECTED',transcribeSelected),createButton('COPY DIAGNOSTICS',copyDiagnostics));
    searchEl=document.createElement('input');searchEl.placeholder='Search title / creator / description…';
    searchEl.addEventListener('input',()=>{search=searchEl.value.toLowerCase();render();});
    const permission=document.createElement('label');
    const permissionBox=document.createElement('input');permissionBox.type='checkbox';permissionBox.id='ge-download-authorized';permissionBox.style.display='inline-block';permissionBox.style.width='auto';
    permission.append(permissionBox,document.createTextNode(' I have permission to download and transcribe selected videos'));
    controls.append(buttons,manual,actions,permission,exports,searchEl);
    resultsEl=document.createElement('div');resultsEl.className='ge-results';
    statusEl=document.createElement('div');statusEl.className='ge-status';
    statusEl.textContent='Open a Grand Element Messenger conversation, then scan the visible links. Nothing is uploaded.';
    panel.append(top,controls,resultsEl,statusEl);document.body.appendChild(panel);
    persist();render();
  }
  function syncPanel(){if(!document.body)return;if(inMessenger()){initUI();}else{stopRequested=true;document.getElementById('ge-video-panel')?.remove();}}
  syncPanel();
  setInterval(syncPanel,1500);
})();
