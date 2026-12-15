"use client";

import { useMemo, useState } from "react";
import { FileAudio, Plus, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import EmptyState from "@/components/shadcn-space/blocks/empty-state-01/empty-state";
import { PageBody, PageTitle, Stagger, StaggerItem } from "@/components/app/motion";
import { StatusBadge } from "@/components/app/status-badge";
import { cancelSummary, deleteJob, Job } from "@/lib/api";
import { fmtLength, fmtSpan, fmtThaiDate, isWorking, jobTimes, meetingName, useJobs } from "@/lib/use-jobs";
import { cn } from "@/lib/utils";

const FILTERS = [
  { key: "all", label: "ทั้งหมด" },
  { key: "working", label: "กำลังทำ" },
  { key: "done", label: "เสร็จแล้ว" },
  { key: "error", label: "มีปัญหา" },
] as const;

export default function MyMeetingsPage() {
  const { jobs, error, reload } = useJobs(3000);
  const [q, setQ] = useState("");
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("all");

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (jobs ?? []).filter(
      (j) =>
        (f === "all" || (f === "working" ? isWorking(j) : j.stage === f)) &&
        (!ql || j.fileName.toLowerCase().includes(ql)),
    );
  }, [jobs, q, f]);

  const remove = async (j: Job) => {
    const msg = isWorking(j)
      ? `ยกเลิก "${meetingName(j.fileName)}"? ระบบจะหยุดทันที และลบไฟล์ที่ส่งมา`
      : `ลบ "${meetingName(j.fileName)}" และบันทึกทั้งหมด? ย้อนกลับไม่ได้`;
    if (!window.confirm(msg)) return;
    await deleteJob(j.id).catch(() => undefined);
    reload();
  };

  return (
    <PageBody>
      <PageTitle
        title="ประวัติการประชุมของฉัน"
        sub="งานที่กำลังทำอยู่ ยกเลิกได้จากที่นี่"
        right={<a href="/" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/85"><Plus className="size-4" /> ประชุมใหม่</a>}
      />

      {error && <p className="mb-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{error}</p>}

      {jobs && jobs.length === 0 ? (
        <EmptyState
          icon={<FileAudio />}
          title="ยังไม่มีการประชุม"
          description="แนบไฟล์หรืออัดเสียงประชุมครั้งแรกของคุณ"
          primaryAction={{ label: "เริ่มประชุมใหม่", icon: <Plus className="size-4" />, onClick: () => (window.location.href = "/") }}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อการประชุม" className="h-9 pl-9" />
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="กรองสถานะ">
              {FILTERS.map((x) => (
                <button
                  key={x.key}
                  role="radio"
                  aria-checked={f === x.key}
                  onClick={() => setF(x.key)}
                  className={cn(
                    "h-9 rounded-full border px-3.5 text-sm font-medium transition-colors",
                    f === x.key ? "border-primary bg-primary/10 text-primary" : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>

          {!jobs ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />)}
            </div>
          ) : (
            <Stagger className="flex flex-col gap-2">
              {list.map((j) => (
                <StaggerItem key={j.id}>
                  <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
                    <a href={`/meetings/${j.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <FileAudio className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium hover:text-primary">{meetingName(j.fileName)}</p>
                        <p className="text-xs text-muted-foreground">
                          {fmtThaiDate(j.createdAt)} · เสียงยาว {fmtLength(j.durationSec)}
                          {j.stage === "done" && jobTimes(j).work ? ` · ถอดเสียง ${fmtSpan(jobTimes(j).work)}` : ""}
                        </p>
                        {isWorking(j) && (
                          <div className="mt-1.5 h-1.5 w-full max-w-60 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${j.percent}%` }} />
                          </div>
                        )}
                      </div>
                    </a>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusBadge job={j} />
                      {j.summary === "running" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            if (window.confirm("หยุดการสรุป?")) {
                              await cancelSummary(j.id).catch(() => undefined);
                              reload();
                            }
                          }}
                        >
                          หยุดสรุป
                        </Button>
                      )}
                      <Button
                        size="icon-sm"
                        variant={isWorking(j) ? "outline" : "ghost"}
                        aria-label={isWorking(j) ? "ยกเลิก" : "ลบ"}
                        title={isWorking(j) ? "ยกเลิก" : "ลบ"}
                        onClick={() => remove(j)}
                      >
                        {isWorking(j) ? <X /> : <Trash2 />}
                      </Button>
                    </div>
                  </div>
                </StaggerItem>
              ))}
              {list.length === 0 && <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">ไม่พบรายการที่ตรงกับที่ค้นหา</p>}
            </Stagger>
          )}
        </>
      )}
    </PageBody>
  );
}
