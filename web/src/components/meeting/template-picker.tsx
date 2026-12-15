"use client";

import { Check, ListOrdered } from "lucide-react";
import type { Template } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Pick how the summary is laid out. */
export default function TemplatePicker({
  templates,
  value,
  onChange,
  disabled,
}: {
  templates: Template[];
  value?: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const current = value ?? templates.find((t) => t.isDefault)?.id;
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="รูปแบบสรุป">
      {templates.map((t) => {
        const on = t.id === current;
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(t.id)}
            className={cn(
              "relative rounded-xl border p-3 text-left transition-colors disabled:opacity-50",
              on ? "border-2 border-primary bg-primary/5" : "hover:bg-muted/50",
            )}
          >
            <div className="flex items-center gap-2 pr-6">
              <p className="text-sm font-semibold">{t.name}</p>
              {t.byAgenda && (
                <span className="inline-flex items-center gap-1 rounded-md bg-brand/15 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700">
                  <ListOrdered className="size-3" /> ตามวาระ
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{t.note || " "}</p>
            {on && <Check className="absolute top-3 right-3 size-4 text-primary" />}
          </button>
        );
      })}
    </div>
  );
}
