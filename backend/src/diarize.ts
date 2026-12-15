import { ChildProcess, fork } from 'child_process';
import { existsSync } from 'fs';
import { cpus } from 'os';
import { cfg } from './config';
import { DiarSeg, Seg, Speaker } from './types';

export function diarizeAvailable(): { ok: boolean; reason?: string } {
  if (!existsSync(cfg.diarSegModel)) return { ok: false, reason: `ไม่พบโมเดลแยกคนพูด: ${cfg.diarSegModel}` };
  if (!existsSync(cfg.diarEmbModel)) return { ok: false, reason: `ไม่พบโมเดลเสียงผู้พูด: ${cfg.diarEmbModel}` };
  if (!existsSync(cfg.diarWorker)) return { ok: false, reason: 'ไม่พบ diarize-worker.js' };
  try {
    require.resolve('sherpa-onnx-node');
  } catch {
    return { ok: false, reason: 'ยังไม่ได้ติดตั้ง sherpa-onnx-node' };
  }
  return { ok: true };
}

/**
 * Run diarization on a whole 16 kHz mono WAV in a child process.
 * `timeoutS` kills a run that hangs; `onChild` hands out the process so a cancelled job can kill it.
 */
export function diarize(
  wav: string,
  numSpeakers: number,
  timeoutS: number,
  onChild?: (c: ChildProcess) => void,
): Promise<{ segments: DiarSeg[]; seconds: number }> {
  const threads = Math.max(1, Math.min(cfg.diarThreads, cpus().length));
  const arg = JSON.stringify({
    wav,
    segModel: cfg.diarSegModel,
    embModel: cfg.diarEmbModel,
    numClusters: numSpeakers > 0 ? numSpeakers : -1,
    threshold: cfg.diarThreshold,
    threads,
  });
  return new Promise((resolve, reject) => {
    const child = fork(cfg.diarWorker, [arg], { silent: true, windowsHide: true });
    onChild?.(child);
    let err = '';
    let timedOut = false;
    let got: { segments: DiarSeg[]; seconds: number } | null = null;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutS * 1000);
    child.stdout?.resume(); // nothing useful there; drain it so the pipe never fills
    child.stderr?.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-1500)));
    child.on('message', (m) => (got = m as { segments: DiarSeg[]; seconds: number }));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (got) resolve(got);
      else if (timedOut) reject(new Error(`แยกคนพูดใช้เวลาเกิน ${Math.round(timeoutS / 60)} นาที จึงหยุดไว้`));
      else reject(new Error(`แยกคนพูดไม่สำเร็จ (exit ${code}) ${err.trim().split('\n').slice(-2).join(' ')}`));
    });
  });
}

/**
 * Clustering often makes many tiny "speakers" from noise, laughs and short words.
 * Drop speakers who talk less than minShare of all speech. Their lines get the speaker next to them
 * (within 1 second) or no speaker.
 */
export function pruneTinySpeakers(turns: DiarSeg[], minShare: number): { turns: DiarSeg[]; dropped: number } {
  const talk = new Map<number, number>();
  let total = 0;
  for (const t of turns) {
    const d = Math.max(0, t.end - t.start);
    talk.set(t.speaker, (talk.get(t.speaker) ?? 0) + d);
    total += d;
  }
  if (!total || talk.size <= 2) return { turns, dropped: 0 };
  const tiny = new Set([...talk.entries()].filter(([, v]) => v / total < minShare).map(([k]) => k));
  // never drop everyone
  if (tiny.size >= talk.size) return { turns, dropped: 0 };
  return { turns: turns.filter((t) => !tiny.has(t.speaker)), dropped: tiny.size };
}

/**
 * Give each transcript segment the speaker who talks the longest inside it.
 * If nobody overlaps, use the closest speaker turn within 3 seconds.
 */
export function assignSpeakers(segs: Seg[], turns: DiarSeg[]): void {
  const sorted = [...turns].sort((a, b) => a.start - b.start);
  for (const s of segs) {
    if (!(s.end > s.start)) {
      s.speaker = null;
      continue;
    }
    const talk = new Map<number, number>();
    let nearest: { d: number; sp: number } | null = null;
    const mid = (s.start + s.end) / 2;
    for (const t of sorted) {
      if (t.start > s.end + 3) break;
      const ov = Math.min(s.end, t.end) - Math.max(s.start, t.start);
      if (ov > 0) talk.set(t.speaker, (talk.get(t.speaker) ?? 0) + ov);
      const d = mid < t.start ? t.start - mid : mid > t.end ? mid - t.end : 0;
      if (!nearest || d < nearest.d) nearest = { d, sp: t.speaker };
    }
    if (talk.size) {
      s.speaker = [...talk.entries()].sort((a, b) => b[1] - a[1])[0][0];
    } else {
      s.speaker = nearest && nearest.d <= 3 ? nearest.sp : null;
    }
  }
}

