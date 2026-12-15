// Live Thai speech-to-text with Typhoon ASR Real-time (sherpa-onnx), in its own process.
// One process serves every live session. Messages (process.send, serialization "advanced"):
//   in : { type: 'open', sid } | { type: 'audio', sid, pcm: Buffer(Int16LE 16 kHz mono) } | { type: 'close', sid }
//   out: { type: 'ready' } | { sid, type: 'partial'|'commit', start, text } | { sid, type: 'closed' } | { type: 'error', error }
// How it works: Silero VAD cuts the audio at pauses. Each finished piece is decoded once ("commit").
// While someone is still talking, the piece so far is decoded about once a second ("partial", a draft).
const sherpa = require('sherpa-onnx-node');
const path = require('path');

const dir = process.env.TYPHOON_DIR;
const threads = Number(process.env.LIVE_THREADS || 2);
const SR = 16000;
const WIN = 512; // Silero VAD window
const PARTIAL_EVERY = SR; // decode the draft once per second of new speech
const MAX_DRAFT = 20 * SR;

let rec;
try {
  rec = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SR, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: path.join(dir, 'encoder.int8.onnx'),
        decoder: path.join(dir, 'decoder.int8.onnx'),
        joiner: path.join(dir, 'joiner.int8.onnx'),
      },
      tokens: path.join(dir, 'tokens.txt'),
      modelType: 'nemo_transducer',
      numThreads: threads,
    },
    decodingMethod: 'greedy_search',
  });
} catch (e) {
  process.send({ type: 'error', error: `โหลดโมเดล Typhoon ไม่ได้: ${e.message}` });
  process.exit(1);
}

const vadConfig = {
  sileroVad: {
    model: path.join(dir, 'silero_vad.onnx'),
    threshold: 0.5,
    minSilenceDuration: 0.5,
    minSpeechDuration: 0.25,
    maxSpeechDuration: 15, // a long talk is still cut every 15 s
    windowSize: WIN,
  },
  sampleRate: SR,
  numThreads: 1,
};

// the model writes ำ as ํ + า
const fix = (s) => s.replace(/\u0e4d\u0e32/g, '\u0e33').replace(/\s+/g, ' ').trim();

function decode(samples) {
  const s = rec.createStream();
  s.acceptWaveform({ samples, sampleRate: SR });
  rec.decode(s);
  return fix(rec.getResult(s).text);
}

/** sid -> state */
const sessions = new Map();

function open(sid) {
  sessions.set(sid, {
    vad: new sherpa.Vad(vadConfig, 60),
    rest: new Float32Array(0), // samples waiting for a full VAD window
    total: 0, // samples given to the VAD
    talking: false,
    draft: [], // Float32Array pieces of the speech so far
    draftLen: 0,
    draftStart: 0,
    sinceDraft: 0,
  });
}

function drain(sid, st) {
  while (!st.vad.isEmpty()) {
    const seg = st.vad.front();
    st.vad.pop();
    const text = decode(seg.samples);
    if (text) process.send({ sid, type: 'commit', start: seg.start / SR, text });
    st.talking = false;
    st.draft = [];
    st.draftLen = 0;
    st.sinceDraft = 0;
  }
}

function audio(sid, pcm) {
  const st = sessions.get(sid);
  if (!st) return;
  const b = Buffer.from(pcm);
  const n = b.length >> 1;
  const f = new Float32Array(st.rest.length + n);
  f.set(st.rest);
  for (let i = 0; i < n; i++) f[st.rest.length + i] = b.readInt16LE(i * 2) / 32768;

  let i = 0;
  for (; i + WIN <= f.length; i += WIN) {
    const w = f.subarray(i, i + WIN);
    st.vad.acceptWaveform(w);
    st.total += WIN;
    if (st.vad.isDetected()) {
      if (!st.talking) {
        st.talking = true;
        st.draftStart = Math.max(0, st.total - WIN * 4);
      }
      if (st.draftLen < MAX_DRAFT) {
        st.draft.push(Float32Array.from(w));
        st.draftLen += WIN;
      }
      st.sinceDraft += WIN;
    }
    drain(sid, st);
  }
  st.rest = f.slice(i);

  if (st.talking && st.sinceDraft >= PARTIAL_EVERY && st.draftLen > SR * 0.6) {
    st.sinceDraft = 0;
    const all = new Float32Array(st.draftLen);
    let o = 0;
    for (const p of st.draft) {
      all.set(p, o);
      o += p.length;
    }
    const text = decode(all);
    if (text) process.send({ sid, type: 'partial', start: st.draftStart / SR, text });
  }
}

function close(sid) {
  const st = sessions.get(sid);
  if (st) {
    st.vad.flush();
    drain(sid, st);
    sessions.delete(sid);
  }
  process.send({ sid, type: 'closed' });
}

process.on('message', (m) => {
  try {
    if (m.type === 'open') open(m.sid);
    else if (m.type === 'audio') audio(m.sid, m.pcm);
    else if (m.type === 'close') close(m.sid);
  } catch (e) {
    process.send({ sid: m.sid, type: 'error', error: e.message });
  }
});
process.send({ type: 'ready' });
