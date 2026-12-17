"use client";

/* The summary as cards a person can edit: overview, people, one card per agenda item
   (what was discussed, the resolution, action items), then extra sections from the template. */
import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Gavel, ListChecks, MessageSquareText, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { AgendaSummary, MeetingSummary } from "@/lib/api";
import { cn } from "@/lib/utils";

function Grow({
  value, onChange, placeholder, className, label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  label: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "w-full resize-none overflow-hidden rounded-md border border-transparent bg-transparent px-2 py-1 text-[15px] leading-7 outline-none transition-colors hover:border-border focus:border-ring focus:bg-background focus:ring-3 focus:ring-ring/30",
        className,
      )}
    />
  );
}

function ListEdit({ items, onChange, addLabel, label }: { items: string[]; onChange: (v: string[]) => void; addLabel: string; label: string }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {items.map((d, i) => (
        <li key={i} className="group flex items-start gap-1">
          <span className="mt-3.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
          <Grow value={d} label={`${label} ข้อ ${i + 1}`} onChange={(v) => onChange(items.map((x, k) => (k === i ? v : x)))} />
          <Button size="icon-xs" variant="ghost" className="mt-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label="ลบข้อนี้" onClick={() => onChange(items.filter((_, k) => k !== i))}>
            <X />
          </Button>
        </li>
      ))}
      <li>
        <Button size="sm" variant="ghost" className="text-primary" onClick={() => onChange([...items, ""])}>
          <Plus /> {addLabel}
        </Button>
      </li>
    </ul>
  );
}

const QUICK = ["ที่ประชุมรับทราบ", "ที่ประชุมมีมติอนุมัติ", "ที่ประชุมมีมติไม่อนุมัติ", "ให้นำกลับไปพิจารณาใหม่"];

