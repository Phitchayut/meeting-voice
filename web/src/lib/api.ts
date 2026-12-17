export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000/api';

export type ModeKey = 'flash' | 'normal' | 'performance';

export interface Config {
  accept: string[];
  limits: {
    maxUploadMb: number;
    speechMaxAudioS: number;
    speechMaxBodyMb: number;
    speechDecodeTimeoutS: number;
    defaultPartMin: number;
    minPartMin: number;
    maxPartMin: number;
  };
  languages: { value: string; label: string }[];
  speech: { ok: boolean; live?: boolean; modes: Record<ModeKey, boolean>; error?: string };
  diarize: { ok: boolean; reason?: string };
  rules: string[];
}

export interface Options {
  lang: string;
  /** left out = the admin's choice in ตั้งค่าระบบ */
  mode?: ModeKey;
  workerId?: string;
  workerName?: string;
  workerModel?: string;
  pnc?: boolean;
  itn?: boolean;
  partMinutes?: number;
  /** words to spell this way, e.g. CPD */
  wordBoost: string[];
  diarize?: boolean;
  numSpeakers: number;
  /** meeting agenda (วาระ) */
  agenda?: string[];
  templateId?: string;
}

export interface Part {
  index: number;
  start: number;
  end: number;
  status: 'pending' | 'running' | 'done' | 'error';
  attempts: number;
  elapsedMs?: number;
  warning?: string;
  error?: string;
}

export type Stage = 'queued' | 'probing' | 'extracting' | 'diarizing' | 'splitting' | 'transcribing' | 'merging' | 'done' | 'error';

export interface Job {
  id: string;
  fileName: string;
  sizeBytes: number;
  stage: Stage;
  percent: number;
  message: string;
  durationSec?: number;
  hasVideo?: boolean;
  notes: string[];
  options: Options;
  parts: Part[];
  error?: string;
  retryable?: boolean;
  createdAt?: number;
  /** work began (after the queue) */
  startedAt?: number;
  finishedAt?: number;
  /** milliseconds per step */
  timings?: { prepare?: number; diarize?: number; transcribe?: number; merge?: number };
  /** status of the summary, when one ran since the backend started */
  summary?: 'idle' | 'running' | 'done' | 'error';
  /** 'teams' = made from a Teams transcript (no audio) */
  source?: 'audio' | 'teams';
  /** meeting documents attached */
  docs?: MeetingDocInfo[];
}

export interface MeetingDocInfo { name: string; chars: number }

export interface Seg {
  start: number;
  end: number;
  text: string;
  speaker?: number | null;
  /** the machine's text, when a person edited the line */
  original?: string;
}

export interface Speaker {
  id: number;
  name: string;
}

