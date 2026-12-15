"use client";

import { useState } from "react";
import { SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AnimatePresence } from "motion/react";
import { FilterChip } from "@/components/shadcn-space/badge/badge-12";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import Datatable, {
  applicationData,
  type ApplicationStatus,
} from "@/components/shadcn-space/blocks/datatable-01/datatable";

type StatusTab = ApplicationStatus | "ทั้งหมด";

const tabNames: StatusTab[] = ["ทั้งหมด", "รอตรวจ", "อนุมัติแล้ว", "ไม่ผ่าน"];

const memberTypes = [
  { label: "ทุกประเภทสมาชิก", value: "ทั้งหมด" },
  { label: "สมาชิกสามัญ", value: "สมาชิกสามัญ" },
  { label: "สมาชิกวิสามัญ", value: "สมาชิกวิสามัญ" },
  { label: "สมาชิกสมทบ", value: "สมาชิกสมทบ" },
];

const countOf = (name: StatusTab) =>
  name === "ทั้งหมด"
    ? applicationData.length
    : applicationData.filter((row) => row.status === name).length;

const TabsWithCountDemo = () => {
  const [status, setStatus] = useState<StatusTab>("รอตรวจ");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("ทั้งหมด");

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={status} onValueChange={(v) => setStatus(v as StatusTab)}>
          <TabsList>
            {tabNames.map((name) => (
              <TabsTrigger
                key={name}
                value={name}
                className="flex items-center gap-1.5 px-3"
              >
                {name}
                <Badge className="h-5 min-w-5">{countOf(name)}</Badge>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex flex-col gap-3 sm:flex-row">
          <InputGroup className="h-9 rounded-md sm:w-64">
            <InputGroupInput
              placeholder="ค้นหาชื่อ เลขที่ หรืออีเมล"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
          </InputGroup>
          <Select
            items={memberTypes}
            value={type}
            onValueChange={(v) => v && setType(v)}
          >
            <SelectTrigger className="sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {memberTypes.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label="ตัวกรองที่ใช้อยู่">
        <span className="text-sm text-muted-foreground">ตัวกรองที่ใช้:</span>
        <AnimatePresence initial={false}>
          <FilterChip key="s" label={`สถานะ: ${status}`} onRemove={() => setStatus("ทั้งหมด")} />
          {type !== "ทั้งหมด" && (
            <FilterChip key="t" label={`ประเภท: ${type}`} onRemove={() => setType("ทั้งหมด")} />
          )}
          {query && (
            <FilterChip key="q" label={`ค้นหา: ${query}`} onRemove={() => setQuery("")} />
          )}
        </AnimatePresence>
      </div>
      <Datatable status={status} query={query} type={type} />
    </div>
  );
};

export default TabsWithCountDemo;
