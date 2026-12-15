"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AudioLines, Clock, Sparkles, Users } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MockTag, PageBody, PageTitle, Stagger, StaggerItem } from "@/components/app/motion";
import StatCards from "@/components/app/stat-cards";
import { fmtDay, fmtMin, mockMeetings, statusClass, weekly } from "@/lib/mock";

export default function AdminHome() {
  return (
    <PageBody wide>
      <PageTitle title="ภาพรวม" sub="การใช้งานทั้งองค์กรในเดือนนี้" right={<MockTag />} />

      <StatCards
        items={[
          { title: "ประชุมเดือนนี้", value: "48", note: "เทียบเดือนก่อน", change: "+12", up: true, icon: AudioLines },
          { title: "ชั่วโมงที่เขียนบันทึก", value: "61.5", note: "ชั่วโมง", change: "+18%", up: true, icon: Clock },
          { title: "สรุปที่สร้าง", value: "36", note: "ใช้ 21.4 เครดิต จาก 100", icon: Sparkles },
          { title: "ผู้ใช้งาน", value: "6", note: "ใช้งานใน 7 วัน 5 คน", icon: Users },
        ]}
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardContent>
            <p className="font-semibold">จำนวนประชุมต่อสัปดาห์</p>
            <p className="mb-4 text-xs text-muted-foreground">6 สัปดาห์ล่าสุด</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly} margin={{ left: -20, right: 8 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="week" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: "color-mix(in oklch, var(--primary) 6%, transparent)" }}
                    contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", fontSize: 13 }}
                    formatter={(v) => [`${v} ครั้ง`, "ประชุม"]}
                  />
                  <Bar dataKey="meetings" fill="var(--primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <div className="mb-3 flex items-center justify-between">
              <p className="font-semibold">ประชุมล่าสุด</p>
              <a href="/admin/meetings" className="text-sm font-medium text-primary hover:underline">ดูทั้งหมด</a>
            </div>
            <Stagger className="flex flex-col">
              {mockMeetings.slice(0, 5).map((m) => (
                <StaggerItem key={m.id} className="flex items-center gap-3 border-b py-2.5 last:border-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.title}</p>
                    <p className="text-xs text-muted-foreground">{fmtDay(m.date)} · {fmtMin(m.minutes)} · {m.owner}</p>
                  </div>
                  <Badge className={`border-0 shadow-none ${statusClass[m.status]}`}>{m.status}</Badge>
                </StaggerItem>
              ))}
            </Stagger>
          </CardContent>
        </Card>
      </div>
    </PageBody>
  );
}
