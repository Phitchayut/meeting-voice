import { cfg, maxPartSeconds } from './config';
import { diarizeAvailable } from './diarize';
import { getSettings } from './settings';
import { JobOptions, ModeKey } from './types';
import { workerDestinations } from './worker-destinations';

const LANGS = ['th', 'en', 'zh', 'auto'];
const MODES: ModeKey[] = ['flash', 'normal', 'performance'];

const bool = (v: unknown) => v === true || v === 'true';
/** a live stream takes up to 100 phrases; use the same cap for files */
const MAX_WORDS = 100;

/** Check and clean job options from a form or a JSON message. Throws Error with a Thai message. */
export function parseOptions(body: Record<string, unknown>, source: 'audio' | 'teams' = 'audio'): JobOptions {
  // what is not sent comes from หลังบ้าน > ตั้งค่าระบบ
  const s = getSettings();
  const given = (v: unknown) => v !== undefined && v !== null && v !== '';
  const mode = String(given(body.mode) ? body.mode : s.fileQuality) as ModeKey;
  const useWorker = source === 'audio' && s.fileEngine === 'meetingflow-worker';
  const worker = useWorker ? workerDestinations()[0] : undefined;
  const lang = String(body.lang ?? 'th');
  if (!MODES.includes(mode)) throw new Error('mode ต้องเป็น flash, normal หรือ performance');
  if (!LANGS.includes(lang)) throw new Error('lang ต้องเป็น th, en, zh หรือ auto');

  const maxMin = Math.floor(maxPartSeconds() / 60);
  const part = Number(given(body.partMinutes) ? body.partMinutes : s.partMinutes);
  const partMinutes = Math.min(maxMin, Math.max(cfg.minPartMin, Number.isFinite(part) ? Math.round(part) : cfg.defaultPartMin));

  // one phrase per line (form) or a list (JSON); the speech server takes up to 50 characters each
  const rawWords = Array.isArray(body.wordBoost) ? body.wordBoost : String(body.wordBoost ?? '').split(/\r?\n/);
  const wordBoost = [...new Set(rawWords.map((w) => String(w).trim()).filter(Boolean))];
  if (wordBoost.length > MAX_WORDS) throw new Error(`คำเฉพาะใส่ได้ไม่เกิน ${MAX_WORDS} คำ`);
  const tooLong = wordBoost.find((w) => w.length > 50);
  if (tooLong) throw new Error(`คำเฉพาะยาวเกิน 50 ตัวอักษร: ${tooLong.slice(0, 20)}...`);

  return {
    lang: lang as JobOptions['lang'],
    mode,
    workerId: worker?.id,
    workerName: worker?.name,
    workerModel: worker?.defaultModel ?? (useWorker ? cfg.meetingFlowWorker.model : undefined),
    pnc: (given(body.pnc) ? bool(body.pnc) : true) && mode !== 'flash',
    itn: bool(body.itn) && mode !== 'flash',
    partMinutes,
    wordBoost,
    // an admin "off" wins over the form
    diarize: (given(body.diarize) ? bool(body.diarize) : true) && s.diarizeEngine !== 'off' && diarizeAvailable().ok,
    numSpeakers: Math.min(20, Math.max(0, Math.round(Number(body.numSpeakers) || 0))),
    agenda: parseAgenda(body.agenda),
    templateId: typeof body.templateId === 'string' && body.templateId ? body.templateId.slice(0, 80) : undefined,
  };
}

/** Agenda items: a list (JSON) or one per line (form). Leading "1." / "วาระที่ 1" numbers are removed. */
export function parseAgenda(v: unknown): string[] {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(/\r?\n/);
  const items = raw
    .map((x) => String(x).replace(/^\s*(วาระที่\s*)?\d+(\.\d+)?[.)]?\s*/, '').trim().slice(0, 200))
    .filter(Boolean);
  if (items.length > 30) throw new Error('วาระใส่ได้ไม่เกิน 30 ข้อ');
  return items;
}
