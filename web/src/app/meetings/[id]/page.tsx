"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronDown, Clock, Copy, Download, Server, Timer, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PageBody } from "@/components/app/motion";
import { StatusBadge } from "@/components/app/status-badge";
import MeetingProgress from "@/components/meeting/meeting-progress";
import PeopleBar from "@/components/meeting/people-bar";
import Transcript from "@/components/meeting/transcript";
import SummaryTab from "@/components/meeting/summary-tab";
import TimeUsed from "@/components/meeting/time-used";
import { deleteJob, downloadUrl, fmtDur, getJob, getResult, Job, Result, retryJob } from "@/lib/api";
import { fmtLength, fmtSpan, fmtThaiDate, jobTimes, meetingName } from "@/lib/use-jobs";

export default function MeetingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showTime, setShowTime] = useState(true);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState("text");
  // a link to ".../meetings/<id>#summary" opens the summary tab
  useEffect(() => {
    if (window.location.hash === "#summary") setTab("summary");
  }, []);

  // follow the job until it is done, then load the text
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const j = await getJob(id);
        if (stop) return;
        setJob(j);
        if (j.stage === "done") {
          setResult(await getResult(id));
          return;
        }
        if (j.stage === "error") return;
      } catch {
        if (!stop) setNotFound(true);
        return;
      }
      if (!stop) timer = setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, job?.stage === "error" && job.retryable === false]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(async (fn: () => Promise<Result>) => {
    setBusy(true);
    setErr("");
    try {
      setResult(await fn());
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const cancel = async () => {
    if (!window.confirm("ยกเลิกและลบงานนี้? ไฟล์ที่ส่งมาจะถูกลบด้วย")) return;
    await deleteJob(id).catch(() => undefined);
    router.push("/meetings");
  };

  const retry = async () => {
    try {
      setJob(await retryJob(id));
      setErr("");
      // restart polling
      const poll = async () => {
        const j = await getJob(id);
        setJob(j);
        if (j.stage === "done") setResult(await getResult(id));
        else if (j.stage !== "error") setTimeout(poll, 1500);
      };
      setTimeout(poll, 1500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ลองใหม่ไม่ได้");
    }
  };

  if (notFound) {
    return (
      <PageBody>
        <div className="rounded-2xl border bg-card p-10 text-center">
          <p className="text-lg font-semibold">ไม่พบการประชุมนี้</p>
          <p className="mt-1 text-sm text-muted-foreground">อาจถูกลบไปแล้ว</p>
          <Button className="mt-4" onClick={() => router.push("/meetings")}>ไปที่ประวัติของฉัน</Button>
        </div>
      </PageBody>
    );
  }
  if (!job) return <PageBody><div className="h-40 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" /></PageBody>;

  const name = meetingName(job.fileName);
  const nameOf = new Map((result?.speakers ?? []).map((s) => [s.id, s.name]));

  return (
    <PageBody>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-2xl font-semibold tracking-tight">{name}</h2>
            <StatusBadge job={job} />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>{fmtThaiDate(job.createdAt)}</span>
            {job.durationSec ? <span className="flex items-center gap-1"><Clock className="size-3.5" />เสียงยาว {fmtLength(job.durationSec)}</span> : null}
            {job.stage === "done" && jobTimes(job).work ? (
              <span className="flex items-center gap-1"><Timer className="size-3.5" />ถอดเสียง {fmtSpan(jobTimes(job).work)}</span>
            ) : null}
            {result?.speakers?.length ? <span className="flex items-center gap-1"><Users className="size-3.5" />{result.speakers.length} คน</span> : null}
            {job.options?.workerModel && (
              <span className="flex items-center gap-1">
                <Server className="size-3.5" />{[job.options.workerName, job.options.workerModel].filter(Boolean).join(" · ")}
              </span>
            )}
          </p>
        </div>
        {result && tab === "text" && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                const t = result.segments
                  .map((s) => `${showTime ? `[${fmtDur(s.start)}] ` : ""}${s.speaker != null && nameOf.has(s.speaker) ? `${nameOf.get(s.speaker)}: ` : ""}${s.text}`)
                  .join("\n");
                await navigator.clipboard.writeText(t);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              <Copy /> {copied ? "คัดลอกแล้ว" : "คัดลอก"}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" />}>
                <Download /> ดาวน์โหลด <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => (window.location.href = downloadUrl(id, "txt", true))}>ข้อความ พร้อมเวลา (.txt)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => (window.location.href = downloadUrl(id, "txt", false))}>ข้อความอย่างเดียว (.txt)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => (window.location.href = downloadUrl(id, "srt"))}>คำบรรยายวิดีโอ (.srt)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>

      {err && <p className="mb-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{err}</p>}

      {!result ? (
        <MeetingProgress job={job} onCancel={cancel} onRetry={retry} />
      ) : (
        <Tabs value={tab} onValueChange={(v) => { setTab(String(v)); history.replaceState(null, "", v === "summary" ? "#summary" : location.pathname); }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <TabsList variant="line">
              <TabsTrigger value="text" className="px-3 text-[15px]">บันทึกการประชุม</TabsTrigger>
              <TabsTrigger value="summary" className="px-3 text-[15px]">สรุป</TabsTrigger>
            </TabsList>
            {tab === "text" && (
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="accent-primary" checked={showTime} onChange={(e) => setShowTime(e.target.checked)} />
                แสดงเวลา
              </label>
            )}
          </div>
          <TabsContent value="text" className="mt-4 flex flex-col gap-4">
            {job.source === "teams" ? (
              <p className="rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">นำเข้าจาก Transcript ของ Teams · ข้อความและชื่อคนพูดมาจาก Teams ไม่ได้ถอดเสียงใหม่</p>
            ) : (
              <TimeUsed job={job} />
            )}
            <PeopleBar jobId={id} result={result} busy={busy} run={run} />
            <Transcript jobId={id} result={result} busy={busy} run={run} showTime={showTime} />
          </TabsContent>
          <TabsContent value="summary" className="mt-4">
            <SummaryTab
              jobId={id}
              editedAt={result.editedAt}
              hasSpeakers={(result.speakers ?? []).length > 0}
              agenda={result.agenda ?? []}
              defaultTemplate={job.options?.templateId}
              docs={job.docs ?? []}
            />
          </TabsContent>
        </Tabs>
      )}
    </PageBody>
  );
}
