'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const backing=new Map(),localStorage={getItem:k=>backing.get(k)??null,setItem:(k,v)=>backing.set(k,v)};
function boot(storage=localStorage){
 const window={};vm.runInNewContext(fs.readFileSync('config/eq-presets.js','utf8'),{window,localStorage:storage});return window.GEVideoEQPresets;
}
let eq=boot(),state=eq.read();
assert.equal(state.presets.length,0);
state.presets.push({name:'My Rainbow',snapshot:eq.builtIn(),public:true});
state.defaultSnapshot=eq.builtIn();state.defaultSnapshot.reach=75;
state.studio={IconSize:'175',IconScaleBasis:'200',Fps:'30',Size:'1920x1080',RoundLogo:false};
state.publicBase=[];
eq.write(state);eq=boot();state=eq.read();
assert.equal(eq.cleanStore({...state,studio:{IconSize:'200'}}).studio.IconSize,'100');
assert.equal(eq.cleanStore({...state,studio:{IconSize:'100',IconScaleBasis:'200'}}).studio.IconSize,'100');
assert.equal(state.studio.IconSize,'175');assert.equal(state.studio.Fps,'30');assert.equal(state.studio.RoundLogo,false);
assert.equal(state.defaultSnapshot.reach,75);assert.equal(state.presets[0].name,'My Rainbow');assert.equal(state.presets[0].public,true);
assert.equal(eq.cleanPublic(state.presets)[0].snapshot.overrides.rainbow.treble,545);
assert.throws(()=>eq.cleanPublic([{name:'Not Radio',snapshot:{...eq.builtIn(),blend:'normal'}}]));
assert.throws(()=>eq.cleanPublic([state.presets[0],state.presets[0]]));
assert.throws(()=>boot({getItem:()=>null,setItem:()=>{}}).write(state),/did not retain/);
const undo=eq.clone(state);state.presets.splice(0,1);eq.write(state);assert.equal(eq.read().presets.length,0);
eq.write(undo);assert.equal(eq.read().presets.length,1);assert.equal(eq.read().presets[0].public,true);
console.log('PASS: refresh persistence of named EQ, default, icon size, FPS and checked public flag; delete/restore; invalid public presets and storage failure rejected.');
// Exercise actual Radio selection code, not a second implementation.
const radio=fs.readFileSync('radio/index.html','utf8');
const section=radio.slice(radio.indexOf('  let sunNamedPresets='),radio.indexOf('  function setPublishedSunEQ('));
const run=new Function('window','$','Option',`let GE_VIDEO_RENDER_LOCAL=false,publishedSunEQ={profiles:{spectrum:{bass:10},rainbow:{bass:10},aurora:{bass:10}}},sunModeProfiles={},SUN_MODE_WAVE={spectrum:'spectrum',rainbow:'spectrum',aurora:'aurora'},sunEnabledModes=new Set(),sunEffectReach={},sunSpectrumBlend=0,sunLabEditMode='spectrum',spectrumSize,sunLab,sunEQLastPaint,sunEQCascadeHistory;const audio={paused:true};const geRadioSunLabPrivateAllowed=()=>false,normalizedSunProfile=(key,p)=>({...p,waveType:SUN_MODE_WAVE[key]}),validSunMode=k=>!!SUN_MODE_WAVE[k],sunModePreference=()=>null,originalSunReach=()=>100,applySunLabUI=()=>{},setSunModeVisibility=()=>{},ensureSunEQ=()=>{},syncSunEnabledAudio=()=>{},personalSunStatus=()=>{};${section}
return {syncNamedSunPresets,applyNamedSunPreset,state:()=>({mode:sunLabEditMode,blend:sunSpectrumBlend,enabled:[...sunEnabledModes],profiles:sunModeProfiles,reach:sunEffectReach})};`);
const select={replaceChildren(...options){this.options=options;},value:''},row={hidden:true};
const adapter=run({GEVideoEQPresets:eq},id=>id==='sunNamedPreset'?select:row,function(name,value){this.name=name;this.value=value;});
const named={name:'Rainbow custom',snapshot:eq.builtIn()};adapter.syncNamedSunPresets({namedPresets:[named]});
assert.equal(row.hidden,false);assert.equal(select.options.length,2);
adapter.applyNamedSunPreset(named.name);let live=adapter.state();assert.equal(live.mode,'rainbow');assert.equal(live.blend,100);assert.equal(live.profiles.rainbow.treble,545);assert.equal(live.reach.rainbow,100);
adapter.applyNamedSunPreset('');assert.equal(adapter.state().profiles.rainbow.bass,10);
console.log('PASS: checked preset is exposed and applied using existing Spectrum/Rainbow layers, and original profile can be restored.');
