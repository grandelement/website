/* GE Studios - individual listener Gate fade + reverb. Never changes BLITZ. */
(function(){
  'use strict';
  const main=document.getElementById('player')||document.getElementById('audio');
  if(!main)return;
  const AudioContextType=window.AudioContext||window.webkitAudioContext;
  let ctx=null,pendingContext=null,source=null,trackGain=null,master=null,wet=null,dry=null,hasReverb=false;
  let spectrumAnalyser=null,spectrumRaw=null,spectrumError='';
  let scheduled=null,blocked=false,lastError='',pendingResume=null;
  let listenerOutput=null,listenerVolume=1;
  const LISTENER_VOLUME_KEY='GE_LISTENER_VOLUME_V1';
  try{const saved=localStorage.getItem(LISTENER_VOLUME_KEY);if(saved!==null&&Number.isFinite(Number(saved)))listenerVolume=Math.max(0,Math.min(1,Number(saved)));}catch(_){} 
  const clamp=value=>Math.max(0,Math.min(1,Number(value)||0));
  const gateLocked=()=>!!window.GEGate?.isExpiredLocked?.();

  function impulseFor(context){
    // One modest stereo room impulse. This replaces the separate iPhone
    // analyser stream (which was explicitly disabled on iOS).
    const rate=context.sampleRate||44100,length=Math.max(1,Math.round(rate*.72));
    const impulse=context.createBuffer(2,length,rate);
    let seed=0x17a233;
    for(let channel=0;channel<2;channel++){
      const samples=impulse.getChannelData(channel);
      for(let i=0;i<length;i++){
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        const t=i/length;
        samples[i]=((seed>>>0)/2147483648-1)*Math.pow(1-t,2.4)*.22;
      }
    }
    return impulse;
  }

  function applyExistingGate(){
    const gs=window.GEGate?.getState?.();
    if(gs?.active&&!gs.expired&&Number(gs.expireAt)>Date.now()){
      scheduleGate(gs.wavesAt,gs.fadeAt,gs.expireAt,window.GEGateSettings?.get?.().reverbMax??1);
    }
  }

  // One shared analyzer for every actual local music transport. Do not
  // connect a suspended AudioContext to the native element: autoplay may
  // start before Safari permits Web Audio, and must remain audible.
  function localSource(){
    try{
      const url=main.getAttribute('src')||main.currentSrc||'';
      return !!url&&new URL(url,location.href).origin===location.origin;
    }catch(_e){return false;}
  }
  function arm(){
    if(blocked||gateLocked())return false;
    // BLITZ currently returns HTTP 503 to Origin-bearing requests.
    // Its native no-CORS playback MUST NOT be attached to MediaElementSource:
    // Web Audio requires CORS for foreign media and would turn the Radio silent.
    // Let the native Gate volume / hard-stop fallback handle Radio 1 instead.
    // src is the requested source; currentSrc may still point at the previous track.
    const radioSource=String(main.getAttribute('src')||main.currentSrc||'');
    let local=false;
    try{local=!!radioSource&&new URL(radioSource,location.href).origin===location.origin;}catch(_){}
    if(local)delete main.dataset.geRadioNativeNoCors;
    if((main.dataset.geRadioNativeNoCors==='1'&&!local)||
       /^https:\/\/radio\.grandelement\.blitz\.cloud\/stream\.mp3(?:[?#]|$)/i.test(radioSource)){
      lastError='Radio 1 uses native playback while BLITZ CORS is unavailable';
      return false;
    }
    if(!AudioContextType){lastError='Web Audio unavailable';return false;}
    if(!ctx){
      try{
        const created=pendingContext||(pendingContext=new AudioContextType());
        if(created.state!=='running'){
          lastError='Audio analysis awaits browser audio permission; native music remains audible';
          // Retry directly within a trusted user gesture, even if a previous
          // automatic resume is pending. No source is attached until running.
          if(!pendingResume||navigator.userActivation?.isActive){
            const request=Promise.resolve(created.resume());
            pendingResume=request;
            request.then(()=>{
              if(pendingResume===request)pendingResume=null;
              if(pendingContext===created&&created.state==='running'&&!main.paused&&!main.ended)arm();
            }).catch(error=>{
              if(pendingResume===request)pendingResume=null;
              lastError='AudioContext resume: '+String(error?.message||error);
            });
          }
          return false;
        }
        pendingResume=null;
        const output=created.createGain();output.gain.value=1;
        const dryBus=created.createGain();dryBus.gain.value=1;
        // Listener volume is independent of the protected Gate fade and station envelope.
        const listener=created.createGain();listener.gain.value=listenerVolume;
        dryBus.connect(output);output.connect(listener);listener.connect(created.destination);
        let wetBus=null,reverbReady=false,reverbInput=null;
        try{
          const filter=created.createBiquadFilter();filter.type='lowpass';
          filter.frequency.value=6500;
          const room=created.createConvolver();room.normalize=true;
          room.buffer=impulseFor(created);
          wetBus=created.createGain();wetBus.gain.value=0;
          filter.connect(room);room.connect(wetBus);wetBus.connect(output);
          reverbInput=filter;reverbReady=true;
        }catch(error){
          lastError='Reverb unavailable: '+String(error?.message||error);
        }
        // Connect the already-prepared graph only after it is complete.
        const elementSource=created.createMediaElementSource(main);
        const perTrack=created.createGain();perTrack.gain.value=1;
        elementSource.connect(perTrack);perTrack.connect(dryBus);
        if(reverbInput)perTrack.connect(reverbInput);
        // Sun EQ reads a silent fork of this SAME player source. Creating a
        // second MediaElementAudioSource would fail and could silence Safari.
        try{
          const measured=created.createAnalyser();
          measured.fftSize=2048;
          measured.minDecibels=-95;
          measured.maxDecibels=-24;
          measured.smoothingTimeConstant=.25;
          const silent=created.createGain();silent.gain.value=0;
          perTrack.connect(measured);
          measured.connect(silent);
          silent.connect(created.destination);
          spectrumAnalyser=measured;
          spectrumRaw=new Uint8Array(measured.frequencyBinCount);
          spectrumError='';
        }catch(error){
          // Gate must still work if audio measurements are unsupported.
          spectrumError=String(error?.message||error);
        }
        ctx=created;pendingContext=null;source=elementSource;trackGain=perTrack;master=output;dry=dryBus;
        wet=wetBus;listenerOutput=listener;hasReverb=reverbReady;lastError='';
      }catch(error){
        lastError='Listener Web Audio unavailable: '+String(error?.message||error);
        return false;
      }
    }
    if(ctx.state!=='running'&&!pendingResume){
      try{
        pendingResume=Promise.resolve(ctx.resume()).then(()=>{
          pendingResume=null;applyExistingGate();
        }).catch(error=>{
          pendingResume=null;
          lastError='AudioContext resume: '+String(error?.message||error);
        });
      }catch(error){lastError=String(error?.message||error);}
    }
    applyExistingGate();
    syncTrackEnvelope();
    return !!master;
  }

  function stopAutomation(value){
    scheduled=null;
    if(!master||!ctx)return false;
    const t=ctx.currentTime,gain=clamp(value);
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(gain,t);
    if(wet){wet.gain.cancelScheduledValues(t);wet.gain.setValueAtTime(0,t);}
    if(dry){dry.gain.cancelScheduledValues(t);dry.gain.setValueAtTime(1,t);}
    return true;
  }

  function setImmediate(value){return stopAutomation(value);}
  function scheduleGate(wavesEpoch,startEpoch,endEpoch,reverbMax=1){
    const waves=Number(wavesEpoch),start=Number(startEpoch),end=Number(endEpoch),now=Date.now();
    if(!(end>start)||end<=now)return false;
    // No arm() here. An automatic Gate MUST NOT create or hijack the
    // player's media source, particularly on iPhone Safari.
    if(!ctx||!master||blocked)return false;
    if(scheduled?.start===start&&scheduled?.end===end&&scheduled.waves===waves&&scheduled.reverbMax===reverbMax)return true;
    const current=ctx.currentTime,span=end-start;
    const progress=clamp((now-start)/span);
    const level=1-progress;
    const fadeStart=current+Math.max(0,(start-now)/1000);
    const fadeEnd=current+Math.max(.001,(end-now)/1000);

    master.gain.cancelScheduledValues(current);
    master.gain.setValueAtTime(level,current);
    if(start>now)master.gain.setValueAtTime(1,fadeStart);
    master.gain.linearRampToValueAtTime(0,fadeEnd);

    if(wet&&hasReverb){
      wet.gain.cancelScheduledValues(current);
      // Water starts the room reverb at zero. The wet/dry bus builds
      // continuously until the very end of the Gate, including all 33s of
      // the volume fade. Master fade follows BOTH buses, ending at zero.
      const max=clamp(Number(reverbMax)/1.5)*1.5;
      const wetDuration=Math.max(1,end-waves);
      const wetProgress=clamp((now-waves)/wetDuration);
      wet.gain.setValueAtTime(max*wetProgress,current);
      if(now<waves)wet.gain.setValueAtTime(0,current+(waves-now)/1000);
      wet.gain.linearRampToValueAtTime(max,fadeEnd);
    }
    if(dry){
      dry.gain.cancelScheduledValues(current);
      dry.gain.setValueAtTime(1-.22*progress,current);
      if(start>now)dry.gain.setValueAtTime(1,fadeStart);
      dry.gain.linearRampToValueAtTime(.78,fadeEnd);
    }
    scheduled={waves,start,end,reverbMax};
    return true;
  }

  // Compatibility for existing two-argument callers and developer tests.
  function scheduleFade(start,end){return scheduleGate(start,start,end,1);}

  function syncProgress(value){
    // The Web Audio clock owns the full fade; never cancel it from an
    // animation frame, timer tick, or iPhone visibility callback.
    if(scheduled&&Date.now()<scheduled.end)return true;
    return setImmediate(value);
  }

  function resetReverb(){
    if(!wet||!ctx)return;
    const t=ctx.currentTime;
    wet.gain.cancelScheduledValues(t);
    wet.gain.setValueAtTime(0,t);
  }

  function stopAll(){
    blocked=true;
    stopAutomation(0);
    for(const media of document.querySelectorAll('audio,video')){
      try{media.muted=true;media.defaultMuted=true;media.pause();}catch(_e){}
      if(media===main){
        try{media.removeAttribute('src');media.load();}catch(_e){}
      }
    }
    try{void window.GEIAmStudio?.close?.();}catch(_e){}
  }

  function restore(){
    blocked=false;
    stopAutomation(1);
  }

  // Reuse the same graph for any real playback and the next trusted tap.
  // A tap on the outer Radio HUD must unlock the actual nested album
  // transport, never start an additional player or analyzer.
  function unlockOnInteraction(event){
    if(!event.isTrusted||blocked)return;
    try{
      const nested=document.getElementById('geInlineMusicFrame')?.contentWindow;
      const transport=nested?.GEGetMusicTransport?.();
      if(transport&&!transport.paused&&!transport.ended){
        nested.GEAudioGain?.arm?.();return;
      }
    }catch(_e){}
    if((!main.paused&&!main.ended&&localSource())||
       event.target?.closest?.('#play,#songs,#playBtn,#liveBtn,#shipPlay,#shipStage [data-proxy="liveBtn"],#gateTestBtn,#shipGateTestBtn,#trackList,#geGate,#sunLabBtn,#shipSunLabBtn,.sunlab-modebtn')){
      arm();
    }
  }
  document.addEventListener('click',unlockOnInteraction,true);
  // Hidden-HUD touch handling prevents synthetic clicks on iOS.
  document.addEventListener('touchend',unlockOnInteraction,{capture:true,passive:true});
  document.addEventListener('play',event=>{
    if(blocked||gateLocked()){
      try{event.target.muted=true;event.target.pause();}catch(_e){}
    }
  },true);

  // Gate and listener volume remain independent of recording edges.
  const RADIO_TRANSITION_SECONDS=8;
  function trackEnvelope(time,duration,seconds){
    if(!Number.isFinite(duration)||duration<=0||seconds<=0)return 1;
    const edge=Math.min(seconds,duration/2);
    return Math.max(0,Math.min(1,time/edge,(duration-time)/edge));
  }
  function syncTrackEnvelope(){
    if(!ctx||!trackGain)return;
    const param=trackGain.gain,now=ctx.currentTime;
    const url=main.getAttribute('src')||main.currentSrc||'';
    const ident=/\/clips\/.*GE(?:%20| )Station(?:%20| )Identification/i.test(url);
    const seconds=ident?1:main.dataset.geRadioTransition==='1'?RADIO_TRANSITION_SECONDS/2:0;
    const time=Math.max(0,Number(main.currentTime)||0),duration=Number(main.duration);
    param.cancelScheduledValues(now);
    if(seconds<=0){param.setValueAtTime(1,now);return;}
    if(!Number.isFinite(duration)||duration<=0){param.setValueAtTime(0,now);return;}
    const edge=Math.min(seconds,duration/2);
    param.setValueAtTime(trackEnvelope(time,duration,seconds),now);
    if(main.paused||main.ended||main.seeking||main.readyState<3)return;
    if(time<edge)param.linearRampToValueAtTime(1,now+edge-time);
    if(time<duration-edge)param.setValueAtTime(1,now+duration-edge-time);
    if(time<duration)param.linearRampToValueAtTime(0,now+duration-time);
  }
  for(const event of ['loadstart','loadedmetadata','durationchange','playing','pause','seeking','seeked','timeupdate','ended','waiting'])main.addEventListener(event,()=>{
    if(event==='playing'&&localSource())arm();
    syncTrackEnvelope();
  });

  function spectrumFrame(){
    if(!ctx||ctx.state!=='running'||!spectrumAnalyser||!spectrumRaw||
       main.paused||main.ended||document.hidden)return null;
    try{
      spectrumAnalyser.getByteFrequencyData(spectrumRaw);
      return {bins:spectrumRaw,fftSize:spectrumAnalyser.fftSize,sampleRate:ctx.sampleRate};
    }catch(error){spectrumError=String(error?.message||error);return null;}
  }
  function setListenerVolume(value){
    listenerVolume=clamp(value);
    try{localStorage.setItem(LISTENER_VOLUME_KEY,String(listenerVolume));}catch(_){}
    if(!listenerOutput||!ctx)return false;
    listenerOutput.gain.setTargetAtTime(listenerVolume,ctx.currentTime,.025);
    return true;
  }
  window.addEventListener('storage',event=>{if(event.key===LISTENER_VOLUME_KEY&&event.newValue!==null&&Number.isFinite(Number(event.newValue))){listenerVolume=clamp(event.newValue);if(listenerOutput&&ctx)listenerOutput.gain.setTargetAtTime(listenerVolume,ctx.currentTime,.025);}});
  window.GEAudioGain={
    setListenerVolume,getListenerVolume:()=>listenerVolume,syncTrackEnvelope,
    arm,scheduleGate,scheduleFade,syncProgress,setImmediate,resetReverb,stopAll,restore,
    getSpectrumFrame:spectrumFrame,
    getStatus:()=>({
      active:!!master,contextState:ctx?.state||pendingContext?.state||'uninitialized',
      spectrumReady:!!spectrumAnalyser,spectrumError,
      reverb:hasReverb,scheduled,lastError
    })
  };
})();
