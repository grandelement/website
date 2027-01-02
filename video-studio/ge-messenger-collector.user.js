// ==UserScript==
// @name         GE Studios | Messenger Video Collector
// @namespace    https://grandelement.com/video-studio
// @version      0.5.39
// @description  Collect visible Messenger video links, metadata and preview thumbnails. Export catalog and download directly accessible media with private metadata sidecars.
// @match        https://business.facebook.com/*
// @match        https://www.facebook.com/*
// @match        https://www.facebook.com/latest/*
// @match        https://www.messenger.com/*
// @match        https://messenger.com/*
// @match        https://grandelement.com/studio*
// @match        https://www.grandelement.com/studio*
// @run-at       document-idle
// @updateURL    https://grandelement.com/video-studio/ge-messenger-collector.user.js
// @downloadURL  https://grandelement.com/video-studio/ge-messenger-collector.user.js
// @grant        GM_setClipboard
// @grant        GM_openInTab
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
    const t=String(value||'').trim().replace(/^(?:Enter,\s*)?Message sent[^\n]*? by [^:\n]+:\s*/i,'');
    if(/^(?:Enter,\s*)?Message sent\b/i.test(t)||/^(?:One|\d+) rich content attachments? attached\.?$/i.test(t)||/^(?:Go to link|Open attachment|Play)$/i.test(t))return '';
    return t;
  }
  let snapshot=GM_getValue(STORE,'[]');
  let clips = readStore();
  if(!GM_getValue('ge_backup_0491',null))GM_setValue('ge_backup_0491',snapshot);
  const bySource=new Map(clips.map(c=>[identity(c.source_url),c]));
  const byURL = new Map(clips.map(c => [c.source_url,c]));
  let loading = false, stopRequested=false;
  let statusEl, countEl, resultsEl, searchEl, maxEl, pageNav;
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
    if (VIDEO_EXT.test(path)) return true;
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
    const a=JSON.parse(GM_getValue(STORE,'[]')); if(!Array.isArray(a))throw Error('Invalid catalog. Storage unchanged.');return a.map(c=>{if(c.right_to_use?.status==='confirmed_by_GE_Studios_via_Messenger'&&!c.right_to_use?.proof_private_ref)c.right_to_use={status:'unreviewed',scope:null,proof_private_ref:null};return c});
  }
  function persist() {
    if(GM_getValue(STORE,'[]')!==snapshot){
      const warning='Catalog changed in another tab. Reload this tab before editing.';
      setStatus(warning);throw Error(warning);
    }
    try {const next=JSON.stringify(clips);GM_setValue(STORE,next);snapshot=next;}
    catch (e) { setStatus('Storage full. Export JSON now.');throw e; }
  }
  function setStatus(text) { if (statusEl) {statusEl.textContent = text;statusEl.dataset.complete=text.startsWith('COMPLETE')?'yes':'';} }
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
    const scope=box.closest('[role="log"],[role="grid"],main,[role="main"]')||document;
    const row=box.closest('[role="row"],[role="listitem"]');
    const selector=row?'[role="row"],[role="listitem"]':box.matches?.(MESSAGE)?MESSAGE:box.matches?.('[data-message-id]')?'[data-message-id]':ROW;
    const messages=[...scope.querySelectorAll(selector)].filter(n=>!n.closest('#ge-video-panel')&&(!(row||selector===MESSAGE)||!n.querySelector(selector)));
    const index=messages.indexOf(row||box);
    const hasMedia=n=>!!n.querySelector('video')||[...n.querySelectorAll('a[href]')].some(a=>isVideo(norm(a.href)))||/open attachment|video attachment|rich content attachments? attached/i.test((n.getAttribute('aria-label')||'')+' '+rawText(n));
    for(const [direction,step] of [['next',1]]){
      if(index<0)break;
      for(let offset=1;offset<messages.length;offset++){
        const node=messages[index+step*offset];
        if(!node||hasMedia(node))break;
        const label=node.getAttribute('aria-label')||'';
        const match=label.match(/^At (.+?), ([^:]+):\s*([\s\S]*)$/i);
        const payload=node.querySelector('[data-testid="message-text"],[dir="auto"]');
        const t=commentText(match?.[3])||commentText(rawText(payload))||commentText(rawText(node));
        if(!t)continue;
        nearby.push({direction,distance:offset,text:t,message_id:node.getAttribute('data-message-id'),
          sender:match?.[2]||null,displayed_time:match?.[1]||null,shared_at:timestamp(node),association:'following_video_comment_candidate'});
      }
    }
    // Messenger can render a text reply as the next sibling without role=row.
    // Only associate the first immediately following text-only message, never a later video.
    if(!nearby.length){
      let node=box;
      for(let depth=0;depth<4&&node;depth++,node=node.parentElement){
        const sibling=node.nextElementSibling;
        if(!sibling||sibling.closest('#ge-video-panel')||sibling.querySelector('video,a[href*="/videos/"],a[href*="/reel/"]'))continue;
        const textNode=sibling.querySelector('[data-testid="message-text"],[dir="auto"]')||sibling;
        const candidate=commentText(rawText(textNode));
        if(candidate&&candidate.length<=500&&!/^(Chats|Search Messenger|Message|Send|Reply)$/i.test(candidate)){
          nearby.push({direction:'next',distance:1,text:candidate,message_id:sibling.getAttribute('data-message-id')||null,association:'adjacent_following_text'});
          break;
        }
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
    let x = byURL.get(u)||bySource.get(identity(u));
    if(x&&x.source_url!==u){x.source_aliases=[...new Set([...(x.source_aliases||[]),u])];byURL.set(u,x);}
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
      if(clips.some(c=>c.id===x.id))x.id+='-'+Date.now();
      clips.push(x);byURL.set(u,x);bySource.set(identity(u),x);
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
    if (meta.thumbnail) x.thumbnail_url=meta.thumbnail;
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
    if (!meta.source_text && !meta.message_id&&!meta.nearby_messages?.length) return;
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
    x.comment_candidates=[...new Set([...(x.comment_candidates||[]),...x.messenger_messages.flatMap(e=>(e.nearby_messages||[]).filter(n=>n.direction==='next'&&commentText(n.text)).map(n=>commentText(n.text))).filter(Boolean)])];
    // Preserve user-entered comments. Fill only a blank comment from a unique following message.
    const candidates=[...new Set(x.comment_candidates.map(commentText).filter(Boolean))];
    if(!String(x.comment||'').trim()&&candidates.length===1)x.comment=candidates[0];
  }
  function scanOpen(area=null,quiet=false,daily=false,current=false) {
    const start=clips.length;
    let added=0;
    // We deliberately avoid invisible scripts, API payloads, authentication tokens and unrelated account data.
    const scopes = [...document.querySelectorAll('main,[role="main"]')];
    const root = area || scopes.sort((a,b)=>(b.querySelectorAll('a[href]').length)-(a.querySelectorAll('a[href]').length))[0] || document.body;
    const found=new Set();
    function visible(el){
      if(!current)return true;
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height||r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)return false;
      const viewport=el.closest('[role="log"],[role="grid"]')?.getBoundingClientRect();
      return !viewport||(r.bottom>viewport.top&&r.top<viewport.bottom);
    }
    const anchors = [...root.querySelectorAll('a[href]')];
    for (const a of anchors) {
      if (a.closest('#ge-video-panel')) continue;
      const u = norm(a.href);
      if (!isVideo(u)||!visible(a)) continue;
      if (add(u,getMeta(a))) added++;
      found.add(byURL.get(u)?.id);
      const vid=findMessage(a).querySelector('video');
      const src = vid?.currentSrc || vid?.src;
      if (src && /^https?:/.test(src) && isVideo(src)) {
        const rec=byURL.get(u);
        if (rec && !rec.direct_media_url) rec.direct_media_url=src;
      }
    }
    // Read real HTMLMediaElement metadata as soon as the browser makes it available.
    // Never guess duration from preview dimensions or timestamps.
    for(const video of root.querySelectorAll('video')){
      if(video.closest('#ge-video-panel'))continue;
      const record=video.closest('a[href]')||video;
      const url=record.closest('a[href]')?.href||video.currentSrc||video.src||'';
      const source=byURL.get(norm(url))||clips.find(c=>c.direct_media_url&&(c.direct_media_url===video.currentSrc||c.direct_media_url===video.src));
      if(!source)continue;
      const updateDuration=()=>{
        const seconds=video.duration;
        if(!Number.isFinite(seconds)||seconds<=0||source.duration_seconds===seconds)return;
        source.duration_seconds=Math.round(seconds*100)/100;
        try{persist();if(!document.querySelector('#ge-video-panel textarea:focus'))render();}catch(e){setStatus('Duration found; reload to resolve concurrent catalog changes.');}
      };
      updateDuration();
      if(!video.dataset.geDurationBound){
        video.dataset.geDurationBound='1';
        video.addEventListener('loadedmetadata',updateDuration);
        video.addEventListener('durationchange',updateDuration);
      }
    }
    // Direct video files visible in the open conversation are also candidates.
    for (const v of root.querySelectorAll('video')) {
      if(v.closest('#ge-video-panel')||!visible(v))continue;
      const u=v.currentSrc || v.getAttribute('src') || v.querySelector('source[src]')?.src;
      const known=u&&clips.find(c=>c.direct_media_url===u);
      if(known){found.add(known.id);continue;}
      if (u && /^https?:/.test(u) && isVideo(u)) {
        if (add(u,getMeta(v),'visible_video_player')) added++;
        const rec=byURL.get(norm(u));
        if (rec){rec.direct_media_url=u;found.add(rec.id);}
      }
    }
    if(current)currentIDs=[...found].filter(Boolean);
    if(daily)for(const c of clips.slice(start))if(supported(c))c.dailyThread=location.origin+location.pathname;
    if(!current||JSON.stringify(clips)!==snapshot)persist();if(!quiet)render();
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
    return slug(date + ' ' + title(c) + ' ' +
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
  let wakingService=null;
  async function localRequest(method,path,data,token,probe=false){
    if(probe)return rawLocalRequest(method,path,data,token,true);
    try{return await rawLocalRequest(method,path,data,token);}
    catch(e){
      if(method!=='GET'||e.message!=='Local service connection failed')throw e;
      if(!wakingService)wakingService=(async()=>{
        setStatus('Starting GE service — allow Firefox to open GE Collector if prompted');
        const a=document.createElement('a');a.href='gecollector://start';document.body.append(a);a.click();a.remove();
        for(let i=0;i<20;i++){await new Promise(r=>setTimeout(r,1500));try{if(await rawLocalRequest('GET','/health',null,'',true)===200)return;}catch{}}
        throw Error('GE startup failed. Run the on-demand installer or check ge-service-supervisor.log.');
      })().finally(()=>{wakingService=null;});
      await wakingService;
      return rawLocalRequest(method,path,data,token);
    }
  }
  function rawLocalRequest(method,path,data,token,probe=false){
    return new Promise((resolve,reject)=>{
      const started=Date.now(),route=path.startsWith('/jobs/')?'/jobs/:id':path;
      const finish=(kind,status=0)=>diagnosticEvent({method,route,kind,status,elapsed_ms:Date.now()-started});
      GM_xmlhttpRequest({method,url:'http://127.0.0.1:8765'+path,headers:{'Content-Type':'application/json',...(token?{'Authorization':'Bearer '+token}:{})},data:data?JSON.stringify(data):undefined,timeout:probe?5000:path==='/archive'?1800000:30000,
        onload:r=>{finish('http',r.status);if(probe){resolve(r.status);return;}try{if(r.status===403){throw Error('Service rejected the saved key. Check that the GE service is running from the correct folder.');}if(r.status===404&&route==='/jobs/:id')GM_setValue('ge_pending_job','');if(r.status!==200){let detail='';try{detail=JSON.parse(r.responseText||'{}').error||'';}catch{}if(r.status===404)throw Error('Local GE service missing '+route+' (HTTP 404). Collector cannot repair server routes; update/restart the matching GE local service.');throw Error(detail||'Local service HTTP '+r.status);}resolve(JSON.parse(r.responseText));}catch(e){reject(e);}},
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
    let version=null;
    try{version=await localRequest('GET','/health',null,'',true);}catch{}
    const [unauthenticated,authenticated]=await Promise.all([probe(''),key?probe(key):Promise.resolve('No saved key')]);
    const counts=(field)=>Object.fromEntries(['complete','no_speech','failed','downloading','processing'].map(v=>[v,clips.filter(c=>c[field]===v).length]));
    indexCatalog();const report={pending_job:!!GM_getValue('ge_pending_job',''),prepared:clips.filter(c=>c.media_state==='Prepared').length,external:clips.filter(c=>!supported(c)).length,collector_version:GM_info.script.version,panel_version:document.querySelector('#ge-video-panel .ge-top strong')?.textContent||null,browser:navigator.userAgent,host:location.hostname,online:navigator.onLine,records:clips.length,selected:clips.filter(c=>c.selected).length,loading,transcribing,key_present:!!key,local_service:{version,unauthenticated,authenticated},detail_errors:clips.filter(c=>c.details_error).length,mp3:counts('radio_status'),duplicates:clips.filter(c=>c.duplicate_of).length,errors:clips.filter(c=>c.job_error).length,downloads:counts('download_status'),transcripts:counts('transcript_status'),recent_requests:diagnosticEvents.slice(),timestamp:new Date().toISOString()};
    GM_setClipboard(JSON.stringify(report,null,2),'text');setStatus('Diagnostics copied. Paste into ChatGPT.');
  }
  function identity(raw){
    try{
      const u=new URL(raw);
      if(/(^|\.)facebook\.com$/.test(u.hostname)){
        const m=u.pathname.match(/^\/(?:reels?|(?:[^/]+\/)?videos)\/(\d+)\/?$/);
        const v=u.searchParams.get('v');
        if(m)return 'fb:'+m[1];
        if(/^\/(watch\/?|video\.php)$/.test(u.pathname)&&/^\d+$/.test(v))return 'fb:'+v;
        if(/^\/share\/[rv]\/[-\w]+\/?$/.test(u.pathname))return u.pathname.replace(/\/$/,'');
      }
    }catch{}
    return raw;
  }
  function supported(c){
    try{const u=new URL(c.source_url);return u.protocol==='https:'&&(/(^|\.)facebook\.com$/.test(u.hostname)||u.hostname==='fb.watch');}catch{return false;}
  }
  function sourceDate(m){
    const value=String(m.upload_date||m.release_date||'');
    if(/^\d{8}$/.test(value)){
      const day=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6);
      if(Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day))return day;
    }
    const seconds=Number(m.timestamp||m.release_timestamp);
    return seconds>0&&seconds<1e11?new Date(seconds*1000).toISOString().slice(0,10):null;
  }
  function privateIdentity(v,c){const norm=x=>String(x||'').trim().toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ');const n=norm(v);return !!n&&(['scott','scott rundquist','scott gregory rundquist','scott gregory','scott g rundquist',norm(c.messenger_sender)].filter(Boolean).includes(n));}
  function title(c){
    const m=c.download_source_metadata||{};
    const valid=v=>typeof v==='string'&&v.trim()&&!privateIdentity(v,c)&&!/^(untitled(?: video)?|go to link|open attachment.*|facebook(?: video)?|watch|play|edit title,.*|https?:.*)$/i.test(v.trim());
    const firstLine=v=>typeof v==='string'?v.split('\n').map(x=>x.trim()).find(x=>valid(x)&&!x.startsWith('#')):'';
    const t=[c.original_title,m.title].find(valid);
    if(t)return t.trim();
    const desc=[m.description,c.description].map(firstLine).find(Boolean);
    if(desc)return clean(desc,140);
    const preview=[c.preview_text,c.transcript].map(firstLine).find(Boolean);
    if(preview)return 'Preview · '+clean(preview,140);
    const poster=[m.uploader,m.channel,m.creator].find(valid);
    const date=c.post_date||c.source_date||c.messenger_shared_at||c.added_at;
    return 'Source · '+(poster?poster+(date?' · '+String(date).slice(0,10):''):c.id);
  }
  function indexCatalog(){
    const seen=new Map();
    for(const c of clips){
      const m=c.download_source_metadata||{};
      const id=/^\d+$/.test(m.id)?m.id:identity(c.source_url).match(/^fb:(\d+)$/)?.[1];
      c.watch_url=id?'https://www.facebook.com/watch/?v='+id:null;
      c.display_title=title(c);
      c.uploader_name=m.uploader||m.channel||null;
      c.uploader_url=m.uploader_url||m.channel_url||(/^\d+$/.test(m.uploader_id)?'https://www.facebook.com/profile.php?id='+m.uploader_id:null);
      c.source_date=sourceDate(m);
      c.source_creator=typeof m.creator==='string'?m.creator.trim():null;
      c.verified_duration=c.media_duration||m.duration||null;
      const keys=[identity(c.source_url),c.watch_url,c.media_sha256].filter(Boolean);
      c.duplicate_of=keys.map(k=>seen.get(k)).find(Boolean)||null;
      keys.forEach(k=>seen.set(k,c.duplicate_of||c.id));
      const issues=[];
      if(!supported(c)&&!c.source_url.startsWith('local:'))issues.push('External link');
      if(c.archive_missing)issues.push('Missing from archive');
      if(c.duplicate_of)issues.push('Same source as '+c.duplicate_of);
      if(c.matching_files?.length>1)issues.push('Multiple local copies');
      if(c.job_error||c.radio_error)issues.push(c.job_error||c.radio_error);
      if(!c.checked_at){if(supported(c))issues.push('Needs local audit');}
      else if(c.download_status!=='complete'||!c.media_sha256)issues.push('Video missing');
      if(c.checked_at&&c.download_status==='complete'&&c.radio_status!=='complete')issues.push(c.radio_status==='no_audio'?'No audio':'MP3 missing');
      if(c.transcript_status==='no_speech')issues.push('No speech detected');
      else if(!c.transcript||c.transcript_source_sha256!==c.media_sha256){if(c.checked_at)issues.push('Transcript pending');}
      else if(!c.transcript_words?.length||!c.transcript_segments?.length||!c.transcript_segments.every(s=>s.words?.length))issues.push('Word timing pending');
      c.audit_issues=issues;
      c.media_state=c.archive_missing?'Needs work':c.source_url.startsWith('local:')?'Local':!supported(c)?'External':c.duplicate_of?'Duplicates':c.job_error||c.radio_error||c.download_status==='failed'?'Errors':issues.length?'Needs work':'Prepared';
    }
  }
  let dailyTools,filter='All',page=0,view='All',currentIDs=[],viewButtons=[],filterEl,chatStamp='';
  let archiveBusy=false,order='Newest';
  const receipts=()=>GM_getValue('ge_verified_samples_v1',{});
  let verified=receipts();
  const sampleKey='ge_samples_inventory_v1';
  let inventory=GM_getValue(sampleKey,null);
  function showInventory(){
    inventory=GM_getValue(sampleKey,null);
    render();
    setStatus(inventory?inventory.rows.length+' Studio samples · checked '+new Date(inventory.at).toLocaleString():'No Studio inventory yet. It syncs when authenticated Studio is available.');
  }
  function imported(c){
    const audio=!!verified[c.radio_sha256],video=!!verified[c.media_sha256];
    return audio&&video?'Both':audio?'MP3':video?'Video':'';
  }
  function archived(){
    const unique=new Map();
    for(const c of clips)if(finished(c)&&!unique.has(c.media_sha256))unique.set(c.media_sha256,c);
    return [...unique.values()];
  }
  function finished(c){
    return c.download_status==='complete'&&!!c.local_media_filename&&!!c.media_sha256&&!c.archive_missing;
  }
  async function readArchive(){
    if(archiveBusy||transcribing||sending)return false;
    let key=GM_getValue('ge_service_key','');
    if(!key){setStatus('Connect GE to refresh the archive.');return false;}
    archiveBusy=true;setStatus('Checking the computer archive…');
    try{
      const data=await localRequest('GET','/archive',null,key);
      if(!Array.isArray(data.clips))throw Error('Archive update required.');
      syncSavedCatalog();
      const hashes=new Map(clips.filter(c=>c.media_sha256).map(c=>[c.media_sha256,c]));
      const present=new Set();
      for(const row of data.clips){
        const h=row.media_sha256;
        let c=hashes.get(h)||bySource.get(identity(row.source_url));
        if(c&&c.media_sha256&&c.media_sha256!==h&&!c.collection_removed)c=null;
        if(!c){
          const url=byURL.has(row.source_url)?'local:'+h:row.source_url;
          c={source_url:url,id:clips.some(x=>x.id===row.id)?'local-'+h:row.id,selected:false};
          clips.push(c);byURL.set(url,c);bySource.set(identity(url),c);
        }
        const {id,source_url,download_source_metadata,original_title,comment,tags,notes,title,creator,speaker,source_date,creator_credit,...media}=row;
        for(const [k,v] of Object.entries({comment,tags,notes,speaker,creator_credit}))if(!c[k]&&v)c[k]=v;
        if(download_source_metadata)mergeSource(c,download_source_metadata);
        if(!c.original_title&&original_title)c.original_title=original_title;
        Object.assign(c,media);present.add(h);hashes.set(h,c);
      }
      for(const c of clips)if(c.media_sha256)c.archive_missing=!present.has(c.media_sha256);
      persist();if(view==='In Studio')return true;if(!resultsEl.querySelector('input:focus,textarea:focus'))render();setStatus(present.size+' archived videos · '+(data.warnings||[]).length+' scan warnings');return true;
    }catch(e){if(view!=='In Studio')setStatus(e.message.includes('404')?'Archive unavailable. Close the older service and run Start-GE.cmd from the current release.':'Showing cached results · '+e.message);}
    finally{archiveBusy=false;}
  }
  function updateCurrent(force=false){
    if(view!=='Current chat'||sending||transcribing||loading||!resultsEl?.isConnected)return;
    if(!force&&resultsEl.querySelector('details[open],input:focus,textarea:focus,select:focus'))return;
    const nodes=[...document.querySelectorAll('[data-message-id],main [role="row"],[role="main"] [role="row"],[role="log"] [data-message-id],main a[href],[role="main"] a[href],main video')];
    const stamp=location.href+'|'+nodes.filter(el=>{
      const r=el.getBoundingClientRect();return r.height&&r.bottom>0&&r.top<innerHeight;
    }).map(el=>[el.href,el.getAttribute('data-message-id'),el.textContent].join(' ')).join('|');
    if(!force&&stamp===chatStamp)return;
    syncSavedCatalog();scanOpen(null,true,true,true);chatStamp=stamp;render();
    if(force||!currentIDs.length)setStatus(currentIDs.length?'Showing visible clips.':'No visible video links detected. Scroll to the video or open its share link.');
  }
  function chooseView(next){
    view=next;similarFilter=null;filter=filterEl.value='All';search=searchEl.value='';page=0;resultsEl.scrollTop=0;
    if(next==='Current chat')updateCurrent(true);
    else{if(next==='In Studio')return showInventory();render();if(next==='Finished')return readArchive();setStatus(next==='Finished'?'Choose where each completed clip appears in Studio.':'All saved clips.');}
  }
  function destinations(c,kind){
    return !c.studio_destination||c.studio_destination==='both'||c.studio_destination===kind;
  }
  function nearbyComments(c){
    const following=(c.messenger_messages||[]).flatMap(e=>(e.nearby_messages||[]).filter(n=>n.direction==='next').map(n=>n.text));
    return [...new Set([...(c.comment_candidates||[]),...following].map(commentText).filter(t=>t&&t!==c.comment))];
  }
  let similarFilter=null;
  function thumbnailKey(c){try{const u=new URL(c.thumbnail_url);return u.hostname+u.pathname;}catch{return '';}}
  function authorKey(c){return String(c.creator_display_name||c.source_creator||c.creator_handle||c.uploader_name||'').trim().toLowerCase();}
  function keywords(c){return new Set(String([c.display_title,c.comment,c.tags,c.transcript_summary,c.summary].filter(Boolean).join(' ')).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]);}
  function removeCollection(rows){if(loading||transcribing||archiveBusy||sending)return setStatus('Wait for current work.');rows=rows.filter(c=>clips.includes(c)&&!c.collection_removed);if(!rows.length)return setStatus('Select videos first.');if(!confirm('Remove '+rows.length+' entries from collection? Saved media and Studio samples remain. Restore from Removed filter.'))return;for(const c of rows){c.collection_removed=true;c.selected=false;}persist();render();setStatus(rows.length+' removed from collection.');}
  function findRelated(c,kind){const key=thumbnailKey(c),author=authorKey(c),words=keywords(c);if(kind==='thumbnail'&&!key||kind==='author'&&!author||kind==='words'&&!words.size)return setStatus('No matching characteristic available.');view='All';filter=filterEl.value='Selected';search=searchEl.value='';page=0;const related=x=>{const thumb=!!key&&thumbnailKey(x)===key,person=!!author&&authorKey(x)===author,overlap=[...keywords(x)].filter(w=>words.has(w)).length;return kind==='thumbnail'?thumb:kind==='author'?person:kind==='words'?overlap>0:thumb||person||overlap>=2;};similarFilter=null;let count=0;for(const x of clips){x.selected=!x.collection_removed&&(x===c||related(x));if(x.selected)count++;}selectionAnchor=c.id;persist();render();setStatus(count+' related clips selected · '+kind);}
  function matches(){
    indexCatalog();
    const source=view==='Current chat'?currentIDs.map(id=>clips.find(c=>c.id===id)).filter(Boolean):view==='Finished'?archived():view==='In Studio'?(inventory?.rows||[]):clips;
    const rows=source.filter(c=>(view==='In Studio'||(filter==='Removed'?c.collection_removed:!c.collection_removed))&&(!similarFilter||view==='In Studio'||similarFilter(c))&&(filter==='Removed'||filter==='Missing preview'&&!c.thumbnail_url||filter==='Repeated thumbnail'&&thumbnailKey(c)&&clips.some(x=>x!==c&&!x.collection_removed&&thumbnailKey(x)===thumbnailKey(c))||filter==='Suspect preview'&&(!c.thumbnail_url||/profile|avatar|scontent.*\/t39\.30808/i.test(c.thumbnail_url)||c.preview_failed)||filter==='All'||filter===c.media_state||filter==='Selected'&&c.selected||filter==='With MP3'&&c.radio_status==='complete'||filter==='Has transcript'&&c.transcript||filter==='Credit review'&&!c.creator_credit)
      &&(!search||[c.id,c.display_title,c.comment,c.source_creator,c.creator_handle,c.creator_display_name,c.creator_credit,c.speaker,c.tags,c.messenger_sender,c.description,c.messenger_text,c.notes,c.poster_name,c.poster_candidate,nearbyComments(c),c.transcript,c.source_url,c.watch_url,c.uploader_name,c.download_source_metadata?.description,c.local_media_filename,c.radio_filename,c.post_date,c.source_date,c.audit_issues].join(' ').toLowerCase().includes(search)));
    if(view==='Current chat')return rows;
    const stamp=c=>String(view==='All'?c.added_at||c.archived_at||'':c.archived_at||c.checked_at||c.added_at||'');
    return rows.sort((a,b)=>order==='Title'?a.display_title.localeCompare(b.display_title):(order==='Newest'?1:-1)*stamp(b).localeCompare(stamp(a)));
  }
  function studioRecords(items){
    const assets=new Map();
    for(const c of items){
      if(!c.checked_at||c.download_status!=='complete'||c.job_error||!c.media_sha256||!c.local_media_filename)continue;
      const m=c.download_source_metadata||{};
      const valid=c.transcript_source_sha256===c.media_sha256;
      const analysis={
        collector_id:c.id,source_url:c.source_url,watch_url:c.watch_url,uploader:c.uploader_name,uploader_url:c.uploader_url,
        source_metadata:m,poster:[c.uploader_name,c.creator_display_name].find(v=>v&&!privateIdentity(v,c))||null,upload_date:c.source_date,speaker:c.speaker,
        comment:c.comment,video_sha256:c.media_sha256,mp3_sha256:c.radio_sha256,
        transcript:valid?c.transcript:null,speech_segments:valid?c.transcript_segments:[],transcript_words:valid?c.transcript_words:[],
        transcript_language:c.transcript_language,speech_review_required:true,aliases:[]};
      const notes=[c.comment,c.notes,c.id,c.uploader_name&&'Uploader '+c.uploader_name,c.speaker&&'Speaker '+c.speaker,
        c.source_date&&'Uploaded '+c.source_date].filter(Boolean).join('\n');
      for(const audio of [false,true]){
        if(!destinations(c,audio?'audio':'video'))continue;
        if(audio&&(c.radio_status!=='complete'||!c.radio_filename||!c.radio_sha256))continue;
        const hash=audio?c.radio_sha256:c.media_sha256;
        const file=audio?c.radio_filename:c.local_media_filename;
        const key=(audio?'radio-':'video-')+hash;
        if(assets.has(key)){
          const existing=assets.get(key);
          existing.analysis.aliases.push({id:c.id,url:c.source_url,comment:c.comment,tags:c.tags,notes:c.notes});
          existing.occurrences.push(...(c.occurrences||[]));continue;
        }
        assets.set(key,{id:audio?key:c.id,kind:audio?'audio':'video',original_title:(audio?'Radio · ':'')+c.display_title,
          source_url:audio?undefined:c.source_url,originalSourceFile:c.local_media_filename,local_media_filename:file,sourcePath:file,
          sha256:hash,duration_seconds:c.duration_seconds||c.verified_duration,width:audio?null:c.media_width,height:audio?null:c.media_height,
          creator_display_name:c.creator_display_name||(!c.creator_handle?c.source_creator:null),creator_handle:c.creator_handle,creator_credit:c.creator_credit,creator_profile:c.creator_profile,
          messenger_sender:c.messenger_sender,messenger_shared_at:c.messenger_shared_at,post_date:c.post_date,occurrences:[...(c.occurrences||[])],
          description:[m.description,c.description!==m.description&&c.description,audio&&c.source_url].filter(Boolean).join('\n'),
          subject:c.speaker||c.uploader_name,tags:c.tags,notes,analysis:{...analysis,aliases:[]},voiceState:audio?'Original mix · review':'Original video · review'});
      }
    }
    return [...assets.values()];
  }
  const STUDIO_QUEUE='ge_studio_import_queue_v1';
  const studioQueue=()=>GM_getValue(STUDIO_QUEUE,[]).filter(key=>/^geImport_[a-f0-9-]{36}$/.test(key));
  function enqueueStudio(key,job){
    GM_setValue(key,{...job,message:'Queued for Studio · imports when authenticated Studio is available',done:false});
    GM_setValue(STUDIO_QUEUE,[...new Set([...studioQueue(),key])]);
  }
  function dequeueStudio(key){GM_setValue(STUDIO_QUEUE,studioQueue().filter(x=>x!==key));}
  let sending=false;
  const choice=c=>c.destination_choice??c.studio_destination??'';
  async function sendStudio(items,warning="",audioOnly=false){
    if(sending||transcribing||archiveBusy)return setStatus('Wait for the archive check to finish.');
    if(items.length===1&&!choice(items[0])){
      const c=items[0];
      const format=c.radio_status==='no_audio'||(!supported(c)&&!c.radio_sha256)?'video':'both';
      if(!confirm('Import '+(format==='both'?'MP3 and video':'video')+' into Studio → Samples on this computer?'))return;
      c.destination_choice=format;persist();
    }
    if(items.length>1&&items.some(c=>!choice(c))){
      const undecided=items.filter(c=>!choice(c));
      if(!confirm('Include both formats for '+undecided.length+' unassigned clips? Video only where MP3 is unavailable. Cancel to choose manually.'))return;
      for(const c of undecided)c.destination_choice=c.radio_status==='no_audio'||(!supported(c)&&!c.radio_sha256)?'video':'both';
      persist();
    }
    const plan=items.filter(c=>finished(c)&&['both','audio','video'].includes(choice(c))).map(c=>({c,target:audioOnly?'audio':choice(c)}));
    if(!plan.length)return setStatus('Check MP3 or Video on the finished clips first.');
    const ready=({c,target})=>finished(c)&&studioRecords([{...c,studio_destination:target}]).length===(target==='both'?2:1);
    const missing=plan.filter(x=>!ready(x)&&supported(x.c)&&!(x.target!=='video'&&x.c.radio_status==='no_audio')).map(x=>x.c);
    sending=true;
    let sent=0;
    const ticket='geImport_'+crypto.randomUUID();
    const queue=[];
    try{
      if(missing.length){
        if(!confirm('Prepare missing media for '+missing.length+' clips and send ready selections to Studio? Confirm permission to process them.'))return;
        await transcribeSelected('prepare',null,missing);
      }
      indexCatalog();
      const available=plan.filter(ready);
      if(!available.length)throw Error(plan[0].c.job_error||plan[0].c.radio_error||'Required media missing. Check the selected formats.');
      for(let i=0;i<available.length;i+=20){
        const batch=available.slice(i,i+20);
        const rows=studioRecords(batch.map(({c,target})=>({...c,studio_destination:target})));
        setStatus('Sending to Studio · '+sent+' of '+available.length+' sent');
        await localRequest('POST','/studio',{clips:rows},GM_getValue('ge_service_key',''));
        for(const {c,target} of batch){
          c.studio_destination=target;c.studio_queued_at=new Date().toISOString();delete c.studio_sent_at;
        }
        queue.push(...batch.map(({c,target})=>({id:c.id,target,hash:c.media_sha256,audio:c.radio_sha256})));
        sent+=batch.length;persist();
      }
      setStatus(sent+' queued for Samples · '+(items.length-sent)+' skipped (no format or missing media).'+warning);
    }catch(e){throw Error(sent+' queued. '+e.message);}
    finally{
      sending=false;render();
      if(queue.length){
        enqueueStudio(ticket,{queue,at:Date.now()});
        let lastMessage='';
        const timer=setInterval(()=>{
          const state=GM_getValue(ticket,null);
          if(state?.done){
            verified=receipts();
            for(const q of queue){
              const c=clips.find(x=>x.id===q.id);
              if(c&&c.media_sha256===q.hash&&(q.target==='audio'||verified[q.hash])&&(q.target==='video'||verified[q.audio]))c.studio_sent_at=new Date().toISOString();
            }
            persist();render();
          }
          if(state?.message&&state.message!==lastMessage){lastMessage=state.message;setStatus((warning&&state.message.startsWith('COMPLETE')?state.message.replace('COMPLETE','COMPLETE WITH ERRORS'):state.message)+(warning||''));}
          if(!state||state.done||Date.now()-state.at>3600000)clearInterval(timer);
        },1500);
      }
    }
  }
  let transcribing=false;
  function syncSavedCatalog(){
    const next=GM_getValue(STORE,'[]');
    if(next===snapshot)return;
    const saved=readStore();
    if(saved.length<clips.length)throw Error('Catalog count changed. Reload this tab.');
    clips=saved;snapshot=next;byURL.clear();bySource.clear();
    for(const c of clips){byURL.set(c.source_url,c);bySource.set(identity(c.source_url),c);}
  }
  function mergeSource(c,m){
    const old=c.download_source_metadata||{};
    if(old.id&&m.id&&String(old.id)!==String(m.id))return;
    c.download_source_metadata={...old,...Object.fromEntries(Object.entries(m).filter(([k,v])=>v!=null&&v!==''))};
  }
  async function loadVerified(){
    const token=GM_getValue('ge_service_key','');
    if(!token)return;
    let sources;
    try{sources=await localRequest('GET','/sources',null,token);}
    catch(e){if(!transcribing&&e.message.includes('404'))setStatus('Older service detected. Start GE-Ready.cmd.');return;}
    let changed=false;
    for(const row of sources){
      const c=bySource.get(identity(row.source_url));
      if(!c)continue;
      const old=c.download_source_metadata||{};
      const missing=Object.entries(row.metadata).filter(([k])=>!old[k]);
      if(missing.length&&(!old.id||String(old.id)===row.metadata.id)){
        mergeSource(c,Object.fromEntries(missing));changed=true;
      }
    }
    if(changed){indexCatalog();persist();render();}
  }

  async function fillMissing(){
    diagnosticEvent({kind:'fill_clicked'});
    if(archiveBusy||transcribing||loading)return setStatus('Wait for the current job to finish.');
    setStatus('Checking saved records…');
    try{
      syncSavedCatalog();
      const visible=matches();
      const selected=visible.some(c=>c.selected);
      const rows=visible.filter(c=>supported(c)&&(!selected||c.selected)&&
        (!c.source_date&&!c.post_date||!c.verified_duration&&!c.duration_seconds||!c.source_creator&&!c.creator_display_name&&!c.creator_handle||/^(Preview|Source) · /.test(c.display_title)));
      diagnosticEvent({kind:'fill_targets',count:rows.length,selected_only:selected});
      if(!rows.length&&!GM_getValue('ge_pending_job',''))return setStatus(selected?'No selected matches need details. Clear selection to check all matches.':'No supported matches need details.');
      if(rows.length>1&&!confirm('Check details for '+rows.length+' sources without downloading videos?'))return;
      await transcribeSelected('details',null,rows);
    }catch(e){
      diagnosticEvent({kind:'fill_stopped'});
      setStatus('Fill Missing stopped · '+e.message);
    }
  }
  function fullyPrepared(c){
    return finished(c)&&!c.job_error&&((c.radio_status==='no_audio'&&c.transcript_status==='no_audio')||
      (c.radio_status==='complete'&&c.radio_sha256&&c.transcript_source_sha256===c.media_sha256&&['complete','no_speech'].includes(c.transcript_status)));
  }
  async function scanAndSelect(){
    if(loading){stopRequested=true;return;}
    if(transcribing||archiveBusy||sending)return setStatus('Wait for the current job.');
    syncSavedCatalog();chooseView('All');await loadOlder();
    if(stopRequested)return setStatus('Scan paused. Saved results retained.');
    const coverage=statusEl.textContent;
    if(!GM_getValue('ge_service_key','')){const key=String(prompt('GE service key from C:\\yt-dip\\ge-service.key')||'').trim();if(!key)return setStatus('Scan saved. Connect GE to check duplicates.');GM_setValue('ge_service_key',key);}
    if(!await readArchive())return setStatus('Archive check failed. Start the matching GE service before processing.');
    indexCatalog();
    const rows=clips.filter(c=>!c.collection_removed&&supported(c)&&!c.duplicate_of&&!fullyPrepared(c));
    for(const c of clips)c.selected=rows.includes(c);
    for(const c of rows)if(!choice(c))c.destination_choice='both';
    persist();render();
    const missing=rows.filter(c=>!c.verified_duration||!c.source_date||!c.uploader_name||!c.download_source_metadata?.title);
    if(missing.length)await transcribeSelected('details',null,missing);
    indexCatalog();for(const c of clips)if(c.duplicate_of)c.selected=false;
    persist();render();setStatus('Review '+clips.filter(c=>c.selected).length+' selected clips. '+coverage);
  }
  async function startProcessing(){
    if(transcribing||archiveBusy||loading||sending)return setStatus('Wait for current work.');
    const rows=selectedMatches().filter(c=>supported(c)&&!c.duplicate_of&&choice(c)!=='hold');
    if(!rows.length)return setStatus('Select clips first.');
    if(!confirm('Process '+rows.length+' chosen clips? Confirm permission. The master archive retains original video and audio; MP3 choices are sent to Studio.'))return;
    await transcribeSelected('prepare',null,rows);
    if(GM_getValue('ge_pending_job',''))return;
    const complete=rows.filter(fullyPrepared),failed=rows.length-complete.length;
    const intake=complete.filter(c=>['both','audio'].includes(choice(c)||'both')&&c.radio_status==='complete');
    if(intake.length){await sendStudio(intake,failed?' · '+failed+' clips need review':'',true);}
    else setStatus((failed?'COMPLETE WITH ERRORS':'COMPLETE · local archive')+' · '+complete.length+' prepared · '+failed+' need review');
  }
  async function dailyUpdate(){
    if(archiveBusy||transcribing||loading)return setStatus('Wait for the current job to finish.');
    syncSavedCatalog();
    scanOpen(null,true,true);
    const thread=location.origin+location.pathname;
    const queue=clips.filter(c=>!c.collection_removed&&c.dailyThread===thread&&supported(c));
    render();
    if(!queue.length)return setStatus('No new supported links or retries in the visible chat.');
    if(!confirm('Prepare '+queue.length+' new or unfinished clips from this chat for Studio? Confirm you have permission to download and transcribe them.'))return setStatus(queue.length+' queued for this chat.');
    await transcribeSelected('prepare',null,queue);
  }
  async function transcribeSelected(mode='prepare',one=null,daily=null){
    if(transcribing)return setStatus('Already monitoring a job.');
    if(archiveBusy)return setStatus('Wait for the archive check to finish.');
    const chosen=(daily||(one?[one]:selectedMatches().filter(supported))).filter(c=>!c.collection_removed);
    let token=String(GM_getValue('ge_service_key','')).trim();
    if(!token){token=String(prompt('GE local service key')||'').trim();if(!token)return;}
    const request=(method,path,data)=>localRequest(method,path,data,token);
    transcribing=true;
    try{
      setStatus('Checking service…');
      const health=await request('GET','/health');
      diagnosticEvent({kind:'health_result',compatible:health.version==='1.5'});
      if(mode.startsWith('loops')&&!health.radio_loops)throw Error('Update the local GE service before rendering loops.');
      if(mode==='rename'&&!health.readable_names)throw Error('Update the local GE service before renaming archive files.');
      if(health.version!=='1.5')throw Error('Service '+(health.version||'unknown')+' detected. Close the older GE service and start GE-Ready.cmd.');
      let service={};try{service=await request('GET','/');}catch(e){if(!/HTTP 404|missing \/ \(/.test(String(e.message)))throw e;}
      GM_setValue('ge_service_key',token);
      let id=service.active||GM_getValue('ge_pending_job','');
      if(!id){
        if(!chosen.length)return setStatus('Select Facebook clips. External links stay in the catalog.');
        if(!daily&&!one&&mode==='prepare'&&!confirm('Prepare '+chosen.length+' selected clips you have permission to use?'))return;
        const job=await request('POST','/jobs',{mode,clips:chosen.map(c=>({id:c.id,source_url:c.source_url,expected_sha256:c.media_sha256||c.transcript_source_sha256,comment:c.comment,tags:c.tags,notes:c.notes,title:c.display_title,original_title:c.original_title,poster_name:[c.uploader_name,c.creator_display_name].find(v=>v&&!privateIdentity(v,c))||null,uploader_name:privateIdentity(c.uploader_name,c)?null:c.uploader_name,creator:privateIdentity(c.creator_display_name,c)?null:c.creator_display_name,speaker:c.speaker,source_date:c.source_date,creator_credit:c.creator_credit}))});
        id=job.id;
      }
      GM_setValue('ge_pending_job',id);
      while(true){
        const result=await request('GET','/jobs/'+id);
        if(!result.done){
          updateCardProgress(result,chosen);
          setStatus(result.status+' · '+(result.checked||0)+' of '+chosen.length+' checked · '+(result.video_files??'…')+' local videos at start');
          await new Promise(r=>setTimeout(r,3000));continue;
        }
        let count=0;
        for(const record of result.clips||[]){
          const c=byURL.get(record.source_url);
          if(!c||c.id!==record.id||!record.checked_at)continue;
          if(record.download_source_metadata)mergeSource(c,record.download_source_metadata);
          if(result.mode==='details'){
            if(record.job_error)c.details_error=record.job_error;
            else{delete c.details_error;c.details_checked=record.checked_at;count++;}
            if(record.media_duration)c.media_duration=record.media_duration;
            continue;
          }
          if(record.job_error&&!record.local_media_filename)c.download_status='unchecked';
          count++;
          for(const k of ['job_error','radio_error','download_error','transcript_error'])delete c[k];
          if(record.download_status==='missing'||record.job_error)c.radio_status='unchecked';
          if(record.download_status==='complete'){delete c.archive_missing;}
          for(const k of ['loop_folder','checked_at','job_error','radio_error','radio_status','radio_filename','radio_sha256','media_sha256','matching_files','media_width','media_height','media_duration','download_status','transcript','transcript_segments','transcript_words','transcript_timing_version','transcript_language','transcript_status','transcript_engine','transcript_source_sha256','transcript_seconds','transcript_updated_at','local_media_filename'])if(record[k]!=null)c[k]=record[k];
        }
        for(const c of clips){
          if(c.dailyThread&&!c.job_error&&c.media_sha256&&c.download_status==='complete'&&
            ((c.radio_status==='complete'&&c.radio_sha256&&c.transcript_source_sha256===c.media_sha256&&['complete','no_speech'].includes(c.transcript_status))||
             (c.radio_status==='no_audio'&&c.transcript_status==='no_audio')))delete c.dailyThread;
        }
        for(const c of chosen)cardProgress.delete(c.id);
        indexCatalog();persist();if(!one||resultsEl)render();GM_setValue('ge_pending_job','');
        setStatus(result.status+' · '+count+' updated · '+(result.duplicate_files||0)+' extra copies on disk · '+(result.scan_warnings?.length||0)+' scan warnings · '+clips.filter(c=>c.selected&&!supported(c)).length+' external links skipped');
        if(result.mode==='details'){
          const failed=(result.clips||[]).filter(r=>r.job_error);
          if(!failed.length&&!count)setStatus('No results returned. '+result.status);
          else setStatus(count+' sources checked · '+failed.length+' failed'+(failed.length?' · '+failed[0].job_error:''));
        }else if(result.mode.startsWith('loops')){const failed=(result.clips||[]).filter(r=>r.job_error);setStatus((count-failed.length)+' loops rendered · '+failed.length+' failed');
        }else if(result.mode==='rename'){
          const failures=(result.clips||[]).filter(r=>r.job_error);setStatus((count-failures.length)+' renamed · '+failures.length+' need review'+(failures.length?' · '+failures[0].job_error:''));
        }else if(daily){
          const left=daily.filter(c=>c.dailyThread).length;
          const silent=daily.filter(c=>!c.dailyThread&&c.radio_status==='no_audio').length;
          setStatus((daily.length-left)+' prepared for Studio · '+left+' queued for retry'+(silent?' · '+silent+' video only':'')+(left?' · Press Update chat again to retry.':' · Review in Finished.'));
        }else if(result.mode==='prepare'&&!one&&count){
          setStatus(count+' checked. Review completed clips in Finished.');
        }
        break;
      }
    }finally{transcribing=false;for(const c of chosen)cardProgress.delete(c.id);if(resultsEl)for(const node of resultsEl.querySelectorAll('.ge-card-state[data-clip-id]')){const c=chosen.find(x=>x.id===node.dataset.clipId);if(c)drawProgress(node,c);}}
  }
  function saveCsv() {
    indexCatalog();
    const fields=['id','destination_choice','studio_destination','studio_sent_at','display_title','watch_url','uploader_name','uploader_url','source_date','verified_duration','media_state','audit_issues','duplicate_of','matching_files','radio_filename','radio_sha256','media_sha256','checked_at','speaker','tags','transcript_words','source_url','original_title','creator_handle','creator_display_name',
      'creator_profile','creator_email','messenger_sender','messenger_sender_profile','post_date','messenger_shared_at','duration_seconds','description',
      'comment','source_creator','comments_visible','creator_credit','poster_name','poster_profile','poster_status','poster_candidate','comment_candidates','preview_text','messenger_text','messenger_messages','notes','right_to_use','direct_media_url','local_media_filename','transcript','transcript_segments','transcript_language','transcript_status','transcript_engine','download_source_metadata'];
    const q=v=>typeof v==='string'&&/^[=+@-]/.test(v.trimStart())?q("'"+v):'"'+String(v==null?'':typeof v==='object'?JSON.stringify(v):v).replace(/"/g,'""')+'"';
    const data=[fields.map(q).join(','),...clips.map(c=>fields.map(k=>q(c[k])).join(','))].join('\r\n');
    const u=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=u;a.download='GE-Video-Catalog.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);
  }
  function exportJson() {
    indexCatalog();
    saveJson('GE-Video-Catalog.json',{
      schema_version:1,source:'GE Studios Messenger collector',
      export_time:new Date().toISOString(),
      warning:'Private Messenger metadata. Do not commit to public GitHub. Captured fields may be partial. Confirm actual rights and attribution before publication.',
      clips
    });
  }
  function createProject() {
    const chosen=selectedMatches();
    saveJson('GE-Video-Project.json',{
      schema_version:1,project_name:'Grand Element Music Video',song_file:'CHOOSE_SONG',
      logo_file:'CHOOSE_ACTUAL_GE_SHIP_PNG',output:'GE-Music-Video.mp4',
      style:{motion:'smooth_slow_motion',interpolation:'optical_flow_review_required',
        transitions:['fade','dissolve','smoothleft','smoothright','circleopen','slideleft','wipeup','zoomin','radial'],
        mix:'varied',song_synced:true,logo_intro:true,logo_outro:true,
        central_ship_aura:'audio_reactive_requested'},
      clips:chosen.map(c=>({id:c.id,source_url:c.source_url,local_file:c.local_media_filename||null,
        comment:c.comment,speaker:c.speaker,transcript_words:c.transcript_words,radio_filename:c.radio_filename,creator_credit:c.creator_credit,notes:c.notes,transition:null}))
    });
    setStatus('Project manifest exported with '+chosen.length+' selected clips. Video renderer runs separately.');
  }
  function downloadSelected() {
    const chosen=selectedMatches();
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
    const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();try{b.dataset.busy='yes';Promise.resolve(click()).catch(e=>setStatus('Action failed: '+String(e.message||e))).finally(()=>delete b.dataset.busy);}catch(e){delete b.dataset.busy;setStatus('Action failed: '+String(e.message||e));}});return b;
  }
  let batchHeading,batchSend,toggleSelection,batchPanel,sharedRefresh;
  const selectedMatches=()=>matches().filter(c=>c.selected&&!c.collection_removed);
  function formats(parent,target,changed,silent=false){
    function option(name,checked,disabled){
      const label=document.createElement('label'),box=document.createElement('input');
      box.type='checkbox';box.checked=checked&&!disabled;box.disabled=disabled;
      box.setAttribute('aria-label',name);
      label.append(box,name);parent.append(label);
      box.onchange=()=>changed(value());
      return box;
    }
    const audio=option('MP3',!target||target==='audio'||target==='both',silent);
    const video=option('Video',!target||target==='video'||target==='both',false);
    const value=()=>audio.checked?(video.checked?'both':'audio'):(video.checked?'video':'');
    return {value,reset(){audio.checked=video.checked=false;}};
  }
  function additional(parent,c){
    const tags=document.createElement('input'),notes=document.createElement('textarea');
    tags.placeholder=c?'Labels, separated by commas':'Add labels, separated by commas';
    notes.placeholder=c?'Notes':'Append a note to each clip';notes.rows=2;
    for(const [el,key] of [[tags,'tags'],[notes,'notes']]){
      el.setAttribute('aria-label',el.placeholder);el.value=c?.[key]||'';
      if(c)el.onchange=()=>{c[key]=el.value;persist();renderCount();};
      parent.append(el);
    }
    return {tags,notes};
  }
  function saveChoice(c,target){
    c.destination_choice=target||'hold';
    if(!target){c.studio_destination='hold';delete c.studio_sent_at;}
  }
  function bulkEditor(){
    const editor=document.createElement('details'),bar=document.createElement('div');
    batchHeading=document.createElement('summary');bar.className='ge-formats ge-buttons';
    const boxes=formats(bar,'',()=>{});
    editor.append(batchHeading,bar,'Leave both unchecked to keep individual choices. Labels and notes are added to existing text.');
    const {tags,notes}=additional(editor);
    function apply(send){
      if(sending||transcribing)return setStatus('Wait for the current job.');
      const rows=selectedMatches(),target=boxes.value(),note=notes.value.trim();
      const labels=tags.value.split(',').map(t=>t.trim()).filter(Boolean);
      if(!rows.length)return setStatus('Select clips on the left first.');
      if(!send&&!target&&!labels.length&&!note)return setStatus('Choose formats or enter labels or notes.');
      let skipped=0;
      const toSend=[];
      for(const c of rows){
        if(labels.length){
          const list=String(c.tags||'').split(',').map(t=>t.trim()).filter(Boolean);
          for(const label of labels)if(!list.some(t=>t.toLowerCase()===label.toLowerCase()))list.push(label);
          c.tags=list.join(', ');
        }
        if(note&&!('\n'+(c.notes||'')+'\n').includes('\n'+note+'\n'))c.notes=[c.notes,note].filter(Boolean).join('\n');
        if(target&&(c.radio_status==='no_audio'||(!supported(c)&&!c.radio_sha256))&&target!=='video'){
          skipped++;
          if(target==='audio')continue;
          saveChoice(c,'video');
        }else if(target)saveChoice(c,target);
        toSend.push(c);
      }
      persist();boxes.reset();tags.value=notes.value='';editor.open=false;render();
      const warning=skipped?' · MP3 unavailable for '+skipped+' silent clips':'';
      if(send&&toSend.length)return sendStudio(toSend,warning);
      setStatus('Processed '+rows.length+' selected clips'+warning+'. Nothing sent.');
    }
    batchSend=createButton('APPLY & SEND TO STUDIO',()=>apply(true));
    editor.append(createButton('APPLY TO SELECTED',()=>apply(false)),batchSend);
    batchPanel=editor;return editor;
  }
  function sharedEditor(){
    const panel=document.createElement('details'),head=document.createElement('summary'),body=document.createElement('div'),fields=document.createElement('div');
    panel.className='ge-shared-editor';head.className='ge-buttons';fields.className='ge-shared-fields';
    const title=document.createElement('strong'),notice=document.createElement('span'),mode=document.createElement('select');
    for(const [v,label] of [['simple','Simple'],['populated','Populated'],['expanded','Expanded']])mode.add(new Option(label,v));mode.value=GM_getValue('ge_shared_metadata_mode','simple');
    const drafts=new Map();let active='';panel.open=GM_getValue('ge_shared_metadata_open',false);panel.addEventListener('toggle',()=>GM_setValue('ge_shared_metadata_open',panel.open));
    const defs=[['Title','original_title'],['Creator','creator_display_name'],['Speaker','speaker'],['Creator tag','creator_handle'],['Creator profile','creator_profile'],['Creator email','creator_email'],['Post date','post_date'],['Credit','creator_credit'],['Labels','tags'],['Notes','notes'],['My comments','comment']];
    defs.push(['Subject','subject'],['Summary','summary'],['Source description','description'],['Category','category'],['Source URL','source_url'],['Original poster','poster_name'],['Poster profile','poster_profile'],['Transcript','transcript'],['Duration','media_duration'],['Width','media_width'],['Height','media_height'],['MP3 file','radio_filename'],['Video file','local_media_filename'],['Loop folder','loop_folder'],['Collection ID','id'],['Copyright status','rights_status'],['Download status','download_status']);
    const simple=new Set(['original_title','creator_display_name','subject','summary','category','tags','comment']);
    const shared=new Set(['tags','notes','comment','creator_credit','subject','summary','category']);
    const readonly=new Set(['source_url','transcript','media_duration','media_width','media_height','radio_filename','local_media_filename','loop_folder','id','download_status']);
    const reusable=new Set(['creator_display_name','speaker','creator_handle','creator_profile','creator_email','creator_credit','subject','category','tags']);
    function metadataValue(c,k){
      const m=c.download_source_metadata||{};
      const safe=v=>v&&!privateIdentity(v,c)?v:'';
      if(k==='original_title')return safe(c.original_title)||safe(c.display_title)||safe(m.title)||'';
      if(k==='creator_display_name')return safe(c.creator_display_name)||safe(c.source_creator)||safe(c.creator_handle)||'';
      if(k==='summary')return c.summary||c.transcript_summary||'';
      if(k==='post_date')return c.post_date||c.source_date||'';
      if(k==='media_duration')return c.duration_seconds??c.verified_duration??c.media_duration??m.duration??'';
      if(k==='poster_name')return safe(c.poster_name)||safe(c.uploader_name)||'';
      if(k==='poster_profile')return c.poster_profile||c.uploader_url||'';
      return c[k]??'';
    }
    const recent=GM_getValue('ge_metadata_recent_v1',{});
    function suggestions(k){return [...new Set([...(recent[k]||[]),...clips.filter(c=>!c.collection_removed).map(c=>metadataValue(c,k))].filter(v=>typeof v==='string'&&v.trim()))].slice(0,250);}
    
    const close=createButton('Close',()=>{panel.open=false;});
    const save=createButton('SAVE',()=>{const rows=selectedMatches(),key=rows.map(c=>c.id).sort().join('|'),draft=drafts.get(key);if(!draft?.size)return setStatus('No metadata changes.');if(rows.length>1&&!confirm('Save edited metadata to all '+rows.length+' selected videos?'))return;for(const c of rows)for(const [k,v] of draft)if(!readonly.has(k)&&(rows.length===1||shared.has(k)))c[k]=v;for(const [k,v] of draft)if(reusable.has(k)&&v.trim())recent[k]=[v,...(recent[k]||[]).filter(x=>x!==v)].slice(0,100);GM_setValue('ge_metadata_recent_v1',recent);drafts.delete(key);active='';for(const c of rows)c.display_title=title(c);indexCatalog();persist();render();setStatus('Metadata saved to '+rows.length+' videos.');});
    const actions=document.createElement('div');actions.className='ge-buttons ge-meta-actions';actions.append(mode,createButton('FILL METADATA',fillMissing),save,close);panel.geActions=actions;head.append(title);body.append(notice,fields);panel.append(head,body);
    mode.onchange=()=>{GM_setValue('ge_shared_metadata_mode',mode.value);active='';sharedRefresh();};
    sharedRefresh=()=>{const rows=selectedMatches(),key=rows.map(c=>c.id).sort().join('|');panel.hidden=!rows.length||view==='In Studio';title.textContent='Metadata ('+rows.length+' selected)';save.textContent='SAVE TO '+rows.length+' VIDEO'+(rows.length===1?'':'S');notice.hidden=rows.length<2;notice.textContent=rows.length>1?'Only edited shared fields will change all '+rows.length+' videos. Individual source fields are protected.':'';if(active===key)return;active=key;fields.replaceChildren();if(!rows.length)return;const draft=drafts.get(key)||new Map();drafts.set(key,draft);for(const [label,k] of [...defs,...[...new Set(rows.flatMap(c=>Object.keys(c)))].filter(k=>!defs.some(d=>d[1]===k)&&!['selected','collection_removed'].includes(k)).sort().map(k=>[k.replaceAll('_',' '),k])]){if(mode.value==='simple'&&!simple.has(k))continue;const values=rows.map(c=>{const v=metadataValue(c,k);return typeof v==='object'?JSON.stringify(v):String(v);}),mixed=values.some(v=>v!==values[0]);if(mode.value==='populated'&&!values.some(Boolean)&&!draft.has(k))continue;const wrap=document.createElement('label'),input=document.createElement(['notes','comment'].includes(k)?'textarea':'input');wrap.textContent=label;input.value=draft.has(k)?draft.get(k):mixed?'':values[0];input.placeholder=mixed?'Mixed values':'';input.disabled=readonly.has(k)||!defs.some(d=>d[1]===k)||(rows.length>1&&!shared.has(k));input.oninput=()=>draft.set(k,input.value);wrap.append(input);if(reusable.has(k)&&!input.disabled&&input.tagName==='INPUT'){const list=document.createElement('datalist');list.id='ge-meta-suggest-'+k;for(const v of suggestions(k))list.append(new Option(v,v));input.setAttribute('list',list.id);wrap.append(list);}fields.append(wrap);}};
    return panel;
  }
  function renderCount() {
    if(sharedRefresh)sharedRefresh();
    if(batchHeading){
      const rows=matches(),n=rows.filter(c=>c.selected).length;
      toggleSelection.textContent=n&&n===rows.length?'Uncheck All':'Check All';
      batchPanel.hidden=!n;batchHeading.textContent='Edit selected ('+n+')';
      batchSend.hidden=view!=='Finished';
    }
    if(countEl) countEl.textContent=clips.filter(c=>!c.collection_removed).length+' saved | '+selectedMatches().length+' selected';
  }
  let displayMode=GM_getValue('ge_display_mode','Grid')==='List'?'List':'Grid';
  let columns=Math.max(2,Math.min(14,Math.max(8,Number(GM_getValue('ge_columns',10))||10))),pageSize=Number(GM_getValue('ge_page_size',80));
  let gridInfo=GM_getValue('ge_grid_info','summary');
  const cardProgress=new Map();
  function drawProgress(node,clip,stage){
    const bar=document.createElement('progress'),label=document.createElement('span');
    bar.max=1;bar.setAttribute('aria-label','Download and preparation progress');
    const text=stage?.label||(clip.job_error||clip.radio_error?'Error':fullyPrepared(clip)?'Complete':finished(clip)?'Downloaded':'Not downloaded');
    label.textContent=text;node.dataset.progress=stage?.state||(clip.job_error||clip.radio_error?'error':fullyPrepared(clip)?'complete':finished(clip)?'downloaded':'pending');
    if(stage?.state==='working'){} // Indeterminate: backend does not report byte percentages.
    else bar.value=node.dataset.progress==='complete'||node.dataset.progress==='downloaded'?1:0;
    node.title=text;bar.setAttribute('aria-label',text);node.replaceChildren(bar,label);
  }
  function updateCardProgress(result,chosen){
    const stages=new Map((result.progress||[]).map(x=>[x.id,x]));
    for(const c of chosen){
      const p=stages.get(c.id);
      if(p){
        const completed=p.stage==='Checked',downloaded=p.download_status==='complete';
        const prepared=downloaded&&((p.radio_status==='complete'&&['complete','no_speech'].includes(p.transcript_status))||(p.radio_status==='no_audio'&&p.transcript_status==='no_audio'));
        const state=p.error?'error':completed?(prepared?'complete':downloaded?'downloaded':'pending'):p.stage?'working':'pending';
        cardProgress.set(c.id,{label:p.error?'Error':completed?(prepared?'Complete':downloaded?'Downloaded':'Checked'):p.stage||'Queued',state});
      }
      else cardProgress.set(c.id,{label:'Batch · '+result.status,state:'working'});
    }
    for(const node of document.querySelectorAll('.ge-card-state[data-clip-id]')){
      const c=chosen.find(x=>x.id===node.dataset.clipId);if(c)drawProgress(node,c,cardProgress.get(c.id));
    }
  }
  let selectionAnchor=null,previewAudio=null,previewURL=null,previewGeneration=0;
  function stopPreview(){previewGeneration++;if(previewAudio){previewAudio.pause();previewAudio.removeAttribute('src');previewAudio.load();previewAudio=null;}if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}}
  function miniWave(c){
    const wrap=document.createElement('div');wrap.className='ge-mini-wave';
    const seek=document.createElement('input');seek.type='range';seek.min=0;seek.max=1000;seek.value=0;seek.setAttribute('aria-label','Audio preview position');
    let own=null;
    seek.oninput=()=>{if(own&&own===previewAudio&&Number.isFinite(own.duration))own.currentTime=Number(seek.value)/1000*own.duration;};
    const play=createButton('▶',async()=>{if(own&&own===previewAudio){await own.play();return;}stopPreview();const generation=previewGeneration;const key=GM_getValue('ge_service_key','');await localRequest('GET','/health',null,key);const file=await studioFile({sha256:c.radio_sha256,local_media_filename:c.radio_filename||'preview.mp3'});if(generation!==previewGeneration)return;previewURL=URL.createObjectURL(file);own=previewAudio=new Audio(previewURL);own.addEventListener('loadedmetadata',()=>{if(own===previewAudio)own.currentTime=Number(seek.value)/1000*own.duration;},{once:true});own.ontimeupdate=()=>{if(own===previewAudio&&own.duration)seek.value=Math.round(1000*own.currentTime/own.duration);};await own.play();});
    play.title='Play audio preview';const stop=createButton('■',()=>{if(own===previewAudio)stopPreview();seek.value=0;});stop.title='Stop audio preview';wrap.append(play,stop,seek);return wrap;
  }
  function render() {
    verified=receipts();renderCount();
    toggleSelection.hidden=filterEl.hidden=view==='In Studio';
    if(dailyTools)dailyTools.hidden=['Finished','In Studio'].includes(view);
    for(const [name,b] of viewButtons){
      b.setAttribute('aria-pressed',String(name===view));
      b.textContent=name==='Finished'?'Finished ('+archived().length+')':name;
    }
    resultsEl.replaceChildren();resultsEl.dataset.layout=view==='In Studio'?'List':displayMode;resultsEl.style.setProperty('--ge-columns',columns);
    if(view==='In Studio'){
      resultsEl.append(createButton('Refresh Studio list',showInventory));
    }
    const filtered=matches();
    page=Math.min(page,Math.max(0,Math.ceil(filtered.length/pageSize)-1));
    const nav=pageNav;nav.replaceChildren();
    nav.append(createButton('Previous',()=>{page=Math.max(0,page-1);render();resultsEl.scrollTop=0}),document.createTextNode(filtered.length+' matches · page '+(page+1)+' of '+Math.max(1,Math.ceil(filtered.length/pageSize))),createButton('Next',()=>{page++;render();resultsEl.scrollTop=0}));
    nav.firstChild.disabled=page===0;nav.lastChild.disabled=(page+1)*pageSize>=filtered.length;
    for(const c of filtered.slice(page*pageSize,page*pageSize+pageSize)){
      if(view==='In Studio'){
        const card=document.createElement('div');card.className='ge-info';
        const title=document.createElement('div');title.className='ge-title';
        title.textContent=(c.number?'#'+c.number+' · ':'')+c.display_title;
        const line=document.createElement('div');line.className='ge-small';
        line.textContent=[c.format,c.creator_display_name,c.duration,c.tags,c.local_media_filename].filter(Boolean).join(' · ');
        card.append(title,line);resultsEl.append(card);continue;
      }
      const row=document.createElement('div'); row.className='ge-clip';row.dataset.state=c.job_error||c.radio_error||c.details_error?'error':imported(c)?'studio':fullyPrepared(c)?'complete':finished(c)?'downloaded':c.download_source_metadata?'metadata':'pending';
      const box=document.createElement('input');box.type='checkbox';box.checked=!!c.selected;box.setAttribute('aria-label','Select video');
      box.addEventListener('click',e=>{const rows=filtered;const from=rows.findIndex(x=>x.id===selectionAnchor),to=rows.indexOf(c);if(e.shiftKey&&from>=0){for(let i=Math.min(from,to);i<=Math.max(from,to);i++)rows[i].selected=box.checked;}else c.selected=box.checked;selectionAnchor=c.id;persist();if(e.shiftKey)render();else renderCount();});
      const info=document.createElement('div');info.className='ge-info';
      const head=document.createElement('div');head.className='ge-head';
      const open=document.createElement('a');open.href=c.source_url;open.target='_blank';open.rel='noopener noreferrer';
      const date=document.createElement('div'),creator=document.createElement('div'),comment=document.createElement('label');
      const durationLine=document.createElement('div'),titleLine=document.createElement('div');
      titleLine.append(document.createElement('span'));
      titleLine.className='ge-title';creator.className='ge-creator';
      comment.className='ge-comments';
      const entry=document.createElement('textarea');
      entry.rows=1;entry.value=c.comment??'';
      entry.setAttribute('aria-label','Comment');
      comment.append(entry);
      function fitComment(){
        entry.style.height='auto';
        if(entry.scrollHeight)entry.style.height=Math.min(entry.scrollHeight+2,160)+'px';
      }
      function saveComment(){
        if((c.comment??'')===entry.value)return;
        c.comment=entry.value;c.display_title=title(c);titleLine.firstChild.textContent=c.display_title;persist();renderCount();
      }
      entry.oninput=fitComment;entry.onchange=saveComment;
      function fill(){
        date.textContent=c.added_at?'Saved: '+c.added_at.slice(0,10):'Saved date unavailable';
        titleLine.firstChild.textContent=c.display_title;
        const name=c.creator_display_name||c.creator_handle||c.source_creator;
        const poster=c.poster_name||c.poster_candidate;
        creator.textContent=[name,c.uploader_name].find(v=>v&&!privateIdentity(v,c))||'';
        const seconds=Number(c.duration_seconds??c.verified_duration??c.media_duration??c.download_source_metadata?.duration);
        const total=Math.round(seconds);
        const pad=n=>String(n).padStart(2,'0');
        durationLine.textContent='Duration: '+(Number.isFinite(seconds)&&seconds>0?
          (total>=3600?Math.floor(total/3600)+':':'')+pad(Math.floor(total/60)%60)+':'+pad(total%60):'—');
      }
      fill();
      if(c.source_url.startsWith('local:')){open.removeAttribute('href');}
      // Duration is displayed on the preview; date remains a distinct metadata field.
      const posterInfo=document.createElement('textarea');posterInfo.rows=1;posterInfo.placeholder='Source description';posterInfo.setAttribute('aria-label','Source description');posterInfo.value=c.description??c.download_source_metadata?.description??'';posterInfo.onchange=()=>{c.description=posterInfo.value;persist();};
      const transcriptEdit=document.createElement('textarea');transcriptEdit.rows=2;transcriptEdit.placeholder='Transcript pending';transcriptEdit.value=c.transcript_override??c.transcript??'';transcriptEdit.onchange=()=>{c.transcript_override=transcriptEdit.value;persist();};
      const transcriptLine=document.createElement('div');transcriptLine.className='ge-transcript-edit';transcriptLine.append(transcriptEdit,createButton('Copy',()=>GM_setClipboard(transcriptEdit.value,'text')));
      head.append(date,creator,comment);
      const sub=document.createElement('div');sub.className='ge-small';
      sub.textContent=[c.id,c.media_state,c.media_width?c.media_width+' × '+c.media_height:null].filter(Boolean).join(' · ');
      const links=document.createElement('div');links.className='ge-buttons';
      for(const [name,url] of [['Original',c.source_url],['Watch',c.watch_url],['Uploader',c.uploader_url],['Creator',c.creator_profile],['Poster',c.poster_profile]]){
        if(!/^https?:\/\//i.test(url))continue;
        const a=open.cloneNode();a.href=url;a.textContent=name;links.append(a);
      }
      const meta=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Metadata';summary.title='View or correct metadata';
      const fields=[
        ['Original post date YYYY-MM-DD','post_date'],['Title','original_title'],
        ['Creator name','creator_display_name'],['Duration (seconds)','duration_seconds'],['Speaker','speaker'],['Creator @tag','creator_handle'],['Creator profile URL','creator_profile'],
        ['Creator-provided email','creator_email'],['Messenger sender','messenger_sender'],
        ['Credit text','creator_credit'],
        
        ['Messenger message text','messenger_text'],['Poster name (verify)','poster_name'],['Poster profile URL','poster_profile'],['Preview text (unverified)','preview_text'],['Direct video URL (optional)','direct_media_url']
      ];
      meta.appendChild(summary);meta.append(links,posterInfo,transcriptLine);

      const nearby=nearbyComments(c);
      if(nearby.length){
        const messages=document.createElement('details'),caption=document.createElement('summary');
        caption.textContent='Nearby messages';messages.append(caption);
        for(const text of nearby){
          const body=document.createElement('div');body.textContent=text;
          messages.append(body,createButton('Add to comment',()=>{
            if(!('\n'+entry.value+'\n').includes('\n'+text+'\n')){
              entry.value=[entry.value,text].filter(Boolean).join('\n');saveComment();fitComment();
            }
          }));
        }
        meta.append(messages);
      }
      for (const [label,key] of fields) {
        const wrap=document.createElement('label');wrap.textContent=label;
        let el;
        if (key==='description'||key==='messenger_text') {
          el=document.createElement('textarea');el.rows=2;el.value=c[key]||'';
          el.addEventListener('change',()=>{c[key]=el.value;persist();});
        } else {
          el=textInput(key==='original_title'&&/^(go to link|open attachment|https?:|facebook$)/i.test(c[key]||'')?'':c[key],val=>{c[key]=key==='duration_seconds'?(val?Number(val):null):val;},label);
        }
        wrap.appendChild(el);meta.appendChild(wrap);
      }
      if(supported(c))links.append(createButton('Get details',()=>transcribeSelected('details',c)));
      meta.addEventListener('change',()=>{indexCatalog();fill();persist();});
      const extras=document.createElement('details'),heading=document.createElement('summary');
      function labelSummary(){heading.textContent=c.tags||c.notes?'Labels & notes · '+(c.tags||'Notes saved'):'Labels & notes';}
      labelSummary();extras.addEventListener('change',labelSummary);extras.append(heading);extras.className='ge-extras';
      additional(extras,c);
      meta.append(extras);
      const fieldMode=document.createElement('select');fieldMode.setAttribute('aria-label','Metadata fields');for(const [v,label] of [['populated','Populated'],['all','All fields']])fieldMode.add(new Option(label,v));fieldMode.value=GM_getValue('ge_metadata_fields','populated');
      fieldMode.className='ge-metadata-mode';summary.after(fieldMode);
      const metadataFields=[...meta.querySelectorAll('label')].filter(el=>el.querySelector('input:not([type=button]):not([type=checkbox]),textarea,select'));
      const applyMetadata=()=>{const all=fieldMode.value==='all';for(const el of metadataFields){const input=el.querySelector('input:not([type=button]):not([type=checkbox]),textarea,select');el.hidden=!all&&!String(input.value??'').trim();}posterInfo.hidden=!all&&!posterInfo.value.trim();transcriptLine.hidden=!all&&!transcriptEdit.value.trim();};
      fieldMode.onchange=()=>{GM_setValue('ge_metadata_fields',fieldMode.value);applyMetadata();};
      meta.addEventListener('change',applyMetadata);applyMetadata();info.append(head,meta);
      const side=document.createElement('div');side.className='ge-formats ge-preview-formats';
      const note=document.createElement('div');note.className='ge-small';
      function showChoice(){
        note.textContent=imported(c)?'In Studio · '+imported(c):
          choice(c)==='hold'?'On hold':c.radio_status==='complete'?'MP3 ready':c.radio_status==='no_audio'?'Video only':'';
      }
      formats(side,choice(c),target=>{
        if(sending){render();return setStatus('Wait for the current send.');}
        saveChoice(c,target);persist();showChoice();
        setStatus(target?'Formats saved. Send from Finished.':'On hold. Existing Studio imports are unchanged.');
      },c.radio_status==='no_audio'||(!supported(c)&&!c.radio_sha256));
      showChoice();
      const details=document.createElement('div');details.className='ge-small';
      details.textContent=[c.uploader_name&&(c.creator_handle||c.creator_display_name||c.source_creator)?'Uploaded by '+c.uploader_name:null,c.speaker,c.tags,c.radio_status==='complete'?'MP3 available':null,c.audit_issues.join(' · ')].filter(Boolean).join(' · ');
      const processing=document.createElement('details'),status=document.createElement('summary');
      status.textContent=c.details_error||c.job_error||c.radio_error||sub.textContent;processing.append(status,details);meta.append(processing);
      if(c.download_source_metadata?.description){
        const desc=document.createElement('details'),label=document.createElement('summary'),body=document.createElement('div');
        label.textContent='Source description';body.textContent=c.download_source_metadata.description;desc.append(label,body);meta.append(desc);
      }
      for(const file of [c.local_media_filename,c.radio_filename].filter(Boolean)){
        const input=document.createElement('input');input.readOnly=true;input.value=file;input.onclick=()=>input.select();processing.append(input);
      }
      if(c.transcript){const t=document.createElement('details');const h=document.createElement('summary');h.textContent='Transcript';const p=document.createElement('div');p.textContent=c.transcript;t.append(h,p,createButton('FIND SOURCE & METADATA',()=>{
        const words=c.transcript.trim().split(/\s+/).slice(0,14).join(' ');
        if(words&&confirm('Search this transcript excerpt on the public web? No Messenger comments are included.'))GM_openInTab('https://www.google.com/search?q='+encodeURIComponent('"'+words+'"'),{active:true,insert:true});
      }));if(search&&c.transcript.toLowerCase().includes(search))t.open=true;t.className='ge-transcript';row.append(t);}
      const thumbnail=document.createElement('div');thumbnail.className='ge-thumb';
      if (c.thumbnail_url && /^https?:/.test(c.thumbnail_url)) {
        const im=document.createElement('img');im.src=c.thumbnail_url;im.loading='lazy';im.referrerPolicy='no-referrer';im.alt='';im.onerror=()=>{c.preview_failed=true;thumbnail.textContent='Open original';};thumbnail.appendChild(im);
      } else thumbnail.textContent='NO PREVIEW';
      const preview=open.cloneNode();preview.className='ge-preview-link';preview.setAttribute('aria-label','Select video; double-click to open original');preview.title=c.display_title;preview.append(thumbnail);
      row.dataset.selected=String(!!c.selected);
      box.addEventListener('click',()=>{row.dataset.selected=String(box.checked);});
      preview.addEventListener('click',e=>{e.preventDefault();if(e.detail>1)return;box.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey}));});
      preview.addEventListener('dblclick',e=>{e.preventDefault();if(/^https?:/.test(c.source_url))GM_openInTab(c.source_url,{active:true,insert:true});});
      const state=document.createElement('div');state.className='ge-card-state';state.dataset.clipId=c.id;
      drawProgress(state,c,cardProgress.get(c.id));
      const transcript=row.querySelector('.ge-transcript');
      const visual=document.createElement('div');visual.className='ge-card-visual';
      const overlay=document.createElement('div');overlay.className='ge-card-overlay';
      const caption=document.createElement('div');caption.className='ge-card-caption';
      caption.title=c.display_title;const grid=displayMode==='Grid';
      if(grid){const value=gridInfo==='author'?creator.textContent:gridInfo==='comment'?c.comment:gridInfo==='summary'?(c.transcript_summary||c.summary||c.display_title):'';titleLine.firstChild.textContent=value&&!privateIdentity(value,c)?value:'';caption.title=titleLine.textContent;caption.hidden=!titleLine.textContent;caption.append(titleLine);durationLine.textContent=durationLine.textContent.replace('Duration: ','');durationLine.className='ge-grid-duration';overlay.append(box,durationLine,side,caption);}else{overlay.append(box);info.prepend(titleLine);head.append(durationLine);side.classList.remove('ge-preview-formats');info.prepend(side);}
      visual.append(preview,overlay,state);
      const openMenu=e=>{e.preventDefault();e.stopPropagation();document.querySelector('#ge-preview-menu')?.remove();const menu=document.createElement('div');menu.id='ge-preview-menu';menu.style.cssText='position:fixed;z-index:2147483647;background:#102333;color:white;border:1px solid #567;padding:6px;display:grid;gap:4px;max-height:80vh;overflow:auto;left:'+Math.max(0,Math.min(e.clientX||visual.getBoundingClientRect().left,innerWidth-205))+'px;top:'+Math.max(0,Math.min(e.clientY||visual.getBoundingClientRect().top,innerHeight-310))+'px';const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};const outside=ev=>{if(!menu.contains(ev.target))close();};const escape=ev=>{if(ev.key==='Escape')close();};const action=(label,fn)=>menu.append(createButton(label,()=>{close();return fn();}));action('Close',()=>{});if(c.collection_removed){action('Restore',()=>{c.collection_removed=false;persist();render();});}else{action('Find similar',()=>findRelated(c,'similar'));action('Find same author',()=>findRelated(c,'author'));action('Find matching keywords',()=>findRelated(c,'words'));action('Find same thumbnail',()=>findRelated(c,'thumbnail'));if(/^https?:/.test(c.source_url))action('Open original',()=>GM_openInTab(c.source_url,{active:true}));if(c.media_sha256)action('Open saved folder',()=>localRequest('POST','/open-folder',{sha256:c.media_sha256},GM_getValue('ge_service_key','')));action('Edit metadata',()=>{if(!c.selected){c.selected=true;persist();render();}const editor=document.querySelector('.ge-shared-editor');if(editor){editor.open=true;editor.scrollIntoView({block:'nearest'});}});action('Delete from collection',()=>removeCollection([c]));}document.body.append(menu);document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);};
      visual.addEventListener('contextmenu',openMenu);
      let hold=null;visual.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!e.target.closest('input,label,button'))hold=setTimeout(()=>openMenu(e),650);});for(const event of ['pointerup','pointercancel','pointermove'])visual.addEventListener(event,()=>clearTimeout(hold));
      const right=document.createElement('div');right.className='ge-card-info';right.append(info);
      right.append(note);
      if(view==='Finished')right.append(createButton('SEND TO STUDIO',()=>sendStudio([c])));
      if(c.radio_sha256&&!c.archive_missing){const audio=document.createElement('details'),label=document.createElement('summary');label.textContent='Audio preview';audio.append(label,miniWave(c));right.append(audio);}
      if(transcript)right.append(transcript);
      if(c.local_media_filename||c.radio_filename){const files=document.createElement('div');files.className='ge-buttons';for(const [label,hash,filename] of [['MP4',c.media_sha256,c.local_media_filename],['MP3',c.radio_sha256,c.radio_filename]]){if(!hash||!filename)continue;files.append(createButton(label,async()=>{const file=await studioFile({sha256:hash,local_media_filename:filename});const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=filename.split(/[\\/]/).pop();a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}));}if(/^https?:/.test(c.source_url)){const original=open.cloneNode();original.textContent='Original';files.append(original);}if(c.media_sha256){const notice=document.createElement('span');notice.setAttribute('role','status');const folder=createButton('Folder',async()=>{try{notice.textContent='Opening folder…';const key=GM_getValue('ge_service_key','');if(!key)throw Error('Connect local service first');await localRequest('GET','/health',null,'');await localRequest('POST','/open-folder',{sha256:c.media_sha256},key);notice.textContent='Folder opened';}catch(e){notice.textContent=String(e.message||e);throw e;}});folder.title=c.local_media_filename||'Open downloaded video folder';files.append(folder,notice);}right.append(files);}
      if(grid){row.append(visual);}else row.append(visual,right);resultsEl.appendChild(row);if(entry.value)fitComment();
    }
  }
  function panelSizing(panel,top){
    const prefs='ge_panel_size_v1';
    const defaults={width:590,height:860,preview:112,font:14};
    let size={...defaults,...GM_getValue(prefs,{})};
    function apply(save=false){
      for(const [key,value] of Object.entries(size))panel.style.setProperty('--ge-'+key,value+'px');
      if(save)GM_setValue(prefs,size);
    }
    const grip=document.createElement('button');grip.type='button';grip.textContent='⤢';grip.title='Drag to resize panel';grip.setAttribute('aria-label',grip.title);
    grip.style.cursor='nwse-resize';grip.style.touchAction='none';
    let drag=null;
    grip.onpointerdown=e=>{
      if(e.button!==0||panel.classList.contains('ge-collapsed'))return;
      const rect=panel.getBoundingClientRect();
      drag={x:e.clientX,y:e.clientY,w:rect.width,h:rect.height};grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove=e=>{
      if(!drag)return;
      size.width=Math.max(300,Math.min(innerWidth-24,drag.w+drag.x-e.clientX));
      size.height=Math.max(310,Math.min(innerHeight-24,drag.h+drag.y-e.clientY));
      apply();
    };
    grip.onlostpointercapture=()=>{if(drag){drag=null;apply(true);}};
    top.append(grip);
    const menu=document.createElement('details'),heading=document.createElement('summary');
    heading.textContent='Settings';menu.append(heading);
    const sliders=[];
    for(const [key,name,min,max] of [['preview','List preview width',64,300],['font','Text',12,22],['width','Width',300,1800],['height','Height',310,1400]]){
      const label=document.createElement('label'),slider=document.createElement('input');
      slider.type='range';slider.min=min;slider.max=max;slider.value=size[key];
      slider.oninput=()=>{size[key]=Number(slider.value);apply();};
      slider.onchange=()=>apply(true);sliders.push([slider,key]);
      label.append(name,slider);menu.append(label);
    }
    menu.ontoggle=()=>{for(const [slider,key] of sliders)slider.value=size[key];};
    menu.append(createButton('Reset size',()=>{size={...defaults};apply(true);menu.ontoggle();}));
    apply();return menu;
  }
  let styled=false;
  function initUI() {
    if(document.getElementById('ge-video-panel'))return;
    if(!styled){GM_addStyle([
      '#ge-video-panel{position:fixed;right:12px;bottom:12px;z-index:2147483646;width:min(var(--ge-width),100vw - 24px);height:min(var(--ge-height),100dvh - 24px);container-type:inline-size;background:#0d1824;color:#eaf7ff;border:1px solid #56b9ed;border-radius:12px;font:var(--ge-font) Arial,sans-serif;box-shadow:0 8px 30px #000b;display:flex;flex-direction:column;overflow:auto}',
      '#ge-video-panel *{box-sizing:border-box}#ge-video-panel .ge-top{background:#12273a;padding:10px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}#ge-video-panel .ge-top strong{font-size:1em;flex:1}',
      '#ge-video-panel button{background:#15577c;color:white;border:1px solid #46b9ed;padding:6px;min-height:32px;border-radius:5px;cursor:pointer;font:inherit}',
      '#ge-video-panel button[aria-pressed=true]{background:#98e6ff;color:#092233}#ge-video-panel button:not([aria-pressed=true]):hover{background:#27769d}#ge-video-panel input:not([type=checkbox]),#ge-video-panel textarea{background:#0e2637;border:1px solid #456777;border-radius:4px;color:white;padding:5px;width:100%;font:inherit}',
      '#ge-video-panel .ge-controls{padding:8px;display:grid;grid-template-columns:minmax(0,1fr);gap:6px;max-height:40%;overflow:auto;flex:none}#ge-video-panel .ge-buttons{display:flex;flex-wrap:wrap;gap:5px}',
      '#ge-video-panel .ge-results{overflow-y:auto;padding:7px;min-height:90px;flex:1 1 auto}#ge-video-panel .ge-clip{display:grid;grid-template-columns:minmax(0,min(var(--ge-preview),33cqw)) minmax(0,1fr);gap:8px;align-items:start;border:1px solid #33516a;border-radius:6px;padding:5px;margin-bottom:6px;min-width:0}#ge-video-panel .ge-results[data-layout=Grid]{display:grid;grid-template-columns:repeat(var(--ge-columns),minmax(0,1fr));align-content:start;gap:4px}#ge-video-panel .ge-results[data-layout=Grid] .ge-clip{display:flex;flex-direction:column;margin:0;padding:2px;gap:1px;align-items:stretch}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-visual{aspect-ratio:3/4}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-overlay>input{top:3px;left:3px;width:13px;height:13px}#ge-video-panel .ge-results[data-layout=Grid] .ge-preview-formats{top:auto;bottom:5px;left:0;right:0;gap:1px;max-width:none;justify-content:center;flex-wrap:nowrap}#ge-video-panel .ge-grid-duration{position:absolute;top:3px;right:3px;font-size:10px;background:#071420e8;color:white;padding:1px 3px;border-radius:3px}#ge-video-panel .ge-results[data-layout=Grid] .ge-preview-formats label{font-size:8px;padding:0 1px;min-height:12px;gap:1px;border-radius:2px}#ge-video-panel .ge-results[data-layout=Grid] .ge-preview-formats input{width:8px;height:8px;margin:0;flex:none}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-caption{padding:5px 3px 2px;overflow:hidden;max-height:42%}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-caption .ge-title{font-size:10px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-caption>div:last-child{font-size:9px}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-state{height:4px;padding:0;gap:0}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-state span{display:none}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-state[data-progress=error] progress{accent-color:#ff5555;background:#ff5555}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-state progress{height:4px}#ge-video-panel .ge-results[data-layout=Grid] .ge-card-caption{bottom:22px}#ge-video-panel .ge-card-caption[hidden]{display:none}#ge-video-panel .ge-grid-details{min-width:0}#ge-video-panel .ge-grid-details>summary{font-size:.85em}#ge-video-panel .ge-results[data-layout=List] .ge-card-visual{aspect-ratio:3/4}#ge-video-panel .ge-results[data-layout=List] .ge-formats{display:flex;flex-wrap:wrap;gap:8px}#ge-video-panel .ge-results[data-layout=List] .ge-formats label{margin:0;min-height:26px}#ge-video-panel .ge-toolstrip{flex-wrap:nowrap;overflow-x:auto}#ge-video-panel .ge-toolstrip button{white-space:nowrap}#ge-video-panel .ge-toolbody[hidden],#ge-video-panel .ge-toolbody summary[hidden]{display:none}#ge-video-panel .ge-toolbody{max-height:55vh;overflow:auto;min-height:0}#ge-video-panel .ge-shared-editor{padding:5px 8px;max-height:none;overflow:visible;flex:none}#ge-video-panel .ge-shared-editor[hidden]{display:none}#ge-video-panel .ge-shared-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:3px 8px}#ge-video-panel .ge-meta-actions{flex-wrap:nowrap;flex:none;margin-left:auto}#ge-video-panel .ge-meta-actions[hidden]{display:none}#ge-video-panel .ge-meta-actions button{white-space:nowrap}#ge-video-panel .ge-shared-fields label{display:grid;min-width:0;font-size:11px;gap:1px}#ge-video-panel .ge-shared-fields label:has(textarea){grid-column:span 2}#ge-video-panel .ge-shared-fields input,#ge-video-panel .ge-shared-fields textarea{width:100%;box-sizing:border-box}#ge-video-panel .ge-preview-tools{display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px;padding:4px 8px;flex:none;overflow-x:auto}#ge-video-panel .ge-preview-tools .ge-buttons{flex-wrap:nowrap;white-space:nowrap}#ge-video-panel .ge-page-nav{justify-self:end}#ge-video-panel .ge-preview-tools button{white-space:nowrap}',
      '#ge-video-panel.ge-full{inset:0;width:100vw;height:100dvh;border-radius:0}#ge-video-panel button[data-busy=yes]{outline:3px solid #e8c35a;filter:brightness(1.35)}#ge-video-panel .ge-clip[data-state=complete]{background:#153d2c;border-color:#35a66b}#ge-video-panel .ge-clip[data-state=downloaded]{background:#45391b;border-color:#d5a12b}#ge-video-panel .ge-clip[data-state=metadata]{background:#173651;border-color:#438bd5}#ge-video-panel .ge-clip[data-state=studio]{background:#12434b;border-color:#22a8b5}#ge-video-panel .ge-clip[data-state=error]{background:#48232a;border-color:#d45252}#ge-video-panel .ge-clip[data-selected=true]{outline:2px solid #65cfff;outline-offset:-2px}',
      '#ge-video-panel .ge-card-visual{position:relative;min-width:0;aspect-ratio:3/4;background:#09121b;overflow:hidden;border-radius:4px}#ge-video-panel .ge-card-visual .ge-preview-link{display:block;width:100%;height:100%}#ge-video-panel .ge-card-visual .ge-thumb{width:100%;height:100%;aspect-ratio:auto;margin:0}#ge-video-panel .ge-card-overlay{position:absolute;inset:0;pointer-events:none}#ge-video-panel .ge-card-overlay>input{position:absolute;top:7px;left:7px;width:19px;height:19px;margin:0;pointer-events:auto;accent-color:#58c6ff}#ge-video-panel .ge-preview-formats{position:absolute;top:4px;right:4px;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:3px;max-width:calc(100% - 33px);pointer-events:auto}#ge-video-panel .ge-preview-formats label{background:#071420e8;color:white;border:1px solid #506f85;border-radius:4px;padding:2px 4px;margin:0;min-height:26px;font-size:clamp(10px,2.4cqw,13px);white-space:nowrap}#ge-video-panel .ge-card-caption{position:absolute;bottom:25px;left:0;right:0;padding:16px 7px 5px;background:linear-gradient(transparent,#000e 45%);color:white;max-height:55%;overflow:auto}#ge-video-panel .ge-card-caption .ge-title{color:white;font-size:clamp(11px,2.8cqw,16px);line-height:1.2;overflow-wrap:normal;word-break:normal}#ge-video-panel .ge-card-caption>div:last-child{font-size:.8em;color:#cde4ef}',
      '#ge-video-panel .ge-card-state{position:absolute;bottom:0;left:0;right:0;background:#071420f5;display:flex;flex-direction:column;gap:1px;padding:0 4px 2px;color:#dceaf2;font-size:10px;height:25px;overflow:hidden}#ge-video-panel .ge-card-state progress{width:100%;height:7px;margin:0;accent-color:#55beff}#ge-video-panel .ge-card-state[data-progress=complete] progress{accent-color:#4fe28c}#ge-video-panel .ge-card-state[data-progress=downloaded] progress{accent-color:#ffc266}#ge-video-panel .ge-card-state[data-progress=error]{color:#ff9797}#ge-video-panel .ge-card-state span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ge-video-panel .ge-card-info{min-width:0;font-size:.88em}#ge-video-panel .ge-mini-wave{display:flex;align-items:center;gap:3px;min-width:0}#ge-video-panel .ge-mini-wave input{flex:1;min-width:0}#ge-video-panel .ge-transcript{overflow-wrap:anywhere}#ge-video-panel .ge-transcript summary{cursor:pointer}',
      '#ge-video-panel .ge-transcript-edit{display:flex}#ge-video-panel .ge-card-info [hidden]{display:none}',
      '#ge-video-panel .ge-clip a{color:#8bdfff;text-decoration:underline}#ge-video-panel .ge-thumb{aspect-ratio:3/4;overflow:hidden;background:#1c3446;color:#7994a3;display:flex;align-items:center;justify-content:center;font-size:.85em;text-align:center}',
      '#ge-video-panel .ge-thumb img{width:100%;height:100%;object-fit:contain;display:block}#ge-video-panel .ge-info{overflow-x:auto}#ge-video-panel .ge-head{color:#b4cadb;line-height:1.5;font-variant-numeric:tabular-nums}#ge-video-panel .ge-title{color:#8bdfff;font-weight:700;font-size:1.14em;margin:2px 0}#ge-video-panel .ge-creator{color:#95eaca;font-weight:600}#ge-video-panel .ge-info>details{margin:4px 0}#ge-video-panel .ge-small{font-size:.92em;color:#aac9d5;margin:4px 0}',
      '#ge-video-panel label{display:block;color:#c6dfe8;margin-top:5px}#ge-video-panel label input,#ge-video-panel label textarea{display:block;margin-top:2px}',
      '#ge-video-panel .ge-comments{display:flex;align-items:baseline;gap:6px;color:#ffdc91;margin:4px 0;flex-wrap:wrap}#ge-video-panel .ge-comments textarea{color:inherit;resize:vertical;min-height:2em;flex:1 1 8em;min-width:0;margin:0}',
      '#ge-video-panel .ge-status[data-complete=yes]{background:#146b39;color:white;font-size:1.55em;font-weight:800}#ge-video-panel button{white-space:nowrap}#ge-video-panel .ge-status{padding:8px;color:#a7c9da;background:#0b2434;font-size:.9em}#ge-video-panel summary{cursor:pointer;color:#87d1fa}',
      '#ge-video-panel.ge-collapsed{height:auto}#ge-video-panel select{min-width:0;max-width:100%;font:inherit}#ge-video-panel .ge-top{flex:none}#ge-video-panel .ge-status{flex:none}#ge-video-panel .ge-buttons{align-items:center}#ge-video-panel .ge-buttons[hidden]{display:none}',
      '#ge-video-panel .ge-formats label{display:flex;align-items:center;gap:5px;min-height:34px;cursor:pointer}#ge-video-panel .ge-formats input[type=checkbox]{width:18px;height:18px;margin:0}#ge-video-panel .ge-formats button{max-width:100%}#ge-video-panel .ge-extras textarea{resize:vertical}#ge-video-panel .ge-extras input,#ge-video-panel .ge-extras textarea{margin-top:4px}',
      '#ge-video-panel.ge-collapsed .ge-controls,#ge-video-panel.ge-collapsed .ge-results,#ge-video-panel.ge-collapsed .ge-status{display:none}'
    ].join('\n'));styled=true;}
    const panel=document.createElement('section');panel.id='ge-video-panel';
    const top=document.createElement('div');top.className='ge-top';
    const label=document.createElement('strong');label.textContent='GE VIDEO COLLECTOR v'+(typeof GM_info!=='undefined'&&GM_info.script?.version||'0.5.39');
    countEl=document.createElement('span');
    const toggle=createButton('−',()=>{panel.classList.toggle('ge-collapsed');toggle.textContent=panel.classList.contains('ge-collapsed')?'+':'−';});
    const sizeMenu=panelSizing(panel,top);top.append(label,countEl,toggle);
    const controls=document.createElement('div');controls.className='ge-controls';
    const buttons=document.createElement('div');buttons.className='ge-buttons';
    buttons.append(createButton('LOAD OLDER + SCAN',loadOlder));
    maxEl=document.createElement('input');maxEl.type='number';maxEl.min='0';maxEl.max='10000';maxEl.value='0';maxEl.style.maxWidth='56px';maxEl.title='0 = continue until oldest edge appears stable; otherwise step limit';
    buttons.append(maxEl);
    const manual=document.createElement('div');manual.style.display='flex';manual.style.margin='6px 0';manual.style.gap='5px';
    const linkInput=document.createElement('input');linkInput.style.minWidth='0';linkInput.placeholder='Paste direct video/share URL…';
    manual.append(linkInput,createButton('ADD',()=>{
      if (!isVideo(norm(linkInput.value))) {setStatus('Not a recognized video share link.');return;}
      add(linkInput.value,{title:null,source_text:'',message_href:'Manually supplied'},'manual_link');
      linkInput.value='';persist();render();setStatus('Link added.');
    }));
    toggleSelection=createButton('Select matches',()=>{
      const rows=matches(),value=!rows.every(c=>c.selected);
      rows.forEach(c=>c.selected=value);persist();render();
    });
    const exports=document.createElement('div');exports.className='ge-buttons';
    exports.append(createButton('EXPORT JSON',exportJson),createButton('CSV',saveCsv),
      createButton('EXPORT SELECTED SIDECARS',downloadSelected),createButton('VIDEO PROJECT',createProject));
    searchEl=document.createElement('input');searchEl.placeholder='Search words, speaker, tags, ID or filename…';
    searchEl.addEventListener('input',()=>{page=0;search=searchEl.value.toLowerCase();render();});
    const select=document.createElement('select');
    for(const name of ['All','Selected','Needs work','Prepared','Duplicates','Errors','External','Local','With MP3','Has transcript','Credit review','Missing preview','Repeated thumbnail','Suspect preview','Removed'])select.add(new Option(name,name));
    select.value=filter;select.onchange=()=>{similarFilter=null;filter=select.value;page=0;render()};
    const extra=document.createElement('details'),heading=document.createElement('summary');
    heading.textContent='Export';extra.append(heading);
    const tools=document.createElement('div');tools.className='ge-buttons';
    tools.append(createButton('AUDIT LOCAL',()=>transcribeSelected('audit')),createButton('Retry preparation',()=>transcribeSelected()),createButton('Rename saved files',async()=>{const rows=selectedMatches().filter(c=>finished(c)&&supported(c));if(!rows.length)return setStatus('Select downloaded clips in Finished first.');if(!confirm('Rename '+rows.length+' saved clip folders and media files using their current title and uploader? No download or conversion.'))return;await transcribeSelected('rename',null,rows);}));
    tools.append(createButton('MAKE RADIO LOOPS',()=>transcribeSelected('loops',null,selectedMatches().filter(finished))),createButton('LOOPS + GIF',()=>transcribeSelected('loops-gif',null,selectedMatches().filter(finished))));
    extra.append(exports);
    const dailyBar=document.createElement('div');dailyBar.className='ge-buttons';
    const studio=document.createElement('a');studio.href='https://grandelement.com/studio/#samples';studio.target='_blank';studio.rel='noopener noreferrer';studio.textContent='Open Studio';studio.style.color='#8bdfff';
    const scan=createButton('SCAN & SELECT ALL',scanAndSelect);scan.style.background='#006cb0';dailyBar.append(scan);dailyTools=dailyBar;
    const connect=createButton('CONNECT SERVICE',async()=>{let key=GM_getValue('ge_service_key','');if(!key){key=String(prompt('GE service key')||'').trim();if(!key)return;GM_setValue('ge_service_key',key);}connect.dataset.busy='yes';try{const health=await localRequest('GET','/health',null,key);const service=await localRequest('GET','/',null,key);connect.textContent='CONNECTED '+health.version;connect.style.background='#187a46';if(service.active||GM_getValue('ge_pending_job',''))await transcribeSelected('audit',null,[]);}catch(e){connect.textContent='RECONNECT';connect.style.background='#a32b36';throw e;}finally{delete connect.dataset.busy;}});dailyBar.append(connect);
    filterEl=select;
    const tabs=document.createElement('div');tabs.className='ge-buttons';
    viewButtons=['All','Current chat','Finished','In Studio'].map(name=>[name,createButton(name,()=>chooseView(name))]);
    for(const [,button] of viewButtons)tabs.append(button);
    const options=document.createElement('details'),caption=document.createElement('summary');
    caption.textContent='Advanced';options.append(caption,buttons,manual,tools,createButton('Refresh archive',readArchive),createButton('Service key',()=>{const key=String(prompt('Paste GE service key from C:\\yt-dip\\ge-service.key')||'').trim();if(key){GM_setValue('ge_service_key',key);return readArchive();}}),createButton('COPY DIAGNOSTICS',copyDiagnostics));
    const layout=document.createElement('select');layout.setAttribute('aria-label','View');for(const v of ['Grid','List'])layout.add(new Option(v,v));layout.value=displayMode;layout.onchange=()=>{displayMode=layout.value;colMenu.hidden=displayMode==='List';infoMenu.hidden=displayMode==='List';GM_setValue('ge_display_mode',displayMode);render();};
    const colMenu=document.createElement('select');for(const n of [8,9,10,11,12,13,14])colMenu.add(new Option(n+' columns',n));colMenu.value=columns;colMenu.hidden=displayMode==='List';colMenu.onchange=()=>{columns=Number(colMenu.value);GM_setValue('ge_columns',columns);render();};
    const pages=document.createElement('select');for(const n of [40,80,160,320])pages.add(new Option(n+' per page',n));pages.value=pageSize;pages.onchange=()=>{pageSize=Number(pages.value);GM_setValue('ge_page_size',pageSize);page=0;render();};
    const full=createButton('Full screen',()=>{const on=panel.classList.toggle('ge-full');full.textContent=on?'Exit full screen':'Full screen';});panel.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('ge-full'))full.click();});
    const infoMenu=document.createElement('select');infoMenu.setAttribute('aria-label','Grid information');for(const [v,label] of [['summary','Summary'],['author','Author'],['comment','My comments'],['none','None']])infoMenu.add(new Option(label,v));infoMenu.value=gridInfo;infoMenu.hidden=displayMode==='List';infoMenu.onchange=()=>{gridInfo=infoMenu.value;GM_setValue('ge_grid_info',gridInfo);render();};
    const resizeGrid=delta=>{columns=Math.max(8,Math.min(14,columns+delta));colMenu.value=columns;GM_setValue('ge_columns',columns);render();};
    const smaller=createButton('−',()=>resizeGrid(1)),larger=createButton('+',()=>resizeGrid(-1));
    smaller.title='Smaller previews';larger.title='Larger previews';
    smaller.setAttribute('aria-label',smaller.title);larger.setAttribute('aria-label',larger.title);
    const zoomControls=document.createElement('span');zoomControls.className='ge-buttons';smaller.title='Smaller previews';larger.title='Larger previews';zoomControls.append(smaller,larger);zoomControls.hidden=displayMode==='List';
    layout.addEventListener('change',()=>{zoomControls.hidden=displayMode==='List';});
    const del=createButton('DELETE SELECTED',()=>removeCollection(selectedMatches()));del.style.background='#8e2934';tabs.append(sizeMenu,studio,layout,colMenu,infoMenu,pages,full,createButton('Clear related',()=>{similarFilter=null;page=0;render();}));
    const sort=document.createElement('select');sort.setAttribute('aria-label','Sort videos');
    for(const name of ['Newest','Oldest','Title'])sort.add(new Option(name,name));
    sort.onchange=()=>{order=sort.value;page=0;render();};
    const filters=document.createElement('div');filters.className='ge-buttons';
    filters.append(select,sort,toggleSelection,createButton('Uncheck All',()=>{clips.forEach(c=>c.selected=false);selectionAnchor=null;persist();render();}));
    const start=createButton('START PROCESSING',startProcessing);start.style.background='#187a46';dailyBar.append(start);
    const edit=bulkEditor(),metadata=sharedEditor(),toolstrip=document.createElement('div'),toolbody=document.createElement('div');
    toolstrip.className='ge-buttons ge-toolstrip';toolbody.className='ge-toolbody';
    const sections=[[edit,'Edit'],[options,'Advanced'],[extra,'Export'],[metadata,'Metadata']];
    let activeSection=null;
    for(const [section,label] of sections){
      const summary=section.querySelector('summary');summary.hidden=true;
      const button=createButton(label,()=>{const was=section.open;for(const [other] of sections)other.open=false;section.open=!was;activeSection=section.open?section:null;});
      button.setAttribute('aria-expanded',String(section.open));
      section.addEventListener('toggle',()=>{if(section.open){for(const [other] of sections)if(other!==section)other.open=false;activeSection=section;}else if(activeSection===section)activeSection=null;button.setAttribute('aria-expanded',String(section.open));toolbody.hidden=!sections.some(([x])=>x.open&&!x.hidden);});
      toolstrip.append(button);toolbody.append(section);
    }
    toolstrip.append(metadata.geActions);const updateMetaActions=()=>{metadata.geActions.hidden=!metadata.open||metadata.hidden;};metadata.addEventListener('toggle',updateMetaActions);const refreshMetadata=sharedRefresh;sharedRefresh=()=>{refreshMetadata();updateMetaActions();};updateMetaActions();
    toolbody.hidden=!sections.some(([x])=>x.open&&!x.hidden);
    controls.append(tabs,searchEl,dailyBar,toolstrip,toolbody);
    const previewTools=document.createElement('div');previewTools.className='ge-preview-tools';pageNav=document.createElement('div');pageNav.className='ge-buttons ge-page-nav';filters.append(del);const previewRight=document.createElement('div');previewRight.className='ge-buttons ge-preview-right';previewRight.append(zoomControls,pageNav);previewTools.append(filters,previewRight);
    resultsEl=document.createElement('div');resultsEl.className='ge-results';
    statusEl=document.createElement('div');statusEl.className='ge-status';
    statusEl.textContent='Select videos to download. Send them from Finished.';
    panel.append(top,statusEl,controls,previewTools,resultsEl);document.body.appendChild(panel);
    render();
    window.addEventListener?.('focus',()=>{if(view==='In Studio')showInventory();});
    readArchive();
    loadVerified().catch(e=>setStatus('Source check · '+e.message));
  }
  function syncPanel(){if(!document.body)return;if(view==='In Studio'&&resultsEl?.isConnected&&GM_getValue(sampleKey,null)?.at!==inventory?.at)showInventory();if(inMessenger()){initUI();try{updateCurrent()}catch(e){setStatus(e.message)}}else{stopRequested=true;document.getElementById('ge-video-panel')?.remove();}}
  function studioFile(row){
    return new Promise((resolve,reject)=>{
      const key=GM_getValue('ge_service_key','');
      if(!key)return reject(Error('Connect the collector to the local service first.'));
      GM_xmlhttpRequest({url:'http://127.0.0.1:8765/media/'+row.sha256,method:'GET',responseType:'arraybuffer',
        headers:{Authorization:'Bearer '+key},timeout:180000,
        onerror:()=>reject(Error('Start GE on this computer.')),ontimeout:()=>reject(Error('Media transfer timed out.')),
        onload:r=>{
          if(r.status!==200)return reject(Error('Local file missing or changed. Run Audit Local.'));
          const name=row.local_media_filename.split('/').pop();
          const type={mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',mkv:'video/x-matroska',webm:'video/webm',mp3:'audio/mpeg'}[name.split('.').pop().toLowerCase()];
          if(!type||!r.response?.byteLength)return reject(Error('Empty or unsupported media.'));
          resolve(new File([r.response],name,{type}));
        }});
    });
  }
  function supply(input,files){
    const transfer=new DataTransfer();
    for(const file of files)transfer.items.add(file);
    input.files=transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  async function routeClip(row,file){
    const folder=document.getElementById('sampleFolder');
    if(!folder||!document.querySelector('#view-samples.on'))throw Error('Return to Samples and retry.');
    if(row.kind==='audio'){
      if(document.getElementById('sampleAddURL')?.disabled)throw Error('Wait for the current import.');
      const manifest=new File([JSON.stringify({clips:[row]})],'GE-prepared-samples.json',{type:'application/json'});
      supply(folder,[manifest,file]);
      setStatus('Loading overdub in Samples. Check the sample name before pressing Play.');
    }else{
      document.querySelector('[data-view="video"]').click();
      for(let i=0;i<150;i++){
        const input=document.getElementById('brVideoBackgroundFile');
        if(input&&(typeof input.onchange==='function'||i>=35)){
          supply(input,[file]);
          document.getElementById('brVideoTabArtwork')?.click();
          setStatus('Video sent to Artwork.');
          return;
        }
        await new Promise(r=>setTimeout(r,100));
      }
      throw Error('Video Creator did not open. Return to Samples.');
    }
  }
  async function importTicket(key,job){
    const folder=document.getElementById('sampleFolder');
    const pause=()=>new Promise(resolve=>setTimeout(resolve,500));
    function report(message,done=false){
      setStatus(message);GM_setValue(key,{...job,message,done});
    }
    let count=0;
    try{
      report('Importing in Studio…');
      syncSavedCatalog();indexCatalog();
      const rows=studioRecords(job.queue.map(q=>{
        const c=clips.find(x=>x.id===q.id);
        if(!c||q.hash!==c.media_sha256||(q.target!=='video'&&q.audio!==c.radio_sha256))throw Error('Clip changed. Send again.');
        const item={...c,studio_destination:q.target};
        if(studioRecords([item]).length!==(q.target==='both'?2:1))throw Error('Missing media. Run Audit Local.');
        return item;
      }));
      const db=await new Promise((resolve,reject)=>{
        const r=indexedDB.open('GEStudioSamplesV1');
        r.onupgradeneeded=()=>r.transaction.abort();
        r.onerror=()=>reject(Error('Open Samples first and resend.'));
        r.onsuccess=()=>resolve(r.result);
      });
      try{
        for(const row of rows){
          const exists=()=>new Promise((resolve,reject)=>{
            const r=db.transaction('samples').objectStore('samples').openCursor();
            r.onerror=()=>reject(r.error);
            r.onsuccess=()=>{
              const cursor=r.result;
              if(!cursor)return resolve(false);
              if(cursor.value.hash===row.sha256&&cursor.value.blob?.size)return resolve(true);
              cursor.continue();
            };
          });
          report('Samples · checking file '+(count+1)+' of '+rows.length);
          if(!await exists()){
            const file=await studioFile(row);
            if(file.size>128*1024*1024)throw Error('Studio cannot verify files over 128 MB. Use Import media.');
            const manifest=new File([JSON.stringify({clips:[row]})],'GE-prepared-samples.json',{type:'application/json'});
            if(document.getElementById('sampleAddURL')?.disabled)throw Error('Samples is busy. Retry when ready.');
            supply(folder,[manifest,file]);
            // A hidden Studio tab can throttle requestAnimationFrame, so button
            // state is not a reliable signal of import completion. Read actual
            // stored media by hash until the original import pipeline finishes.
            const deadline=Date.now()+300000;
            let stored=false;
            do{await pause();stored=await exists();}while(!stored&&Date.now()<deadline);
            if(!stored)throw Error('File not verified. Check the Samples queue and retry.');
          }
          const saved=receipts();saved[row.sha256]=Date.now();GM_setValue('ge_verified_samples_v1',saved);verified=saved;
          count++;
        }
      }finally{db.close();}
      report('COMPLETE · '+count+' files verified in Studio Samples on this computer',true);
    }catch(e){
      if(/Start GE|timed out|Samples is busy|Open Samples first|Return to Samples|Connect the collector|local service/i.test(e.message)){
        const message=count+' verified · waiting for local service or Samples · '+e.message;
        setStatus(message);GM_setValue(key,{...job,message,done:false,retryAt:Date.now()+30000});
      }else report(count+' verified · '+e.message,true);
    }
  }
  async function snapshotSamples(){
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open('GEStudioSamplesV1');
      r.onupgradeneeded=()=>r.transaction.abort();
      r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
    });
    try{
      const rows=[],hashes={},at=Date.now();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('samples','readonly');
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        const request=tx.objectStore('samples').openCursor();
        request.onsuccess=()=>{
          const cursor=request.result;if(!cursor)return;
          const x=cursor.value;
          const file=x.sourceFile||'',hasFile=!!x.blob?.size;
          const format=!hasFile?'Reference':x.kind==='video'||x.width||/\.(mp4|webm|mov|mkv|m4v)$/i.test(file)?'Video':/\.mp3$/i.test(file)?'MP3':'Audio';
          if(hasFile&&x.hash)hashes[x.hash]=at;
          rows.push({id:x.id,number:x.sampleNumber,format,display_title:x.title||file||'Sample',tags:x.tags,
            creator_display_name:x.creator,archived_at:x.importedAt,local_media_filename:file,
            duration:x.duration>0?Math.round(x.duration)+' s':''});
          cursor.continue();
        };
      });
      GM_setValue(sampleKey,{at,rows});GM_setValue('ge_verified_samples_v1',hashes);verified=hashes;
      return rows.length;
    }finally{db.close();}
  }
  function attachStudio(){
    const host=document.getElementById('studioSamplesHost');
    if(!host||!document.getElementById('sampleFolder')||document.getElementById('gePicker'))return;
    const bar=document.createElement('div');bar.className='sampleToolbar';bar.id='gePicker';
    const route=document.createElement('select');
    for(const [value,label] of [['sent','Sent to Studio'],['all','Available clips'],['video','Video backgrounds'],['audio','Radio overdubs']])route.add(new Option(label,value));
    route.value='sent';route.onchange=()=>populate();
    const query=document.createElement('input'),list=document.createElement('select');
    query.type='search';query.placeholder='Find collected clips or words';list.setAttribute('aria-label','Collected clips');
    list.style.maxWidth='100%';list.style.minWidth='0';list.style.flex='1 1 200px';
    statusEl=document.createElement('small');statusEl.setAttribute('role','status');
    let busy=false;
    function populate(){
      const last=list.value;
      search=query.value.trim().toLowerCase();
      const found=matches().filter(c=>supported(c)&&c.studio_destination!=='hold'&&
        (route.value==='all'||(imported(c)&&(route.value==='sent'||destinations(c,route.value))))).reverse().sort((a,b)=>Number(!!b.studio_destination)-Number(!!a.studio_destination));
      list.replaceChildren();
      for(const c of found)list.add(new Option((c.media_sha256?'✓ ':'')+[c.post_date||c.source_date,c.display_title,c.creator_display_name||c.creator_handle||c.source_creator,c.comment,c.id].filter(Boolean).join(' · '),c.id));
      if(found.some(c=>c.id===last))list.value=last;
      if(!busy)setStatus(found.length?found.length+' clips · choose one':'Choose Available clips or send from Finished.');
    }
    function refresh(){
      if(busy)return;
      syncSavedCatalog();
      populate();
    }
    async function use(kind,event){
      if(!event.isTrusted||busy)return;
      const c=clips.find(x=>x.id===list.value);
      if(!c) return setStatus('Choose a collected clip.');
      if(!destinations(c,kind))return setStatus('Change the destination in Collector → Finished first.');
      if(!GM_getValue('ge_service_key','')){
        const key=String(prompt('GE key from C:\\yt-dip\\ge-service.key')||'').trim();
        if(!key)return;
        GM_setValue('ge_service_key',key);
      }
      busy=true;query.disabled=list.disabled=true;
      try{
        await localRequest('POST','/studio-ready',{},GM_getValue('ge_service_key',''));
        let row=studioRecords([c]).find(x=>x.kind===kind);
        if(!row){
          if(!confirm('Do you have permission to prepare this clip for Studio? '+c.display_title))return;
          await transcribeSelected('prepare',c);
          row=studioRecords([c]).find(x=>x.kind===kind);
          if(!row)throw Error(c.job_error||c.radio_error||'Clip unavailable. '+statusEl.textContent);
        }
        setStatus('Loading '+row.original_title);
        await routeClip(row,await studioFile(row));
      }catch(e){setStatus(e.message);}
      finally{busy=false;query.disabled=list.disabled=false;}
    }
    for(const [text,kind] of [['USE VIDEO','video'],['LOAD OVERDUB','audio']]){
      const button=document.createElement('button');button.type='button';button.textContent=text;
      button.onclick=e=>use(kind,e);bar.append(button);
    }
    bar.prepend(route,query,list);bar.append(statusEl);host.prepend(bar);
    let timer;
    function schedule(){
      clearTimeout(timer);
      timer=setTimeout(async () => {
        if(busy){schedule();return;}
        try{
          const n=await snapshotSamples();
          if(!busy){refresh();setStatus(n+' Studio samples synced to Collector');}
        }catch(e){setStatus('Studio sync failed · '+e.message);}
      },600);
    }
    const samples=document.getElementById('samplesList');
    if(samples)new MutationObserver(schedule).observe(samples,{childList:true});
    schedule();
    query.oninput=populate;window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
    document.querySelector('[data-view="samples"]')?.addEventListener('click',refresh);
    refresh();
    const token=GM_getValue('ge_service_key','');
    // Legacy links may still be open. Consume them through the same queue.
    const key=new URL(location.href).searchParams.get('geImport');
    if(/^geImport_[a-f0-9-]{36}$/.test(key)){
      const job=GM_getValue(key,null);
      if(job?.queue&&!job.done)enqueueStudio(key,job);
    }
    async function drainStudio(){
      if(busy||document.getElementById('sampleAddURL')?.disabled||!studioQueue().length)return;
      const drain=async lock=>{
        if(!lock||busy||document.getElementById('sampleAddURL')?.disabled)return;
        const key=studioQueue()[0];if(!key)return;
        const job=GM_getValue(key,null);
        if(!job?.queue||job.done){dequeueStudio(key);return}
        if(job.retryAt>Date.now())return;
        busy=true;query.disabled=list.disabled=true;
        try{await importTicket(key,job);if(GM_getValue(key,null)?.done)dequeueStudio(key)}
        finally{busy=false;query.disabled=list.disabled=false;schedule()}
      };
      // Only one authenticated Studio tab may import at a time.
      if(navigator.locks?.request)await navigator.locks.request('ge-studio-collector-import',{ifAvailable:true},drain);
      else await drain(true);
    }
    setInterval(()=>drainStudio().catch(e=>setStatus('Studio queue · '+e.message)),1500);
    drainStudio().catch(e=>setStatus('Studio queue · '+e.message));
    if(token)localRequest('POST','/studio-ready',{},token).catch(()=>{});
  }

  if(/^(www\.)?grandelement\.com$/.test(location.hostname)&&/^\/studio(?:\/|$)/.test(location.pathname)){
    attachStudio();setInterval(attachStudio,1500);
  }else{syncPanel();setInterval(syncPanel,1500);}
})();



