/* Bean Boy Studios — PCM microphone capture worklet.
 * Captures mono Float32 audio from the microphone and posts chunks with their
 * absolute AudioContext frame number so the response can be trimmed at the
 * exact end of the NPC cue.
 */
class BBCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.active = true;
    this.pending = [];
    this.pendingFrames = 0;
    this.startFrame = 0;
    this.port.onmessage = (event) => {
      if (event.data && event.data.type === 'stop') {
        this.flush();
        this.active = false;
      }
    };
  }
  flush() {
    if (!this.pendingFrames) return;
    const data = new Float32Array(this.pendingFrames);
    let offset = 0;
    for (const chunk of this.pending) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    this.port.postMessage({ type: 'pcm', frame: this.startFrame, samples: data });
    this.pending = [];
    this.pendingFrames = 0;
  }
  process(inputs) {
    if (!this.active) return true;
    const input = inputs[0] && inputs[0][0];
    if (input && input.length) {
      if (this.pendingFrames === 0) this.startFrame = currentFrame;
      this.pending.push(new Float32Array(input));
      this.pendingFrames += input.length;
      if (this.pendingFrames >= 2048) this.flush();
    }
    return true;
  }
}
registerProcessor('bb-capture', BBCaptureProcessor);
