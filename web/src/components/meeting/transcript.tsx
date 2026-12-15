"use client";

/* The meeting text. Everything a person may need to fix, nothing more:
   - click a line to change its words, split it where a new person starts, join it to the line above
   - click a name to give the line to someone else
   - tick many lines and give them all to one person
   - find a wrong word and replace it everywhere (CBD -> CPD) */
import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRightLeft, Combine, RotateCcw, Scissors, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteSegment, editSegment, fmtDur, mergeUp, moveSegments, replaceAll, Result, Seg, Speaker, splitSegment,
} from "@/lib/api";
import { colorAt } from "./colors";
import { cn } from "@/lib/utils";

const selectCls = "h-8 rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function Hl({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const out: React.ReactNode[] = [];
  const low = text.toLowerCase();
  const ql = q.toLowerCase();
  let i = 0;
  for (let k = 0; k < 200; k++) {
    const j = low.indexOf(ql, i);
    if (j < 0) break;
    out.push(text.slice(i, j), <mark key={j} className="rounded bg-brand/30 px-0.5">{text.slice(j, j + q.length)}</mark>);
    i = j + q.length;
  }
  out.push(text.slice(i));
  return <>{out}</>;
}

const countIn = (segs: Seg[], find: string, matchCase: boolean) => {
  const f0 = find.trim();
  if (!f0) return 0;
  const f = matchCase ? f0 : f0.toLowerCase();
  let n = 0;
  for (const s of segs) {
    const t = matchCase ? s.text : s.text.toLowerCase();
    for (let i = t.indexOf(f); i >= 0; i = t.indexOf(f, i + f.length)) n++;
  }
  return n;
};

function LineEditor({
  jobId, seg, index, speakers, busy, onClose, run,
}: {
  jobId: string;
  seg: Seg;
  index: number;
  speakers: Speaker[];
  busy: boolean;
  onClose: () => void;
  run: (fn: () => Promise<Result>) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(seg.text);
  const [after, setAfter] = useState("same");
  const box = useRef<HTMLTextAreaElement>(null);
  const changed = draft.trim() !== seg.text;

  const save = async () => {
    if (!changed) return onClose();
    if (await run(() => editSegment(jobId, index, { text: draft }))) onClose();
  };
  const split = async () => {
    const at = box.current?.selectionStart ?? 0;
    if (at <= 0 || at >= draft.length) return window.alert("วางเคอร์เซอร์ตรงจุดที่คนพูดเปลี่ยน แล้วกดอีกครั้ง");
    const speakerAfter = after === "same" ? undefined : after === "none" ? null : Number(after);
    const ok = await run(async () => {
      if (changed) await editSegment(jobId, index, { text: draft });
      return splitSegment(jobId, index, at, speakerAfter);
    });
    if (ok) onClose();
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        ref={box}
        autoFocus
        value={draft}
        disabled={busy}
        rows={Math.min(8, Math.max(2, Math.ceil(draft.length / 70)))}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
        }}
        className="border-primary text-[15px] leading-7"
        aria-label="แก้ข้อความบรรทัดนี้"
      />
      {seg.original !== undefined && <p className="text-xs text-muted-foreground">ข้อความเดิม: {seg.original}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || !draft.trim()} onClick={save}>บันทึก</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onClose}>ยกเลิก</Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button size="sm" variant="outline" disabled={busy} onClick={split} title="วางเคอร์เซอร์ตรงจุดที่คนพูดเปลี่ยน">
          <Scissors /> แยกบรรทัดตรงเคอร์เซอร์
        </Button>
        {speakers.length > 0 && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            ส่วนหลังเป็นของ
            <select className={selectCls} value={after} disabled={busy} onChange={(e) => setAfter(e.target.value)}>
              <option value="same">คนเดิม</option>
              {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="none">ไม่ระบุ</option>
            </select>
          </label>
        )}
        <span className="mx-1 h-5 w-px bg-border" />
        {index > 0 && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => (await run(() => mergeUp(jobId, index))) && onClose()}>
            <Combine /> รวมกับบรรทัดบน
          </Button>
        )}
        {seg.original !== undefined && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={async () => (await run(() => editSegment(jobId, index, { revert: true }))) && onClose()}>
            <RotateCcw /> คืนข้อความเดิม
          </Button>
        )}
        <Button
          size="sm"
          variant="destructive"
          disabled={busy}
          onClick={async () => {
            if (window.confirm("ลบบรรทัดนี้? ย้อนกลับไม่ได้")) (await run(() => deleteSegment(jobId, index))) && onClose();
          }}
        >
          <Trash2 /> ลบ
        </Button>
      </div>
    </div>
  );
}

