/**
 * Live draft text with Soniox Real-time (cloud, paid, about USD 0.18 per hour of audio).
 * Docs: https://docs.soniox.com/stt/api-reference/websocket-api
 *
 * The meeting audio leaves this machine and goes to Soniox while recording.
 * The key comes from env SONIOX_API_KEY only; the browser never sees it.
 *
 * Soniox sends tokens. Final tokens never change, so we collect them and send one "commit"
 * line per sentence (at the <end> token from endpoint detection, or when the speaker changes).
 * Non-final tokens are only a guess; they go to the browser as the "partial" draft.
 */
import { Logger } from '@nestjs/common';
import { WebSocket } from 'ws';

const log = new Logger('LiveSoniox');
const URL = process.env.SONIOX_URL ?? 'wss://stt-rt.soniox.com/transcribe-websocket';
const MODEL = process.env.SONIOX_MODEL ?? 'stt-rt-v6';
const BPS = 32000; // 16 kHz * 2 bytes
const MAX_FRAME = 2_000_000; // Soniox allows 2,097,144 bytes per message

export function sonioxAvailable(): { ok: boolean; reason?: string } {
  return process.env.SONIOX_API_KEY ? { ok: true } : { ok: false, reason: 'ยังไม่ได้ตั้ง SONIOX_API_KEY' };
}

interface Token {
  text: string;
  start_ms?: number;
  end_ms?: number;
  is_final?: boolean;
  speaker?: string;
}
interface Handlers {
  onPartial: (start: number, text: string, speaker?: string) => void;
  onCommit: (start: number, text: string, speaker?: string) => void;
  onError: (msg: string) => void;
}

const isMarker = (t: string) => /^<\w+>$/.test(t.trim());

export class SonioxFeed {
  private ws!: WebSocket;
  private open = false;
  private queue: Buffer[] = [];
  private keep?: NodeJS.Timeout;
  private stopping = false;
  private done!: Promise<void>;
  private resolveDone!: () => void;
  private retries = 0;
  private failed = false;
  /** seconds of audio sent before the current connection (after a reconnect) */
  private offset = 0;
  private sent = 0;
  /** final tokens of the sentence being built */
  private words: Token[] = [];

  constructor(
    private wordBoost: string[],
    private h: Handlers,
  ) {
    this.connect();
  }

  private connect() {
    this.done = new Promise((r) => (this.resolveDone = r));
    this.open = false;
    this.offset = this.sent / BPS;
    const ws = new WebSocket(URL, { headers: { Authorization: `Bearer ${process.env.SONIOX_API_KEY ?? ''}` } });
    this.ws = ws;
    ws.on('open', () => {
      const terms = this.wordBoost.filter(Boolean).slice(0, 200);
      ws.send(
        JSON.stringify({
          model: MODEL,
          audio_format: 'pcm_s16le',
          sample_rate: 16000,
          num_channels: 1,
          language_hints: ['th', 'en'],
          enable_speaker_diarization: true,
          enable_endpoint_detection: true,
          ...(terms.length ? { context: { terms } } : {}),
          client_reference_id: 'meeting-transcriber',
        }),
      );
      this.open = true;
      for (const b of this.queue) ws.send(b);
      this.queue = [];
      // Soniox closes a stream after ~20 s without any client message
      this.keep = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: 'keepalive' })), 10_000);
      if (this.stopping) ws.send('');
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      let m: { tokens?: Token[]; finished?: boolean; error_code?: number; error_message?: string };
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (m.error_code) {
        this.retries = 99; // a real error (bad key, no credit, bad config): do not loop
        this.failed = true;
        const thai: Record<number, string> = {
          401: 'คีย์ Soniox ไม่ถูกต้อง',
          402: 'เงินในบัญชี Soniox หมด ต้องเติมเงินที่ console.soniox.com',
          429: 'ใช้ Soniox เกินโควตา',
        };
        this.h.onError(thai[m.error_code] ?? `Soniox ${m.error_code}: ${m.error_message ?? ''}`.trim());
        return;
      }
      this.onTokens(m.tokens ?? []);
      if (m.finished) {
        this.commit();
        this.resolveDone();
      }
    });
    ws.on('error', (e) => log.warn(`soniox: ${e.message}`));
    ws.on('close', (code) => {
      clearInterval(this.keep);
      this.open = false;
      this.commit();
      if (!this.stopping && this.retries++ < 3) {
        this.h.onError(`หลุดจาก Soniox (${code}) กำลังต่อใหม่`);
        setTimeout(() => !this.stopping && this.connect(), 1000);
        return;
      }
      // keep the real error on screen instead of covering it with a general one
      if (!this.stopping && !this.failed) this.h.onError('ข้อความสดจาก Soniox หยุดทำงาน');
      this.resolveDone();
    });
  }

  private onTokens(tokens: Token[]) {
    const guess: Token[] = [];
    for (const t of tokens) {
      if (!t.is_final) {
        if (!isMarker(t.text)) guess.push(t);
        continue;
      }
      if (isMarker(t.text)) {
        this.commit(); // <end>: the sentence is finished
        continue;
      }
      if (this.words.length && t.speaker && this.words[0].speaker && t.speaker !== this.words[0].speaker) this.commit();
      this.words.push(t);
    }
    const all = [...this.words, ...guess];
    if (all.length) this.h.onPartial(this.at(all[0]), join(all), all[0].speaker);
  }

  private at(t: Token) {
    return this.offset + (t.start_ms ?? 0) / 1000;
  }

  private commit() {
    if (!this.words.length) return;
    const text = join(this.words);
    if (text) this.h.onCommit(this.at(this.words[0]), text, this.words[0].speaker);
    this.words = [];
  }

  send(buf: Buffer) {
    if (this.stopping) return;
    for (let i = 0; i < buf.length; i += MAX_FRAME) {
      const part = buf.subarray(i, i + MAX_FRAME);
      this.sent += part.length;
      if (this.open && this.ws.readyState === WebSocket.OPEN) this.ws.send(part);
      else if (this.queue.length < 2000) this.queue.push(part); // ~2 min while (re)connecting
    }
  }

  /** Tell Soniox the audio is over, wait for the last words (at most `ms`). */
  async stop(ms = 8000) {
    if (!this.stopping) {
      this.stopping = true;
      if (this.open && this.ws.readyState === WebSocket.OPEN) this.ws.send('');
    }
    await Promise.race([this.done, new Promise((r) => setTimeout(r, ms))]);
    clearInterval(this.keep);
    this.commit();
    if (this.ws.readyState !== WebSocket.CLOSED) this.ws.terminate();
  }
}

/** Soniox puts spaces inside token text where they belong, so plain concatenation is right. */
function join(ts: Token[]) {
  return ts
    .map((t) => t.text)
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}
