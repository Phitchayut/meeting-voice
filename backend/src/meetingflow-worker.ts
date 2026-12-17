import { createReadStream } from 'fs';
import { readFile, stat } from 'fs/promises';
import { request } from 'https';
import { setTimeout } from 'timers/promises';
import { cfg } from './config';
import { Seg } from './types';
import { WorkerDestination, WORKER_MODEL_ID, workerDestinations } from './worker-destinations';

type Body = string | { file: string; size: number };

async function connect(destination: WorkerDestination) {
  const { url, token, tokenFile, caFile, caPem, tlsName } = destination;
  const base = new URL(url);
  if (base.protocol !== 'https:') throw new Error('MEETINGFLOW_WORKER_URL ต้องใช้ https');
  const secret = token?.trim() || (tokenFile ? (await readFile(tokenFile, 'utf8')).trim() : '');
  if (!secret) throw new Error('ยังไม่ได้ตั้ง MEETINGFLOW_WORKER_TOKEN หรือ MEETINGFLOW_WORKER_TOKEN_FILE');
  const certificate = caPem || (caFile ? await readFile(caFile) : undefined);

  return (method: string, path: string, signal: AbortSignal, body?: Body): Promise<string> => {
    const json = typeof body === 'string';
    const headers: Record<string, string | number> = { Authorization: `Bearer ${secret}` };
    if (body !== undefined) {
      headers['Content-Type'] = json ? 'application/json' : 'application/octet-stream';
      headers['Content-Length'] = json ? Buffer.byteLength(body) : body.size;
    }
    return new Promise((resolve, reject) => {
      const req = request(new URL(path, base), {
        method,
        ca: certificate,
        servername: tlsName || undefined,
        rejectUnauthorized: true,
        headers,
        signal,
      }, (res) => {
        res.setEncoding('utf8');
        let data = '';
        res.on('data', (chunk: string) => (data += chunk));
        res.on('error', reject);
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) resolve(data);
          else reject(Object.assign(new Error(`MeetingFlow Worker ตอบ HTTP ${status}`), { status }));
        });
      });
      req.on('error', reject);
      if (!body || json) {
        req.end(body);
      } else {
        const audio = createReadStream(body.file);
        audio.once('error', (err) => req.destroy(err));
        req.once('close', () => audio.destroy());
        audio.pipe(req);
      }
    });
  };
}

export async function probeWorker(destination: WorkerDestination): Promise<{ models: string[]; device?: string; reason?: string }> {
  try {
    const call = await connect(destination);
    const health = JSON.parse(await call('GET', '/health', AbortSignal.timeout(3000))) as { asr_models?: unknown; asr_device?: unknown };
    if (!Array.isArray(health.asr_models)) throw new Error('ปลายทางไม่ส่งรายการโมเดลของ MeetingFlow Worker');
    const models = [...new Set(health.asr_models.filter((value): value is string => typeof value === 'string' && WORKER_MODEL_ID.test(value)))];
    const device = health.asr_device === 'cuda' || health.asr_device === 'cpu' ? health.asr_device : undefined;
    return { models, device, reason: models.length ? undefined : 'ไม่มีโมเดลพร้อมใช้งาน' };
  } catch (e) {
    return { models: [], reason: e instanceof Error ? e.message : String(e) };
  }
}

export async function meetingFlowStatus(): Promise<{ ok: boolean; reason?: string }> {
  const destination = workerDestinations()[0];
  if (!destination) return { ok: false, reason: 'ยังไม่ได้ตั้งปลายทาง MeetingFlow Worker' };
  const { models, reason } = await probeWorker(destination);
  if (models.includes(destination.defaultModel)) return { ok: true };
  return { ok: false, reason: reason ?? `โมเดล ${destination.defaultModel} ยังไม่พร้อมบน ${destination.name}` };
}

export async function transcribeOnMeetingFlow(
  destination: WorkerDestination,
  file: string,
  name: string,
  model: string,
  words: string[],
  cancelled: AbortSignal,
): Promise<Seg[]> {
  const call = await connect(destination);
  const deadline = AbortSignal.timeout(cfg.meetingFlowWorker.timeoutS * 1000);
  const signal = AbortSignal.any([cancelled, deadline]);
  const path = `/jobs/${name}`;
  let startRequested = false;
  try {
    const { size } = await stat(file);
    try {
      await call('PUT', `${path}/input/audio.wav`, signal, { file, size });
    } catch (e) {
      // The worker returns 409 if this job already has its audio after a previous start.
      if ((e as { status?: number }).status !== 409) throw e;
    }
    const glossary = words.length ? Object.fromEntries(words.map((word) => [word, []])) : undefined;
    const body = JSON.stringify({ name, upload_id: 'audio.wav', worker_model: model, diarization: false, glossary });
    startRequested = true;
    await call('POST', path, signal, body);

    while (true) {
      const status = JSON.parse(await call('GET', path, signal)) as { running: boolean; exit_code: number | null };
      if (!status.running && status.exit_code !== null) {
        if (status.exit_code !== 0) throw new Error(`MeetingFlow Worker ถอดเสียงไม่สำเร็จ (exit code ${status.exit_code})`);
        break;
      }
      await setTimeout(1000, undefined, { signal });
    }
    const transcript = await call('GET', `${path}/files/transcript.jsonl`, signal);
    return transcript.trim()
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => {
        const { start, end, text } = JSON.parse(line) as Seg;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || typeof text !== 'string') {
          throw new Error('MeetingFlow Worker ส่งช่วงเวลาหรือข้อความที่ใช้ไม่ได้');
        }
        return { start, end, text };
      })
      .sort((a, b) => a.start - b.start || a.end - b.end);
  } catch (e) {
    if (cancelled.aborted && startRequested) {
      await call('POST', `${path}/stop`, AbortSignal.timeout(3000)).catch(() => undefined);
    }
    if (deadline.aborted && !cancelled.aborted) throw new Error('หมดเวลารอผลจาก MeetingFlow Worker');
    throw e;
  }
}
