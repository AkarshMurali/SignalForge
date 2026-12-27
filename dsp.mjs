// SignalForge — synthetic signal analysis; no RF hardware or transmissions.
export const DEFAULTS = Object.freeze({
  sampleRate: 48000, size: 2048, signal: "sine", frequency: 6000,
  amplitude: 0.72, noise: 0.065, interference: true,
  interferenceFrequency: 9300, interferenceAmplitude: 0.24,
  modulationFrequency: 500, modulationDepth: 0.65, window: "hann"
});
export const PRESETS = {
  clean: { ...DEFAULTS, noise: .008, interference: false },
  adjacent: { ...DEFAULTS, frequency: 6000, interferenceFrequency: 6800, interferenceAmplitude: .27, noise: .035 },
  noisy: { ...DEFAULTS, amplitude: .28, noise: .26, interference: true, interferenceAmplitude: .12 },
  am: { ...DEFAULTS, signal: "am", amplitude: .65, noise: .025, interference: false, modulationFrequency: 600, modulationDepth: .7 }
};
export function seededRandom(seed = 123456) {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + .5) / 4294967296;
  };
}
export function gaussian(random) {
  const u = Math.max(Number.EPSILON, random());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}
const meanSquare = a => a.reduce((sum, value) => sum + value*value,0)/a.length;
const ratioDb = (a,b) => b === 0 ? (a > 0 ? Infinity : NaN) : 10*Math.log10(a/b);

export function normalizeConfig(raw = DEFAULTS) {
  const finite = (v,fallback) => Number.isFinite(Number(v)) ? Number(v) : fallback;
  const clamp = (v,min,max) => Math.min(max,Math.max(min,v));
  const sampleRate = [16000,32000,48000,96000].includes(Number(raw.sampleRate)) ? Number(raw.sampleRate) : DEFAULTS.sampleRate;
  const size = [512,1024,2048,4096].includes(Number(raw.size)) ? Number(raw.size) : DEFAULTS.size;
  const signal = raw.signal === "am" ? "am" : "sine";
  const mod = clamp(finite(raw.modulationFrequency,DEFAULTS.modulationFrequency),100,Math.min(2000,sampleRate*.075));
  // Keep both ideal AM sidebands inside the positive Nyquist band.
  const lower = signal === "am" ? mod + sampleRate / size : sampleRate / size;
  const upper = signal === "am" ? sampleRate/2 - mod - sampleRate / size : sampleRate/2 - sampleRate / size;
  return {
    sampleRate,size,signal,
    frequency:clamp(finite(raw.frequency,DEFAULTS.frequency),lower,upper),
    amplitude:clamp(finite(raw.amplitude,DEFAULTS.amplitude),.02,1),
    noise:clamp(finite(raw.noise,DEFAULTS.noise),0,.5),
    interference:Boolean(raw.interference ?? DEFAULTS.interference),
    interferenceFrequency:clamp(finite(raw.interferenceFrequency,DEFAULTS.interferenceFrequency),sampleRate/size,sampleRate/2-sampleRate/size),
    interferenceAmplitude:clamp(finite(raw.interferenceAmplitude,DEFAULTS.interferenceAmplitude),0,1),
    modulationFrequency:mod,
    modulationDepth:clamp(finite(raw.modulationDepth,DEFAULTS.modulationDepth),0,1),
    window:raw.window === "rect" ? "rect" : "hann"
  };
}
export function generateFrame(raw, startSample = 0, random = Math.random) {
  const c=normalizeConfig(raw), N=c.size;
  const samples=new Float64Array(N), wanted=new Float64Array(N), noise=new Float64Array(N), interference=new Float64Array(N), residual=new Float64Array(N);
  for(let i=0;i<N;i++) {
    const t=(startSample+i)/c.sampleRate;
    const envelope=c.signal==="am"?1+c.modulationDepth*Math.cos(2*Math.PI*c.modulationFrequency*t):1;
    wanted[i]=c.amplitude*envelope*Math.sin(2*Math.PI*c.frequency*t);
    noise[i]=c.noise===0?0:c.noise*gaussian(random);
    interference[i]=c.interference?c.interferenceAmplitude*Math.sin(2*Math.PI*c.interferenceFrequency*t+.7):0;
    residual[i]=noise[i]+interference[i];
    samples[i]=wanted[i]+residual[i];
  }
  const signalPower=meanSquare(wanted),noisePower=meanSquare(noise),interferencePower=meanSquare(interference);
  return {
    config:c,samples,wanted,noise,interference,
    measured:{snr:ratioDb(signalPower,noisePower),sinr:ratioDb(signalPower,meanSquare(residual)),rms:Math.sqrt(meanSquare(samples)),signalPower,noisePower,interferencePower}
  };
}

export function fft(realInput, imagInput = null) {
  const n = realInput.length;
  if (n < 2 || (n & (n-1)) !== 0) throw new RangeError("FFT sample count must be a power of two");
  if (imagInput && imagInput.length !== n) throw new RangeError("Real and imaginary lengths must match");
  const re = Float64Array.from(realInput);
  const im = imagInput ? Float64Array.from(imagInput) : new Float64Array(n);
  for(let i=1,j=0;i<n;i++){
    let bit=n>>1;
    for(;j&bit;bit>>=1)j^=bit;
    j^=bit;
    if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}
  }
  for(let len=2;len<=n;len*=2){
    const angle=-2*Math.PI/len,wr0=Math.cos(angle),wi0=Math.sin(angle);
    for(let offset=0;offset<n;offset+=len){
      let wr=1,wi=0;
      for(let j=0;j<len/2;j++){
        const a=offset+j,b=a+len/2;
        const br=re[b]*wr-im[b]*wi,bi=re[b]*wi+im[b]*wr;
        re[b]=re[a]-br;im[b]=im[a]-bi;
        re[a]+=br;im[a]+=bi;
        [wr,wi]=[wr*wr0-wi*wi0,wr*wi0+wi*wr0];
      }
    }
  }
  return { re,im };
}
export function spectrum(samples, sampleRate, window = "hann") {
  const N=samples.length;
  let weightSum=0;
  const weighted=Float64Array.from(samples,(v,i)=>{
    // Periodic Hann window: coherent gain exactly 0.5 for valid FFT sizes.
    const w=window==="hann"?.5-.5*Math.cos(2*Math.PI*i/N):1;
    weightSum+=w;
    return v*w;
  });
  const {re,im}=fft(weighted);
  const bins=Array.from({length:N/2+1},(_,k)=>{
    // One-sided peak-amplitude spectrum: do not double DC or Nyquist.
    const amplitude=Math.hypot(re[k],im[k])*(k===0||k===N/2?1:2)/weightSum;
    return {frequency:k*sampleRate/N, amplitude, db:20*Math.log10(Math.max(amplitude,1e-12))};
  });
  let peakIndex=1;
  for(let k=2;k<bins.length;k++)if(bins[k].amplitude>bins[peakIndex].amplitude)peakIndex=k;
  const sorted=bins.slice(1).map(b=>b.db).sort((a,b)=>a-b);
  const mid=Math.floor(sorted.length/2);
  const median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
  return {bins,peak:bins[peakIndex],peakIndex,median,resolution:sampleRate/N,nyquist:sampleRate/2};
}
export function spectrumCSV(result) {
  return ["frequency_hz,peak_amplitude,db_re_unit_peak",...result.bins.map(b=>`${b.frequency.toFixed(6)},${b.amplitude.toPrecision(10)},${b.db.toFixed(6)}`)].join("\n")+"\n";
}
