"use client";

import { useCallback, useEffect, useState } from "react";
import { Job, listJobs } from "@/lib/api";

export const isWorking = (j: Job) => j.stage !== "done" && j.stage !== "error";

/** All jobs on the server, refreshed every few seconds. */
export function useJobs(everyMs = 4000) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    listJobs()
      .then((j) => {
        setJobs(j);
        setError("");
      })
      .catch(() => setError("เชื่อมต่อระบบไม่ได้ ลองรีเฟรชหน้านี้"));
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(reload, everyMs);
    return () => clearInterval(t);
  }, [reload, everyMs]);

  return { jobs, error, reload };
}

/** How many jobs (or summaries) are still running, for the menu badge. */
export function useRunningCount() {
  const { jobs } = useJobs(5000);
  return (jobs ?? []).filter((j) => isWorking(j) || j.summary === "running").length;
}

/** Words a person understands, for each step the server reports. */
export const STAGE_TEXT: Record<Job["stage"], string> = {
  queued: "รอคิว",
  probing: "กำลังเตรียมเสียง",
  extracting: "กำลังเตรียมเสียง",
  diarizing: "กำลังแยกว่าใครพูดช่วงไหน",
  splitting: "กำลังเตรียมเสียง",
  transcribing: "กำลังเขียนข้อความ",
  merging: "กำลังรวมบันทึก",
  done: "เสร็จแล้ว",
  error: "มีปัญหา",
};

export const fmtThaiDate = (ms?: number) =>
  ms
    ? new Date(ms).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "-";

/** "1 ชม. 12 นาที" / "32 นาที" / "45 วินาที" */
export const fmtLength = (sec?: number) => {
  if (!sec) return "-";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} ชม. ${m} นาที`;
  if (m) return `${m} นาที`;
  return `${s} วินาที`;
};

/** "1 ชม. 2 นาที" / "3 นาที 12 วินาที" / "45 วินาที" from milliseconds */
export const fmtSpan = (ms?: number) => {
  if (ms === undefined || ms < 0) return "-";
  if (ms < 1000) return "ไม่ถึง 1 วินาที";
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h} ชม. ${m} นาที`;
  if (m) return r ? `${m} นาที ${r} วินาที` : `${m} นาที`;
  return `${r} วินาที`;
};

/** How long a job took. `work` = from start of work to done; `wait` = time in the queue. */
export function jobTimes(j: Job, now = Date.now()) {
  const begin = j.startedAt ?? j.createdAt;
  const end = j.finishedAt ?? (isWorking(j) ? now : undefined);
  const work = begin && end ? end - begin : undefined;
  const wait = j.startedAt && j.createdAt ? Math.max(0, j.startedAt - j.createdAt) : undefined;
  const total = j.createdAt && end ? end - j.createdAt : undefined;
  // how many times faster than the audio itself
  const speed = work && j.durationSec && j.stage === "done" ? j.durationSec / (work / 1000) : undefined;
  return { work, wait, total, speed };
}

/** Meeting name from the file name, without the extension. */
export const meetingName = (fileName: string) => fileName.replace(/\.[^.]+$/, "");
