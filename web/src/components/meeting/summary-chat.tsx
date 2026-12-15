"use client";

/* Chat to change the summary with kiro-cli.
   The person types what to change ("ย่อวาระ 2 ให้สั้นลง"). The AI answers and may send back a changed summary.
   The change goes into the editor as an unsaved edit: the person reads it, then presses "บันทึก" (or undoes it). */
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Bot, ChevronDown, Loader2, MessageSquareText, RotateCcw, SendHorizontal, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ChatMsg, chatSummary, clearSummaryChat, MeetingSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

const IDEAS = ["ย่อภาพรวมให้เหลือ 2 ประโยค", "เขียนมติให้เป็นภาษาทางการขึ้น", "รวมงานที่ต้องทำทั้งหมดไว้ในหัวข้อใหม่", "ใครรับงานอะไรบ้าง"];

export default function SummaryChat({
  jobId,
  initial,
  current,
  onChange,
}: {
  jobId: string;
  initial: ChatMsg[];
  /** what the person sees now in the editor */
  current: MeetingSummary;
  /** the AI changed the summary: put it in the editor (unsaved) */
  onChange: (d: MeetingSummary) => void;
}) {
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(true);
  const [msgs, setMsgs] = useState<ChatMsg[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  /** the summary before the AI's last change, for "ย้อนกลับ" */
  const [undo, setUndo] = useState<{ at: number; data: MeetingSummary } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [msgs, busy, reduce]);

  const send = async (m = text) => {
    const q = m.trim();
    if (!q || busy) return;
    setErr("");
    setBusy(true);
    setText("");
    setMsgs((l) => [...l, { role: "user", text: q, at: Date.now() }]);
    try {
      const before = current;
      const r = await chatSummary(jobId, q, current);
      setMsgs(r.chat);
      if (r.data) {
        onChange(r.data);
        setUndo({ at: r.chat[r.chat.length - 1]?.at ?? Date.now(), data: before });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ส่งข้อความไม่ได้");
      setMsgs((l) => l.slice(0, -1));
      setText(q);
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (!window.confirm("ล้างแชททั้งหมด? สรุปจะยังอยู่เหมือนเดิม")) return;
    try {
      await clearSummaryChat(jobId);
      setMsgs([]);
      setUndo(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ล้างไม่ได้");
    }
  };

  return (
    <Card className="border-primary/30">
      <CardContent className="flex flex-col gap-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-3 text-left" aria-expanded={open}>
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><MessageSquareText className="size-4.5" /></span>
          <span className="flex-1">
            <span className="block font-semibold">แก้สรุปด้วยแชท</span>
            <span className="block text-xs text-muted-foreground">บอก AI ว่าอยากแก้อะไร แล้วตรวจก่อนกดบันทึก</span>
          </span>
          <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>

        {open && (
          <>
            <div ref={box} className="flex max-h-80 min-h-24 flex-col gap-3 overflow-y-auto rounded-xl bg-muted/40 p-3" aria-live="polite">
              {!msgs.length && !busy && (
                <div className="flex flex-col gap-2 py-2">
                  <p className="text-sm text-muted-foreground">ลองพิมพ์ เช่น</p>
                  <div className="flex flex-wrap gap-2">
                    {IDEAS.map((i) => (
                      <button key={i} type="button" onClick={() => send(i)} className="rounded-full border bg-background px-3 py-1 text-xs hover:border-primary hover:text-primary">
                        {i}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m, i) => (
                <motion.div
                  key={`${m.at}-${i}`}
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={cn("flex gap-2", m.role === "user" && "flex-row-reverse")}
                >
                  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full", m.role === "user" ? "bg-brand/15 text-orange-700" : "bg-primary/10 text-primary")}>
                    {m.role === "user" ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
                  </span>
                  <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-6 whitespace-pre-wrap", m.role === "user" ? "bg-brand text-white" : "border bg-background")}>
                    {m.text}
                    {m.role === "ai" && m.changed && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2 text-xs">
                        <span className="font-semibold text-primary">แก้สรุปแล้ว · ยังไม่บันทึก</span>
                        {undo?.at === m.at && (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-muted-foreground underline hover:text-foreground"
                            onClick={() => {
                              onChange(undo.data);
                              setUndo(null);
                            }}
                          >
                            <RotateCcw className="size-3" /> ย้อนกลับ
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> AI กำลังแก้สรุป อาจใช้เวลา 1-2 นาที
                </div>
              )}
            </div>

            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="เช่น เพิ่มงานให้คุณสมชายส่งรายงานภายในวันศุกร์ ในวาระ 2"
                disabled={busy}
                maxLength={2000}
                rows={2}
                className="max-h-40 min-h-11 resize-none"
                aria-label="ข้อความถึง AI"
              />
              <Button type="submit" size="icon" disabled={busy || !text.trim()} className="size-11 shrink-0 rounded-xl bg-brand text-white hover:bg-brand/90" aria-label="ส่ง">
                {busy ? <Loader2 className="animate-spin" /> : <SendHorizontal />}
              </Button>
            </form>

            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="flex-1">Enter เพื่อส่ง · Shift+Enter ขึ้นบรรทัดใหม่ · ข้อความสรุปและบันทึกถูกส่งไป Kiro</span>
              {msgs.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clear} disabled={busy}><Trash2 /> ล้างแชท</Button>
              )}
            </div>
            {err && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700">{err}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
