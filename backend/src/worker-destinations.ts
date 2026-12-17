import { randomUUID, X509Certificate } from 'crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { cfg } from './config';

export interface WorkerDestination {
  id: string;
  name: string;
  url: string;
  defaultModel: string;
  tlsName?: string;
  token?: string;
  tokenFile?: string;
  caPem?: string;
  caFile?: string;
  fromEnvironment?: boolean;
}

export const WORKER_MODEL_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function storedWorkers(): WorkerDestination[] {
  try {
    return JSON.parse(readFileSync(join(cfg.dataDir, 'workers.json'), 'utf8')) as WorkerDestination[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

export function workerDestinations(): WorkerDestination[] {
  const { url, token, tokenFile, ca, tlsName, model, name } = cfg.meetingFlowWorker;
  const stored = storedWorkers();
  if (!url) return stored;
  return [{ id: 'environment', name, url, token, tokenFile, caFile: ca, tlsName, defaultModel: model, fromEnvironment: true }, ...stored];
}

export function saveWorkerDestination(input: Record<string, unknown>): WorkerDestination {
  const workers = storedWorkers();
  const existing = input.id === undefined ? undefined : workers.find((worker) => worker.id === input.id);
  if (input.id !== undefined && !existing) throw new Error('ไม่พบปลายทางที่แก้ไขได้');
  const field = (key: string, max: number) => {
    const value = input[key] ?? '';
    if (typeof value !== 'string' || value.length > max) throw new Error(`ค่า ${key} ใช้ไม่ได้`);
    return value.trim();
  };
  const name = field('name', 100);
  if (!name) throw new Error('กรอกชื่อปลายทาง');
  const rawUrl = field('url', 2048);
  let endpoint: URL;
  try {
    endpoint = new URL(rawUrl);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/') {
      throw new Error();
    }
  } catch {
    throw new Error('ใช้ URL แบบ HTTPS ที่ระบุเฉพาะชื่อโฮสต์และพอร์ต');
  }
  const url = endpoint.origin;
  const changed = existing?.url !== url;
  const tlsName = field('tlsName', 253);
  if (tlsName && !/^[a-z0-9.-]+$/i.test(tlsName)) throw new Error('ชื่อ TLS ต้องเป็นชื่อ DNS');
  const defaultModel = field('defaultModel', 64) || cfg.meetingFlowWorker.model;
  if (!WORKER_MODEL_ID.test(defaultModel)) throw new Error('รหัสโมเดลเริ่มต้นใช้ไม่ได้');

  const token = field('token', 4096) || (!changed ? existing?.token : undefined);
  if (!token || !/^[\x21-\x7e]+$/.test(token)) throw new Error('กรอก Worker token สำหรับ URL นี้');
  let caPem = field('caPem', 24000) || (!changed ? existing?.caPem : undefined);
  if (input.clearCa === true) caPem = undefined;
  if (caPem) {
    try {
      new X509Certificate(caPem);
    } catch {
      throw new Error('ใบรับรอง CA ต้องเป็น PEM ที่ถูกต้อง');
    }
  }
  const next: WorkerDestination = { id: existing?.id ?? randomUUID(), name, url, tlsName, token, caPem, defaultModel };
  const updated = existing ? workers.map((worker) => worker.id === next.id ? next : worker) : [...workers, next];
  const file = join(cfg.dataDir, 'workers.json');
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(updated, null, 2), { mode: 0o600, flag: 'wx' });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
  return next;
}
