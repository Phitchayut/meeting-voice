"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronDown, FileAudio, FileText, ListOrdered, MessagesSquare, Mic, Paperclip, Upload, X } from "lucide-react";
import AgendaEditor from "@/components/meeting/agenda-editor";
import TemplatePicker from "@/components/meeting/template-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { FileUploadStruc } from "@/components/shadcn-space/file-upload/file-upload-01";
import { PageBody, PageTitle, Stagger, StaggerItem } from "@/components/app/motion";
import { SpeakerCount, TrickyWords, toWords } from "@/components/app/simple-settings";
import { StatusBadge } from "@/components/app/status-badge";
import { DocPicker } from "@/components/meeting/meeting-docs";
import { addMeetingDocs, Config, fmtBytes, getConfig, getWorkers, importTranscript, listTemplates, Template, uploadFile, WorkerChoice } from "@/lib/api";
import { fmtLength, fmtThaiDate, meetingName, useJobs } from "@/lib/use-jobs";

const TEAMS_EXT = ["docx", "vtt", "txt"];

export default function NewMeetingPage() {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [cfgErr, setCfgErr] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState("");
  const [pickerKey, setPickerKey] = useState(0);
  const [people, setPeople] = useState(0);
  const [words, setWords] = useState("");
  const [uploading, setUploading] = useState<{ pct: number; abort: () => void } | null>(null);
  const [err, setErr] = useState("");
  const { jobs } = useJobs();
  const [more, setMore] = useState(false);
  const [agenda, setAgendaItems] = useState<string[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tplId, setTplId] = useState<string | undefined>();
  /** audio file, or a transcript downloaded from Microsoft Teams */
  const [mode, setMode] = useState<"audio" | "teams">("audio");
  const [docs, setDocs] = useState<File[]>([]);
  const [workers, setWorkers] = useState<WorkerChoice[] | null>(null);
  const [visaiOk, setVisaiOk] = useState(false);
  const [workerId, setWorkerId] = useState("");
  const [workerModel, setWorkerModel] = useState("");

  useEffect(() => {
    getConfig()
      .then(setCfg)
      .catch(() => setCfgErr("ระบบยังไม่พร้อม ลองใหม่อีกครั้งในอีกสักครู่"));
    listTemplates().then(setTemplates).catch(() => undefined);
    getWorkers().then((r) => { setWorkers(r.workers); setVisaiOk(r.visaiOk); }).catch(() => setWorkers([]));
  }, []);

  const recent = useMemo(() => (jobs ?? []).slice(0, 4), [jobs]);
  const worker = workers?.find((item) => item.id === workerId);
  const speechReady = workerId === "" ? cfg?.speech.ok : workerId === "visai" ? visaiOk : worker?.models.includes(workerModel);
  const ready = !!cfg && (mode === "teams" || speechReady);

  const switchMode = (m: "audio" | "teams") => {
    if (uploading || m === mode) return;
    setMode(m);
    setFile(null);
    setFileErr("");
    setPickerKey((k) => k + 1);
  };

  const pickWorker = (id: string) => {
    setWorkerId(id);
    const next = workers?.find((item) => item.id === id);
    setWorkerModel(next?.models.includes(next.defaultModel) ? next.defaultModel : next?.models[0] ?? "");
  };

  const pick = (files: File[]) => {
    const f = files[files.length - 1];
    setFileErr("");
    if (!f || !cfg) return;
    const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
    if (mode === "teams") {
      if (!TEAMS_EXT.includes(ext)) {
        setFileErr(`ไฟล์ .${ext} ใช้ไม่ได้ ใช้ Transcript ที่ดาวน์โหลดจาก Teams (.docx หรือ .vtt)`);
        setPickerKey((k) => k + 1);
        return;
      }
      if (f.size > 50 * 1024 * 1024) {
        setFileErr(`ไฟล์ใหญ่เกินไป (${fmtBytes(f.size)}) ใช้ได้ไม่เกิน 50 MB`);
        setPickerKey((k) => k + 1);
        return;
      }
      setFile(f);
      return;
    }
    if (!cfg.accept.includes(ext)) {
      setFileErr(`ไฟล์ .${ext} ใช้ไม่ได้ ใช้ไฟล์เสียงหรือวิดีโอ เช่น .mp3 .m4a .wav .mp4`);
      setPickerKey((k) => k + 1);
      return;
    }
    if (f.size > cfg.limits.maxUploadMb * 1024 * 1024) {
      setFileErr(`ไฟล์ใหญ่เกินไป (${fmtBytes(f.size)}) ใช้ได้ไม่เกิน ${(cfg.limits.maxUploadMb / 1024).toFixed(0)} GB`);
      setPickerKey((k) => k + 1);
      return;
    }
    setFile(f);
  };

  const clearFile = () => {
    setFile(null);
    setPickerKey((k) => k + 1);
  };

  const start = async () => {
    if (!file || !ready) return;
    setErr("");
    if (mode === "teams") {
      const up = importTranscript(file, docs, { agenda: agenda.map((a) => a.trim()).filter(Boolean), templateId: tplId }, (l, t) =>
        setUploading((u) => (u ? { ...u, pct: (l / t) * 100 } : u)),
      );
      setUploading({ pct: 0, abort: up.abort });
      try {
        const { id } = await up.promise;
        router.push(`/meetings/${id}`);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ");
        setUploading(null);
      }
      return;
    }
    const up = uploadFile(
      file,
      {
        lang: "th",
        workerId: workerId || undefined,
        workerModel: worker ? workerModel : undefined,
        // quality, speakers on/off and part length come from หลังบ้าน > ตั้งค่าระบบ
        wordBoost: toWords(words),
        numSpeakers: people,
        agenda: agenda.map((a) => a.trim()).filter(Boolean),
        templateId: tplId,
      },
      (l, t) => setUploading((u) => (u ? { ...u, pct: (l / t) * 100 } : u)),
    );
    setUploading({ pct: 0, abort: up.abort });
    try {
      const { id } = await up.promise;
      // documents go after the audio; a failure here must not lose the upload
      if (docs.length) await addMeetingDocs(id, docs).catch(() => undefined);
      router.push(`/meetings/${id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ");
      setUploading(null);
    }
  };

  return (
    <PageBody>
      <PageTitle title="เริ่มประชุมใหม่" sub="เลือกวิธี แล้วระบบจะเขียนบันทึกการประชุม แยกว่าใครพูด และสรุปให้" />

      {/* method */}
      <div className="grid gap-4 sm:grid-cols-3">
        {(
          [
            { m: "audio", icon: Upload, title: "แนบไฟล์เสียง", sub: "ไฟล์เสียงหรือวิดีโอที่อัดไว้แล้ว ยาวได้หลายชั่วโมง" },
            { m: "teams", icon: MessagesSquare, title: "Transcript จาก Teams", sub: "ไฟล์ .docx หรือ .vtt ที่ดาวน์โหลดจาก Teams มีชื่อคนพูดแล้ว" },
          ] as const
        ).map(({ m, icon: Icon, title, sub }) => (
          <motion.button
            key={m}
            type="button"
            onClick={() => switchMode(m)}
            aria-pressed={mode === m}
            disabled={!!uploading}
            whileHover={reduce ? undefined : { y: -2 }}
            className={`rounded-2xl border-2 p-5 text-left transition-colors ${mode === m ? "border-primary bg-primary/5" : "border-border bg-card hover:border-primary/50"}`}
          >
            <span className={`mb-3 flex size-11 items-center justify-center rounded-xl ${mode === m ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"}`}>
              <Icon className="size-5" />
            </span>
            <p className="text-lg font-semibold">{title}</p>
            <p className="text-sm text-muted-foreground">{sub}</p>
          </motion.button>
        ))}
        <motion.a
          href="/record"
          whileHover={reduce ? undefined : { y: -2 }}
          className="group rounded-2xl border-2 border-border bg-card p-5 transition-colors hover:border-brand"
        >
          <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-brand/15 text-orange-600">
            <Mic className="size-5" />
          </span>
          <p className="flex items-center gap-2 text-lg font-semibold">
            อัดเสียงตอนนี้ <ArrowRight className="size-4 opacity-0 transition-opacity group-hover:opacity-100" />
          </p>
          <p className="text-sm text-muted-foreground">พูดใส่ไมค์ เห็นข้อความขึ้นระหว่างประชุม</p>
        </motion.a>
      </div>

      {cfgErr && <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">{cfgErr}</p>}

      <Card className="mt-6">
        <CardContent className="flex flex-col gap-6">
          {!file ? (
            <div className="rounded-xl border border-dashed border-primary/40 bg-primary/[0.03]">
              <FileUploadStruc
                key={pickerKey}
                title={mode === "teams" ? "เลือกไฟล์ Transcript จาก Teams" : "เลือกไฟล์ประชุม"}
                description={
                  mode === "teams"
                    ? "ใน Teams เปิดการประชุม > Recap > Transcript > Download แล้วเลือก .docx หรือ .vtt"
                    : "ลากไฟล์มาวาง หรือกดเพื่อเลือก เช่น .mp3 .m4a .wav .mp4"
                }
                onChange={pick}
              />
            </div>
          ) : (
            <motion.div
              initial={reduce ? false : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex items-center gap-3 rounded-xl border bg-muted/40 p-4"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                {mode === "teams" ? <FileText className="size-5" /> : <FileAudio className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">{fmtBytes(file.size)}</p>
              </div>
              {!uploading && (
                <Button variant="ghost" size="icon" aria-label="เอาไฟล์ออก" onClick={clearFile}>
                  <X />
                </Button>
              )}
            </motion.div>
          )}
          {fileErr && <p className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">{fileErr}</p>}

          {mode === "audio" && !!workers?.length && (
            <div className="grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
              <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
                ปลายทางถอดเสียง
                <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={workerId} onChange={(e) => pickWorker(e.target.value)} disabled={!!uploading}>
                  <option value="">ค่าเริ่มต้นของระบบ</option>
                  <option value="visai" disabled={!visaiOk}>VISAI OpenSpeech</option>
                  {workers.map((item) => (
                    <option key={item.id} value={item.id} disabled={!item.models.length}>{item.name}{item.device === "cuda" ? " · GPU" : ""}{!item.models.length ? " · ยังไม่พร้อม" : ""}</option>
                  ))}
                </select>
              </label>
              {worker && (
                <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
                  โมเดลถอดเสียง
                  <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={workerModel} onChange={(e) => setWorkerModel(e.target.value)} disabled={!!uploading || !worker.models.length}>
                    {worker.models.map((model) => <option key={model} value={model}>{model}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}

          {mode === "audio" ? (
            <div className="grid gap-6 md:grid-cols-2">
              <SpeakerCount value={people} onChange={setPeople} disabled={!!uploading} />
              <TrickyWords value={words} onChange={setWords} disabled={!!uploading} />
            </div>
          ) : (
            <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">
              ใช้ข้อความและชื่อคนพูดจาก Teams ได้เลย ไม่ต้องถอดเสียงใหม่ ไม่ต้องรอคิว แก้ข้อความและชื่อได้ในหน้าบันทึก
            </p>
          )}

          {/* meeting documents: agenda, papers */}
          <div className="rounded-xl border p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Paperclip className="size-4 text-primary" /> เอกสารประกอบการประชุม <span className="font-normal text-muted-foreground">(ไม่ใส่ก็ได้)</span>
            </p>
            <p className="mb-3 mt-0.5 text-xs text-muted-foreground">
              แนบไฟล์วาระหรือเอกสารประกอบ (.docx) ระบบดึงวาระให้เอง และใช้ตรวจชื่อ ตัวเลข วันที่ ในสรุป
            </p>
            <DocPicker files={docs} onChange={setDocs} disabled={!!uploading} />
          </div>

          {/* agenda + template: optional, folded so the first screen stays short */}
          <div className="rounded-xl border">
            <button
              type="button"
              onClick={() => setMore((v) => !v)}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium"
              aria-expanded={more}
            >
              <ListOrdered className="size-4 text-primary" />
              <span className="flex-1">
                วาระการประชุมและรูปแบบสรุป <span className="font-normal text-muted-foreground">(ไม่ใส่ก็ได้ ใส่ทีหลังได้)</span>
              </span>
              {agenda.length > 0 && <span className="rounded-full bg-primary/10 px-2 text-xs text-primary">{agenda.length} วาระ</span>}
              <ChevronDown className={`size-4 transition-transform ${more ? "rotate-180" : ""}`} />
            </button>
            <AnimatePresence initial={false}>
              {more && (
                <motion.div
                  initial={reduce ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduce ? undefined : { height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="flex flex-col gap-5 border-t px-4 py-4">
                    <div>
                      <p className="mb-2 text-sm font-medium">วาระการประชุม</p>
                      <AgendaEditor items={agenda} onChange={setAgendaItems} disabled={!!uploading} />
                    </div>
                    {templates.length > 0 && (
                      <div>
                        <p className="mb-2 text-sm font-medium">รูปแบบสรุป</p>
                        <TemplatePicker templates={templates} value={tplId} onChange={setTplId} disabled={!!uploading} />
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {uploading ? (
            <div className="rounded-xl bg-brand/10 p-4" aria-live="polite">
              <div className="mb-2 flex items-center justify-between text-sm font-medium">
                <span>{mode === "teams" ? "กำลังนำเข้า" : "กำลังส่งไฟล์"}</span>
                <span className="tabular-nums">{Math.floor(uploading.pct)}%</span>
              </div>
              <Progress value={uploading.pct} className="[&_[data-slot=progress-indicator]]:bg-brand [&_[data-slot=progress-track]]:h-2" />
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => { uploading.abort(); setUploading(null); }}>
                ยกเลิก
              </Button>
            </div>
          ) : (
            <Button
              size="lg"
              disabled={!file || !ready}
              onClick={start}
              className="h-12 w-full rounded-xl bg-brand text-base font-semibold text-white hover:bg-brand/90"
            >
              {mode === "teams" ? "นำเข้า Transcript" : "เริ่มเขียนบันทึก"}
            </Button>
          )}
          {err && <p className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">{err}</p>}
          {cfg && mode === "audio" && !speechReady && (
            <p className="rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">ระบบถอดเสียงยังไม่พร้อม แจ้งผู้ดูแลระบบ</p>
          )}
        </CardContent>
      </Card>

      {/* recent */}
      {recent.length > 0 && (
        <div className="mt-8">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">ประชุมล่าสุด</h3>
            <a href="/meetings" className="text-sm font-medium text-primary hover:underline">ดูทั้งหมด</a>
          </div>
          <Stagger className="flex flex-col gap-2">
            {recent.map((j) => (
              <StaggerItem key={j.id}>
                <a href={`/meetings/${j.id}`} className="flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:bg-muted/50">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <FileAudio className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{meetingName(j.fileName)}</p>
                    <p className="text-xs text-muted-foreground">
                      {fmtThaiDate(j.createdAt)} · {fmtLength(j.durationSec)}
                    </p>
                  </div>
                  <StatusBadge job={j} />
                </a>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}
    </PageBody>
  );
}
