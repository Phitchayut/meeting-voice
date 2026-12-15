/**
 * Live recording.
 *
 * Draft engine: Typhoon ASR Real-time on this machine (live-typhoon.ts, default), or the VISAI
 * speech server's ctc-stream (below) when LIVE_ENGINE=visai or the Typhoon files are missing.
 *
 * Browser mic --(PCM 16 kHz)--> this bridge --> speech server /stream (ctc-stream)
 *                                   |                  |
 *                                   |                  +--> partial text --> browser (draft)
 *                                   +--> WAV file on disk
 * On stop, the WAV goes through the normal file pipeline (speakers, chosen mode, merge),
 * so the final transcript does not depend on the draft.
 *
 * The speech server ends a CTC stream after 720 s of audio, so the bridge starts a fresh
 * stream every `liveRotateS` seconds. The browser never sees the speech-server key.
 */
import { randomUUID } from 'crypto';
import { createWriteStream, promises as fs, WriteStream } from 'fs';
import { IncomingMessage, Server } from 'http';
import { Logger } from '@nestjs/common';
import { join } from 'path';
import { Duplex } from 'stream';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { cfg } from './config';
import { JobsService } from './jobs.service';
import { SonioxFeed } from './live-soniox';
import { LiveEngine, liveEngine, TyphoonFeed, warmTyphoon } from './live-typhoon';
import { parseOptions } from './options';
import { JobOptions } from './types';

const BPS = 32000; // 16 kHz * 2 bytes
const log = new Logger('Live');

function wavHeader(dataBytes: number): Buffer {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + dataBytes, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(BPS, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(dataBytes, 40);
  return b;
}

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
};

/** One connection to the speech server. */
class Upstream {
  ws: WebSocket;
  ready = false;
  queue: Buffer[] = [];
  sentBytes = 0;
  ended = false;
  constructor(
    readonly offset: number,
    wordBoost: string[],
    onMsg: (u: Upstream, m: Record<string, unknown>) => void,
    onClose: (u: Upstream) => void,
  ) {
    const url = cfg.speechUrl.replace(/^http/, 'ws') + '/stream';
    this.ws = new WebSocket(url, { headers: { Authorization: `Bearer ${cfg.speechKey}` } });
    this.ws.on('open', () =>
      this.ws.send(JSON.stringify({ type: 'start', lookahead: 4, ...(wordBoost.length ? { word_boost: wordBoost } : {}) })),
    );
    this.ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      try {
        onMsg(this, JSON.parse(data.toString()));
      } catch {
        /* ignore */
      }
    });
    this.ws.on('error', (e) => log.warn(`upstream: ${e.message}`));
    this.ws.on('close', () => onClose(this));
  }
  send(buf: Buffer) {
    this.sentBytes += buf.length;
    if (this.ready && this.ws.readyState === WebSocket.OPEN) this.ws.send(buf);
    else this.queue.push(buf);
  }
  flush() {
    for (const b of this.queue) this.ws.send(b);
    this.queue = [];
  }
  stop() {
    if (this.ws.readyState === WebSocket.OPEN && this.ready) this.ws.send(JSON.stringify({ type: 'stop' }));
    else this.ws.terminate();
  }
}

class LiveSession {
  readonly id = randomUUID();
  private file = join(cfg.dataDir, 'uploads', `live-${this.id}.wav`);
  private out?: WriteStream;
  private bytes = 0;
  private options?: JobOptions;
  private up?: Upstream;
  private old: Upstream[] = [];
  private started = false;
  private finished = false;
  private retries = 0;
  private engine: LiveEngine = 'typhoon';
  private ty?: TyphoonFeed;
  private sx?: SonioxFeed;

  constructor(
    private client: WebSocket,
    private jobs: JobsService,
  ) {}