export interface Tok {
  text: string;
  start: number | null;
  end: number | null;
  aligned: boolean;
}

const norm = (s: string) => s.replace(/[\s\u2581]/g, '');
const isSpecial = (t: string) => /^<\|.*\|>$/.test(t);
const isByte = (t: string) => /^<0x[0-9A-Fa-f]{2}>$/.test(t);

/**
 * Split each transcript window by speaker using word (token) times.
 * A window that cannot be split safely (no token times, byte tokens, token text differs
 * from the window text) is kept whole and gets one speaker.
 * `offset` moves token times from the part to the whole file.
 */
export function speakerSegments(segs: Seg[], tokens: Tok[], turns: DiarSeg[], offset: number): Seg[] {
  const sorted = [...turns].sort((a, b) => a.start - b.start);

  const speakerAt = (t: number): number | null => {
    let lo = 0;
    let hi = sorted.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m].start <= t) {
        idx = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    for (let k = idx; k >= 0 && k > idx - 6; k--) if (sorted[k].end >= t) return sorted[k].speaker;
    const prev = idx >= 0 ? t - sorted[idx].end : Infinity;
    const next = idx + 1 < sorted.length ? sorted[idx + 1].start - t : Infinity;
    if (Math.min(prev, next) <= 1) return prev <= next ? sorted[idx].speaker : sorted[idx + 1].speaker;
    return null;
  };

  const clean = tokens.filter((t) => !isSpecial(t.text));
  const out: Seg[] = [];

  for (const seg of segs) {
    const gStart = seg.start + offset;
    const gEnd = seg.end + offset;
    const mine = clean.filter((t) => {
      if (t.start == null || t.end == null) return false;
      const mid = (t.start + t.end) / 2;
      return mid >= seg.start && mid < seg.end + 0.001;
    });
    // unaligned tokens sit between aligned ones; take the span of the aligned ones
    let inWin: Tok[] = mine;
    if (mine.length) {
      const first = clean.indexOf(mine[0]);
      const last = clean.indexOf(mine[mine.length - 1]);
      inWin = clean.slice(first, last + 1);
    }
    const safe =
      inWin.length > 0 &&
      !inWin.some((t) => isByte(t.text)) &&
      norm(inWin.map((t) => t.text).join('')) === norm(seg.text);

    if (!safe) {
      const whole: Seg = { start: gStart, end: gEnd, text: seg.text };
      assignSpeakers([whole], turns);
      out.push(whole);
      continue;
    }

    // speaker per token (unaligned tokens follow the one before)
    let last: number | null = null;
    const per = inWin.map((t) => {
      if (t.start != null && t.end != null) last = speakerAt((t.start + t.end) / 2 + offset);
      return { t, sp: last };
    });

    // runs of the same speaker
    interface Run { sp: number | null; toks: Tok[]; s: number; e: number }
    let runs: Run[] = [];
    for (const { t, sp } of per) {
      const s = (t.start ?? runs[runs.length - 1]?.e ?? seg.start) + offset;
      const e = (t.end ?? s - offset) + offset;
      const cur = runs[runs.length - 1];
      if (cur && cur.sp === sp) {
        cur.toks.push(t);
        cur.e = Math.max(cur.e, e);
      } else runs.push({ sp, toks: [t], s, e });
    }
    // absorb very short runs (usually clustering noise) into a neighbour
    const MIN = 0.7;
    for (let guard = 0; guard < 50 && runs.length > 1; guard++) {
      const i = runs.findIndex((r) => r.e - r.s < MIN);
      if (i < 0) break;
      const into = i > 0 ? i - 1 : 1;
      const a = runs[into];
      const b = runs[i];
      if (into < i) {
        a.toks.push(...b.toks);
        a.e = Math.max(a.e, b.e);
      } else {
        a.toks.unshift(...b.toks);
        a.s = Math.min(a.s, b.s);
      }
      runs.splice(i, 1);
      // join neighbours that now share a speaker
      runs = runs.reduce<Run[]>((acc, r) => {
        const p = acc[acc.length - 1];
        if (p && p.sp === r.sp) {
          p.toks.push(...r.toks);
          p.e = Math.max(p.e, r.e);
        } else acc.push(r);
        return acc;
      }, []);
    }

    for (const r of runs) {
      const text = r.toks.map((t) => t.text).join('').replace(/\u2581/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) out.push({ start: r.s, end: Math.max(r.e, r.s), text, speaker: r.sp });
    }
  }
  return out;
}

/** Speakers ordered by who appears first. Default names: ผู้พูด 1, 2, ... */
export function buildSpeakers(segs: Seg[]): Speaker[] {
  const seen: number[] = [];
  for (const s of segs) if (s.speaker != null && !seen.includes(s.speaker)) seen.push(s.speaker);
  return seen.map((id, i) => ({ id, name: `ผู้พูด ${i + 1}` }));
}