export interface Result {
  durationSec: number;
  segments: Seg[];
  text: string;
  speakers: Speaker[];
  agenda?: string[];
  editedAt?: number;
}

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const b = await res.json();
      msg = Array.isArray(b.message) ? b.message.join(', ') : (b.message ?? msg);
    } catch {
      /* keep status */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const getConfig = () => fetch(`${API}/config`, { cache: 'no-store' }).then((r) => json<Config>(r));
export const getJob = (id: string) => fetch(`${API}/jobs/${id}`, { cache: 'no-store' }).then((r) => json<Job>(r));
export const getResult = (id: string) => fetch(`${API}/jobs/${id}/result`, { cache: 'no-store' }).then((r) => json<Result>(r));
export const retryJob = (id: string) => fetch(`${API}/jobs/${id}/retry`, { method: 'POST' }).then((r) => json<Job>(r));
export const deleteJob = (id: string) => fetch(`${API}/jobs/${id}`, { method: 'DELETE' });
export const downloadUrl = (id: string, format: 'txt' | 'srt' | 'json', timestamps = true) =>
  `${API}/jobs/${id}/download?format=${format}&timestamps=${timestamps ? 1 : 0}`;

/** Upload with progress (fetch cannot report upload progress). */
export function uploadFile(
  file: File,
  o: Options,
  onProgress: (loaded: number, total: number) => void,
): { promise: Promise<{ id: string }>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<{ id: string }>((resolve, reject) => {
    const fd = new FormData();
    fd.append('lang', o.lang);
    if (o.mode) fd.append('mode', o.mode);
    if (o.workerId) fd.append('workerId', o.workerId);
    if (o.workerModel) fd.append('workerModel', o.workerModel);
    if (o.pnc !== undefined) fd.append('pnc', String(o.pnc));
    if (o.itn !== undefined) fd.append('itn', String(o.itn));
    if (o.partMinutes !== undefined) fd.append('partMinutes', String(o.partMinutes));
    fd.append('wordBoost', (o.wordBoost ?? []).join('\n'));
    fd.append('agenda', (o.agenda ?? []).join('\n'));
    if (o.templateId) fd.append('templateId', o.templateId);
    if (o.diarize !== undefined) fd.append('diarize', String(o.diarize));
    fd.append('numSpeakers', String(o.numSpeakers));
    fd.append('file', file); // file last so the fields are read first
    xhr.open('POST', `${API}/jobs`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onload = () => {
      try {
        const b = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(b);
        else reject(new Error(Array.isArray(b.message) ? b.message.join(', ') : (b.message ?? `อัปโหลดไม่สำเร็จ (${xhr.status})`)));
      } catch {
        reject(new Error(`อัปโหลดไม่สำเร็จ (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('เชื่อมต่อ API ไม่ได้ ตรวจว่าเปิด backend แล้ว'));
    xhr.onabort = () => reject(new Error('ยกเลิกการอัปโหลด'));
    xhr.send(fd);
  });
  return { promise, abort: () => xhr.abort() };
}

/** Send a form with upload progress; resolves with the JSON answer. */
function postForm<T>(path: string, fd: FormData, onProgress?: (loaded: number, total: number) => void): { promise: Promise<T>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    xhr.open('POST', `${API}${path}`);
    if (onProgress) xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded, e.total);
    xhr.onload = () => {
      try {
        const b = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(b as T);
        else reject(new Error(Array.isArray(b.message) ? b.message.join(', ') : (b.message ?? `ส่งไฟล์ไม่สำเร็จ (${xhr.status})`)));
      } catch {
        reject(new Error(`ส่งไฟล์ไม่สำเร็จ (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('เชื่อมต่อ API ไม่ได้ ตรวจว่าเปิด backend แล้ว'));
    xhr.onabort = () => reject(new Error('ยกเลิกการส่งไฟล์'));
    xhr.send(fd);
  });
  return { promise, abort: () => xhr.abort() };
}

/** A meeting from a Teams transcript (.docx / .vtt), with meeting documents if any. */
export function importTranscript(
  transcript: File,
  docs: File[],
  o: { agenda?: string[]; templateId?: string },
  onProgress?: (loaded: number, total: number) => void,
) {
  const fd = new FormData();
  fd.append('lang', 'th');
  fd.append('agenda', (o.agenda ?? []).join('\n'));
  if (o.templateId) fd.append('templateId', o.templateId);
  fd.append('transcript', transcript);
  for (const d of docs) fd.append('docs', d);
  return postForm<{ id: string; lines: number; speakers: number; agenda: string[] }>('/jobs/import', fd, onProgress);
}

/** Add meeting documents (agenda, papers). The agenda is filled from them when the meeting has none. */
export function addMeetingDocs(id: string, docs: File[]) {
  const fd = new FormData();
  for (const d of docs) fd.append('docs', d);
  return postForm<{ docs: MeetingDocInfo[]; agenda: string[]; agendaFilled: boolean }>(`/jobs/${id}/docs`, fd).promise;
}
export const listMeetingDocs = (id: string) => fetch(`${API}/jobs/${id}/docs`, { cache: 'no-store' }).then((r) => json<MeetingDocInfo[]>(r));
export const removeMeetingDoc = (id: string, name: string) =>
  fetch(`${API}/jobs/${id}/docs?name=${encodeURIComponent(name)}`, { method: 'DELETE' }).then((r) => json<{ docs: MeetingDocInfo[] }>(r));

export const fmtDur = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
};

export const fmtBytes = (b: number) => {
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
};

const send = (method: string, path: string, body?: unknown) =>
  fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => json<Result>(r));

export const renameSpeaker = (id: string, speakerId: number, name: string) => send('PATCH', `/jobs/${id}/speakers/${speakerId}`, { name });
export const addSpeaker = (id: string, name: string) => send('POST', `/jobs/${id}/speakers`, { name });
export const mergeSpeakers = (id: string, from: number, to: number) => send('POST', `/jobs/${id}/speakers/merge`, { from, to });
export const setSegmentSpeaker = (id: string, index: number, speaker: number | null) =>
  send('PATCH', `/jobs/${id}/segments/${index}`, { speaker });

export interface Summary {
  status: 'idle' | 'running' | 'done' | 'error';
  percent: number;
  message: string;
  text?: string;
  credits?: number;
  calls?: number;
  error?: string;
  startedAt?: number;
  /** the summary as parts a person can edit */
  data?: MeetingSummary;
  templateId?: string;
  templateName?: string;
  agenda?: string[];
  editedAt?: number;
  chat?: ChatMsg[];
}

export interface ActionItem { task: string; owner: string; due: string }
export interface AgendaSummary { no: string; title: string; discussion: string[]; resolution: string; actions: ActionItem[] }
export interface MeetingSummary {
  kind: 'agenda' | 'topic';
  title?: string;
  when?: string;
  place?: string;
  overview: string;
  attendees: string[];
  agendas: AgendaSummary[];
  sections: { title: string; items: string[] }[];
}

export const listJobs = () => fetch(`${API}/jobs`, { cache: 'no-store' }).then((r) => json<Job[]>(r));
export const cancelSummary = (id: string) => fetch(`${API}/jobs/${id}/summary`, { method: 'DELETE' }).then((r) => json<Summary>(r));

// ---- transcript editing (every call returns the whole updated result) ----
export const editSegment = (id: string, index: number, b: { text?: string; speaker?: number | null; revert?: boolean }) =>
  send('PATCH', `/jobs/${id}/segments/${index}`, b);
export const splitSegment = (id: string, index: number, at: number, speakerAfter?: number | null) =>
  send('POST', `/jobs/${id}/segments/${index}/split`, speakerAfter === undefined ? { at } : { at, speakerAfter });
export const mergeUp = (id: string, index: number) => send('POST', `/jobs/${id}/segments/${index}/merge-up`);
export const deleteSegment = (id: string, index: number) => send('DELETE', `/jobs/${id}/segments/${index}`);
export const moveSegments = (id: string, indices: number[], speaker: number | null) =>
  send('POST', `/jobs/${id}/segments/move`, { indices, speaker });
export const replaceAll = (id: string, find: string, replace: string, matchCase: boolean) =>
  fetch(`${API}/jobs/${id}/replace`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ find, replace, matchCase }),
  }).then((r) => json<Result & { replaced: number }>(r));

export const getSummary = (id: string) => fetch(`${API}/jobs/${id}/summary`, { cache: 'no-store' }).then((r) => json<Summary>(r));
const sendJson = <T,>(method: string, path: string, body?: unknown) =>
  fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => json<T>(r));

