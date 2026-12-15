"use client";

/* The only two questions a tester sees. Everything technical (mode, part length, punctuation)
   is chosen by the system and lives in หลังบ้าน > ตั้งค่าระบบ. */
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const COUNTS = [0, 2, 3, 4, 5, 6, 8, 10];

export function SpeakerCount({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">มีคนพูดกี่คน</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="จำนวนคนพูด">
        {COUNTS.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            disabled={disabled}
            onClick={() => onChange(n)}
            className={cn(
              "h-9 min-w-11 rounded-full border px-4 text-sm font-medium transition-colors disabled:opacity-50",
              value === n ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
            )}
          >
            {n === 0 ? "ไม่แน่ใจ" : n === 10 ? "10+" : n}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">ถ้ารู้จำนวนจริง ระบบจะแยกว่าใครพูดได้แม่นกว่า</p>
    </div>
  );
}

export const toWords = (s: string) => [...new Set(s.split(/[\n,]/).map((w) => w.trim()).filter(Boolean))];

export function TrickyWords({ value, onChange, disabled }: { value: string; onChange: (s: string) => void; disabled?: boolean }) {
  return (
    <div>
      <label htmlFor="words" className="mb-2 block text-sm font-medium">
        คำที่มักเขียนผิด <span className="font-normal text-muted-foreground">(ไม่ใส่ก็ได้)</span>
      </label>
      <Textarea
        id="words"
        rows={2}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder="เช่น CPD, สภาวิชาชีพบัญชี, ชื่อคนในห้อง"
      />
      <p className="mt-2 text-xs text-muted-foreground">คั่นด้วยจุลภาคหรือขึ้นบรรทัดใหม่ ช่วยไม่ให้ CPD กลายเป็น CBD</p>
    </div>
  );
}
