"use client";

import { useEffect, useState } from "react";
import { CalendarIcon, ChevronDown } from "lucide-react";
import { differenceInYears, subYears } from "date-fns";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const MIN_AGE = 20;

const DatePickerDemo = ({
  onChange,
  defaultValue,
}: {
  onChange?: (date?: Date) => void;
  defaultValue?: Date;
}) => {
  const [open, setOpen] = useState(false);
  const [dob, setDob] = useState<Date | undefined>(defaultValue);

  // อ่านวันที่ปัจจุบันหลัง mount เพื่อไม่ให้ค่าถูกฝังตอน prerender
  const [today, setToday] = useState(() => new Date(2026, 0, 1));
  useEffect(() => setToday(new Date()), []);
  const age = dob ? differenceInYears(today, dob) : null;
  const tooYoung = age !== null && age < MIN_AGE;

  return (
    <div className="flex w-full flex-col gap-2">
      <Label htmlFor="dob">วันเกิด</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              id="dob"
              variant="outline"
              aria-invalid={tooYoung || undefined}
              aria-describedby="dob-hint"
              className={cn(
                "w-full justify-start font-normal",
                !dob && "text-muted-foreground",
              )}
            >
              <CalendarIcon className="text-muted-foreground" />
              {dob ? dob.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" }) : "เลือกวันเกิด"}
              <ChevronDown className="ml-auto text-muted-foreground" />
            </Button>
          }
        />
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            captionLayout="dropdown"
            selected={dob}
            onSelect={(date) => {
              setDob(date);
              onChange?.(date);
              if (date) setOpen(false);
            }}
            defaultMonth={dob ?? subYears(today, 25)}
            startMonth={new Date(1920, 0)}
            endMonth={today}
            disabled={{ after: today }}
            className="p-3"
          />
        </PopoverContent>
      </Popover>
      <p
        id="dob-hint"
        aria-live="polite"
        className={cn("text-xs", tooYoung ? "text-destructive" : "text-muted-foreground")}
      >
        {age === null
          ? `ผู้สมัครต้องมีอายุอย่างน้อย ${MIN_AGE} ปี`
          : tooYoung
            ? `อายุต้องไม่ต่ำกว่า ${MIN_AGE} ปี (ปัจจุบัน ${age} ปี)`
            : `อายุ ${age} ปี`}
      </p>
    </div>
  );
};

export default DatePickerDemo;