  run() {
    const t = setTimeout(() => !this.started && this.client.close(1008, 'no start'), 10_000);
    this.client.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) return this.onAudio(data as Buffer);
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (m.type === 'start' && !this.started) {
        clearTimeout(t);
        this.start(m);
      } else if (m.type === 'stop') {
        void this.finish(m.process !== false);
      }
    });
    this.client.on('close', () => {
      clearTimeout(t);
      // the browser went away without "stop": keep what was recorded
      if (this.started && !this.finished) void this.finish(this.bytes / BPS >= 5);
    });
  }

  private tell(m: Record<string, unknown>) {
    if (this.client.readyState === WebSocket.OPEN) this.client.send(JSON.stringify(m));
  }

  private start(m: Record<string, unknown>) {
    try {
      this.options = parseOptions((m.options as Record<string, unknown>) ?? {});
    } catch (e) {
      this.tell({ type: 'error', error: e instanceof Error ? e.message : String(e) });
      this.client.close();
      return;
    }
    this.started = true;
    this.out = createWriteStream(this.file);
    this.out.write(wavHeader(0)); // fixed at the end
    this.engine = liveEngine();
    if (this.engine === 'typhoon') {
      this.ty = new TyphoonFeed(this.id, {
        onPartial: (start, text) => this.tell({ type: 'partial', start, text }),
        onCommit: (start, text) => this.tell({ type: 'commit', start, text }),
        onError: (msg) => this.tell({ type: 'info', message: `ข้อความสดขัดข้อง: ${msg} (เสียงยังบันทึกอยู่)` }),
      });
    } else if (this.engine === 'soniox') {
      this.sx = new SonioxFeed(this.options.wordBoost ?? [], {
        onPartial: (start, text, speaker) => this.tell({ type: 'partial', start, text, speaker }),
        onCommit: (start, text, speaker) => this.tell({ type: 'commit', start, text, speaker }),
        onError: (msg) => this.tell({ type: 'info', message: `ข้อความสดขัดข้อง: ${msg} (เสียงยังบันทึกอยู่)` }),
      });
    } else {
      this.up = this.open(0);
    }
    this.tell({ type: 'ready', id: this.id, engine: this.engine, rotateS: cfg.liveRotateS, maxS: cfg.liveMaxS });
  }

  private open(offset: number): Upstream {
    return new Upstream(
      offset,
      this.options?.wordBoost ?? [],
      (u, msg) => this.onUp(u, msg),
      (u) => this.onUpClose(u),
    );
  }

  private onAudio(buf: Buffer) {
    if (!this.started || this.finished || !this.out) return;
    if (buf.length % 2) buf = buf.subarray(0, buf.length - 1);
    if (!buf.length) return;
    this.out.write(buf);
    this.bytes += buf.length;
    this.up?.send(buf);
    this.ty?.send(buf);
    this.sx?.send(buf);

    if (this.bytes / BPS >= cfg.liveMaxS) {
      this.tell({ type: 'info', message: `ครบเวลาสูงสุด ${Math.round(cfg.liveMaxS / 60)} นาที ระบบหยุดบันทึกให้` });
      void this.finish(true);
      return;
    }
    if (this.up && this.up.sentBytes / BPS >= cfg.liveRotateS) this.rotate();
  }

  /** Close the current stream (its final text arrives later) and start a new one. */
  private rotate() {
    const cur = this.up;
    if (cur) {
      this.old.push(cur);
      cur.stop();
    }
    this.up = this.open(this.bytes / BPS);
  }

  private onUp(u: Upstream, m: Record<string, unknown>) {
    if (m.type === 'ready') {
      u.ready = true;
      this.retries = 0;
      u.flush();
    } else if (m.type === 'partial' && u === this.up) {
      this.tell({ type: 'partial', start: u.offset, text: String(m.text ?? '') });
    } else if (m.type === 'final') {
      u.ended = true;
      this.tell({ type: 'commit', start: u.offset, text: String(m.text ?? '') });
      // the server ended it (limit / idle / session limit) while we still record
      if (u === this.up && !this.finished) this.up = this.open(this.bytes / BPS);
    } else if (m.type === 'error') {
      this.tell({ type: 'info', message: `ข้อความสดขัดข้อง: ${m.error} (เสียงยังบันทึกอยู่)` });
    }
  }

  private onUpClose(u: Upstream) {
    this.old = this.old.filter((x) => x !== u);
    if (u !== this.up || this.finished || u.ended) return;
    // dropped without a final: try again, the recording itself never stops
    if (this.retries++ < 5) {
      this.tell({ type: 'info', message: 'เชื่อมต่อข้อความสดใหม่ (เสียงยังบันทึกอยู่)' });
      setTimeout(() => {
        if (!this.finished && this.up === u) this.up = this.open(this.bytes / BPS);
      }, 1000);
    } else {
      this.up = undefined;
      this.tell({ type: 'info', message: 'ข้อความสดหยุดทำงาน แต่เสียงยังบันทึกอยู่ และจะถอดเสียงเต็มหลังกดหยุด' });
    }
  }

  private async finish(process: boolean) {
    if (this.finished) return;
    this.finished = true;

    // Typhoon: decode the last words, then go on
    if (this.ty) await this.ty.stop();
    if (this.sx) await this.sx.stop();

    // VISAI: let the last stream send its final text (up to 5 s)
    const last = this.up;
    if (last) {
      this.old.push(last);
      last.stop();
    }
    const deadline = Date.now() + 5000;
    while (this.old.some((u) => !u.ended && u.ws.readyState !== WebSocket.CLOSED) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 200));
    }
    for (const u of this.old) if (u.ws.readyState !== WebSocket.CLOSED) u.ws.terminate();

    if (this.out) {
      await new Promise<void>((r) => this.out!.end(() => r()));
      const fh = await fs.open(this.file, 'r+');
      await fh.write(wavHeader(this.bytes), 0, 44, 0);
      await fh.close();
    }

    const seconds = this.bytes / BPS;
    if (process && seconds >= 1 && this.options) {
      const job = this.jobs.create(
        { path: this.file, originalname: `บันทึกสด ${stamp()}.wav`, size: this.bytes + 44 },
        this.options,
        this.id,
      );
      log.log(`live ${this.id}: ${seconds.toFixed(0)} s -> job ${job.id}`);
      this.tell({ type: 'saved', jobId: job.id, seconds });
    } else {
      await fs.rm(this.file, { force: true });
      this.tell({ type: 'discarded' });
    }
    if (this.client.readyState === WebSocket.OPEN) this.client.close();
  }
}

/** Attach the live endpoint (ws://host/api/live) to the HTTP server. Only our own web page may connect. */
export function setupLive(server: Server, jobs: JobsService) {
  warmTyphoon();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  const allowed = cfg.origin.split(',').map((s) => s.trim());
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const path = (req.url ?? '').split('?')[0];
    if (path !== '/api/live' || !allowed.includes(req.headers.origin ?? '')) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => new LiveSession(ws, jobs).run());
  });
}
