import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("dashboard wires controls, recalculates metrics, pauses, and exports the current spectrum", async () => {
  const original = {
    document:globalThis.document, window:globalThis.window,
    ResizeObserver:globalThis.ResizeObserver, setInterval:globalThis.setInterval,
    createObjectURL:URL.createObjectURL,revokeObjectURL:URL.revokeObjectURL,
    setTimeout:globalThis.setTimeout
  };
  let imageWrites=0, downloads=0, exported=null, timer=null;
  const ctx=new Proxy({}, {
    get(target,key) {
      if(key==="measureText")return text=>({width:text.length*6});
      if(key==="createLinearGradient")return ()=>({addColorStop(){}});
      if(key==="createImageData")return (w,h)=>({data:new Uint8ClampedArray(w*h*4)});
      if(key==="putImageData")return ()=>{imageWrites++;};
      if(key in target)return target[key];
      return ()=>{};
    }
  });
  class Element {
    constructor(){this.listeners={};this.value="";this.checked=false;this.type="";this.hidden=false;this.dataset={};this.textContent="";this.innerHTML="";this.width=400;this.height=240;}
    addEventListener(event,fn){this.listeners[event]=fn;}
    fire(event){this.listeners[event]?.({target:this});}
    getBoundingClientRect(){return {width:400,height:240};}
    getContext(){return ctx;}
    click(){if(this.download)downloads++;else this.fire("click");}
    remove(){}
  }
  const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
  const elements=Object.fromEntries(Array.from(html.matchAll(/id="([^"]+)"/g),m=>[m[1],new Element()]));
  for(const id of ["amplitude","noise","modulationFrequency","modulationDepth","interferenceAmplitude"])elements[id].type="range";
  elements.interference.type="checkbox";
  try {
    globalThis.document={getElementById:id=>elements[id],createElement:()=>new Element(),body:{append(){}},hidden:false};
    globalThis.window={devicePixelRatio:1};
    globalThis.ResizeObserver=class{observe(){}};
    globalThis.setInterval=fn=>{timer=fn;return 1;};
    globalThis.setTimeout=()=>1;
    URL.createObjectURL=blob=>{exported=blob;return "blob:mock";};
    URL.revokeObjectURL=()=>{};
    await import("../app.mjs");
    assert.equal(elements.peak.textContent,"6.000 kHz");
    assert.match(elements.resolution.textContent,/23\.44 Hz/);
    assert.ok(imageWrites>0);
    elements.preset.value="clean";elements.preset.fire("change");
    assert.ok(!elements.interference.checked);
    assert.equal(elements["interference-controls"].hidden,true);
    elements.preset.value="am";elements.preset.fire("change");
    assert.equal(elements.signal.value,"am");
    assert.equal(elements["am-controls"].hidden,false);
    elements.sampleRate.value="16000";elements.sampleRate.fire("change");
    assert.match(elements.nyquist.textContent,/8\.0 kHz/);
    elements.noise.value="0";elements.noise.fire("input");
    assert.equal(elements.snr.textContent,"∞ dB");
    elements.toggle.click();
    assert.equal(elements["run-status"].dataset.paused,"true");
    const before=imageWrites;timer();assert.equal(imageWrites,before);
    elements.clear.click();assert.ok(imageWrites>before);
    elements.export.click();
    assert.equal(downloads,1);
    const csv=await exported.text();
    assert.match(csv,/^frequency_hz,peak_amplitude,db_re_unit_peak\n/);
    elements.reset.click();
    assert.equal(elements.peak.textContent,"6.000 kHz");
    assert.equal(elements.signal.value,"sine");
    elements.toggle.click();
    assert.equal(elements["run-status"].dataset.paused,"false");
  } finally {
    Object.assign(globalThis,{document:original.document,window:original.window,ResizeObserver:original.ResizeObserver,setInterval:original.setInterval,setTimeout:original.setTimeout});
    URL.createObjectURL=original.createObjectURL;URL.revokeObjectURL=original.revokeObjectURL;
  }
});
