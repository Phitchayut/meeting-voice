"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MockTag, PageBody, PageTitle } from "@/components/app/motion";
import { MockUser, mockUsers } from "@/lib/mock";

const roleClass: Record<MockUser["role"], string> = {
  "ผู้ดูแลระบบ": "bg-primary/10 text-primary",
  "ผู้ใช้งาน": "bg-emerald-500/10 text-emerald-700",
  "ผู้ดูอย่างเดียว": "bg-muted text-muted-foreground",
};

export default function UsersPage() {
  const [users] = useState(mockUsers);
  return (
    <PageBody wide>
      <PageTitle
        title="ผู้ใช้งาน"
        sub="ใครใช้ระบบได้ และทำอะไรได้บ้าง"
        right={<div className="flex items-center gap-2"><MockTag /><Button><UserPlus /> เชิญผู้ใช้</Button></div>}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {(["ผู้ดูแลระบบ", "ผู้ใช้งาน", "ผู้ดูอย่างเดียว"] as const).map((r) => (
          <div key={r} className="rounded-xl border bg-card p-4">
            <Badge className={`border-0 shadow-none ${roleClass[r]}`}>{r}</Badge>
            <p className="mt-2 text-xs text-muted-foreground">
              {r === "ผู้ดูแลระบบ" ? "เห็นหลังบ้านทั้งหมด ตั้งค่าระบบได้" : r === "ผู้ใช้งาน" ? "สร้างประชุม แก้บันทึก สรุปได้" : "เปิดอ่านบันทึกที่ได้รับแชร์"}
            </p>
          </div>
        ))}
      </div>
      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="px-4">ชื่อ</TableHead>
              <TableHead>หน่วยงาน</TableHead>
              <TableHead>สิทธิ์</TableHead>
              <TableHead className="text-right">ประชุม</TableHead>
              <TableHead>ใช้ล่าสุด</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.email}>
                <TableCell className="px-4">
                  <div className="flex items-center gap-3">
                    <Avatar className="size-8"><AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{u.name.slice(0, 2)}</AvatarFallback></Avatar>
                    <div><p className="font-medium">{u.name}</p><p className="text-xs text-muted-foreground">{u.email}</p></div>
                  </div>
                </TableCell>
                <TableCell>{u.dept}</TableCell>
                <TableCell><Badge className={`border-0 shadow-none ${roleClass[u.role]}`}>{u.role}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{u.meetings}</TableCell>
                <TableCell className="text-muted-foreground">{u.last}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </PageBody>
  );
}
