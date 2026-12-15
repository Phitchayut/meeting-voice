// Check the Soniox connection: send 3 s of a real clip, print what comes back. Never prints the key.
// node probe-soniox.mjs [wav]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WebSocket } = require('ws');

const key = process.env.SONIOX_API_KEY;
if (!key) {
  console.log('no SONIOX_API_KEY');
  process.exit(1);
}
const url = process.env.SONIOX_URL ?? 'wss://stt-rt.soniox.com/transcribe-websocket';
const file = process.argv[2];
const pcm = file ? readFileSync(file).subarray(44, 44 + 32000 * 3) : Buffer.alloc(32000 * 3);
const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${key}` } });
ws.on('unexpected-response', (_req, res) => {
  let body = '';
  res.on('data', (d) => (body += d));
  res.on('end', () => console.log('HTTP', res.statusCode, body.slice(0, 300)));
});
ws.on('open', () => {
  console.log('open');
  ws.send(JSON.stringify({
    model: 'stt-rt-v6', audio_format: 'pcm_s16le', sample_rate: 16000, num_channels: 1,
    language_hints: ['th', 'en'], enable_speaker_diarization: true, enable_endpoint_detection: true,
    client_reference_id: 'meeting-transcriber',
  }));
  ws.send(pcm);
  setTimeout(() => ws.send(''), 500);
});
ws.on('message', (d) => console.log('msg', d.toString().slice(0, 300)));
ws.on('error', (e) => console.log('error', e.message));
ws.on('close', (c, r) => console.log('close', c, r.toString()));
setTimeout(() => process.exit(0), 15000);
