// Pretend to be the browser: stream a 16 kHz mono WAV to ws://127.0.0.1:4000/api/live in real time.
// node test-live.mjs <wav> [speed=1.5] [lang=th]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WebSocket } = require('ws');

const [file, speed = '1.5', lang = 'th'] = process.argv.slice(2);
const pcm = readFileSync(file).subarray(44);
const ws = new WebSocket('ws://127.0.0.1:4000/api/live', { headers: { Origin: 'http://127.0.0.1:3200' } });
const t0 = Date.now();
const at = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(5);

ws.on('open', () => ws.send(JSON.stringify({ type: 'start', options: { lang, mode: 'flash', diarize: true, numSpeakers: 4 } })));
ws.on('message', async (d) => {
  const m = JSON.parse(d.toString());
  if (m.type === 'partial') return; // too noisy; count them instead
  console.log(at(), m.type, JSON.stringify(m).slice(0, 160));
  if (m.type === 'ready') {
    const chunk = 3200; // 100 ms
    for (let i = 0; i < pcm.length; i += chunk) {
      ws.send(pcm.subarray(i, i + chunk));
      await new Promise((r) => setTimeout(r, 100 / Number(speed)));
    }
    console.log(at(), 'sent all, stop');
    ws.send(JSON.stringify({ type: 'stop', process: true }));
  }
});
let partials = 0;
ws.on('message', (d) => JSON.parse(d.toString()).type === 'partial' && partials++);
ws.on('close', (c) => console.log(at(), 'closed', c, 'partials', partials));
ws.on('error', (e) => console.log('error', e.message));