export const startSummary = (id: string, templateId?: string) => sendJson<Summary>('POST', `/jobs/${id}/summary`, { templateId });
export const updateSummary = (id: string, data: MeetingSummary) => sendJson<Summary>('PUT', `/jobs/${id}/summary`, { data });
export const setAgenda = (id: string, items: string[]) => sendJson<Result>('PUT', `/jobs/${id}/agenda`, { items });

// ---- summary templates ----
export interface Template {
  id: string;
  name: string;
  note: string;
  tone: 'ทางการ' | 'กันเอง';
  byAgenda: boolean;
  attendees: boolean;
  sections: string[];
  instructions: string;
  /** name who said what in the summary (usually off) */
  speakers: boolean;
  /** Word file look */
  layout: 'standard' | 'tonnamm';
  isDefault?: boolean;
}
export const listTemplates = () => fetch(`${API}/templates`, { cache: 'no-store' }).then((r) => json<Template[]>(r));
export const createTemplate = (t: Partial<Template>) => sendJson<Template>('POST', '/templates', t);
export const updateTemplate = (id: string, t: Partial<Template>) => sendJson<Template>('PUT', `/templates/${id}`, t);
export const setDefaultTemplate = (id: string) => sendJson<Template[]>('POST', `/templates/${id}/default`);
export const deleteTemplate = (id: string) => sendJson<{ ok: boolean }>('DELETE', `/templates/${id}`);
export const summaryDownloadUrl = (id: string, format: 'md' | 'docx' = 'md') =>
  `${API}/jobs/${id}/summary/download${format === 'docx' ? '?format=docx' : ''}`;

