import { spawn } from 'child_process';
import { cfg } from './config';

interface RunOpts {
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => void;
}

function run(cmd: string, args: string[], opts: RunOpts = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let out = '';
    let err = '';
    let bufO = '';
    let bufE = '';

    p.stdout.on('data', (d: Buffer) => {
      const s = d.toString();
      if (opts.onStdoutLine) {
        bufO += s;
        const lines = bufO.split(/\r?\n/);
        bufO = lines.pop() ?? '';
        lines.forEach(opts.onStdoutLine);
      } else {
        out += s;
      }
    });
    p.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      if (opts.onStderrLine) {
        bufE += s;
        const lines = bufE.split(/\r?\n/);
        bufE = lines.pop() ?? '';
        lines.forEach(opts.onStderrLine);
      } else {
        err = (err + s).slice(-4000);
      }
    });
    p.on('error', (e) => reject(new Error(`${cmd}: ${e.message}`)));
    p.on('close', (code) => {
      if (code === 0) resolve({ stdout: out, stderr: err });
      else reject(new Error(`${cmd} exit ${code}: ${err.trim().slice(-400)}`));
    });
  });
}

export interface ProbeInfo {
  duration: number;
  hasVideo: boolean;
  hasAudio: boolean;
}

export async function probe(file: string): Promise<ProbeInfo> {
  const { stdout } = await run(cfg.ffprobe, [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,disposition',
    '-of', 'json',
    file,
  ]);
  const j = JSON.parse(stdout || '{}');
  const streams: Array<{ codec_type?: string; disposition?: { attached_pic?: number } }> = j.streams ?? [];
  return {
    duration: Number(j.format?.duration) || 0,
    hasVideo: streams.some((s) => s.codec_type === 'video' && !s.disposition?.attached_pic),
    hasAudio: streams.some((s) => s.codec_type === 'audio'),
  };
}

/** Pull the audio out as 16 kHz mono WAV (this is what the speech server uses anyway). */
export async function extractAudio(input: string, output: string, onSeconds: (s: number) => void): Promise<void> {
  await run(
    cfg.ffmpeg,
    ['-y', '-v', 'error', '-nostats', '-progress', 'pipe:1', '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', output],
    {
      onStdoutLine: (line) => {
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
        if (m) onSeconds(Number(m[1]) / 1e6);
      },
      onStderrLine: () => undefined,
    },
  );
}

/** Mid-points of pauses (seconds) in the audio. */
export async function detectPauses(wav: string): Promise<number[]> {
  const starts: number[] = [];
  const mids: number[] = [];
  await run(cfg.ffmpeg, ['-v', 'info', '-nostats', '-i', wav, '-af', 'silencedetect=noise=-35dB:d=0.4', '-f', 'null', '-'], {
    onStderrLine: (line) => {
      const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
      if (s) starts.push(Math.max(0, Number(s[1])));
      const e = /silence_end:\s*(-?[\d.]+)/.exec(line);
      if (e && starts.length) {
        const st = starts[starts.length - 1];
        mids.push((st + Number(e[1])) / 2);
      }
    },
  });
  return mids;
}

export async function cutWav(wav: string, start: number, duration: number, output: string): Promise<void> {
  await run(cfg.ffmpeg, ['-y', '-v', 'error', '-ss', start.toFixed(3), '-t', duration.toFixed(3), '-i', wav, '-c', 'copy', output]);
}

/**
 * Split [0, duration] into equal parts no longer than maxPart.
 * Each cut moves to the nearest pause (within searchS) so words are not chopped.
 */
export function planCuts(duration: number, maxPart: number, pauses: number[], searchS: number): number[] {
  const n = Math.max(1, Math.ceil(duration / maxPart));
  const target = duration / n;
  const bounds = [0];
  for (let i = 1; i < n; i++) {
    const t = i * target;
    let best = t;
    let bestD = searchS + 1;
    for (const p of pauses) {
      const d = Math.abs(p - t);
      if (d <= searchS && d < bestD && p > bounds[bounds.length - 1] + 10 && p < duration - 10) {
        best = p;
        bestD = d;
      }
    }
    bounds.push(best);
  }
  bounds.push(duration);
  return bounds;
}
