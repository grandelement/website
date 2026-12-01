/* GE hidden-text settings: one normalization/import contract for public universe and owner editor. */
(function(root){
  const limit=(v,min,max,d)=>Number.isInteger(v)?Math.max(min,Math.min(max,v)):d;
  const legacy=text=>String(text).split(/\r?\n/).map(s=>s.trim().replace(/,$/,'').replace(/^'|'$/g,'').trim()).filter(Boolean).map(text=>({text,enabled:true}));
  const normalize=(raw,entries)=>({
    enabled:raw?.enabled!==false,
    desktopCount:limit(raw?.desktopCount,0,40,12),
    mobileCount:limit(raw?.mobileCount,0,40,3),
    revealMode:['cursor','timed','both'].includes(raw?.revealMode)?raw.revealMode:'cursor',
    intervalSeconds:limit(raw?.intervalSeconds,5,600,30),
    durationSeconds:limit(raw?.durationSeconds,1,60,4),
    revealRadius:limit(raw?.revealRadius,1,30,3),
    randomOrder:raw?.randomOrder!==false,
    opacity:limit(raw?.opacity,10,100,100),
    entries:(Array.isArray(raw?.entries)?raw.entries:entries||[]).slice(0,200).filter(e=>e&&typeof e==='object').map(e=>({text:String(e.text||'').trim().slice(0,240),enabled:e.enabled!==false})).filter(e=>e.text)
  });
  root.GE_HIDDEN_TEXT_CONFIG={normalize,legacy};
})(globalThis);