export default function Transcript({
  jobId, result, busy, run, showTime,
}: {
  jobId: string;
  result: Result;
  busy: boolean;
  run: (fn: () => Promise<Result>) => Promise<boolean>;
  showTime: boolean;
}) {
  const reduce = useReducedMotion();
  const speakers = result.speakers ?? [];
  const hasSpeakers = speakers.length > 0;
  const idxOf = useMemo(() => new Map(speakers.map((s, i) => [s.id, i])), [speakers]);
  const nameOf = useMemo(() => new Map(speakers.map((s) => [s.id, s.name])), [speakers]);

  const [q, setQ] = useState("");
  const [showReplace, setShowReplace] = useState(false);
  const [repl, setRepl] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [tagEdit, setTagEdit] = useState<number | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [last, setLast] = useState<number | null>(null);
  const [moveTo, setMoveTo] = useState("");

  const rows = useMemo(() => {
    const all = result.segments.map((s, i) => ({ s, i }));
    if (!q.trim()) return all;
    const ql = q.trim().toLowerCase();
    return all.filter(({ s }) => s.text.toLowerCase().includes(ql) || (s.speaker != null && (nameOf.get(s.speaker) ?? "").toLowerCase().includes(ql)));
  }, [q, result.segments, nameOf]);
  const found = useMemo(() => countIn(result.segments, q, matchCase), [result.segments, q, matchCase]);
  const edited = result.segments.filter((s) => s.original !== undefined).length;

  const runClear = async (fn: () => Promise<Result>) => {
    const ok = await run(fn);
    if (ok) {
      setSel(new Set());
      setLast(null);
    }
    return ok;
  };

  const toggle = (i: number, shift: boolean) => {
    setSel((old) => {
      const n = new Set(old);
      if (shift && last !== null) {
        const [a, b] = last < i ? [last, i] : [i, last];
        for (let k = a; k <= b; k++) n.add(k);
      } else if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
    setLast(i);
  };

  const doReplace = async () => {
    if (!found) return;
    if (!window.confirm(`เปลี่ยน "${q.trim()}" เป็น "${repl}" ทั้งหมด ${found} จุด?`)) return;
    let n = 0;
    const ok = await run(async () => {
      const r = await replaceAll(jobId, q, repl, matchCase);
      n = r.replaced;
      return r;
    });
    if (ok) {
      setMsg(`เปลี่ยนแล้ว ${n} จุด`);
      setQ(repl);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* search + replace */}
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); setMsg(""); }} placeholder="ค้นหาในบันทึก หรือชื่อคน" className="h-9 pl-9" />
          </div>
          <Button variant={showReplace ? "secondary" : "outline"} onClick={() => setShowReplace((v) => !v)}>
            <ArrowRightLeft /> แทนที่คำ
          </Button>
        </div>
        <AnimatePresence initial={false}>
          {showReplace && (
            <motion.div
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduce ? undefined : { height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-sm text-muted-foreground">เปลี่ยน &quot;{q.trim() || "…"}&quot; เป็น</span>
                <Input value={repl} onChange={(e) => setRepl(e.target.value)} placeholder="คำที่ถูก เช่น CPD" className="h-9 w-44" />
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input type="checkbox" className="accent-primary" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />
                  ตัวพิมพ์เล็กใหญ่ต้องตรง
                </label>
                <Button disabled={busy || !found} onClick={doReplace} className="bg-brand text-white hover:bg-brand/90">
                  เปลี่ยนทั้งหมด{q.trim() ? ` (${found})` : ""}
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      </div>

      {/* bulk move */}
      <AnimatePresence>
        {sel.size > 0 && (
          <motion.div
            initial={reduce ? false : { y: -6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? undefined : { y: -6, opacity: 0 }}
            className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-brand/40 bg-orange-50 px-3 py-2 shadow-sm"
            role="region"
            aria-label="บรรทัดที่เลือก"
          >
            <span className="text-sm font-semibold">เลือก {sel.size} บรรทัด</span>
            {hasSpeakers && (
              <>
                <span className="text-sm">ย้ายคำพูดไปเป็นของ</span>
                <select className={selectCls} value={moveTo} disabled={busy} onChange={(e) => setMoveTo(e.target.value)}>
                  <option value="">เลือกคน…</option>
                  {speakers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  <option value="none">ไม่ระบุ</option>
                </select>
                <Button
                  size="sm"
                  disabled={busy || moveTo === ""}
                  onClick={() => runClear(() => moveSegments(jobId, [...sel], moveTo === "none" ? null : Number(moveTo))).then(() => setMoveTo(""))}
                >
                  ย้าย
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}><X /> ไม่เลือก</Button>
          </motion.div>
        )}
      </AnimatePresence>

      <p className="text-xs text-muted-foreground">
        กดที่ข้อความเพื่อแก้{hasSpeakers ? " · กดที่ชื่อเพื่อเปลี่ยนคนพูด · ติ๊กหลายบรรทัด (กด Shift เลือกเป็นช่วง) เพื่อย้ายให้คนอื่น" : ""}
        {edited ? ` · แก้แล้ว ${edited} บรรทัด` : ""}
      </p>

      {/* lines */}
      <div className="rounded-xl border bg-card p-2">
        {rows.map(({ s, i }) => {
          const c = s.speaker != null ? colorAt(idxOf.get(s.speaker) ?? 0) : null;
          return (
            <div
              key={`${i}-${s.start}`}
              className={cn(
                "grid grid-cols-[20px_1fr] gap-x-3 gap-y-1 rounded-lg px-2 py-2 sm:grid-cols-[20px_56px_136px_1fr]",
                sel.has(i) ? "bg-primary/5" : "hover:bg-muted/40",
              )}
            >
              <input
                type="checkbox"
                className="mt-1.5 size-4 accent-primary"
                checked={sel.has(i)}
                onChange={(e) => toggle(i, (e.nativeEvent as MouseEvent).shiftKey)}
                aria-label={`เลือกบรรทัดที่ ${i + 1}`}
              />
              <span className="font-mono text-xs text-muted-foreground sm:pt-1.5">{showTime ? fmtDur(s.start) : ""}</span>
              <div className="col-start-2 sm:col-start-auto">
                {hasSpeakers &&
                  (tagEdit === i ? (
                    <select
                      autoFocus
                      className={cn(selectCls, "w-full")}
                      disabled={busy}
                      value={s.speaker ?? ""}
                      onBlur={() => setTagEdit(null)}
                      onChange={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value);
                        setTagEdit(null);
                        void run(() => editSegment(jobId, i, { speaker: v }));
                      }}
                    >
                      <option value="">ไม่ระบุ</option>
                      {speakers.map((sp) => <option key={sp.id} value={sp.id}>{sp.name}</option>)}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setTagEdit(i)}
                      title="กดเพื่อเปลี่ยนคนพูด"
                      className={cn(
                        "max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-semibold text-white",
                        c ? c.bg : "bg-slate-400",
                      )}
                    >
                      {s.speaker != null ? nameOf.get(s.speaker) : "ไม่ระบุ"}
                    </button>
                  ))}
              </div>
              <div className="col-start-2 sm:col-start-auto">
                {editing === i ? (
                  <LineEditor jobId={jobId} seg={s} index={i} speakers={speakers} busy={busy} run={runClear} onClose={() => setEditing(null)} />
                ) : (
                  <p
                    role="button"
                    tabIndex={0}
                    onClick={() => setEditing(i)}
                    onKeyDown={(e) => e.key === "Enter" && setEditing(i)}
                    className="cursor-text rounded px-1 text-[15px] leading-7 hover:bg-primary/5 focus-visible:bg-primary/5 focus-visible:outline-none"
                    title={s.original !== undefined ? `แก้แล้ว · เดิม: ${s.original}` : "กดเพื่อแก้"}
                  >
                    <Hl text={s.text} q={q.trim()} />
                    {s.original !== undefined && (
                      <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 align-middle text-[11px] font-semibold text-primary">แก้แล้ว</span>
                    )}
                  </p>
                )}
              </div>
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className="p-6 text-center text-sm text-muted-foreground">{q ? "ไม่พบคำนี้" : "ไม่มีข้อความ เสียงอาจเงียบ หรือไม่ใช่ภาษาไทย"}</p>
        )}
      </div>
    </div>
  );
}
