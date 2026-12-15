// Try several embedding models / thresholds on one WAV and print how many speakers each gives.
// node sweep-diarize.mjs <wav> <numClusters|-1> model:threshold [model:threshold ...]
// model = file name inside backend/models (e.g. nemo_en_titanet_small.onnx)
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [wav, num, ...cfgs] = process.argv.slice(2);
const seg = join(here, 'models', 'sherpa-onnx-pyannote-segmentation-3-0', 'model.onnx');

for (const c of cfgs) {
  const [model, th] = c.split(':');
  const arg = JSON.stringify({
    wav, segModel: seg, embModel: join(here, 'models', model),
    numClusters: Number(num), threshold: Number(th), threads: 4,
  });
  const t0 = Date.now();
  const r = spawnSync('node', [join(here, 'diarize-worker.js'), arg], { encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { console.log(c, 'FAILED', r.stderr.slice(-300)); continue; }
  const j = JSON.parse(r.stdout);
  const t = new Map();
  for (const s of j.segments) t.set(s.speaker, (t.get(s.speaker) ?? 0) + (s.end - s.start));
  const total = [...t.values()].reduce((a, b) => a + b, 0);
  const shares = [...t.values()].sort((a, b) => b - a).map((v) => Math.round((v / total) * 100));
  const small = shares.filter((x) => x < 3).length;
  console.log(`${c}  speakers=${t.size}  turns=${j.segments.length}  under3%=${small}  top shares%=${shares.slice(0, 8).join(',')}  (${Math.round((Date.now() - t0) / 1000)}s)`);
}