// ---- chat to change the summary (kiro-cli) ----
export interface ChatMsg { role: 'user' | 'ai'; text: string; at: number; changed?: boolean }
export interface ChatAnswer { reply: string; data?: MeetingSummary; chat: ChatMsg[]; credits: number }
export const chatSummary = (id: string, message: string, data?: MeetingSummary) =>
  sendJson<ChatAnswer>('POST', `/jobs/${id}/summary/chat`, { message, data });
export const clearSummaryChat = (id: string) => sendJson<Summary>('DELETE', `/jobs/${id}/summary/chat`);

// ---- system settings (engines / models) ----
export type EngineKind = 'live' | 'file' | 'diarize' | 'summary';
export interface Engine {
  id: string;
  kind: EngineKind;
  name: string;
  vendor: string;
  where: 'local' | 'cloud';
  paid: boolean;
  note: string;
  keyEnv?: string;
  status: 'ready' | 'not-ready' | 'planned';
  reason?: string;
}
export interface SystemSettings {
  liveEngine: string;
  fileEngine: string;
  fileQuality: ModeKey;
  diarizeEngine: string;
  summaryEngine: string;
  partMinutes: number;
  updatedAt?: number;
}
export const getSystemSettings = () =>
  fetch(`${API}/settings`, { cache: 'no-store' }).then((r) => json<{ settings: SystemSettings; engines: Engine[] }>(r));
export const putSystemSettings = (s: Partial<SystemSettings>) =>
  sendJson<{ settings: SystemSettings; engines: Engine[] }>('PUT', '/settings', s);

export interface WorkerChoice {
  id: string;
  name: string;
  models: string[];
  defaultModel: string;
  device?: 'cpu' | 'cuda';
  reason?: string;
}

export interface WorkerSettings extends WorkerChoice {
  url: string;
  tlsName?: string;
  fromEnvironment: boolean;
  hasToken: boolean;
  hasCa: boolean;
}

export interface WorkerSettingsDraft {
  id?: string;
  name: string;
  url: string;
  tlsName: string;
  defaultModel: string;
  token: string;
  caPem: string;
  clearCa: boolean;
}

export const getWorkers = () =>
  fetch(`${API}/workers`, { cache: 'no-store' }).then((r) => json<{ workers: WorkerChoice[]; visaiOk: boolean }>(r));
export const getWorkerSettings = () =>
  fetch(`${API}/settings/workers`, { cache: 'no-store' }).then((r) => json<WorkerSettings[]>(r));
export const putWorkerSettings = (worker: WorkerSettingsDraft) =>
  sendJson<WorkerSettings[]>('PUT', '/settings/workers', worker);
