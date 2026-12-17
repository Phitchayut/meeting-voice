import { join } from 'path';

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

export const cfg = {
  port: num(process.env.PORT, 4000),
  /** 127.0.0.1 on a PC; 0.0.0.0 inside Docker (the published port is bound to 127.0.0.1 on the host by compose) */
  host: process.env.HOST ?? '127.0.0.1',
  origin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:3200,http://127.0.0.1:3200',
  speechUrl: (process.env.SPEECH_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, ''),
  speechKey: process.env.SPEECH_API_KEY ?? '',
  speechMaxAudioS: num(process.env.SPEECH_MAX_AUDIO_S, 3600),
  speechMaxBodyMb: num(process.env.SPEECH_MAX_BODY_MB, 1024),
  speechDecodeTimeoutS: 300,
  meetingFlowWorker: {
    name: process.env.MEETINGFLOW_WORKER_NAME || 'MeetingFlow Worker',
    url: process.env.MEETINGFLOW_WORKER_URL ?? '',
    token: process.env.MEETINGFLOW_WORKER_TOKEN ?? '',
    tokenFile: process.env.MEETINGFLOW_WORKER_TOKEN_FILE ?? '',
    ca: process.env.MEETINGFLOW_WORKER_CA ?? '',
    tlsName: process.env.MEETINGFLOW_WORKER_TLS_NAME ?? '',
    model: process.env.MEETINGFLOW_WORKER_MODEL || 'openthai-tdt',
    timeoutS: Math.round(Math.max(1, num(process.env.MEETINGFLOW_WORKER_TIMEOUT_S, 1800))),
  },
  maxUploadMb: num(process.env.MAX_UPLOAD_MB, 8192),
  dataDir: process.env.DATA_DIR ?? join(process.cwd(), 'data'),
  ffmpeg: process.env.FFMPEG_PATH ?? 'ffmpeg',
  ffprobe: process.env.FFPROBE_PATH ?? 'ffprobe',
  // Speaker separation (sherpa-onnx, runs inside this machine)
  diarSegModel: process.env.DIAR_SEG_MODEL ?? join(process.cwd(), 'models', 'sherpa-onnx-pyannote-segmentation-3-0', 'model.onnx'),
  diarEmbModel: process.env.DIAR_EMB_MODEL ?? join(process.cwd(), 'models', 'nemo_en_titanet_small.onnx'),
  diarWorker: join(__dirname, '..', 'diarize-worker.js'),
  diarThreads: num(process.env.DIAR_THREADS, 4),
  /** larger = fewer speakers. Used only when the number of speakers is not given. */
  diarThreshold: num(process.env.DIAR_THRESHOLD, 0.8),
  /** a "speaker" who talks less than this share of all speech is treated as noise (0.03 = 3%) */
  diarMinShare: num(process.env.DIAR_MIN_SHARE, 0.03),
  /** kill diarization after base + factor x audio length (seconds); 30 min of audio normally takes 2-4 min */
  diarTimeoutBaseS: num(process.env.DIAR_TIMEOUT_BASE_S, 300),
  diarTimeoutFactor: num(process.env.DIAR_TIMEOUT_FACTOR, 0.5),
  // Meeting summary through kiro-cli (the transcript text is sent to Kiro)
  /** longest live recording (seconds); about 115 MB of WAV per hour */
  liveMaxS: num(process.env.LIVE_MAX_S, 4 * 3600),
  /** start a fresh speech-server stream before its 720 s limit */
  liveRotateS: num(process.env.LIVE_ROTATE_S, 690),
  /** live draft engine: 'typhoon' (on this machine, default) or 'visai' (speech server ctc-stream) */
  liveEngine: (process.env.LIVE_ENGINE ?? 'typhoon').toLowerCase(),
  typhoonDir: process.env.TYPHOON_DIR ?? join(process.cwd(), 'models', 'typhoon-asr-realtime'),
  typhoonWorker: join(__dirname, '..', 'live-typhoon-worker.js'),
  liveThreads: num(process.env.LIVE_THREADS, 2),
  kiroCli: process.env.KIRO_CLI_PATH ?? 'kiro-cli',
  kiroModel: process.env.KIRO_MODEL ?? '',
  kiroTimeoutS: num(process.env.KIRO_TIMEOUT_S, 240),
  /** characters of transcript per kiro-cli call (a Windows command line holds about 32,000) */
  kiroChunkChars: num(process.env.KIRO_CHUNK_CHARS, 16000),
  /** characters of meeting documents (agenda, papers) added to the final summary prompt */
  kiroDocChars: num(process.env.KIRO_DOC_CHARS, 40000),
  defaultPartMin: 30,
  minPartMin: 1,
  /** 16 kHz mono 16-bit PCM = 32,000 bytes per second */
  wavBytesPerSec: 32000,
  /** how far from an even cut we look for a pause (seconds) */
  silenceSearchS: 60,
};

export const ACCEPT_EXT = [
  'wav', 'flac', 'ogg', 'opus', 'mp3', 'm4a', 'aac', 'aiff', 'aif', 'caf', 'amr', 'wma',
  'mp4', 'm4v', 'mov', 'mkv', 'webm', '3gp', 'avi', 'wmv', 'flv', 'ts',
];

/** Longest part we will send (seconds): inside the audio limit and the upload size limit, with room to spare. */
export function maxPartSeconds(): number {
  const byAudio = cfg.speechMaxAudioS - 180;
  const byBody = Math.floor((cfg.speechMaxBodyMb * 1024 * 1024 * 0.9) / cfg.wavBytesPerSec);
  return Math.max(60, Math.min(byAudio, byBody));
}

