"use client";

/* System settings (real data): which engine does each job.
   Engines that are not connected yet are listed too, greyed out, so the admin sees what can come next. */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, Check, Cloud, FileAudio, Gavel, HardDrive, Loader2, Mic, Sparkles, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageBody, PageTitle } from "@/components/app/motion";
import { Engine, EngineKind, getSystemSettings, ModeKey, putSystemSettings, SystemSettings } from "@/lib/api";
import { cn } from "@/lib/utils";
import WorkerSettingsPanel from "./worker-settings";

const KEY: Record<EngineKind, keyof SystemSettings> = {
  live: "liveEngine",
  file: "fileEngine",
  diarize: "diarizeEngine",
  summary: "summaryEngine",
};

const SECTIONS: { kind: EngineKind; title: string; sub: string; icon: typeof Mic }[] = [
  { kind: "live", title: "ฟังเสียงสด", sub: "ข้อความร่างที่ขึ้นระหว่างอัดเสียง", icon: Mic },
  { kind: "file", title: "ถอดเสียงเต็ม", sub: "บันทึกฉบับจริง ทั้งไฟล์ที่แนบ และหลังอัดเสียงเสร็จ", icon: FileAudio },
  { kind: "diarize", title: "แยกคนพูด", sub: "บอกว่าใครพูดช่วงไหน", icon: Users },
  { kind: "summary", title: "สรุปการประชุม", sub: "เขียนสรุป มติ และงานที่ต้องทำ", icon: Sparkles },
];

const QUALITY: { v: ModeKey; label: string; note: string }[] = [
  { v: "flash", label: "เร็ว", note: "Flash · ไม่มีวรรคตอน" },
  { v: "normal", label: "สมดุล (แนะนำ)", note: "Normal · ใส่วรรคตอน" },
  { v: "performance", label: "แม่นที่สุด", note: "Performance · ช้ากว่าราว 2 เท่า" },
];