function AgendaCard({
  a, unit, onChange, onRemove, index,
}: {
  a: AgendaSummary;
  unit: string;
  onChange: (a: AgendaSummary) => void;
  onRemove: () => void;
  index: number;
}) {
  const reduce = useReducedMotion();
  const set = (p: Partial<AgendaSummary>) => onChange({ ...a, ...p });
  const noResolution = !a.resolution.trim() || /^ไม่มี(มติ|การพิจารณา)/.test(a.resolution.trim());

  return (
    <motion.div
      id={`agenda-${index}`}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.3) }}
      className="scroll-mt-20"
    >
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <span className="mt-1 shrink-0 rounded-lg bg-primary px-2.5 py-1 text-xs font-bold text-primary-foreground">
              {unit} {a.no}
            </span>
            <Grow value={a.title} label={`ชื่อ${unit}`} onChange={(v) => set({ title: v })} className="text-base font-semibold" />
            <Button size="icon-sm" variant="ghost" aria-label={`ลบ${unit}นี้`} onClick={onRemove}><Trash2 /></Button>
          </div>

          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <MessageSquareText className="size-3.5" /> สิ่งที่คุยกัน
              <span className="font-normal">· บรรทัดแรกคือหัวข้อ ขึ้นบรรทัดใหม่เพื่อใส่รายละเอียด</span>
            </p>
            <ListEdit items={a.discussion} label="สิ่งที่คุย" addLabel="เพิ่มประเด็น" onChange={(discussion) => set({ discussion })} />
          </div>

          <div className={cn("rounded-xl border-l-4 p-3", noResolution ? "border-border bg-muted/40" : "border-brand bg-orange-50")}>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-orange-800">
              <Gavel className="size-3.5" /> มติที่ประชุม <span className="font-normal">· หลายมติ ให้ขึ้นบรรทัดใหม่</span>
            </p>
            <Grow value={a.resolution} label={`มติของ${unit} ${a.no}`} placeholder="พิมพ์มติ เช่น ที่ประชุมมีมติอนุมัติ..." onChange={(v) => set({ resolution: v })} className="font-medium" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => set({ resolution: a.resolution.trim() && !noResolution ? `${q} ${a.resolution.replace(/^ที่ประชุม(รับทราบ|มีมติ(อนุมัติ|ไม่อนุมัติ))\s*/, "")}`.trim() : q })}
                  className="rounded-full border border-brand/40 bg-background px-2.5 py-0.5 text-xs text-orange-800 hover:bg-orange-100"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><ListChecks className="size-3.5" /> งานที่ต้องทำ</p>
            {a.actions.length > 0 && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr><th className="px-2 py-1.5 text-left font-medium">งาน</th><th className="w-40 px-2 py-1.5 text-left font-medium">ผู้รับผิดชอบ</th><th className="w-32 px-2 py-1.5 text-left font-medium">กำหนดส่ง</th><th className="w-8" /></tr>
                  </thead>
                  <tbody>
                    {a.actions.map((t, i) => {
                      const up = (p: Partial<typeof t>) => set({ actions: a.actions.map((x, k) => (k === i ? { ...x, ...p } : x)) });
                      return (
                        <tr key={i} className="border-t">
                          <td className="p-1"><Input value={t.task} onChange={(e) => up({ task: e.target.value })} className="h-8 border-transparent shadow-none hover:border-border" aria-label="งาน" /></td>
                          <td className="p-1"><Input value={t.owner} onChange={(e) => up({ owner: e.target.value })} className="h-8 border-transparent shadow-none hover:border-border" aria-label="ผู้รับผิดชอบ" /></td>
                          <td className="p-1"><Input value={t.due} onChange={(e) => up({ due: e.target.value })} className="h-8 border-transparent shadow-none hover:border-border" aria-label="กำหนดส่ง" /></td>
                          <td className="p-1"><Button size="icon-xs" variant="ghost" aria-label="ลบงานนี้" onClick={() => set({ actions: a.actions.filter((_, k) => k !== i) })}><X /></Button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <Button size="sm" variant="ghost" className="mt-1 text-primary" onClick={() => set({ actions: [...a.actions, { task: "", owner: "ไม่ระบุ", due: "ไม่ระบุ" }] })}>
              <Plus /> เพิ่มงาน
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

export default function SummaryEditor({ data, onChange }: { data: MeetingSummary; onChange: (d: MeetingSummary) => void }) {
  const unit = data.kind === "agenda" ? "วาระที่" : "ประเด็นที่";
  const set = (p: Partial<MeetingSummary>) => onChange({ ...data, ...p });
  const totalActions = data.agendas.reduce((n, a) => n + a.actions.filter((t) => t.task.trim()).length, 0);

  return (
    <div className="flex flex-col gap-4">
      {/* overview */}
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-x-3">
            {(
              [
                ["title", "ชื่อการประชุม", "เช่น คณะอนุกรรมการ... ครั้งที่ 1/2569"],
                ["when", "วันและเวลา", "เช่น วันพุธที่ 9 ธันวาคม 2569 เวลา 13.30 น."],
                ["place", "สถานที่", "เช่น ห้องประชุม 6-4 และผ่าน Microsoft Teams"],
              ] as const
            ).map(([k, label, ph]) => (
              <div key={k} className="contents">
                <p className="pt-1.5 text-xs font-semibold text-muted-foreground">{label}</p>
                <Grow value={data[k] ?? ""} label={label} placeholder={ph} onChange={(v) => set({ [k]: v || undefined })} />
              </div>
            ))}
          </div>
          <p className="border-t pt-3 text-xs font-semibold text-muted-foreground">ภาพรวม</p>
          <Grow value={data.overview} label="ภาพรวม" onChange={(v) => set({ overview: v })} />
          {data.attendees.length > 0 || data.kind === "agenda" ? (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">ผู้เข้าร่วม</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {data.attendees.map((p, i) => (
                  <span key={i} className="inline-flex items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2.5 text-sm">
                    {p}
                    <button aria-label={`เอา ${p} ออก`} className="rounded-full p-0.5 hover:bg-muted" onClick={() => set({ attendees: data.attendees.filter((_, k) => k !== i) })}><X className="size-3" /></button>
                  </span>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget.elements.namedItem("p") as HTMLInputElement;
                    if (f.value.trim()) set({ attendees: [...data.attendees, f.value.trim()] });
                    f.value = "";
                  }}
                >
                  <Input name="p" placeholder="+ เพิ่มชื่อ" className="h-7 w-32 rounded-full text-sm" />
                </form>
              </div>
            </div>
          ) : null}
          {/* jump list */}
          {data.agendas.length > 2 && (
            <div className="flex flex-wrap gap-1.5 border-t pt-3">
              {data.agendas.map((a, i) => (
                <a key={i} href={`#agenda-${i}`} className="rounded-full bg-muted px-2.5 py-0.5 text-xs hover:bg-primary/10 hover:text-primary">
                  {unit} {a.no}
                </a>
              ))}
              <span className="ml-auto text-xs text-muted-foreground">งานที่ต้องทำรวม {totalActions} งาน</span>
            </div>
          )}
        </CardContent>
      </Card>

      {data.agendas.map((a, i) => (
        <AgendaCard
          key={i}
          index={i}
          a={a}
          unit={unit}
          onChange={(na) => set({ agendas: data.agendas.map((x, k) => (k === i ? na : x)) })}
          onRemove={() => {
            if (window.confirm(`ลบ${unit} ${a.no} ออกจากสรุป?`)) set({ agendas: data.agendas.filter((_, k) => k !== i) });
          }}
        />
      ))}
      <Button
        variant="outline"
        className="self-start border-dashed"
        onClick={() => set({ agendas: [...data.agendas, { no: String(data.agendas.length + 1), title: "", discussion: [], resolution: "", actions: [] }] })}
      >
        <Plus /> เพิ่ม{unit.replace("ที่", "")}
      </Button>

      {data.sections.map((s, i) => (
        <Card key={`s${i}`}>
          <CardContent>
            <p className="mb-1 font-semibold">{s.title}</p>
            <ListEdit
              items={s.items}
              label={s.title}
              addLabel="เพิ่มข้อ"
              onChange={(items) => set({ sections: data.sections.map((x, k) => (k === i ? { ...x, items } : x)) })}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
