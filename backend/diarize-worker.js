// Runs speaker diarization in its own process (the call blocks for a long time).
// Input  (argv[2], JSON): { wav, segModel, embModel, numClusters, threshold, threads }
// Output (process.send / stdout JSON): { segments: [{start,end,speaker}], seconds }
const sherpa = require('sherpa-onnx-node');

const a = JSON.parse(process.argv[2]);
const t0 = Date.now();

const sd = new sherpa.OfflineSpeakerDiarization({
  segmentation: { pyannote: { model: a.segModel }, numThreads: a.threads },
  embedding: { model: a.embModel, numThreads: a.threads },
  clustering: { numClusters: a.numClusters, threshold: a.threshold },
  minDurationOn: 0.3,
  minDurationOff: 0.5,
});

const wave = sherpa.readWave(a.wav);
if (wave.sampleRate !== sd.sampleRate) {
  throw new Error(`sample rate ${wave.sampleRate} != ${sd.sampleRate}`);
}
const segs = sd.process(wave.samples).map((s) => ({ start: s.start, end: s.end, speaker: s.speaker }));
const out = { segments: segs, seconds: (Date.now() - t0) / 1000, audioSeconds: wave.samples.length / wave.sampleRate };
if (process.send) process.send(out);
else console.log(JSON.stringify(out));
