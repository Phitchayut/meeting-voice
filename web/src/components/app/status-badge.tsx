import { Badge } from "@/components/ui/badge";
import type { Job } from "@/lib/api";
import { STAGE_TEXT, isWorking } from "@/lib/use-jobs";
import { cn } from "@/lib/utils";

export function StatusBadge({ job }: { job: Job }) {
  const working = isWorking(job);
  return (
    <Badge
      className={cn(
        "border-0 shadow-none",
        job.stage === "done" && "bg-emerald-500/10 text-emerald-700",
        job.stage === "error" && "bg-red-500/10 text-red-700",
        working && "bg-brand/15 text-orange-700",
      )}
    >
      {job.stage === "done" ? "เสร็จแล้ว" : job.stage === "error" ? "มีปัญหา" : `${STAGE_TEXT[job.stage]} ${Math.floor(job.percent)}%`}
    </Badge>
  );
}
