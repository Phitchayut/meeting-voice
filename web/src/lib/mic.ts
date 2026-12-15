'use client';

import { API } from './api';

/** ws://host/api/live, built from the API address */
export const liveUrl = () => API.replace(/^http/, 'ws') + '/live';

// Runs in the audio thread: averages down to 16 kHz, turns float into 16-bit PCM,
// and posts 100 ms chunks plus the loudest sample (for the level bar).
const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.acc = 0; this.sum = 0; this.n = 0; this.peak = 0;
    this.buf = new Int16Array(1600); this.len = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      this.sum += v; this.n++; this.acc += 1;
      const a = v < 0 ? -v : v; if (a > this.peak) this.peak = a;
      if (this.acc >= this.ratio) {
        this.acc -= this.ratio;
        let s = this.sum / this.n; this.sum = 0; this.n = 0;
        s = s > 1 ? 1 : s < -1 ? -1 : s;
        this.buf[this.len++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.len === this.buf.length) {
          this.port.postMessage({ pcm: this.buf.buffer, peak: this.peak }, [this.buf.buffer]);
          this.buf = new Int16Array(1600); this.len = 0; this.peak = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('cap16k', Cap);
`;

export interface Mic {
  stop: () => Promise<void>;
  deviceLabel: string;
}

export async function startMic(onChunk: (pcm: ArrayBuffer, peak: number) => void): Promise<Mic> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('เบราว์เซอร์นี้ใช้ไมค์ไม่ได้ (ต้องเปิดผ่าน http://localhost หรือ https)');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  // Ask for 16 kHz directly. Some browsers refuse to mix rates; then use the default rate and average down.
  let ctx = new AudioContext({ sampleRate: 16000 });
  let src: MediaStreamAudioSourceNode;
  try {
    src = ctx.createMediaStreamSource(stream);
  } catch {
    await ctx.close();
    ctx = new AudioContext();
    src = ctx.createMediaStreamSource(stream);
  }
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const node = new AudioWorkletNode(ctx, 'cap16k');
  node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; peak: number }>) => onChunk(e.data.pcm, e.data.peak);
  // keep the node running without playing the mic back
  const mute = ctx.createGain();
  mute.gain.value = 0;
  src.connect(node);
  node.connect(mute).connect(ctx.destination);
  // some browsers start the context paused
  if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);

  return {
    deviceLabel: stream.getAudioTracks()[0]?.label ?? '',
    stop: async () => {
      stream.getTracks().forEach((t) => t.stop());
      src.disconnect();
      node.disconnect();
      await ctx.close().catch(() => undefined);
      URL.revokeObjectURL(url);
    },
  };
}
