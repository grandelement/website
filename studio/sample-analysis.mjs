// Local playback level analysis. Gated RMS, not an EBU R128 LUFS measurement.
export function measureAudio(buffer,start=0,end=null){
 const rate=buffer.sampleRate,first=Math.max(0,Math.floor((start||0)*rate)),last=Math.min(buffer.length,Math.ceil((end??buffer.duration)*rate));
 if(last<=first)throw Error('No audio in the selected trim');
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
 let peak=0,squares=0,count=0;const block=Math.max(1,Math.round(rate*.05));
 for(let i=first;i<last;i+=block){let sum=0,n=0;for(const plane of channels)for(let j=i;j<Math.min(i+block,last);j++){const v=plane[j];peak=Math.max(peak,Math.abs(v));sum+=v*v;n++}
 if(n&&sum/n>=10**(-48/10)){squares+=sum;count+=n}}
 if(!count||!peak)throw Error('No audible audio found');
 const rmsDb=10*Math.log10(squares/count),peakDb=20*Math.log10(peak),gainDb=Math.max(-35,Math.min(12,-20-rmsDb,-3-peakDb));
 return {method:'gated RMS / peak constrained',rmsDb,peakDb,gainDb,targetDb:-20,peakLimitDb:-3,trimStart:start||0,trimEnd:end??null};
}
export async function mono16k(buffer,start=0,end=null){
 const first=Math.max(0,Math.floor((start||0)*buffer.sampleRate)),last=Math.min(buffer.length,Math.ceil((end??buffer.duration)*buffer.sampleRate));
 const Offline=globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
 const ctx=new Offline(1,Math.max(1,Math.ceil((last-first)*16000/buffer.sampleRate)),16000);
 const source=ctx.createBufferSource(),mono=ctx.createBuffer(1,last-first,buffer.sampleRate),out=mono.getChannelData(0);
 for(let c=0;c<buffer.numberOfChannels;c++){const p=buffer.getChannelData(c);for(let i=0;i<out.length;i++)out[i]+=p[first+i]/buffer.numberOfChannels}
 source.buffer=mono;source.connect(ctx.destination);source.start();return (await ctx.startRendering()).getChannelData(0).slice();
}
const STOP=new Set('about after again also among and are because been before being both cannot could did does doing down each even every first from have here how into just know like make many more most much must need only other over really said same should some than that their them then there these they thing think this those through time under very want well were what when where which while will with would your you the for not but can was has had she him her its our who out too now all any say get got going one two yes'.split(' '));
export function suggestMetadata(text){
 const clean=String(text||'').replace(/\s+/g,' ').trim(),counts=new Map();
 for(const m of clean.toLowerCase().matchAll(/\p{L}[\p{L}\p{M}'’-]{3,}/gu)){const word=m[0];if(!STOP.has(word))counts.set(word,(counts.get(word)||0)+1)}
 const tags=[...counts.entries()].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,8).map(x=>x[0]);
 const sentences=clean.match(/[^.!?]+[.!?]?/g)||[],ranked=sentences.map((s,i)=>({s:s.trim(),i,score:tags.reduce((n,t)=>n+(s.toLowerCase().includes(t)?1:0),0)})).sort((a,b)=>b.score-a.score||a.i-b.i);
 return {subject:tags.slice(0,3).map(w=>w[0].toUpperCase()+w.slice(1)).join(' / ').slice(0,220),description:ranked.slice(0,3).sort((a,b)=>a.i-b.i).map(x=>x.s).join(' ').slice(0,1000),tags};
}
