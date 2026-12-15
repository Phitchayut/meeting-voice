"use client";

/* Words the whole organization uses. They are sent with every meeting, so people do not type them each time. */
import { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MockTag, PageBody, PageTitle } from "@/components/app/motion";
import { mockTerms, Term } from "@/lib/mock";
import { cn } from "@/lib/utils";

const GROUPS: ("ทั้งหมด" | Term["group"])[] = ["ทั้งหมด", "คำย่อ", "ชื่อคน", "ชื่อหน่วยงาน", "ศัพท์บัญชี"];
const selectCls = "h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none";

export default function GlossaryPage() {
  const [terms, setTerms] = useState<Term[]>(mockTerms);
  const [q, setQ] = useState("");
  const [g, setG] = useState<(typeof GROUPS)[number]>("ทั้งหมด");
  const [word, setWord] = useState("");
  const [wrong, setWrong] = useState("");
  const [group, setGroup] = useState<Term["group"]>("คำย่อ");

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return terms.filter((t) => (g === "ทั้งหมด" || t.group === g) && (!ql || t.word.toLowerCase().includes(ql) || t.wrong.toLowerCase().includes(ql)));
  }, [terms, q, g]);

  return (
    <PageBody wide>
      <PageTitle title="คำศัพท์องค์กร" sub="คำที่ระบบมักเขียนผิด ใส่ที่นี่ครั้งเดียว ใช้กับทุกการประชุม" right={<MockTag />} />

      <Card className="mb-5">
        <CardContent>
          <form
            className="grid gap-3 md:grid-cols-[1fr_1fr_180px_auto] md:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!word.trim()) return;
              setTerms((t) => [{ word: word.trim(), wrong: wrong.trim(), group, used: 0 }, ...t]);
              setWord("");
              setWrong("");
            }}
          >
            <label className="text-sm font-medium">คำที่ถูก<Input className="mt-1.5" value={word} onChange={(e) => setWord(e.target.value)} placeholder="เช่น CPD" /></label>
            <label className="text-sm font-medium">ระบบมักเขียนเป็น<Input className="mt-1.5" value={wrong} onChange={(e) => setWrong(e.target.value)} placeholder="เช่น CBD (ไม่ใส่ก็ได้)" /></label>
            <label className="text-sm font-medium">หมวด
              <select className={cn(selectCls, "mt-1.5 w-full")} value={group} onChange={(e) => setGroup(e.target.value as Term["group"])}>
                {GROUPS.slice(1).map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <Button type="submit" className="h-9"><Plus /> เพิ่มคำ</Button>
          </form>
        </CardContent>
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาคำ" className="h-9 pl-9" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GROUPS.map((x) => (
            <button
              key={x}
              onClick={() => setG(x)}
              className={cn("h-8 rounded-full border px-3 text-sm font-medium", g === x ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}
            >
              {x}
            </button>
          ))}
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="px-4">คำที่ถูก</TableHead>
              <TableHead>ระบบมักเขียนเป็น</TableHead>
              <TableHead>หมวด</TableHead>
              <TableHead className="text-right">ใช้ไป (ครั้ง)</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => (
              <TableRow key={t.word}>
                <TableCell className="px-4 font-semibold">{t.word}</TableCell>
                <TableCell className="text-muted-foreground">{t.wrong || "-"}</TableCell>
                <TableCell><Badge variant="outline">{t.group}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{t.used}</TableCell>
                <TableCell className="w-12">
                  <Button size="icon-sm" variant="ghost" aria-label={`ลบ ${t.word}`} onClick={() => setTerms((l) => l.filter((x) => x.word !== t.word))}><Trash2 /></Button>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">ไม่พบคำนี้</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </PageBody>
  );
}
