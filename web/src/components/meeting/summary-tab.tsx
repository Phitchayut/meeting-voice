"use client";

/* Summary tab.
   1. Set up: agenda (วาระ, optional) + template (how the summary is laid out) -> "สรุป"
   2. Running: progress, can stop
   3. Done: every part is editable (resolution of each agenda item, action items...), then "บันทึก" */
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, Download, FileText, ListOrdered, Loader2, Paperclip, RefreshCw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import AgendaEditor from "./agenda-editor";
import { MeetingDocs } from "./meeting-docs";
import SummaryChat from "./summary-chat";
import SummaryEditor from "./summary-editor";
import TemplatePicker from "./template-picker";
import {
  cancelSummary, getSummary, listTemplates, MeetingDocInfo, MeetingSummary, setAgenda, startSummary, Summary,
  summaryDownloadUrl, Template, updateSummary,
} from "@/lib/api";

export default function SummaryTab({
  jobId,
  editedAt,
  hasSpeakers,
  agenda: agenda0,
  defaultTemplate,
  docs: docs0 = [],
}: {
  jobId: string;
  editedAt?: number;
  hasSpeakers: boolean;
  agenda: string[];
  defaultTemplate?: string;
  docs?: MeetingDocInfo[];
}) {
  const [docs, setDocs] = useState<MeetingDocInfo[]>(docs0);
  const reduce = useReducedMotion();
  const [s, setS] = useState<Summary | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tplId, setTplId] = useState<string | undefined>(defaultTemplate);
  const [agenda, setAgendaItems] = useState<string[]>(agenda0);
  const [setup, setSetup] = useState(false);
  const [draft, setDraft] = useState<MeetingSummary | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(
    () =>
      getSummary(jobId)
        .then((x) => {
          setS(x);
          if (x.status === "done" && x.data) {
            setDraft((d) => (dirty ? d : x.data!));
          }
        })
        .catch(() => undefined),
    [jobId, dirty],
  );
  useEffect(() => {
    void load();
    listTemplates().then(setTemplates).catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (s?.status !== "running") return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [s?.status, load]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => setSavedAt(0), 2500);
    return () => clearTimeout(t);
  }, [savedAt]);

  const tpl = templates.find((t) => t.id === (tplId ?? s?.templateId)) ?? templates.find((t) => t.isDefault);

  const start = async () => {
    if (dirty && !window.confirm("มีการแก้ไขที่ยังไม่บันทึก สรุปใหม่จะทับของเดิม ทำต่อไหม?")) return;
    const msg =
      "ระบบจะส่งข้อความบันทึก (ไม่ใช่เสียง) ไปให้ AI สรุป\n\n" +
      (hasSpeakers ? "ควรแก้ชื่อคนพูดให้ถูกก่อน เพราะสรุปจะใช้ชื่อเหล่านี้\n\n" : "") +
      "ทำต่อเลยไหม?";
    if (!window.confirm(msg)) return;
    setErr("");
    try {
      await setAgenda(jobId, agenda.map((a) => a.trim()).filter(Boolean));
      setDirty(false);
      setDraft(null);
      setSetup(false);
      setS(await startSummary(jobId, tpl?.id));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "เริ่มสรุปไม่ได้");
    }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setErr("");
    try {
      const n = await updateSummary(jobId, draft);
      setS(n);
      setDraft(n.data ?? draft);
      setDirty(false);
      setSavedAt(Date.now());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  };

  const running = s?.status === "running";
  const done = s?.status === "done" && !!s.text;
  const stale = done && editedAt && s?.startedAt && editedAt > s.startedAt;

  /* ---------------- set up ---------------- */
  if (!running && (!done || setup)) {
    return (
      <Card>
        <CardContent className="flex flex-col gap-6">
          {!done && (
            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Sparkles className="size-5" /></span>
              <div>
                <p className="text-lg font-semibold">สรุปการประชุม</p>
                <p className="text-sm text-muted-foreground">ใส่วาระ (ถ้ามี) แล้วเลือกรูปแบบ ระบบจะสรุปแยกตามวาระ พร้อมมติและงานที่ต้องทำ แก้ไขได้ทุกส่วนหลังสรุปเสร็จ</p>
              </div>
            </div>
          )}

          <section>
            <p className="mb-1 flex items-center gap-1.5 font-semibold"><ListOrdered className="size-4 text-primary" /> วาระการประชุม</p>
            <p className="mb-3 text-xs text-muted-foreground">ไม่มีวาระก็ได้ ระบบจะแบ่งเป็นประเด็นตามเรื่องที่คุยให้เอง</p>
            <AgendaEditor items={agenda} onChange={setAgendaItems} />
          </section>

          <section>
            <p className="mb-1 flex items-center gap-1.5 font-semibold"><Paperclip className="size-4 text-primary" /> เอกสารประกอบการประชุม</p>
            <p className="mb-3 text-xs text-muted-foreground">ไม่ใส่ก็ได้ แนบวาระหรือเอกสารประกอบ (.docx) ระบบดึงวาระให้ถ้ายังไม่มี และใช้ตรวจชื่อ ตัวเลข วันที่ในสรุป</p>
            <MeetingDocs jobId={jobId} docs={docs} onChange={setDocs} onAgenda={setAgendaItems} />
          </section>

          <section>
            <p className="mb-1 flex items-center gap-1.5 font-semibold"><FileText className="size-4 text-primary" /> รูปแบบสรุป</p>
            <p className="mb-3 text-xs text-muted-foreground">ผู้ดูแลเพิ่มหรือแก้รูปแบบได้ที่ หลังบ้าน → Template สรุป</p>
            {templates.length ? <TemplatePicker templates={templates} value={tpl?.id} onChange={setTplId} /> : <div className="h-20 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />}
          </section>

          <div className="flex flex-wrap items-center gap-2 border-t pt-4">
            <Button size="lg" onClick={start} className="h-11 rounded-xl bg-brand px-6 text-white hover:bg-brand/90">
              <Sparkles /> {done ? "สรุปใหม่" : "สรุปการประชุม"}
            </Button>
            {done && <Button variant="ghost" onClick={() => setSetup(false)}>กลับไปที่สรุปเดิม</Button>}
            {s?.message && !done && <span className="text-xs text-muted-foreground">{s.message}</span>}
          </div>
          {s?.status === "error" && <p className="rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{s.error}</p>}
          {err && <p className="rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{err}</p>}
        </CardContent>
      </Card>
    );
  }

  /* ---------------- running ---------------- */
  if (running) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center" aria-live="polite">
          <Loader2 className="size-8 animate-spin text-primary motion-reduce:animate-none" />
          <div>
            <p className="font-semibold">กำลังสรุป · {s.message}</p>
            <p className="text-xs text-muted-foreground">
              รูปแบบ: {s.templateName}
              {s.agenda?.length ? ` · ${s.agenda.length} วาระ` : ""}
            </p>
          </div>
          <div className="h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted">
            <motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${s.percent}%` }} />
          </div>
          <Button
            variant="ghost"
            onClick={async () => {
              if (!window.confirm("หยุดการสรุป?")) return;
              try {
                setS(await cancelSummary(jobId));
              } catch (e) {
                setErr(e instanceof Error ? e.message : "หยุดไม่ได้");
              }
            }}
          >
            <X /> หยุด
          </Button>
        </CardContent>
      </Card>
    );
  }

  /* ---------------- done ---------------- */
  return (
    <div className="flex flex-col gap-3 pb-20">
      <div className="flex flex-wrap items-center gap-2">
        {s.templateName && <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{s.templateName}</span>}
        {s.editedAt && <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">แก้ไขโดยผู้ใช้แล้ว</span>}
        <span className="flex-1" />
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(s.text ?? "");
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Copy /> {copied ? "คัดลอกแล้ว" : "คัดลอก"}
        </Button>
        {(["docx", "md"] as const).map((f) => (
          <a
            key={f}
            href={summaryDownloadUrl(jobId, f)}
            onClick={(e) => {
              if (dirty && !window.confirm("ยังไม่ได้บันทึกการแก้ไข ไฟล์ที่ดาวน์โหลดจะเป็นฉบับก่อนแก้ ดาวน์โหลดต่อไหม?")) e.preventDefault();
            }}
            className={
              f === "docx"
                ? "inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-[0.8rem] font-medium text-primary-foreground hover:bg-primary/90"
                : "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[0.8rem] font-medium hover:bg-muted"
            }
          >
            {f === "docx" ? <FileText className="size-3.5" /> : <Download className="size-3.5" />}
            {f === "docx" ? "Word" : "Markdown"}
          </a>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setSetup(true)}><RefreshCw /> สรุปใหม่ / เปลี่ยนรูปแบบ</Button>
      </div>

      {stale && (
        <div className="rounded-xl border border-brand/40 bg-orange-50 px-4 py-3 text-sm">
          บันทึกการประชุมถูกแก้หลังจากสรุปนี้ สรุปอาจไม่ตรงกับบันทึกล่าสุด กด &quot;สรุปใหม่&quot; ถ้าต้องการให้ตรง
        </div>
      )}
      {err && <p className="rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{err}</p>}

      {draft && (
        <SummaryChat
          jobId={jobId}
          initial={s.chat ?? []}
          current={draft}
          onChange={(d) => {
            setDraft(d);
            setDirty(true);
          }}
        />
      )}

      {draft ? (
        <SummaryEditor
          data={draft}
          onChange={(d) => {
            setDraft(d);
            setDirty(true);
          }}
        />
      ) : (
        <Card>
          <CardContent>
            <article className="prose-summary text-[15px] leading-7">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{s.text ?? ""}</ReactMarkdown>
            </article>
            <p className="mt-4 text-xs text-muted-foreground">สรุปนี้แก้ทีละส่วนไม่ได้ เพราะ AI ตอบไม่ตรงรูปแบบ กด &quot;สรุปใหม่&quot; เพื่อลองอีกครั้ง</p>
          </CardContent>
        </Card>
      )}

      <p className="rounded-lg bg-muted px-4 py-2 text-xs text-muted-foreground">สรุปโดย AI จากบันทึกอัตโนมัติ อาจผิดหรือตกหล่น ควรอ่านทวนก่อนส่งต่อ</p>

      {/* save bar */}
      <AnimatePresence>
        {(dirty || savedAt > 0) && (
          <motion.div
            initial={reduce ? false : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? undefined : { y: 40, opacity: 0 }}
            className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border bg-background px-4 py-3 shadow-lg md:left-[calc(16rem+1rem)]"
            role="status"
          >
            {dirty ? (
              <>
                <span className="size-2 rounded-full bg-brand" />
                <span className="flex-1 text-sm font-medium">มีการแก้ไขที่ยังไม่บันทึก</span>
                <Button variant="ghost" size="sm" disabled={saving} onClick={() => { setDraft(s.data ?? null); setDirty(false); }}>ยกเลิกการแก้</Button>
                <Button size="sm" disabled={saving} onClick={save}>{saving ? <Loader2 className="animate-spin" /> : <Check />} บันทึก</Button>
              </>
            ) : (
              <span className="flex items-center gap-2 text-sm font-medium text-emerald-700"><Check className="size-4" /> บันทึกแล้ว</span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
