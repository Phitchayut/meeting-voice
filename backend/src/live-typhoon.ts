/**
 * Live draft text with Typhoon ASR Real-time (runs on this machine, no Docker, no time limit per stream).
 * One shared worker process (live-typhoon-worker.js) holds the model; each live session is a "feed".
 */
import { ChildProcess, fork } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { cfg } from './config';
import { sonioxAvailable } from './live-soniox';
import { getSettings } from './settings';

const log = new Logger('LiveTyphoon');
const FILES = ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', 'silero_vad.onnx'];

export function typhoonAvailable(): { ok: boolean; reason?: string } {
  const miss = FILES.find((f) => !existsSync(join(cfg.typhoonDir, f)));
  if (miss) return { ok: false, reason: `ไม่พบไฟล์โมเดล Typhoon: ${miss}` };
  if (!existsSync(cfg.typhoonWorker)) return { ok: false, reason: 'ไม่พบ live-typhoon-worker.js' };
  try {
    require.resolve('sherpa-onnx-node');
  } catch {
    return { ok: false, reason: 'ยังไม่ได้ติดตั้ง sherpa-onnx-node' };
  }
  return { ok: true };
}

export type LiveEngine = 'typhoon' | 'visai' | 'soniox';
export const LIVE_NAMES: Record<LiveEngine, string> = {
  typhoon: 'Typhoon ASR Real-time',
  visai: 'VISAI ctc-stream',
  soniox: 'Soniox Real-time',
};

/** Which engine makes the live draft: 'typhoon' (default when its files are there), 'visai' or 'soniox'. */
export function liveEngine(): LiveEngine {
  // chosen in หลังบ้าน > ตั้งค่าระบบ
  const s = getSettings().liveEngine;
  if (s === 'visai-stream') return 'visai';
  if (s === 'soniox-rt' && sonioxAvailable().ok) return 'soniox';
  return typhoonAvailable().ok ? 'typhoon' : 'visai';
}

type Msg = { type: string; sid?: string; start?: number; text?: string; error?: string };
interface Handlers {
  onPartial: (start: number, text: string) => void;
  onCommit: (start: number, text: string) => void;
  onError: (msg: string) => void;
  onClosed: () => void;
}

let worker: ChildProcess | null = null;
let ready: Promise<void> | null = null;
const feeds = new Map<string, Handlers>();

function getWorker(): Promise<ChildProcess> {
  if (worker && ready) return ready.then(() => worker!);
  const w = fork(cfg.typhoonWorker, [], {
    serialization: 'advanced', // Buffers go through as they are
    windowsHide: true,
    env: { ...process.env, TYPHOON_DIR: cfg.typhoonDir, LIVE_THREADS: String(cfg.liveThreads) },
  });
  worker = w;
  ready = new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('โหลดโมเดล Typhoon ไม่ทันเวลา')), 60_000);
    w.on('message', (m: Msg) => {
      if (m.type === 'ready') {
        clearTimeout(t);
        log.log('Typhoon worker ready');
        resolve();
        return;
      }
      if (m.type === 'error' && !m.sid) {
        clearTimeout(t);
        reject(new Error(m.error));
        return;
      }
      const h = m.sid ? feeds.get(m.sid) : undefined;
      if (!h) return;
      if (m.type === 'partial') h.onPartial(m.start ?? 0, m.text ?? '');
      else if (m.type === 'commit') h.onCommit(m.start ?? 0, m.text ?? '');
      else if (m.type === 'error') h.onError(m.error ?? 'error');
      else if (m.type === 'closed') {
        feeds.delete(m.sid!);
        h.onClosed();
      }
    });
  });
  w.on('exit', (code) => {
    log.warn(`Typhoon worker stopped (exit ${code})`);
    worker = null;
    ready = null;
    for (const [sid, h] of feeds) {
      h.onError('ตัวฟังเสียงสดหยุดทำงาน เสียงยังบันทึกอยู่');
      h.onClosed();
      feeds.delete(sid);
    }
  });
  return ready.then(() => w);
}

/** Load the model when the backend starts, so the first recording does not wait. */
export function warmTyphoon() {
  if (liveEngine() !== 'typhoon') return;
  getWorker().catch((e) => log.warn(`Typhoon warm-up: ${e instanceof Error ? e.message : e}`));
}

export class TyphoonFeed {
  private w: ChildProcess | null = null;
  private queue: Buffer[] = [];
  private closed: Promise<void>;
  private resolveClosed!: () => void;
  private stopping = false;

  constructor(
    readonly sid: string,
    h: Omit<Handlers, 'onClosed'>,
  ) {
    this.closed = new Promise((r) => (this.resolveClosed = r));
    feeds.set(sid, { ...h, onClosed: () => this.resolveClosed() });
    getWorker()
      .then((w) => {
        this.w = w;
        w.send({ type: 'open', sid });
        for (const b of this.queue) w.send({ type: 'audio', sid, pcm: b });
        this.queue = [];
        if (this.stopping) w.send({ type: 'close', sid });
      })
      .catch((e) => {
        h.onError(e instanceof Error ? e.message : String(e));
        feeds.delete(sid);
        this.resolveClosed();
      });
  }

  send(buf: Buffer) {
    if (this.stopping) return;
    if (this.w?.connected) this.w.send({ type: 'audio', sid: this.sid, pcm: buf });
    else this.queue.push(buf);
  }

  /** Flush the last words and wait for them (at most `ms`). */
  async stop(ms = 8000) {
    if (!this.stopping) {
      this.stopping = true;
      if (this.w?.connected) this.w.send({ type: 'close', sid: this.sid });
    }
    await Promise.race([this.closed, new Promise((r) => setTimeout(r, ms))]);
    feeds.delete(this.sid);
  }
}
