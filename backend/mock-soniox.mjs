// Fake Soniox real-time server for testing live-soniox.ts without a key or cost.
// Run: node mock-soniox.mjs  then start the backend with SONIOX_URL=ws://127.0.0.1:4999 SONIOX_API_KEY=test
import { WebSocketServer } from 'ws';

const wss = new WebSocketServer({ port: 4999, host: '127.0.0.1' });
wss.on('connection', (ws, req) => {
  console.log('auth:', req.headers.authorization ? 'Bearer header present' : 'MISSING');
  let cfg = null;
  let bytes = 0;
  let n = 0;
  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      const s = data.toString();
      if (s === '') {
        ws.send(JSON.stringify({ tokens: [{ text: ' ท้าย', start_ms: Math.round(bytes / 32), is_final: true, speaker: '2' }] }));
        ws.send(JSON.stringify({ tokens: [], finished: true }));
        ws.close();
        return;
      }
      const m = JSON.parse(s);
      if (m.type === 'keepalive') return;
      cfg = m;
      console.log('start:', JSON.stringify(cfg));
      return;
    }
    bytes += data.length;
    const ms = Math.round(bytes / 32);
    if (ms > (n + 1) * 1000) {
      n++;
      const spk = n % 6 < 3 ? '1' : '2';
      if (n % 3 === 0) {
        ws.send(JSON.stringify({ tokens: [
          { text: `คำ${n}`, start_ms: ms - 1000, is_final: true, speaker: spk },
          { text: '<end>', is_final: true },
        ] }));
      } else {
        ws.send(JSON.stringify({ tokens: [
          { text: `คำ${n} `, start_ms: ms - 1000, is_final: true, speaker: spk },
          { text: 'เดา', start_ms: ms, is_final: false, speaker: spk },
        ] }));
      }
    }
  });
});
console.log('mock soniox on ws://127.0.0.1:4999');
