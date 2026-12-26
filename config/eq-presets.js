/* Shared GE EQ preset schema; owner device drafts and deliberately published looks. */
(function(g){
 'use strict';
 const KEY='GE_VIDEO_EQ_PRESETS_V1',MODES=['rainbow','spectrum','aurora'],EFFECTS=[...MODES,'rainbow-aurora'];
 const RAINBOW=Object.freeze({effectTransparency:2,position:0,spectrumSpeed:8,spectrumGain:78,compression:0,rainbowLowThreshold:33,rainbowRedThreshold:58,thickness:33,gap:0,bass:65,mid:75,treble:545});
 const builtIn=()=>({effect:'rainbow',reach:100,blend:'radio',overrides:{rainbow:{...RAINBOW}}});
 const clone=x=>JSON.parse(JSON.stringify(x));
 const validKey=k=>/^[a-z][A-Za-z0-9]{0,50}$/.test(k)&&!['constructor','prototype'].includes(k);
 function clean(value){
   if(!value||!EFFECTS.includes(value.effect)||!Number.isFinite(value.reach)||value.reach<1||value.reach>100||!['radio','normal'].includes(value.blend))throw Error('Invalid EQ preset.');
   const overrides={};
   for(const mode of MODES){
     const fields=value.overrides?.[mode];if(!fields||typeof fields!=='object'||Array.isArray(fields))continue;
     overrides[mode]={};
     for(const [key,n] of Object.entries(fields).slice(0,64))if(validKey(key)&&typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=100000)overrides[mode][key]=n;
   }
   return {effect:value.effect,reach:value.reach,blend:value.blend,overrides};
 }
 function cleanStore(raw){
   if(raw?.version!==1||!Array.isArray(raw.presets)||raw.presets.length>100)throw Error('Invalid EQ preset file (maximum 100 presets).');
   const presets=[],names=new Set();
   for(const item of raw.presets.slice(0,100)){
     const name=String(item?.name||'').trim();if(!name||name.length>80||names.has(name))continue;
     presets.push({name,snapshot:clean(item.snapshot),public:item.public===true});names.add(name);
   }
   const studio={};
   for(const [k,v] of Object.entries(raw.studio||{}).slice(0,64))if(/^[A-Z][A-Za-z0-9]{0,50}$/.test(k)&&(typeof v==='boolean'||typeof v==='string'&&v.length<=512))studio[k]=v;
   if(studio.IconScaleBasis!=='200'&&typeof studio.IconSize==='string'&&Number.isFinite(Number(studio.IconSize))&&Number(studio.IconSize)>=25&&Number(studio.IconSize)<=300)studio.IconSize=String(Number(studio.IconSize)/2);
   studio.IconScaleBasis='200';
   return {version:1,presets,defaultSnapshot:raw.defaultSnapshot?clean(raw.defaultSnapshot):null,studio,publicBase:Array.isArray(raw.publicBase)?cleanPublic(raw.publicBase):null};
 }
 function cleanPublic(raw){
   if(!Array.isArray(raw)||raw.length>100)throw Error('Invalid public EQ presets.');
   const seen=new Set();
   return raw.map(item=>{
     const name=String(item?.name||'').trim();
     if(!name||name.length>80||seen.has(name))throw Error('Invalid or duplicate public EQ preset name.');
     seen.add(name);
     const snapshot=clean(item.snapshot);
     if(snapshot.blend!=='radio')throw Error('Public EQ requires Radio original blend.');
     return {name,snapshot};
   });
 }
 function cleanPublished(value){try{return cleanPublic(value??[]);}catch(_){return [];}}
 function read(){const raw=localStorage.getItem(KEY);return raw?cleanStore(JSON.parse(raw)):cleanStore({version:1,presets:[],defaultSnapshot:null});}
 function write(state){const valid=cleanStore(state);localStorage.setItem(KEY,JSON.stringify(valid));if(localStorage.getItem(KEY)!==JSON.stringify(valid))throw Error("Browser storage did not retain settings.");return valid;}
 function interpolate(start,target,progress,schema){
   const p=Math.max(0,Math.min(1,progress)),t=p*p*(3-2*p),overrides={};
   for(const mode of MODES){
     overrides[mode]={};
     for(const field of schema?.[mode]||[]){
       const a=start.overrides?.[mode]?.[field.key]??field.base,b=target.overrides?.[mode]?.[field.key]??field.base;
       if(!Number.isFinite(a)||!Number.isFinite(b))continue;
       const x=Math.max(field.min,Math.min(field.max,a)),y=Math.max(field.min,Math.min(field.max,b));
       let v=x+(y-x)*t;
       // Hue values follow shortest circular path where the original range covers a full wheel.
       if(/hue$/i.test(field.key)&&field.max-field.min>=359&&p>0&&p<1){
         const delta=((y-x+540)%360)-180;
         v=((x+delta*t-field.min)%360+360)%360+field.min;
       }
       overrides[mode][field.key]=Math.max(field.min,Math.min(field.max,v));
     }
   }
   return {effect:start.effect,blend:start.blend,reach:start.reach+(target.reach-start.reach)*t,overrides};
 }
 function progress(seconds,duration,repeat){
   const n=Math.max(0,seconds)/duration;
   if(!repeat)return Math.min(1,n);
   const p=n%2;return p<=1?p:2-p;
 }
 g.GEVideoEQPresets={builtIn,clone,clean,cleanStore,cleanPublic,cleanPublished,read,write,interpolate,progress};
})(window);
