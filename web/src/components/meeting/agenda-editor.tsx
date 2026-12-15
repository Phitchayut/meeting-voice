"use client";

/* Meeting agenda (วาระ): one title per item. Paste several lines at once and each becomes an item. */
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const clean = (s: string) => s.replace(/^\s*(วาระที่\s*)?\d+(\.\d+)?[.)]?\s*/, "").trim();

export default function AgendaEditor({
  items,
  onChange,
  disabled,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  disabled?: boolean;
}) {
  const reduce = useReducedMotion();
  const [draft, setDraft] = useState("");

  const add = (text: string) => {
    const lines = text.split(/\r?\n/).map(clean).filter(Boolean);
    if (!lines.length) return;
    onChange([...items, ...lines].slice(0, 30));
    setDraft("");
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };

  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {items.map((it, i) => (
            <motion.li
              key={`${i}-${it}`}
              layout={!reduce}
              initial={reduce ? false : { opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0 }}
              className="flex items-center gap-2 rounded-lg border bg-background py-1 pr-1 pl-2"
            >
              <span className="shrink-0 text-xs font-semibold text-primary">วาระที่ {i + 1}</span>
              <Input
                value={it}
                disabled={disabled}
                onChange={(e) => onChange(items.map((x, k) => (k === i ? e.target.value : x)))}
                className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0"
                aria-label={`ชื่อวาระที่ ${i + 1}`}
              />
              <Button size="icon-xs" variant="ghost" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label="เลื่อนขึ้น"><ArrowUp /></Button>
              <Button size="icon-xs" variant="ghost" disabled={disabled || i === items.length - 1} onClick={() => move(i, 1)} aria-label="เลื่อนลง"><ArrowDown /></Button>
              <Button size="icon-xs" variant="ghost" disabled={disabled} onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label="ลบวาระ"><X /></Button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(draft);
        }}
      >
        <Input
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t.includes("\n")) {
              e.preventDefault();
              add(t);
            }
          }}
          placeholder={items.length ? "เพิ่มวาระถัดไป" : "เช่น เรื่องที่ประธานแจ้งให้ทราบ (วางทั้งรายการได้)"}
          className="h-9"
        />
        <Button type="submit" variant="outline" disabled={disabled || !draft.trim()}><Plus /> เพิ่ม</Button>
      </form>
    </div>
  );
}
