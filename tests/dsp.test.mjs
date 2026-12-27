import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULTS,normalizeConfig,seededRandom,generateFrame,fft,spectrum,spectrumCSV} from "../dsp.mjs";
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);

test("radix-2 FFT matches an impulse and rejects unsupported sizes",()=>{
  const {re,im}=fft([1,0,0,0,0,0,0,0]);
  for(let i=0;i<8;i++){near(re[i],1);near(im[i],0);}
  assert.throws(()=>fft([1,2,3]),RangeError);
});
test("bin-centered carrier amplitude and peak are accurate for both windows",()=>{
  for(const window of ["hann","rect"]){
    const f=generateFrame({...DEFAULTS,size:1024,frequency:6000,amplitude:.8,noise:0,interference:false,window});
    const s=spectrum(f.samples,f.config.sampleRate,window);
    near(s.peak.frequency,6000);
    near(s.peak.amplitude,.8,1e-10);
    near(s.peak.db,20*Math.log10(.8),1e-9);
    near(s.resolution,46.875);
    near(s.nyquist,24000);
    assert.equal(s.bins.length,513);
    assert.equal(f.measured.snr,Infinity);
    assert.equal(f.measured.sinr,Infinity);
    near(f.measured.rms,.8/Math.sqrt(2));
  }
});
test("DC and Nyquist magnitudes are not incorrectly doubled",()=>{
  const samples=Float64Array.from({length:1024},(_,i)=>.3+.4*(i%2?-1:1));
  const s=spectrum(samples,48000,"rect");
  near(s.bins[0].amplitude,.3);
  near(s.bins.at(-1).amplitude,.4);
});
test("known AM signal produces the expected carrier and sideband magnitudes",()=>{
  // Carrier 6 kHz, modulator 375 Hz, both on exact FFT bins at N=2048.
  const f=generateFrame({...DEFAULTS,signal:"am",frequency:6000,amplitude:.6,modulationFrequency:375,modulationDepth:.5,noise:0,interference:false});
  const s=spectrum(f.samples,48000,"rect");
  const bin=hz=>s.bins[Math.round(hz/s.resolution)].amplitude;
  near(bin(6000),.6,1e-10);
  near(bin(5625),.15,1e-10);
  near(bin(6375),.15,1e-10);
});
test("two tones have the expected power ratio when noise is disabled",()=>{
  const f=generateFrame({...DEFAULTS,frequency:6000,amplitude:.8,interference:true,interferenceFrequency:9000,interferenceAmplitude:.4,noise:0});
  near(f.measured.sinr,20*Math.log10(2),1e-8);
  assert.equal(f.measured.snr,Infinity);
  const s=spectrum(f.samples,48000,"hann");
  near(s.bins[Math.round(9000/s.resolution)].amplitude,.4,1e-10);
});
test("seeded noise and SNR are reproducible and approximately match theory",()=>{
  const c={...DEFAULTS,size:4096,amplitude:.5,noise:.1,interference:false};
  const a=generateFrame(c,0,seededRandom(55)),b=generateFrame(c,0,seededRandom(55));
  assert.deepEqual(a.samples,b.samples);
  near(a.measured.snr,10*Math.log10((.5**2/2)/.1**2),.5);
});
test("frequency settings remain inside Nyquist, including AM sidebands",()=>{
  const c=normalizeConfig({...DEFAULTS,sampleRate:16000,size:512,frequency:99999,signal:"am",modulationFrequency:900,interferenceFrequency:-5});
  assert.ok(c.frequency+c.modulationFrequency<c.sampleRate/2);
  assert.ok(c.frequency-c.modulationFrequency>0);
  assert.ok(c.interferenceFrequency>0);
});
test("CSV includes every frequency bin with clear units",()=>{
  const s=spectrum(generateFrame(DEFAULTS).samples,48000);
  const csv=spectrumCSV(s).trim().split("\n");
  assert.equal(csv.length,s.bins.length+1);
  assert.equal(csv[0],"frequency_hz,peak_amplitude,db_re_unit_peak");
  assert.match(csv[1],/^0\.000000,/);
});
