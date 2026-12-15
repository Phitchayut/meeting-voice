"use client";

/* How long the transcription took: total, speed versus the audio, and each step. */
import { Timer } from "lucide-react";
import type { Job } from "@/lib/api";
import { fmtSpan, jobTimes } from "@/lib/use-jobs";

const STEPS: { key: keyof NonNullable<Job["timings"]>; label: string; color: string }[] = [
  { key: "prepare", label: "เตรียมเสียง", color: "bg-slate-400" },
  { key: "diarize", label: "แยกคนพูด", color: "bg-violet-500" },
  { key: "transcribe", label: "เขียนข้อความ", color: "bg-primary" },
  { key: "merge", label: "รวมผล", color: "bg-emerald-500" },
];

export default function TimeUsed({ job }: { job: Job }) {
  const { work, wait, speed } = jobTimes(job);
  if (!work) return null;
  const t = job.timings ?? {};
  const parts = STEPS.map((s) => ({ ...s, ms: t[s.key] ?? 0 })).filter((s) => s.ms > 0);
  const sum = parts.reduce((a, s) => a + s.ms, 0);

  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <Timer className="size-4 text-primary" /> ใช้เวลาถอดเสียงทั้งหมด {fmtSpan(work)}
        </p>
        {speed && speed >= 1 && <span className="text-xs text-muted-foreground">เร็วกว่าเสียงจริง {speed.toFixed(speed >= 10 ? 0 : 1)} เท่า</span>}
        {wait !== undefined && wait >= 1000 && <span className="text-xs text-muted-foreground">รอคิวก่อนเริ่ม {fmtSpan(wait)}</span>}
      </div>

      {sum > 0 && (
        <>
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {parts.map((s) => (
              <span key={s.key} className={s.color} style={{ width: `${(s.ms / sum) * 100}%` }} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {parts.map((s) => (
              <span key={s.key} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${s.color}`} />
                {s.label} {fmtSpan(s.ms)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
