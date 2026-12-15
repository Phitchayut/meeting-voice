"use client";

/* Adapted from shadcnspace statistics-02: one card, four cells, icon in a ring. */
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface Stat {
  title: string;
  value: string;
  note: string;
  change?: string;
  up?: boolean;
  icon: LucideIcon;
}

export default function StatCards({ items }: { items: Stat[] }) {
  return (
    <Card className="p-0 shadow-xs">
      <CardContent className="flex w-full flex-wrap items-center px-0 lg:flex-nowrap">
        {items.map((s) => (
          <div
            key={s.title}
            className="w-full border-b border-border last:border-b-0 md:w-6/12 md:border-e md:even:border-e-0 md:nth-[n+3]:border-b-0 lg:w-3/12 lg:border-b-0 lg:even:border-e lg:last:border-e-0"
          >
            <div className="flex items-start justify-between p-5">
              <div className="flex flex-col gap-3">
                <p className="text-sm font-medium text-muted-foreground">{s.title}</p>
                <div>
                  <p className="text-2xl font-semibold tabular-nums">{s.value}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <p className="text-xs text-muted-foreground">{s.note}</p>
                    {s.change && (
                      <Badge className={cn("border-0 font-normal shadow-none", s.up ? "bg-emerald-500/10 text-emerald-700" : "bg-brand/15 text-orange-700")}>
                        {s.change}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
              <div className="rounded-full p-3 text-primary outline">
                <s.icon size={16} />
              </div>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
