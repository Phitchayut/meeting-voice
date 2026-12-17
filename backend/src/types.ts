export type Stage =
  | 'queued'
  | 'probing'
  | 'extracting'
  | 'diarizing'
  | 'splitting'
  | 'transcribing'
  | 'merging'
  | 'done'
  | 'error';

export type ModeKey = 'flash' | 'normal' | 'performance';

export interface JobOptions {
  lang: 'th' | 'en' | 'zh' | 'auto';
  mode: ModeKey;
  /** Model selected for this job on the MeetingFlow Worker, if enabled. */
  workerModel?: string;
  workerId?: string;
  workerName?: string;
  pnc: boolean;
  itn: boolean;
  partMinutes: number;
  /** words the speech server should spell this way (e.g. CPD, names) */
  wordBoost: string[];
  /** separate speakers (who spoke when) */
  diarize: boolean;
  /** 0 = let the system decide */
  numSpeakers: number;
  /** meeting agenda (วาระ), one title per item, may be empty */
  agenda?: string[];
  /** summary template to use by default */
  templateId?: string;
}

export interface PartInfo {
  index: number;
  start: number;
  end: number;
  status: 'pending' | 'running' | 'done' | 'error';
  attempts: number;
  elapsedMs?: number;
  warning?: string;
  error?: string;
}

export interface Seg {
  start: number;
  end: number;
  text: string;
  /** speaker id, null when unknown */
  speaker?: number | null;
  /** the machine's text, kept when a person edits the line */
  original?: string;
}

export interface Speaker {
  id: number;
  name: string;
}

export interface DiarSeg {
  start: number;
  end: number;
  speaker: number;
}

export interface JobView {
  id: string;
  fileName: string;
  sizeBytes: number;
  createdAt: number;
  finishedAt?: number;
  /** when work began (after waiting in the queue) */
  startedAt?: number;
  /** milliseconds spent in each step */
  timings?: { prepare?: number; diarize?: number; transcribe?: number; merge?: number };
  stage: Stage;
  percent: number;
  message: string;
  durationSec?: number;
  hasVideo?: boolean;
  notes: string[];
  options: JobOptions;
  parts: PartInfo[];
  error?: string;
  retryable?: boolean;
  /** where the text came from: our own transcription (default) or a Teams transcript */
  source?: 'audio' | 'teams';
  /** meeting documents attached (names and sizes; the text is in docs.json) */
  docs?: { name: string; chars: number }[];
}

export interface JobResult {
  durationSec: number;
  segments: Seg[];
  text: string;
  speakers: Speaker[];
  /** meeting agenda (วาระ); people can change it after the meeting */
  agenda?: string[];
  /** last time a person edited the transcript (ms) */
  editedAt?: number;
}
