/**
 * System settings chosen in หลังบ้าน > ตั้งค่าระบบ, saved in data/settings.json.
 * Also the list of engines (models / services) for each job. Only engines with status "ready"
 * can be picked; the others are listed so the admin sees what can be added later.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { cfg } from './config';

export type EngineKind = 'live' | 'file' | 'diarize' | 'summary';
export type EngineStatus = 'ready' | 'not-ready' | 'planned';

export interface Engine {
  id: string;
  kind: EngineKind;
  name: string;
  vendor: string;
  where: 'local' | 'cloud';
  paid: boolean;
  note: string;
  /** env var for the API key, for cloud engines */
  keyEnv?: string;
  status: EngineStatus;
  /** why it is not ready */
  reason?: string;
}

export interface Settings {
  liveEngine: string;
  fileEngine: string;
  /** VISAI quality: flash / normal / performance */
  fileQuality: 'flash' | 'normal' | 'performance';
  diarizeEngine: string;
  summaryEngine: string;
  partMinutes: number;
  updatedAt?: number;
}

const DEFAULTS: Settings = {
  // default live draft: VISAI ctc-stream (LIVE_ENGINE=typhoon switches it back)
  liveEngine: (process.env.LIVE_ENGINE ?? 'visai').toLowerCase() === 'typhoon' ? 'typhoon' : 'visai-stream',
  fileEngine: 'visai',
  fileQuality: 'normal',
  diarizeEngine: 'sherpa',
  summaryEngine: 'kiro',
  partMinutes: cfg.defaultPartMin,
};

type Base = Omit<Engine, 'status' | 'reason'>;

/* What each engine is. Cloud engines send meeting audio or text out of the organization. */
const CATALOG: Base[] = [
  // live (draft text while recording)
  { id: 'typhoon', kind: 'live', name: 'Typhoon ASR Real-time', vendor: 'SCB 10X', where: 'local', paid: false, note: 'ทำมาเพื่อภาษาไทยแบบสด เบา ไม่จำกัดเวลา' },
  { id: 'visai-stream', kind: 'live', name: 'VISAI ctc-stream', vendor: 'VISAI', where: 'local', paid: false, note: 'ต้องเปิดโมเดลสดใน Docker (ใช้ RAM เพิ่ม) ต่อใหม่ทุก 11.5 นาที' },
  { id: 'soniox-rt', kind: 'live', name: 'Soniox Real-time', vendor: 'Soniox', where: 'cloud', paid: true, note: 'บอกคนพูดได้ระหว่างประชุม ราว 0.18 ดอลลาร์ต่อชั่วโมง เสียงถูกส่งออกไป Soniox', keyEnv: 'SONIOX_API_KEY' },
  { id: 'deepgram-rt', kind: 'live', name: 'Deepgram (สด)', vendor: 'Deepgram', where: 'cloud', paid: true, note: 'ช้ากว่า 0.3 วินาที บอกคนพูดได้', keyEnv: 'DEEPGRAM_API_KEY' },
  { id: 'aws-transcribe-rt', kind: 'live', name: 'Amazon Transcribe Streaming', vendor: 'AWS', where: 'cloud', paid: true, note: 'ใช้บัญชี AWS ขององค์กร', keyEnv: 'AWS_REGION' },

  // file (full transcript)
  { id: 'visai', kind: 'file', name: 'VISAI OpenSpeech', vendor: 'VISAI', where: 'local', paid: false, note: 'ใช้อยู่ตอนนี้ เลือกความแม่นได้ 3 ระดับ' },
  { id: 'meetingflow-worker', kind: 'file', name: 'MeetingFlow Worker', vendor: 'MeetingFlow', where: 'local', paid: false, note: `ถอดไฟล์บนเครื่อง Worker ด้วย ${cfg.meetingFlowWorker.model}` },
  { id: 'typhoon-file', kind: 'file', name: 'Typhoon ASR Real-time (ไฟล์)', vendor: 'SCB 10X', where: 'local', paid: false, note: 'เร็วมาก ใช้ RAM น้อย' },
  { id: 'lomasub', kind: 'file', name: 'Lomasub-open', vendor: 'Lomasub', where: 'local', paid: false, note: 'เจ้าของบอกว่าแม่นที่สุดในกลุ่มโมเดลเปิดภาษาไทย' },
  { id: 'elevenlabs-scribe', kind: 'file', name: 'ElevenLabs Scribe', vendor: 'ElevenLabs', where: 'cloud', paid: true, note: 'เจ้าของบอกว่าผิด 3.1% บนชุดทดสอบภาษาไทย แยกคนพูดได้', keyEnv: 'ELEVENLABS_API_KEY' },
  { id: 'soniox-file', kind: 'file', name: 'Soniox', vendor: 'Soniox', where: 'cloud', paid: true, note: 'ถอดเสียงและแยกคนพูดในตัว', keyEnv: 'SONIOX_API_KEY' },
  { id: 'gemini-transcribe', kind: 'file', name: 'Gemini Transcribe', vendor: 'Google', where: 'cloud', paid: true, note: 'ตัวถอดเสียงรุ่นใหม่ของ Google', keyEnv: 'GEMINI_API_KEY' },
  { id: 'assemblyai', kind: 'file', name: 'AssemblyAI', vendor: 'AssemblyAI', where: 'cloud', paid: true, note: 'ราคาต่อชั่วโมงต่ำ แยกคนพูดได้', keyEnv: 'ASSEMBLYAI_API_KEY' },

  // diarization (who spoke when)
  { id: 'sherpa', kind: 'diarize', name: 'sherpa-onnx (pyannote + TitaNet)', vendor: 'k2-fsa', where: 'local', paid: false, note: 'ใช้อยู่ตอนนี้' },
  { id: 'off', kind: 'diarize', name: 'ไม่แยกคนพูด', vendor: '-', where: 'local', paid: false, note: 'เร็วขึ้นราว 2 นาทีต่อ 30 นาที' },
  { id: 'diarizen', kind: 'diarize', name: 'DiariZen', vendor: 'BUT', where: 'local', paid: false, note: 'งานวิจัยกลางพบว่าแม่นเป็นอันดับ 2' },
  { id: 'pyannoteai', kind: 'diarize', name: 'pyannoteAI Precision', vendor: 'pyannoteAI', where: 'cloud', paid: true, note: 'งานวิจัยกลางพบว่าแม่นที่สุด', keyEnv: 'PYANNOTEAI_API_KEY' },

  // summary
  { id: 'kiro', kind: 'summary', name: 'Kiro (kiro-cli)', vendor: 'Kiro', where: 'cloud', paid: true, note: 'ใช้อยู่ตอนนี้ ใช้เครดิตบัญชี Kiro' },
  { id: 'gemini', kind: 'summary', name: 'Gemini', vendor: 'Google', where: 'cloud', paid: true, note: 'รับข้อความยาวได้มากในครั้งเดียว', keyEnv: 'GEMINI_API_KEY' },
  { id: 'claude', kind: 'summary', name: 'Claude', vendor: 'Anthropic', where: 'cloud', paid: true, note: 'เขียนสรุปภาษาไทยได้ดี', keyEnv: 'ANTHROPIC_API_KEY' },
  { id: 'openai', kind: 'summary', name: 'GPT', vendor: 'OpenAI', where: 'cloud', paid: true, note: '', keyEnv: 'OPENAI_API_KEY' },
];

