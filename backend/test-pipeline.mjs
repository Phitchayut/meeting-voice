// Smoke test: node test-pipeline.mjs <audio-file> [partMinutes] [mode] [lang] [numSpeakers]
// Uploads one file to the local API, waits for the job, prints the stages and parts.
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const API = process.env.API ?? 'http://127.0.0.1:4000/api';
const [file, partMinutes = '1', mode = 'flash', lang = 'th', numSpeakers = '0'] = process.argv.slice(2);
if (!file) {
  console.error('usage: node test-pipeline.mjs <audio-file> [partMinutes] [mode]');
  process.exit(1);
}

const fd = new FormData();
fd.append('lang', lang);
fd.append('diarize', 'true');
fd.append('numSpeakers', numSpeakers);
fd.append('mode', mode);
fd.append('partMinutes', partMinutes);
fd.append('file', new Blob([await readFile(file)]), basename(file));
const up = await fetch(`${API}/jobs`, { method: 'POST', body: fd });
const { id } = await up.json();
console.log('job', id);

let last = '';
for (;;) {
  const j = await (await fetch(`${API}/jobs/${id}`)).json();
  const line = `${j.stage} ${Math.floor(j.percent)}% ${j.message} parts=${j.parts.map((p) => p.status[0]).join('')}`;
  if (line !== last) console.log(line);
  last = line;
  if (j.stage === 'done' || j.stage === 'error') {
    console.log('notes:', j.notes);
    console.log('parts:', j.parts.map((p) => `${Math.round(p.start)}-${Math.round(p.end)}s ${p.status} ${p.elapsedMs ?? ''}ms`));
    if (j.error) console.log('error:', j.error);
    if (j.stage === 'done') {
      const r = await (await fetch(`${API}/jobs/${id}/result`)).json();
      console.log('segments:', r.segments.length, 'text chars:', r.text.length);
      console.log('speakers:', JSON.stringify(r.speakers));
      for (const s of r.segments.slice(0, 14)) console.log(`  ${s.start.toFixed(1)}-${s.end.toFixed(1)}s spk=${s.speaker} ${s.text.slice(0, 40)}`);
      const srt = await (await fetch(`${API}/jobs/${id}/download?format=srt`)).text();
      console.log('srt bytes:', srt.length);
    }
    break;
  }
  await new Promise((r) => setTimeout(r, 1000));
}

