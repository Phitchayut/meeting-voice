"use client";

/* Summary templates (real data). Pick on the left, edit on the right.
   A template decides: by agenda or by topic, which extra parts come after the agenda items,
   the tone, and any extra advice for the AI. People pick one in the Summary tab. */
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp, Check, ListOrdered, Loader2, Plus, Star, Trash2, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PageBody, PageTitle } from "@/components/app/motion";
import { createTemplate, deleteTemplate, listTemplates, setDefaultTemplate, Template, updateTemplate } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function TemplatesPage() {
  const reduce = useReducedMotion();
  const [list, setList] = useState<Template[]>([]);
  const [selId, setSelId] = useState<string>();
  const [draft, setDraft] = useState<Template | null>(null);
  const [newSec, setNewSec] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [err, setErr] = useState("");

  const load = async (keep?: string) => {
    const l = await listTemplates();
    setList(l);
    const id = [keep, selId].find((x) => x && l.some((t) => t.id === x)) ?? l.find((t) => t.isDefault)?.id ?? l[0]?.id;
    setSelId(id);
    setDraft(structuredClone(l.find((t) => t.id === id) ?? l[0] ?? null));
  };
  useEffect(() => {
    load().catch(() => setErr("โหลด Template ไม่ได้ ตรวจว่าเปิดระบบหลังบ้านแล้ว"));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (id: string) => {
    if (dirty && !window.confirm("ยังไม่ได้บันทึก Template นี้ เปลี่ยนไปอันอื่นเลยไหม?")) return;
    setSelId(id);
    setDraft(structuredClone(list.find((t) => t.id === id) ?? null));
    setState("idle");
  };
  const orig = list.find((t) => t.id === selId);
  const dirty = !!draft && !!orig && JSON.stringify(draft) !== JSON.stringify(orig);
  const set = (p: Partial<Template>) => {
    setState("idle");
    setDraft((d) => (d ? { ...d, ...p } : d));
  };
  const move = (i: number, d: -1 | 1) => {
    if (!draft) return;
    const s = [...draft.sections];
    const j = i + d;
    if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
    set({ sections: s });
  };

  /** Do one change, then reload. `fn` may return the id to show next. */
  const run = async (fn: () => Promise<unknown>, keep?: string) => {
    setErr("");
    try {
      const r = await fn();
      await load(typeof r === "string" ? r : keep);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ทำไม่สำเร็จ");
      return false;
    }
  };

  const save = async () => {
    if (!draft) return;
    setState("saving");
    if (await run(() => updateTemplate(draft.id, draft), draft.id)) setState("saved");
    else setState("idle");
  };

  return (
    <PageBody wide>
      <PageTitle
        title="Template สรุป"
        sub='รูปแบบที่ผู้ใช้เลือกได้ตอนกด "สรุปการประชุม"'
        right={
          <Button
            onClick={() =>
              run(async () => {
                const t = await createTemplate({ name: "Template ใหม่", note: "", tone: "ทางการ", byAgenda: true, attendees: true, sections: [], instructions: "", speakers: false, layout: "standard" });
                return t.id;
              })
            }
            className="bg-brand text-white hover:bg-brand/90"
          >
            <Plus /> สร้าง Template
          </Button>
        }
      />
      {err && <p className="mb-3 rounded-lg bg-red-500/10 px-4 py-2 text-sm text-red-700">{err}</p>}

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="flex flex-col gap-2">
          {list.map((x) => (
            <button
              key={x.id}
              onClick={() => pick(x.id)}
              className={cn("rounded-xl border bg-card p-4 text-left transition-colors", x.id === selId ? "border-2 border-primary bg-primary/5" : "hover:bg-muted/50")}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="font-semibold">{x.name}</p>
                {x.isDefault && <Badge className="border-0 bg-primary/10 text-primary shadow-none">ค่าเริ่มต้น</Badge>}
                {x.byAgenda && <Badge className="border-0 bg-brand/15 text-orange-700 shadow-none">ตามวาระ</Badge>}
                {x.speakers && <Badge className="border-0 bg-muted text-muted-foreground shadow-none">ระบุผู้พูด</Badge>}
                {x.layout === "tonnamm" && <Badge className="border-0 bg-muted text-muted-foreground shadow-none">Word แบบฟอร์ม</Badge>}
              </div>
              <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{x.note || "ไม่มีคำอธิบาย"}</p>
            </button>
          ))}
          {!list.length && !err && [0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />)}
        </div>

        {draft && (
          <Card>
            <CardContent className="flex flex-col gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">ชื่อ Template<Input className="mt-1.5" value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
                <label className="text-sm font-medium">ใช้เมื่อ<Input className="mt-1.5" value={draft.note} placeholder="เช่น ประชุมกรรมการ" onChange={(e) => set({ note: e.target.value })} /></label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-3 rounded-xl border p-3">
                  <Switch checked={draft.byAgenda} onCheckedChange={(v) => set({ byAgenda: v })} />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-medium"><ListOrdered className="size-4 text-orange-600" /> สรุปตามวาระ</span>
                    <span className="text-xs text-muted-foreground">มีมติท้ายแต่ละวาระ ถ้าประชุมไม่ได้ใส่วาระ ระบบตั้งวาระให้จากลำดับเรื่องที่คุย ปิด = แบ่งเป็นประเด็น</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-xl border p-3">
                  <Switch checked={draft.attendees} onCheckedChange={(v) => set({ attendees: v })} />
                  <span>
                    <span className="text-sm font-medium">ใส่รายชื่อผู้เข้าร่วม</span>
                    <span className="block text-xs text-muted-foreground">จากชื่อคนพูดในบันทึก</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 rounded-xl border p-3">
                  <Switch checked={draft.speakers} onCheckedChange={(v) => set({ speakers: v })} />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-medium"><UserRound className="size-4 text-primary" /> ระบุชื่อผู้พูดในสรุป</span>
                    <span className="text-xs text-muted-foreground">
                      {draft.speakers ? 'เช่น "คุณภาคภูมิเสนอให้..."' : 'ปิด (แบบที่ใช้ส่วนใหญ่) เขียนในนามที่ประชุม เช่น "ที่ประชุมหารือ..."'}
                    </span>
                  </span>
                </label>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium">หน้าตาไฟล์ Word</p>
                <div className="inline-flex rounded-lg bg-muted p-1">
                  {(
                    [
                      ["standard", "มาตรฐาน (สีน้ำเงิน/ส้ม)"],
                      ["tonnamm", "แบบฟอร์ม DEV-Tonnamm"],
                    ] as const
                  ).map(([v, label]) => (
                    <button key={v} onClick={() => set({ layout: v })} className={cn("rounded-md px-4 py-1.5 text-sm font-medium", draft.layout === v ? "bg-background text-primary shadow-sm" : "text-muted-foreground")}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {draft.layout === "tonnamm"
                    ? "หัวเรื่อง วันเวลา สถานที่ ผู้เข้าร่วม แล้วแต่ละประเด็นมี ประเด็นหารือ (หัวข้อ + รายละเอียด) และ มติที่ประชุม (ข้อ 1, 2, ...) ตัวอักษร TH Sarabun New 16 สีดำ"
                    : "มีกล่องมติสีส้ม ตารางงานที่ต้องทำ สรุปงานท้ายเล่ม และช่องลงชื่อ"}
                </p>
              </div>

              <div>
                <p className="text-sm font-medium">หัวข้อเพิ่มเติมท้ายสรุป</p>
                <p className="mb-2 text-xs text-muted-foreground">ทุกสรุปมี ภาพรวม และ{draft.byAgenda ? "วาระ (สิ่งที่คุย · มติ · งานที่ต้องทำ)" : "ประเด็น (สิ่งที่คุย · ข้อสรุป · งานที่ต้องทำ)"} อยู่แล้ว ใส่เฉพาะส่วนที่ต้องการเพิ่ม</p>
                <ul className="flex flex-col gap-1.5">
                  <AnimatePresence initial={false}>
                    {draft.sections.map((s, i) => (
                      <motion.li
                        key={s + i}
                        layout={!reduce}
                        initial={reduce ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduce ? undefined : { opacity: 0 }}
                        className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2"
                      >
                        <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
                        <span className="flex-1 text-sm">{s}</span>
                        <Button size="icon-xs" variant="ghost" aria-label="เลื่อนขึ้น" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                        <Button size="icon-xs" variant="ghost" aria-label="เลื่อนลง" disabled={i === draft.sections.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                        <Button size="icon-xs" variant="ghost" aria-label="ลบหัวข้อ" onClick={() => set({ sections: draft.sections.filter((_, k) => k !== i) })}><Trash2 /></Button>
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </ul>
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newSec.trim()) return;
                    set({ sections: [...draft.sections, newSec.trim()] });
                    setNewSec("");
                  }}
                >
                  <Input value={newSec} onChange={(e) => setNewSec(e.target.value)} placeholder="เช่น คำถามที่ยังค้าง, ความเสี่ยงที่พบ" />
                  <Button type="submit" variant="outline"><Plus /> เพิ่ม</Button>
                </form>
              </div>

              <div>
                <p className="mb-2 text-sm font-medium">น้ำเสียงของสรุป</p>
                <div className="inline-flex rounded-lg bg-muted p-1">
                  {(["ทางการ", "กันเอง"] as const).map((tone) => (
                    <button key={tone} onClick={() => set({ tone })} className={cn("rounded-md px-4 py-1.5 text-sm font-medium", draft.tone === tone ? "bg-background text-primary shadow-sm" : "text-muted-foreground")}>
                      {tone}
                    </button>
                  ))}
                </div>
              </div>

              <label className="text-sm font-medium">
                คำแนะนำเพิ่มเติมถึง AI <span className="font-normal text-muted-foreground">(ไม่ใส่ก็ได้)</span>
                <Textarea
                  className="mt-1.5"
                  rows={2}
                  value={draft.instructions}
                  onChange={(e) => set({ instructions: e.target.value })}
                  placeholder='เช่น เขียนมติให้ขึ้นต้นด้วย "ที่ประชุมมีมติ" · สรุปไม่เกิน 3 ประเด็น'
                />
              </label>

              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <Button onClick={save} disabled={!dirty || state === "saving"}>
                  {state === "saving" ? <Loader2 className="animate-spin" /> : state === "saved" ? <Check /> : null}
                  {state === "saved" && !dirty ? "บันทึกแล้ว" : "บันทึก"}
                </Button>
                {!draft.isDefault && (
                  <Button variant="outline" onClick={() => run(() => setDefaultTemplate(draft.id), draft.id)}><Star /> ตั้งเป็นค่าเริ่มต้น</Button>
                )}
                {!draft.isDefault && (
                  <Button
                    variant="destructive"
                    onClick={() => {
                      if (window.confirm(`ลบ Template "${draft.name}"? สรุปที่ทำไปแล้วไม่หาย`)) void run(() => deleteTemplate(draft.id));
                    }}
                  >
                    <Trash2 /> ลบ
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </PageBody>
  );
}