function EngineCard({ e, on, onPick }: { e: Engine; on: boolean; onPick: () => void }) {
  const ready = e.status === "ready";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={!ready}
      onClick={onPick}
      className={cn(
        "relative flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors",
        on ? "border-2 border-primary bg-primary/5" : ready ? "bg-card hover:bg-muted/50" : "cursor-not-allowed bg-muted/30 opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2 pr-5">
        <div>
          <p className="font-semibold leading-tight">{e.name}</p>
          <p className="text-xs text-muted-foreground">{e.vendor}</p>
        </div>
      </div>
      {on && <Check className="absolute top-4 right-4 size-4 text-primary" />}
      <div className="flex flex-wrap gap-1.5">
        {e.where === "local" ? (
          <Badge className="border-0 bg-emerald-500/10 text-emerald-700 shadow-none"><HardDrive /> ในเครื่อง</Badge>
        ) : (
          <Badge className="border-0 bg-brand/15 text-orange-700 shadow-none"><Cloud /> คลาวด์ ส่งข้อมูลออก</Badge>
        )}
        <Badge variant="outline">{e.paid ? "เสียเงิน" : "ฟรี"}</Badge>
        {e.status === "planned" && <Badge className="border-0 bg-muted text-muted-foreground shadow-none">ยังไม่ได้เชื่อมต่อ</Badge>}
        {e.status === "not-ready" && <Badge className="border-0 bg-red-500/10 text-red-700 shadow-none">ยังไม่พร้อม</Badge>}
      </div>
      {e.note && <p className="text-xs text-muted-foreground">{e.note}</p>}
      {e.status === "not-ready" && e.reason && <p className="text-xs text-red-700">{e.reason}</p>}
      {e.status === "planned" && e.keyEnv && (
        <p className="text-[11px] text-muted-foreground">ต้องใช้ API key (<code>{e.keyEnv}</code>) และเชื่อมต่อเพิ่ม</p>
      )}
    </button>
  );
}

export default function SettingsPage() {
  const reduce = useReducedMotion();
  const [saved, setSaved] = useState<SystemSettings | null>(null);
  const [draft, setDraft] = useState<SystemSettings | null>(null);
  const [list, setList] = useState<Engine[]>([]);
  const [showPlanned, setShowPlanned] = useState(true);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [err, setErr] = useState("");

  useEffect(() => {
    getSystemSettings()
      .then((r) => {
        setSaved(r.settings);
        setDraft(r.settings);
        setList(r.engines);
      })
      .catch(() => setErr("โหลดการตั้งค่าไม่ได้ ตรวจว่าเปิดระบบหลังบ้านแล้ว"));
  }, []);

  const dirty = useMemo(() => !!draft && !!saved && JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const set = (p: Partial<SystemSettings>) => {
    setState("idle");
    setDraft((d) => (d ? { ...d, ...p } : d));
  };

  const save = async () => {
    if (!draft) return;
    setState("saving");
    setErr("");
    try {
      const r = await putSystemSettings(draft);
      setSaved(r.settings);
      setDraft(r.settings);
      setList(r.engines);
      setState("saved");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
      setState("idle");
    }
  };

  return (
    <PageBody wide>
      <PageTitle
        title="ตั้งค่าระบบ"
        sub="เลือกว่าแต่ละงานใช้ model หรือบริการตัวไหน มีผลกับการประชุมใหม่ทุกครั้ง"
        right={
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" className="accent-primary" checked={showPlanned} onChange={(e) => setShowPlanned(e.target.checked)} />
            แสดงตัวที่ยังไม่ได้เชื่อมต่อ
          </label>
        }
      />
      {err && <p className="mb-4 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{err}</p>}

      {!draft ? (
        <div className="flex flex-col gap-4">{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none" />)}</div>
      ) : (
        <div className="flex flex-col gap-5 pb-24">
          <WorkerSettingsPanel onSaved={() => {
            getSystemSettings().then((r) => setList(r.engines)).catch(() => undefined);
          }} />
          {SECTIONS.map((s) => {
            const items = list.filter((e) => e.kind === s.kind && (showPlanned || e.status !== "planned"));
            const cur = draft[KEY[s.kind]] as string;
            return (
              <Card key={s.kind}>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><s.icon className="size-5" /></span>
                    <div>
                      <p className="font-semibold">{s.title}</p>
                      <p className="text-sm text-muted-foreground">{s.sub}</p>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label={s.title}>
                    {items.map((e) => (
                      <EngineCard key={e.id} e={e} on={e.id === cur} onPick={() => set({ [KEY[s.kind]]: e.id } as Partial<SystemSettings>)} />
                    ))}
                  </div>

                  {s.kind === "file" && cur === "visai" && (
                    <div className="grid gap-4 border-t pt-4 md:grid-cols-[1fr_260px]">
                      <div>
                        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Gavel className="size-4 text-primary" /> ความแม่นของ VISAI</p>
                        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="ความแม่น">
                          {QUALITY.map((q) => (
                            <button
                              key={q.v}
                              role="radio"
                              aria-checked={draft.fileQuality === q.v}
                              onClick={() => set({ fileQuality: q.v })}
                              className={cn("rounded-xl border p-3 text-left", draft.fileQuality === q.v ? "border-2 border-primary bg-primary/5" : "hover:bg-muted/50")}
                            >
                              <p className="text-sm font-semibold">{q.label}</p>
                              <p className="text-xs text-muted-foreground">{q.note}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><AudioLines className="size-4 text-primary" /> ความยาวต่อท่อน</p>
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min={5}
                            max={57}
                            value={draft.partMinutes}
                            onChange={(e) => set({ partMinutes: Number(e.target.value) })}
                            className="w-full accent-primary"
                            aria-label="ความยาวต่อท่อน (นาที)"
                          />
                          <span className="w-16 text-sm tabular-nums">{draft.partMinutes} นาที</span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">ไฟล์ยาวจะถูกตัดเป็นท่อน แล้วรวมกลับให้เอง</p>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
          <p className="text-xs text-muted-foreground">
            ตัวที่เป็น &quot;คลาวด์&quot; จะส่งเสียงหรือข้อความประชุมออกนอกองค์กร ควรผ่านฝ่ายความปลอดภัยก่อนเปิดใช้
          </p>
        </div>
      )}

      <AnimatePresence>
        {(dirty || state === "saved") && (
          <motion.div
            initial={reduce ? false : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduce ? undefined : { y: 40, opacity: 0 }}
            onAnimationComplete={() => state === "saved" && !dirty && setTimeout(() => setState("idle"), 1500)}
            className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border bg-background px-4 py-3 shadow-lg md:left-[calc(16rem+1rem)]"
            role="status"
          >
            {dirty ? (
              <>
                <span className="size-2 rounded-full bg-brand" />
                <span className="flex-1 text-sm font-medium">มีการเปลี่ยนแปลงที่ยังไม่บันทึก</span>
                <Button variant="ghost" size="sm" onClick={() => setDraft(saved)}>ยกเลิก</Button>
                <Button size="sm" disabled={state === "saving"} onClick={save}>
                  {state === "saving" ? <Loader2 className="animate-spin" /> : <Check />} บันทึก
                </Button>
              </>
            ) : (
              <span className="flex items-center gap-2 text-sm font-medium text-emerald-700"><Check className="size-4" /> บันทึกแล้ว ใช้กับการประชุมใหม่</span>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </PageBody>
  );
}