/** Engines this system can really run today. Everything else is "planned". */
const WIRED = new Set(['typhoon', 'visai-stream', 'soniox-rt', 'visai', 'meetingflow-worker', 'sherpa', 'off', 'kiro']);

export interface Checks {
  typhoon: { ok: boolean; reason?: string };
  diarize: { ok: boolean; reason?: string };
  speechOk: boolean;
  speechLive: boolean;
  meetingFlow: { ok: boolean; reason?: string };
}

export function engines(c: Checks): Engine[] {
  return CATALOG.map((e) => {
    if (!WIRED.has(e.id)) return { ...e, status: 'planned' as const, reason: 'ยังไม่ได้เชื่อมต่อ' };
    let reason: string | undefined;
    if (e.id === 'typhoon' && !c.typhoon.ok) reason = c.typhoon.reason;
    if (e.id === 'sherpa' && !c.diarize.ok) reason = c.diarize.reason;
    if (e.id === 'visai' && !c.speechOk) reason = 'เชื่อมต่อเซิร์ฟเวอร์ถอดเสียง (Docker) ไม่ได้';
    if (e.id === 'meetingflow-worker' && !c.meetingFlow.ok) reason = c.meetingFlow.reason ?? 'เชื่อมต่อ MeetingFlow Worker ไม่ได้';
    if (e.id === 'visai-stream' && !c.speechLive) reason = 'Docker ยังไม่ได้เปิดโมเดลสด (STREAM_MODEL_REPO)';
    if (e.keyEnv && !process.env[e.keyEnv]) reason = `ยังไม่ได้ตั้ง ${e.keyEnv}`;
    return { ...e, status: reason ? ('not-ready' as const) : ('ready' as const), reason };
  });
}

const file = () => join(cfg.dataDir, 'settings.json');
let cache: Settings | null = null;

export function getSettings(): Settings {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...(JSON.parse(readFileSync(file(), 'utf8')) as Partial<Settings>) };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

/** Check and save. `list` is engines() of now, so a choice must be "ready" (or unchanged). */
export function saveSettings(b: Partial<Settings>, list: Engine[]): Settings {
  const cur = getSettings();
  const next: Settings = { ...cur };
  const pick = (key: 'liveEngine' | 'fileEngine' | 'diarizeEngine' | 'summaryEngine', kind: EngineKind) => {
    const v = b[key];
    if (v === undefined || v === cur[key]) return;
    const e = list.find((x) => x.id === v && x.kind === kind);
    if (!e) throw new Error(`ไม่รู้จักตัวเลือก ${v}`);
    if (e.status !== 'ready') throw new Error(`${e.name} ยังใช้ไม่ได้: ${e.reason ?? ''}`.trim());
    next[key] = v;
  };
  pick('liveEngine', 'live');
  pick('fileEngine', 'file');
  pick('diarizeEngine', 'diarize');
  pick('summaryEngine', 'summary');
  if (b.fileQuality !== undefined) {
    if (!['flash', 'normal', 'performance'].includes(b.fileQuality)) throw new Error('ความแม่นต้องเป็น flash, normal หรือ performance');
    next.fileQuality = b.fileQuality;
  }
  if (b.partMinutes !== undefined) {
    const n = Math.round(Number(b.partMinutes));
    if (!Number.isFinite(n) || n < cfg.minPartMin || n > 57) throw new Error('ความยาวต่อท่อนต้องอยู่ระหว่าง 1-57 นาที');
    next.partMinutes = n;
  }
  next.updatedAt = Date.now();
  if (!existsSync(cfg.dataDir)) mkdirSync(cfg.dataDir, { recursive: true });
  writeFileSync(file(), JSON.stringify(next, null, 2));
  cache = next;
  return next;
}
