"use client";

import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Job } from "@/lib/api";
import { useEffect, useState } from "react";
import { STAGE_TEXT, fmtLength, fmtSpan, jobTimes, meetingName } from "@/lib/use-jobs";
import { cn } from "@/lib/utils";

/* Four steps in plain words. The server has more stages; several map to one step. */
const STEPS = ["เตรียมเสียง", "แยกคนพูด", "เขียนข้อความ", "เสร็จ"];

function stepOf(j: Job): number {
  switch (j.stage) {
    case "queued":
    case "probing":
    case "extracting":
      return 0;
    case "diarizing":
      return 1;
    case "splitting":
      return j.options?.diarize ? 1 : 0;
    case "transcribing":
    case "merging":
      return 2;
    case "done":
      return 3;
    default:
      return j.parts.length ? 2 : 0;
  }
}

function Wave() {
  const reduce = useReducedMotion();
  const bars = [14, 28, 20, 36, 18, 30, 12, 24];
  return (
    <div className="flex h-10 items-center justify-center gap-1" aria-hidden>
      {bars.map((h, i) => (
        <motion.span
          key={i}
          className="w-1 rounded-full bg-brand"
          style={{ height: h }}
          animate={reduce ? undefined : { scaleY: [1, 0.35, 1] }}
          transition={{ duration: 1, repeat: Infinity, delay: i * 0.08, ease: "easeInOut" }}
        />
      ))}
    </div>
  );
}

export default function MeetingProgress({
  job,
  onCancel,
  onRetry,
}: {
  job: Job;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const failed = job.stage === "error";
  const step = stepOf(job);
  // a clock that moves every second while the job runs
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (failed) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [failed]);
  const w = jobTimes(job, now).work;
  const elapsed = job.startedAt && w ? fmtSpan(w) : "";
  const steps = job.options?.diarize === false ? STEPS.filter((s) => s !== "แยกคนพูด") : STEPS;
  const at = job.options?.diarize === false && step >= 1 ? step - 1 : step;

  return (
    <Card>
      <CardContent className="flex flex-col gap-8 py-4">
        {/* stepper */}
        <ol className="flex items-center" aria-label="ขั้นตอน">
          {steps.map((s, i) => {
            const done = i < at;
            const now = i === at && !failed;
            const bad = i === at && failed;
            return (
              <li key={s} className="flex flex-1 items-center last:flex-none">
                <div className="flex flex-col items-center gap-2 sm:flex-row">
                  <motion.span
                    layout
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full border-2 text-sm font-semibold",
                      done && "border-primary bg-primary text-primary-foreground",
                      now && "border-brand bg-brand/15 text-orange-700",
                      bad && "border-red-500 bg-red-500/10 text-red-600",
                      !done && !now && !bad && "border-border bg-background text-muted-foreground",
                    )}
                    aria-current={now ? "step" : undefined}
                  >
                    {done ? <Check className="size-4" /> : bad ? "!" : i + 1}
                  </motion.span>
                  <span className={cn("text-xs font-medium sm:text-sm", now ? "text-orange-700" : done ? "text-foreground" : "text-muted-foreground")}>
                    {s}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div className="mx-2 h-0.5 flex-1 overflow-hidden rounded bg-border sm:mx-3">
                    <motion.div className="h-full bg-primary" initial={false} animate={{ width: done ? "100%" : "0%" }} transition={{ duration: 0.5 }} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {failed ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-red-500/10 text-red-600">
              <AlertTriangle className="size-6" />
            </span>
            <p className="text-lg font-semibold">เขียนบันทึกไม่สำเร็จ</p>
            <p className="max-w-md text-sm text-muted-foreground">{job.error}</p>
            <div className="flex gap-2">
              {job.retryable && <Button onClick={onRetry}>ลองต่อจากที่ค้าง</Button>}
              <Button variant="outline" onClick={onCancel}>ลบงานนี้</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-center" aria-live="polite">
            <Wave />
            <p className="text-lg font-semibold">{STAGE_TEXT[job.stage]}</p>
            <p className="text-sm text-muted-foreground">
              {meetingName(job.fileName)}
              {job.durationSec ? ` · ${fmtLength(job.durationSec)}` : ""}
            </p>
            <div className="h-2.5 w-full max-w-md overflow-hidden rounded-full bg-muted">
              <motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${job.percent}%` }} transition={{ duration: 0.6 }} />
            </div>
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              {Math.floor(job.percent)}%{elapsed ? ` · ใช้ไปแล้ว ${elapsed}` : ""} · ปิดหน้านี้ได้ ระบบทำต่อให้
            </p>
            <Button variant="ghost" onClick={onCancel}>ยกเลิก</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
