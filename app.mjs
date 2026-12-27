import {DEFAULTS,PRESETS,normalizeConfig,generateFrame,spectrum,spectrumCSV} from "./dsp.mjs";
const $=id=>document.getElementById(id);
const keys=["sampleRate","size","signal","frequency","amplitude","noise","interference","interferenceFrequency","interferenceAmplitude","modulationFrequency","modulationDepth","window"];
const khzKeys=new Set(["frequency","interferenceFrequency"]);
const canvases=["spectrum","waveform","waterfall"].map($);
const maxHistory=84;
let config=normalizeConfig(DEFAULTS),running=true,offset=0,frame=null,result=null,history=[];
const colors={grid:"#243747",axis:"#91a7b9",trace:"#63e3ce",orange:"#ffb45e",bg:"#0c151f"};
const dbLabel=value=>Number.isNaN(value)?"—":value===Infinity?"∞ dB":value===-Infinity?"−∞ dB":`${value.toFixed(1)} dB`;
const freqLabel=hz=>hz>=1000?`${(hz/1000).toFixed(3)} kHz`:`${hz.toFixed(1)} Hz`;

function writeControls(){
  $("modulationFrequency").max=Math.min(config.sampleRate*.075,2000);
  for(const key of keys){
    const el=$(key);
    if(key==="interference")el.checked=config.interference;
    else if(khzKeys.has(key))el.value=Number((config[key]/1000).toFixed(5));
    else el.value=config[key];
  }
  const bin=config.sampleRate/config.size;
  const maxPrimary=config.sampleRate/2-bin-(config.signal==="am"?config.modulationFrequency:0);
  const minPrimary=bin+(config.signal==="am"?config.modulationFrequency:0);
  $("frequency").min=(minPrimary/1000).toFixed(5);$("frequency").max=(maxPrimary/1000).toFixed(5);
  $("interferenceFrequency").min=(bin/1000).toFixed(5);$("interferenceFrequency").max=((config.sampleRate/2-bin)/1000).toFixed(5);
  $("am-controls").hidden=config.signal!=="am";
  $("interference-controls").hidden=!config.interference;
  $("legend-interference").hidden=!config.interference;
  for(const key of ["amplitude","noise","interferenceAmplitude","modulationFrequency","modulationDepth"]){
    $(key+"-out").textContent=key==="modulationDepth"?`${Math.round(config[key]*100)}%`:key==="modulationFrequency"?config[key].toFixed(0):config[key].toFixed(key==="noise"?3:2);
  }
}
function readControls(){
  const raw={};
  for(const key of keys){
    const el=$(key);
    raw[key]=key==="interference"?el.checked:["window","signal"].includes(key)?el.value:khzKeys.has(key)?Number(el.value)*1000:Number(el.value);
  }
  return normalizeConfig(raw);
}
function configure(next){
  config=normalizeConfig(next);offset=0;history=[];writeControls();step();
}
for(const key of keys){
  const el=$(key),event=el.type==="range"?"input":"change";
  el.addEventListener(event,()=>{$("preset").value="custom";configure(readControls());});
}
$("preset").addEventListener("change",event=>{
  if(PRESETS[event.target.value])configure(PRESETS[event.target.value]);
});
$("reset").addEventListener("click",()=>{$("preset").value="custom";configure(DEFAULTS);});
$("toggle").addEventListener("click",()=>{
  running=!running;
  $("toggle").textContent=running?"Ⅱ Pause":"▶ Resume";
  $("run-status").dataset.paused=String(!running);
  $("run-status").innerHTML=running?"<span></span> Running":"<span></span> Paused";
  if(running)step();
});
$("clear").addEventListener("click",()=>{history=[];drawWaterfall();});
$("export").addEventListener("click",()=>{
  if(!result)return;
  const url=URL.createObjectURL(new Blob([spectrumCSV(result)],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download=`signalforge-spectrum-${Date.now()}.csv`;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
});
function updateMetrics(){
  const m=frame.measured;
  $("peak").textContent=freqLabel(result.peak.frequency);
  $("snr").textContent=dbLabel(m.snr);
  $("sinr").textContent=dbLabel(m.sinr);
  $("resolution").textContent=`${result.resolution.toFixed(2)} Hz`;
  $("peak-detail").textContent=`Peak magnitude ${dbLabel(result.peak.db)}`;
  $("median").textContent=`Median bin ${dbLabel(result.median)}`;
  $("nyquist").textContent=`Nyquist ${(result.nyquist/1000).toFixed(1)} kHz`;
  $("rms").textContent=`RMS ${m.rms.toFixed(3)}`;
}
function step(){
  frame=generateFrame(config,offset);
  result=spectrum(frame.samples,config.sampleRate,config.window);
  offset+=config.size;
  history.unshift(result.bins.map(b=>b.db));
  if(history.length>maxHistory)history.pop();
  updateMetrics();drawAll();
}
function setup(canvas,margins={left:56,right:16,top:16,bottom:36}){
  const {width,height}=canvas.getBoundingClientRect();
  if(width<20||height<20)return null;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const pw=Math.round(width*dpr),ph=Math.round(height*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  const ctx=canvas.getContext("2d");
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle=colors.bg;ctx.fillRect(0,0,width,height);
  ctx.font="11px ui-monospace, SFMono-Regular, monospace";
  ctx.textBaseline="middle";
  return {ctx,width,height,l:margins.left,r:width-margins.right,t:margins.top,b:height-margins.bottom};
}
function label(ctx,text,x,y,align="center",color=colors.axis){
  ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(text,x,y);
}
function line(ctx,x1,y1,x2,y2,color=colors.grid,width=1){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
}
function clipPlot(p,fn){
  const {ctx,l,r,t,b}=p;
  ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();fn(ctx);ctx.restore();
}
function xAxis(p,max,ticks,formatter,title){
  const {ctx,l,r,t,b}=p;
  for(let i=0;i<=ticks;i++){
    const f=i/ticks,x=l+f*(r-l);
    line(ctx,x,t,x,b);
    label(ctx,formatter(f*max),x,b+12,i===0?"left":i===ticks?"right":"center");
  }
  label(ctx,title,(l+r)/2,b+28);
}
function yAxis(p,min,max,values,formatter,title){
  const {ctx,l,r,t,b}=p;
  for(const value of values){
    const y=b-(value-min)/(max-min)*(b-t);
    line(ctx,l,y,r,y);
    label(ctx,formatter(value),l-7,y,"right");
  }
  if(title){ctx.save();ctx.translate(11,(t+b)/2);ctx.rotate(-Math.PI/2);label(ctx,title,0,0);ctx.restore();}
}
function drawSpectrum(){
  if(!result)return;
  const p=setup($("spectrum"));if(!p)return;
  const {ctx,l,r,t,b}=p,min=-105,max=Math.max(5,Math.ceil(result.peak.db/10)*10+5),bins=result.bins;
  const xHz=hz=>l+hz/result.nyquist*(r-l),yDb=db=>b-(db-min)/(max-min)*(b-t);
  xAxis(p,result.nyquist,p.width<450?4:8,hz=>(hz/1000).toFixed(hz%1000===0?0:1),"Frequency (kHz)");
  const ticks=[];for(let value=-100;value<=max;value+=20)ticks.push(value);
  yAxis(p,min,max,ticks,String,"Magnitude (dB)");
  clipPlot(p,()=>{
    if(config.interference){
      const x=xHz(config.interferenceFrequency);ctx.setLineDash([4,5]);line(ctx,x,t,x,b,colors.orange,1.3);ctx.setLineDash([]);
    }
    // Collapse multiple bins into their maximum when the display is narrower than the FFT.
    const count=Math.min(bins.length,Math.max(2,Math.floor(r-l)));
    const points=[];
    for(let i=0;i<count;i++){
      const start=Math.floor(i*bins.length/count),end=Math.max(start+1,Math.floor((i+1)*bins.length/count));
      let best=bins[start];for(let k=start+1;k<end;k++)if(bins[k].db>best.db)best=bins[k];
      points.push([xHz(best.frequency),yDb(Math.max(min,best.db))]);
    }
    const fill=ctx.createLinearGradient(0,t,0,b);fill.addColorStop(0,"#63e3ce43");fill.addColorStop(1,"#63e3ce04");
    ctx.beginPath();ctx.moveTo(l,b);for(const [x,y] of points)ctx.lineTo(x,y);ctx.lineTo(r,b);ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=colors.trace;ctx.lineWidth=1.4;ctx.stroke();
    const px=xHz(result.peak.frequency),py=yDb(Math.max(min,result.peak.db));
    ctx.setLineDash([3,4]);line(ctx,px,py,px,b,"#bbeedf66",1);ctx.setLineDash([]);
    ctx.beginPath();ctx.arc(px,py,4,0,Math.PI*2);ctx.fillStyle="#ddfff7";ctx.fill();
  });
  const peakText=`${(result.peak.frequency/1000).toFixed(3)} kHz · ${result.peak.db.toFixed(1)} dB`;
  const textWidth=ctx.measureText(peakText).width+16;
  const x=Math.max(l,Math.min(r-textWidth,xHz(result.peak.frequency)+9));
  const y=Math.max(t+2,Math.min(b-24,yDb(result.peak.db)-24));
  ctx.fillStyle="#163b3e";ctx.fillRect(x,y,textWidth,21);label(ctx,peakText,x+8,y+11,"left","#baf9ea");
}
function drawWaveform(){
  if(!frame)return;
  const p=setup($("waveform"),{left:51,right:14,top:12,bottom:36});if(!p)return;
  const {ctx,l,r,t,b}=p,N=Math.max(2,Math.min(frame.samples.length,Math.floor(config.sampleRate*.005)+1));
  const samples=frame.samples.subarray(0,N),duration=(N-1)/config.sampleRate*1000;
  let max=Math.max(1,...Array.from(samples,v=>Math.abs(v)));
  max=Math.ceil(max*2)/2;
  const y=v=>b-(v+max)/(2*max)*(b-t);
  xAxis(p,duration,p.width<350?3:5,ms=>ms.toFixed(1),"Time (ms)");
  yAxis(p,-max,max,[-max,-max/2,0,max/2,max],a=>a.toFixed(1),"Amplitude");
  clipPlot(p,()=>{
    ctx.beginPath();samples.forEach((v,i)=>{const x=l+i/(N-1)*(r-l);i?ctx.lineTo(x,y(v)):ctx.moveTo(x,y(v));});
    ctx.strokeStyle=colors.trace;ctx.lineWidth=1.3;ctx.stroke();
  });
}
const stops=[[13,24,40],[23,61,88],[18,162,159],[120,228,182],[255,240,181]];
function heat(db){
  const v=Math.max(0,Math.min(1,(db+90)/90))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(v)),f=v-i;
  return stops[i].map((c,j)=>Math.round(c+(stops[i+1][j]-c)*f));
}
const waterfallBuffer=document.createElement("canvas");
function drawWaterfall(){
  if(!result)return;
  const p=setup($("waterfall"),{left:43,right:14,top:12,bottom:36});if(!p)return;
  const {ctx,l,r,t,b}=p,w=Math.floor(r-l),h=Math.floor(b-t);
  xAxis(p,result.nyquist,p.width<350?3:4,hz=>(hz/1000).toFixed(hz%1000===0?0:1),"Frequency (kHz)");
  if(w<1||h<1)return;
  if(waterfallBuffer.width!==w||waterfallBuffer.height!==h){waterfallBuffer.width=w;waterfallBuffer.height=h;}
  const buffer=waterfallBuffer.getContext("2d"),pixels=buffer.createImageData(w,h);
  // Aggregate adjacent bins to preserve narrow peaks when using a compact plot.
  const rows=history.map(values=>{
    const row=new Uint8Array(w*3);
    for(let x=0;x<w;x++){
      const start=Math.min(values.length-1,Math.floor(x/w*values.length));
      const end=Math.min(values.length,Math.max(start+1,Math.floor((x+1)/w*values.length)));
      let db=-240;for(let k=start;k<end;k++)db=Math.max(db,values[k]);
      row.set(heat(db),x*3);
    }
    return row;
  });
  for(let y=0;y<h;y++){
    const frameAge=Math.floor(y/h*maxHistory),row=rows[frameAge];
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4,j=x*3;
      pixels.data[i]=row?row[j]:13;pixels.data[i+1]=row?row[j+1]:24;pixels.data[i+2]=row?row[j+2]:40;pixels.data[i+3]=255;
    }
  }
  buffer.putImageData(pixels,0,0);ctx.drawImage(waterfallBuffer,l,t,w,h);
  for(const age of [0,28,56,84])label(ctx,String(age),l-7,t+age/maxHistory*h,"right");
  ctx.save();ctx.translate(10,(t+b)/2);ctx.rotate(-Math.PI/2);label(ctx,"Frame age",0,0);ctx.restore();
}
function drawAll(){drawSpectrum();drawWaveform();drawWaterfall();}
const observer=new ResizeObserver(()=>drawAll());canvases.forEach(canvas=>observer.observe(canvas));
writeControls();step();
setInterval(()=>{if(running&&!document.hidden)step();},180);
