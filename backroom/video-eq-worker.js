/* Offline spectrum analysis for the same 2048-point Web Audio EQ contract.
   Only user-selected decoded PCM is sent to this local worker. */
'use strict';
const N=2048,BINS=N/2,RATE=60;
function analyze(channels,sampleRate,report=()=>{}){
  const length=channels[0].length,frames=Math.ceil(length/sampleRate*RATE);
  if(!frames||frames*BINS>64*1024*1024)throw Error('Audio is too long for one browser analysis.');
  const data=new Uint8Array(frames*BINS),real=new Float64Array(N),imag=new Float64Array(N),smooth=new Float64Array(BINS);
  const window=new Float64Array(N),rev=new Uint16Array(N),cos=new Float64Array(BINS),sin=new Float64Array(BINS);
  for(let i=0;i<N;i++){
    window[i]=.42-.5*Math.cos(2*Math.PI*i/N)+.08*Math.cos(4*Math.PI*i/N);
    let n=i,r=0;for(let j=0;j<11;j++){r=(r<<1)|(n&1);n>>=1;}rev[i]=r;
    if(i<BINS){cos[i]=Math.cos(-2*Math.PI*i/N);sin[i]=Math.sin(-2*Math.PI*i/N);}
  }
  for(let frame=0;frame<frames;frame++){
    const end=Math.floor(frame*sampleRate/RATE);
    for(let i=0;i<N;i++){
      const p=end-N+i;let value=0;
      if(p>=0&&p<length){for(const channel of channels)value+=channel[p];value/=channels.length;}
      real[rev[i]]=value*window[i];imag[rev[i]]=0;
    }
    for(let size=2;size<=N;size*=2){
      const half=size/2,step=N/size;
      for(let i=0;i<N;i+=size)for(let k=0;k<half;k++){
        const a=i+k,b=a+half,w=k*step,tr=real[b]*cos[w]-imag[b]*sin[w],ti=real[b]*sin[w]+imag[b]*cos[w];
        real[b]=real[a]-tr;imag[b]=imag[a]-ti;real[a]+=tr;imag[a]+=ti;
      }
    }
    for(let k=0;k<BINS;k++){
      smooth[k]=.5*smooth[k]+.5*Math.hypot(real[k],imag[k])/N;
      const db=20*Math.log10(Math.max(1e-12,smooth[k]));
      data[frame*BINS+k]=Math.max(0,Math.min(255,Math.floor((db+95)*255/71)));
    }
    if(frame%90===0)report(frame/frames);
  }
  report(1);return {data,sampleRate,duration:length/sampleRate,rate:RATE};
}
if(typeof self!=='undefined')self.onmessage=({data:{channels,sampleRate}})=>{
  try{const result=analyze(channels,sampleRate,progress=>self.postMessage({progress}));self.postMessage({result},[result.data.buffer]);}
  catch(e){self.postMessage({error:e.message||String(e)});}
};
if(typeof module!=='undefined')module.exports={analyze};
