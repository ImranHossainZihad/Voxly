// Collects raw microphone samples (first channel) and posts them in ~100 ms batches.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = [];
    this.len = 0;
    // On stop: send what is buffered, then "done" so the page knows nothing more is coming.
    this.port.onmessage = () => { this.flush(); this.port.postMessage("done"); };
  }
  flush() {
    if (!this.len) return;
    const out = new Float32Array(this.len);
    let o = 0;
    for (const b of this.buf) { out.set(b, o); o += b.length; }
    this.buf = []; this.len = 0;
    this.port.postMessage(out, [out.buffer]);
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      this.buf.push(ch.slice());
      this.len += ch.length;
      if (this.len >= sampleRate / 10) this.flush();
    }
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
