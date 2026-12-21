// 512 PCM samples = 32 ms at 16 kHz; explicit little-endian packing.
class JarvisCapture extends AudioWorkletProcessor {
  constructor(){super();this.buf=new ArrayBuffer(1024);this.view=new DataView(this.buf);this.n=0;this.sum=0}
  process(inputs){
    const audio=inputs[0]?.[0];if(!audio)return true
    for(const sample of audio){
      const s=Math.max(-1,Math.min(1,sample));this.view.setInt16(this.n*2,s<0?s*32768:s*32767,true);this.sum+=s*s;this.n++
      if(this.n===512){this.port.postMessage({pcm:this.buf,level:Math.min(1,Math.sqrt(this.sum/512)*4)},[this.buf]);this.buf=new ArrayBuffer(1024);this.view=new DataView(this.buf);this.n=0;this.sum=0}
    }return true
  }
}
registerProcessor('jarvis-capture',JarvisCapture)
