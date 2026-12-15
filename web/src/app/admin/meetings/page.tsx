"use client";

/* All meetings in the organization. Table + filters are the most used part of the back office,
   so filters sit right above the table, show counts, and can be cleared in one click. */
import { useMemo, useState } from "react";
import { ArrowDownUp, Download, Search, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MockTag, PageBody, PageTitle } from "@/components/app/motion";
import { DEPTS, fmtDay, fmtMin, MockStatus, mockMeetings, statusClass } from "@/lib/mock";
import { cn } from "@/lib/utils";

const STATUSES: ("ทั้งหมด" | MockStatus)[] = ["ทั้งหมด", "เสร็จแล้ว", "กำลังทำ", "มีปัญหา", "ยกเลิก"];
const PAGE = 8;
const selectCls = "h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

export default function AdminMeetings() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("ทั้งหมด");
  const [dept, setDept] = useState("ทั้งหมด");
  const [newest, setNewest] = useState(true);
  const [page, setPage] = useState(0);

  const base = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return mockMeetings.filter(
      (m) => (dept === "ทั้งหมด" || m.dept === dept) && (!ql || m.title.toLowerCase().includes(ql) || m.owner.includes(ql) || m.id.toLowerCase().includes(ql)),
    );
  }, [q, dept]);
  const count = (s: (typeof STATUSES)[number]) => (s === "ทั้งหมด" ? base.length : base.filter((m) => m.status === s).length);
  const rows = useMemo(() => {
    const r = base.filter((m) => status === "ทั้งหมด" || m.status === status);
    return [...r].sort((a, b) => (newest ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
  }, [base, status, newest]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE);
  const filtered = q || status !== "ทั้งหมด" || dept !== "ทั้งหมด";

  const exportCsv = () => {
    const head = ["รหัส", "ชื่อการประชุม", "วันที่", "นาที", "คนพูด", "ผู้สร้าง", "หน่วยงาน", "สถานะ", "มีสรุป"];
    const body = rows.map((m) => [m.id, m.title, fmtDay(m.date), m.minutes, m.speakers, m.owner, m.dept, m.status, m.summary ? "มี" : "ไม่มี"].map((v) => `"${v}"`).join(","));
    const blob = new Blob(["\uFEFF" + [head.join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "meetings.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <PageBody wide>
      <PageTitle
        title="ประวัติการประชุม"
        sub="ทุกการประชุมในองค์กร"
        right={
          <div className="flex items-center gap-2">
            <MockTag />
            <Button variant="outline" onClick={exportCsv}><Download /> ส่งออก Excel (CSV)</Button>
          </div>
        }
      />

      {/* filters */}
      <div className="mb-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="ค้นหาชื่อประชุม ผู้สร้าง หรือรหัส" className="h-9 pl-9" />
          </div>
          <select className={selectCls} value={dept} onChange={(e) => { setDept(e.target.value); setPage(0); }} aria-label="หน่วยงาน">
            <option value="ทั้งหมด">ทุกหน่วยงาน</option>
            {DEPTS.map((d) => <option key={d}>{d}</option>)}
          </select>
          <Button variant="outline" onClick={() => setNewest((v) => !v)}>
            <ArrowDownUp /> {newest ? "ใหม่สุดก่อน" : "เก่าสุดก่อน"}
          </Button>
          {filtered && (
            <Button variant="ghost" onClick={() => { setQ(""); setStatus("ทั้งหมด"); setDept("ทั้งหมด"); setPage(0); }}>
              <X /> ล้างตัวกรอง
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="สถานะ">
          {STATUSES.map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={status === s}
              onClick={() => { setStatus(s); setPage(0); }}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors",
                status === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
              )}
            >
              {s}
              <span className={cn("rounded-full px-1.5 text-xs", status === s ? "bg-white/20" : "bg-muted text-muted-foreground")}>{count(s)}</span>
            </button>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="px-4">การประชุม</TableHead>
                <TableHead>วันที่</TableHead>
                <TableHead>ความยาว</TableHead>
                <TableHead className="text-center">คนพูด</TableHead>
                <TableHead>ผู้สร้าง</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead className="text-center">สรุป</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((m) => (
                <TableRow key={m.id} className="cursor-pointer">
                  <TableCell className="px-4 py-3">
                    <p className="max-w-80 truncate font-medium">{m.title}</p>
                    <p className="text-xs text-muted-foreground">{m.id} · {m.dept}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{fmtDay(m.date)}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{fmtMin(m.minutes)}</TableCell>
                  <TableCell className="text-center tabular-nums">{m.speakers}</TableCell>
                  <TableCell className="whitespace-nowrap">{m.owner}</TableCell>
                  <TableCell><Badge className={`border-0 shadow-none ${statusClass[m.status]}`}>{m.status}</Badge></TableCell>
                  <TableCell className="text-center">
                    {m.summary ? <Sparkles className="mx-auto size-4 text-primary" aria-label="มีสรุป" /> : <span className="text-muted-foreground">-</span>}
                  </TableCell>
                </TableRow>
              ))}
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">ไม่พบรายการที่ตรงกับตัวกรอง</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-sm text-muted-foreground">
          <span>แสดง {shown.length ? page * PAGE + 1 : 0}-{page * PAGE + shown.length} จาก {rows.length} รายการ</span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</Button>
            <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>ถัดไป</Button>
          </div>
        </div>
      </Card>
    </PageBody>
  );
}
