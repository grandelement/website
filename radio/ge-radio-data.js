/* One connection decision and observed transfer meter for Radio and MUSIC.
 * effectiveType/downlink describe speed, NOT Wi-Fi vs cellular. Unknown
 * online connections are permitted by default; only confirmed cellular needs
 * consent. Safari cannot detect silent Wi-Fi/cellular handoffs.
 * Native streaming and cross-origin requests can hide bytes from Resource Timing.
 */
(()=>{
'use strict';
if(window.__GE_VIDEO_RENDER_SANDBOX__===true)return; // Private render frame has no listener services.
const consentKey='GE_RADIO_DATA_CONSENT_V1',totalKey='GE_RADIO_SESSION_RX_V1';
const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
const $=id=>document.getElementById(id);
const read=key=>{try{return sessionStorage.getItem(key)}catch(_){return null}};
const write=(key,value)=>{try{sessionStorage.setItem(key,value)}catch(_){}};
const detect=()=>{
 if(navigator.onLine===false)return 'disconnected';
 const type=String(connection?.type||'').toLowerCase();
 return ['wifi','ethernet','cellular'].includes(type)?type:'unknown';
};
let kind=detect(),decision=read(consentKey+':'+kind)||'',networkBytes=0,totalBytes=Math.max(0,Number(read(totalKey))||0);
let previous=totalBytes,previousTime=performance.now(),rate=null,observed=false,mounted=false,ready=false,radioRequested=false;
const manual=()=>window.GEForcedOffline?.()===true;
// Safari exposes no reliable connection type. Absence of a type is not
// evidence of cellular data; respect explicit saved/manual choices instead.
const allowed=()=>kind!=='disconnected'&&decision!=='saved'&&(kind!=='cellular'||decision==='allow');
const blocked=()=>manual()||!allowed();
const needsCellularConsent=()=>!manual()&&kind==='cellular'&&decision!=='saved'&&!allowed();
const format=n=>n>=1e9?(n/1e9).toFixed(1)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1000?Math.round(n/1000)+' KB':Math.round(n)+' B';
const measure=n=>{
 n=Number(n);if(!Number.isFinite(n)||n<=0)return;
 observed=true;networkBytes+=n;totalBytes+=n;
};
const collect=entries=>{for(const entry of entries){
 // Download reader events count explicit recording transfers once, progressively.
 if(String(entry.name).includes('ge_recording_update='))continue;
 measure(entry.transferSize);
}};
try{
 const observer=new PerformanceObserver(list=>collect(list.getEntries()));
 observer.observe({type:'resource',buffered:true});
 const nav=performance.getEntriesByType('navigation');collect(nav);
}catch(_){}
window.addEventListener('ge-offline-download-bytes',event=>measure(event.detail?.bytes));
function snapshot(){
 // This is a sampled transfer rate, not advertised connection speed or the
 // encoded bitrate. Never present unobservable native-stream traffic as zero.
 const native=$('player'),unmeasured=!!native&&!native.paused&&!blocked();
 return {kind,blocked:blocked(),manual:manual(),rate:unmeasured&&!(rate>0)?null:rate,
  networkBytes:observed?networkBytes:null,totalBytes:observed||totalBytes>0?totalBytes:null,format};
}
function syncWorker(){
 if(!ready)return;
 // The current controlling Radio worker enforces a temporary per-document
 // cache-only preference separately from the durable manual OFFLINE switch.
 try{navigator.serviceWorker?.controller?.postMessage({type:'GE_RADIO_DATA_POLICY',blocked:blocked()});}catch(_){}
}
const names={wifi:'Wi-Fi',ethernet:'Wired',cellular:'Cell',unknown:'Online',disconnected:'No signal'};
function compactPair(first,total){
 if(first===null||total===null)return (first===null?'—':format(first))+' / '+(total===null?'—':format(total));
 const [div,unit]=total>=1e9?[1e9,'GB']:total>=1e6?[1e6,'MB']:total>=1000?[1000,'KB']:[1,'B'];
 const compact=n=>String(Number((n/div).toFixed(n&&n/div<.1?2:1)));
 return compact(first)+' / '+compact(total)+' '+unit;
}
function render(){
 if(!mounted)return;
 const data=snapshot(),bar=$('geRadioDataBar'),left=$('geRadioNetworkBtn'),right=$('geRadioDataTotal');
 if(!bar||!left||!right)return;
 const saved=data.manual||decision==='saved'&&data.kind!=='disconnected';
 bar.dataset.network=saved?'saved':data.kind;
 const label=saved?'Saved':names[data.kind];
 const rateText=data.rate===null?'— kbps':data.rate>=1000?(data.rate/1000).toFixed(1)+' Mbps':Math.round(data.rate)+' kbps';
 left.textContent=label+' · '+rateText;
 right.textContent=compactPair(data.networkBytes,data.totalBytes);
 const caveat='Estimated received bytes since connection changed / this tab session. Native Radio streams, uploads and some browser requests cannot be measured.';
 right.title=caveat;right.setAttribute('aria-label',caveat+' '+right.textContent);
 const typeNote=data.kind==='unknown'?' · Wi-Fi or cellular not identifiable by browser':'';
 left.title=label+' · '+(data.blocked?'Data paused':'Online allowed')+typeNote+' · observed transfer rate; tap for data options';
 left.setAttribute('aria-label',left.title);
}
function message(userGesture=false,requested=false){
 syncWorker();render();
 window.dispatchEvent(new CustomEvent('ge-radio-data-policy',{detail:{kind,blocked:blocked(),manual:manual(),userGesture,radioRequested:requested}}));
}
function close(){const dialog=$('geRadioNetworkDialog');if(dialog?.open){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');}}
function open(options={}){
 if(!mounted||manual())return;
 radioRequested=radioRequested||options.radio===true;
 const dialog=$('geRadioNetworkDialog'),description=$('geRadioNetworkMessage'),allow=$('geRadioNetworkAllow');
 if(!dialog||dialog.open)return;
 const hasSaved=window.GEOffline?.isActive?.()===true;
 description.textContent=kind==='disconnected'?'There is no internet connection. Choose saved music.'
  :kind==='cellular'?(hasSaved?'Cellular data detected. Saved music is preferred.':'Cellular data detected. Streaming and downloads use your mobile data.')
  :kind==='unknown'?'Your browser cannot tell Wi-Fi from cellular. Online listening may use your mobile data. Choose saved music to avoid streaming.'
  :'Wi-Fi or wired network detected. Use online Radio or choose saved music.';
 allow.hidden=kind==='disconnected';
 allow.textContent=kind==='cellular'?'ALLOW DATA':'CONTINUE ONLINE';
 if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
}
function choose(next){
 if(next==='allow'&&kind==='disconnected')return;
 const requested=radioRequested&&next==='allow';radioRequested=false;decision=next;write(consentKey+':'+kind,next);close();message(true,requested);
 if(next==='saved')window.GEMusicV5?.openOffline?.();
}
function changed(){
 const next=detect();if(next===kind){render();return;}
 // Never reuse cellular permission following a reported Wi-Fi handoff.
 write(consentKey+':'+kind,'');write(consentKey+':'+next,'');
 kind=next;decision='';radioRequested=false;networkBytes=0;rate=null;previous=totalBytes;previousTime=performance.now();
 close();message();
 // Disconnection already switches playback to saved music through message().
 // Only a positively reported cellular connection opens an automatic warning.
 if(needsCellularConsent())open();
}
connection?.addEventListener?.('change',changed);
window.addEventListener('online',changed);window.addEventListener('offline',changed);
window.addEventListener('pageshow',()=>{changed();syncWorker();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){changed();syncWorker();}});
navigator.serviceWorker?.addEventListener?.('controllerchange',syncWorker);
function mount(){
 if(mounted)return;mounted=true;ready=true;
 $('geRadioNetworkBtn')?.addEventListener('click',()=>manual()?window.GEMusicV5?.openOffline?.():open());
 $('geRadioNetworkAllow')?.addEventListener('click',()=>choose('allow'));
 $('geRadioNetworkSaved')?.addEventListener('click',()=>choose('saved'));
 $('geRadioNetworkDialog')?.addEventListener('cancel',e=>{e.preventDefault();radioRequested=false;close();});
 syncWorker();render();
 if(needsCellularConsent())open();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
setInterval(()=>{
 const now=performance.now(),elapsed=Math.max(1,now-previousTime);
 rate=observed?Math.max(0,(totalBytes-previous)*8/elapsed):null;
 previous=totalBytes;previousTime=now;write(totalKey,String(totalBytes));render();
},1000);
window.addEventListener('pagehide',()=>write(totalKey,String(totalBytes)));
window.GERadioData={blocked,open,snapshot,format,clearChoice:()=>{decision='';write(consentKey+':'+kind,'');}};
})();
