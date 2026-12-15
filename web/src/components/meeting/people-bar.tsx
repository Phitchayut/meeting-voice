"use client";

/* The people in the meeting, as chips. Click a name to rename it (every line changes),
   use the menu to join two people the system split by mistake. */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { addSpeaker, mergeSpeakers, renameSpeaker, Result, Speaker } from "@/lib/api";
import { colorAt, initials } from "./colors";
import { cn } from "@/lib/utils";

function Chip({
  sp, idx, lines, others, busy, onRename, onMerge,
}: {
  sp: Speaker;
  idx: number;
  lines: number;
  others: Speaker[];
  busy: boolean;
  onRename: (name: string) => void;
  onMerge: (to: Speaker) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(sp.name);
  const c = colorAt(idx);

  const save = () => {
    const n = draft.trim();
    setEditing(false);
    if (n && n !== sp.name) onRename(n);
    else setDraft(sp.name);
  };

  return (
    <motion.div layout className="flex items-center gap-1 rounded-full border bg-card py-1 pr-1 pl-1">
      <span className={cn("flex size-7 items-center justify-center rounded-full text-[11px] font-bold text-white", c.bg)}>{initials(sp.name)}</span>
      {editing ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <Input autoFocus value={draft} maxLength={60} onChange={(e) => setDraft(e.target.value)} onBlur={save} className="h-7 w-36" aria-label="ชื่อคนพูด" />
          <Button type="submit" size="icon-xs" variant="ghost" aria-label="บันทึกชื่อ"><Check /></Button>
        </form>
      ) : (
        <button type="button" disabled={busy} onClick={() => setEditing(true)} className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-medium hover:bg-muted" title="กดเพื่อแก้ชื่อ">
          {sp.name}
          <span className="text-xs text-muted-foreground">{lines}</span>
          <Pencil className="size-3 text-muted-foreground" />
        </button>
      )}
      {others.length > 0 && !editing && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label={`ตัวเลือกของ ${sp.name}`} disabled={busy} />}>
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuLabel>คนเดียวกันกับ... (รวมเป็นคนเดียว)</DropdownMenuLabel>
            {others.map((o) => (
              <DropdownMenuItem key={o.id} onClick={() => onMerge(o)}>{o.name}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </motion.div>
  );
}

export default function PeopleBar({
  jobId, result, busy, run,
}: {
  jobId: string;
  result: Result;
  busy: boolean;
  run: (fn: () => Promise<Result>) => Promise<boolean>;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const speakers = result.speakers ?? [];
  const count = (id: number) => result.segments.filter((s) => s.speaker === id).length;

  if (!speakers.length) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <AnimatePresence initial={false}>
        {speakers.map((sp, i) => (
          <Chip
            key={sp.id}
            sp={sp}
            idx={i}
            lines={count(sp.id)}
            others={speakers.filter((o) => o.id !== sp.id)}
            busy={busy}
            onRename={(n) => run(() => renameSpeaker(jobId, sp.id, n))}
            onMerge={(to) => {
              if (window.confirm(`"${sp.name}" กับ "${to.name}" เป็นคนเดียวกัน?\nทุกบรรทัดของ "${sp.name}" จะเปลี่ยนเป็น "${to.name}"`)) {
                void run(() => mergeSpeakers(jobId, sp.id, to.id));
              }
            }}
          />
        ))}
      </AnimatePresence>
      {adding ? (
        <form
          className="flex items-center gap-1 rounded-full border border-dashed border-primary py-1 pr-1 pl-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (name.trim() && (await run(() => addSpeaker(jobId, name)))) {
              setName("");
              setAdding(false);
            }
          }}
        >
          <Input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="ชื่อคนพูด" className="h-7 w-36" />
          <Button type="submit" size="icon-xs" aria-label="เพิ่ม"><Check /></Button>
          <Button type="button" size="icon-xs" variant="ghost" aria-label="ยกเลิก" onClick={() => setAdding(false)}><X /></Button>
        </form>
      ) : (
        <Button variant="outline" size="sm" className="rounded-full border-dashed text-primary" onClick={() => setAdding(true)}>
          <Plus /> เพิ่มคน
        </Button>
      )}
    </div>
  );
}
