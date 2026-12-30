/* Shared opening controls. The published site welcome object is the single
 * authority; welcome.radio holds Radio-specific choices. No separate storage
 * database or playback engine. */
(()=>{
'use strict';
const KEY='GE_RADIO_ENTRY_MODE_V1', SEEN='GE_OPENING_SEEN_V1:';
const script=document.currentScript;
const page=script?.dataset.page||'website';
const base=new URL('../',script.src);
const read=(key,session=false)=>{try{return (session?sessionStorage:localStorage).getItem(key)}catch(_){return null}};
const write=(key,value,session=false)=>{try{(session?sessionStorage:localStorage).setItem(key,value)}catch(_){}};
const clamp=(n,min,max,fallback)=>n!==null&&n!==''&&Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
const pick=(v,values,fallback)=>values.includes(v)?v:fallback;
const defaults={enabled:false,header:true,message:true,contact:false,choice:false,language:false,data:false,install:false,help:false,comment:false,remember:true,box:true,delay:0,frequency:'session',font:'system-ui',titleSize:28,bodySize:16,align:'center',mobile:'lite',tablet:'full',desktop:'full'};
function normalize(raw={}){
 const c={...defaults,...raw};
 c.font=pick(c.font,['system-ui','Arial','Georgia','Garamond','Verdana','monospace'],'system-ui');
 c.titleSize=clamp(c.titleSize,14,72,28);c.bodySize=clamp(c.bodySize,11,40,16);
 c.delay=clamp(c.delay,0,60,0);c.align=pick(c.align,['left','center','right'],'center');
 c.frequency=pick(c.frequency,['every','session','once'],'session');
 for(const key of ['mobile','tablet','desktop'])c[key]=pick(c[key],['full','lite'],defaults[key]);
 for(const key of ['title','body','contactText','contactEmail'])c[key]=String(c[key]??'');
 return c;
}
function configuration(){
 if(window.GE_SITE_CONFIG)return window.GE_SITE_CONFIG;
 if(window.__GE_VIDEO_RENDER_SANDBOX__||navigator.onLine===false||document.documentElement.dataset.geOfflineStarting==='1'||document.documentElement.dataset.geForcedOffline==='1'||window.GERadioData?.blocked?.())return {};
 try{
  const xhr=new XMLHttpRequest();
  xhr.open('GET',new URL('config/site-live.json?gecfg=1',base),false);
  xhr.send(null);
  if(xhr.status>=200&&xhr.status<300)return JSON.parse(xhr.responseText)||{};
 }catch(_){}
 return {};
}
const config=configuration(),welcome=config.welcome||{};
const radioConfig=normalize(welcome.radio||{});
const homeConfig=normalize({...welcome,...welcome.opening,enabled:welcome.enabled===true,contact:welcome.opening?.contact??true,delay:welcome.opening?.delay??5});
const settings=page==='website'?homeConfig:radioConfig;
const seenScope=page==='website'?'website':'radio';
const params=new URLSearchParams(location.search);
function special(){
 return window.parent!==window||window.__GE_VIDEO_RENDER_SANDBOX__||navigator.onLine===false||document.documentElement.dataset.geOfflineStarting==='1'||document.documentElement.dataset.geForcedOffline==='1'||window.GERadioData?.blocked?.()||[...params.keys()].some(k=>k!=='ge_player'&&!k.startsWith('utm_'));
}
function device(){
 const n=navigator,ua=String(n.userAgent||''),short=Math.min(screen.width||9999,screen.height||9999);
 if(n.connection?.saveData||Number(n.deviceMemory)>0&&Number(n.deviceMemory)<=2)return 'mobile';
 if(/iPad|Tablet/i.test(ua)||(/Macintosh/i.test(ua)&&n.maxTouchPoints>0&&short>600)||/Android/i.test(ua)&&!/Mobile/i.test(ua))return 'tablet';
 return document.documentElement.dataset.geDeviceLayout==='mobile'||/iPhone|iPod|Android|Mobile/i.test(ua)?'mobile':'desktop';
}
function mode(){
 const requested=params.get('ge_player');
 if(requested==='full'||requested==='lite')return requested;
 const saved=read(KEY);if(saved==='full'||saved==='lite')return saved;
 return radioConfig[device()];
}
function radioURL(next){
 const url=new URL(next==='lite'?'radio/offline-lite.html':'radio/',base);
 if(next==='full')url.searchParams.set('ge_player','full');
 return url;
}
function select(next){
 write(KEY,next);location.assign(radioURL(next).href);
}
const explicit=params.get('ge_player');
if(!special()&&(explicit==='full'||explicit==='lite'))write(KEY,explicit);
if(page==='radio'&&welcome.radio&&!special()&&mode()==='lite'&&!(radioConfig.enabled&&radioConfig.choice&&!read(KEY))){
 location.replace(radioURL('lite').href);
}
window.GEOpening={normalize,mode,settings,radioConfig,radioURL,select};
let overlay,card,focus,hideTimer,opened=false;
const $=id=>document.getElementById(id);
function make(tag,text,attrs={}){
 const el=document.createElement(tag);if(text!==undefined)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;
}
function mount(){
 overlay=$('geWelcome');
 if(!overlay){
  overlay=make('div',undefined,{id:'geWelcome',role:'dialog','aria-modal':'true','aria-label':'Opening message','aria-hidden':'true'});
  card=make('div',undefined,{id:'geWelcomeCard'});
  card.append(make('button','×',{id:'geWelcomeClose',type:'button','aria-label':'Close opening message'}),make('h2','',{id:'geWelcomeTitle'}),make('p',''),make('a','',{class:'welcomeContact'}));
  const remember=make('label',undefined,{id:'geWelcomeRemember'});remember.append(make('input',undefined,{id:'geWelcomeDontShow',type:'checkbox'}),document.createTextNode(' Don’t show this again'));card.append(remember);overlay.append(card);document.body.append(overlay);
 }else card=$('geWelcomeCard');
 const title=$('geWelcomeTitle'),body=card.querySelector('p'),contact=card.querySelector('.welcomeContact');
 if(page!=='website'||!welcome.titleHtml)title.textContent=settings.title;
 if(page!=='website'||!welcome.bodyHtml)body.textContent=settings.body;
 if(page!=='website'||!welcome.contactHtml)contact.textContent=settings.contactText;
 const email=settings.contactEmail;
 if(email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))contact.href='mailto:'+email;
 else contact.removeAttribute('href');
 title.hidden=!settings.header||!title.textContent.trim();body.hidden=!settings.message||!body.textContent.trim();contact.hidden=!settings.contact||!contact.textContent.trim()||!contact.hasAttribute('href');
 card.classList.toggle('ge-opening-text-only',!settings.box);
 if(!settings.box){card.style.height='auto';card.style.minHeight='0'}
 card.style.fontFamily=settings.font;
 // Explicit editor typography replaces old scaling only when configured.
 if(page!=='website'||welcome.opening){title.style.fontSize='min('+settings.titleSize+'px, 10vw)';body.style.fontSize=settings.bodySize+'px';card.style.textAlign=settings.align;}
 const extra=make('div',undefined,{class:'ge-opening-extras'});
 const button=(label,fn)=>{const b=make('button',label,{type:'button'});b.addEventListener('click',fn);return b};
 if(settings.choice){
  const row=make('div',undefined,{class:'ge-player-choice-actions'});
  row.append(button('FULL',()=>{if(page==='radio'){write(KEY,'full');close()}else select('full')}),button('LITE',()=>{if(page==='lite'){write(KEY,'lite');close()}else select('lite')}));extra.append(row);
 }
 if(settings.language){
  const row=make('label','Language '),select=make('select',undefined,{'aria-label':'Language'});
  for(const [id,name] of Object.entries({en:'English',es:'Español',fr:'Français',de:'Deutsch',nl:'Nederlands',pt:'Português'}))select.append(make('option',name,{value:id}));
  select.value=window.GE_LANGUAGE?.get?.()||read('GE_LANGUAGE_V1')||'en';
  select.addEventListener('change',()=>{if(window.GE_LANGUAGE)window.GE_LANGUAGE.set(select.value);else write('GE_LANGUAGE_V1',select.value);});
  row.append(select);extra.append(row);
 }
 if(settings.data)extra.append(make('p','Streaming uses internet data. Use saved music to listen offline. On some devices, including iPhone Safari, cellular and Wi-Fi cannot be reliably distinguished.'));
 if(settings.install)extra.append(make('p','To add Grand Element to your Home Screen, use your browser’s Add to Home Screen or Install command. On iPhone, Safari and Home Screen downloads are separate. Open the installed app before downloading.'));
 if(settings.help)extra.append(make('p','RADIO listens to the station. MUSIC browses songs and playlists. OFFLINE or SAVED plays downloaded music. FULL includes the visual experience; LITE uses less data.'));
 if(settings.comment){
  const input=make('textarea',undefined,{'aria-label':'Your comment',placeholder:'Write a comment…',rows:'3'});
  const address=make('input',undefined,{type:'email','aria-label':'Your email',placeholder:'Your email address',hidden:''});
  const copy=make('input',undefined,{type:'checkbox'}),response=make('input',undefined,{type:'checkbox'});
  const copyLabel=make('label','Send me a return copy'),responseLabel=make('label','I would like a response');
  copyLabel.prepend(copy);responseLabel.prepend(response);
  const toggle=()=>{address.hidden=!copy.checked&&!response.checked;address.required=!address.hidden};
  copy.addEventListener('change',toggle);response.addEventListener('change',toggle);
  const send=button('OPEN EMAIL TO SEND',()=>{const message=input.value.trim();if(!message){input.focus();return}if(!address.hidden&&(!address.value.trim()||!address.reportValidity())){address.focus();return}const to=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:'info@grandelement.com';const body=message+(response.checked?'\n\nI would like a response at '+address.value.trim():'');location.href='mailto:'+to+'?subject='+encodeURIComponent('Grand Element opening message')+'&body='+encodeURIComponent(body)+(copy.checked?'&cc='+encodeURIComponent(address.value.trim()):'')});
  extra.append(input,copyLabel,responseLabel,address,send);
 }
 const remember=$('geWelcomeRemember');remember.hidden=!settings.remember;card.insertBefore(extra,remember);
 if(!contact.hidden)contact.setAttribute('aria-label',contact.textContent);
 $('geWelcomeClose').addEventListener('click',close);
 overlay.addEventListener('pointerdown',e=>{if(e.target===overlay)close()});
 overlay.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();close();return}
  if(e.key!=='Tab')return;
  const nodes=[...card.querySelectorAll('button,a[href],input,select,textarea')].filter(n=>!n.closest('[hidden]'));
  if(e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1)?.focus()}
  else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0]?.focus()}
 });
}
function close(){
 if(!overlay)return;
 if($('geWelcomeDontShow').checked)write(SEEN+seenScope+':hide','1');
 overlay.classList.remove('show');overlay.setAttribute('aria-hidden','true');overlay.inert=true;opened=false;
 clearTimeout(hideTimer);hideTimer=setTimeout(()=>{if(!opened)overlay.style.display='none'},350);
 focus?.focus?.({preventScroll:true});
}
function open(force=false){
 if(!force&&(!settings.enabled||special()||(read(SEEN+seenScope+':hide')==='1'||page==='website'&&read('GE_WELCOME_HIDE_V10_14')==='1')||settings.frequency==='once'&&read(SEEN+seenScope)||settings.frequency==='session'&&read(SEEN+seenScope,true)||document.body.classList.contains('game-mode-active')||document.querySelector('dialog[open]')))return;
 if(!overlay)mount();
 if(!force&&![settings.header&&settings.title,settings.message&&settings.body,settings.contact&&settings.contactText,settings.choice,settings.language,settings.data,settings.install,settings.help,settings.comment].some(Boolean))return;
 clearTimeout(hideTimer);focus=document.activeElement;opened=true;overlay.inert=false;overlay.style.display='flex';overlay.setAttribute('aria-hidden','false');
 requestAnimationFrame(()=>requestAnimationFrame(()=>overlay.classList.add('show')));
 write(SEEN+seenScope,'1');write(SEEN+seenScope,'1',true);$('geWelcomeClose').focus({preventScroll:true});
}
window.GE_SHOW_WELCOME=()=>open(true);
function init(){if(!special()&&settings.enabled)setTimeout(()=>open(),settings.delay*1000)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();