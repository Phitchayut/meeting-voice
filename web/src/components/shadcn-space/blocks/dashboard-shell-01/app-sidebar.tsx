"use client";
import React from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NavMain } from "@/components/shadcn-space/blocks/dashboard-shell-01/nav-main";
import {
  BarChart3,
  BookOpen,
  CircleUserRound,
  ClipboardCheck,
  ClipboardList,
  History,
  IdCard,
  LucideIcon,
  Lightbulb,
  ShieldCheck,
  TimerReset,
} from "lucide-react";
import { SiteHeader } from "@/components/shadcn-space/blocks/dashboard-shell-01/site-header";
import { ScrollArea } from "@/components/ui/scroll-area";

export type NavItem = {
  label?: string;
  isSection?: boolean;
  title?: string;
  icon?: LucideIcon;
  href?: string;
  children?: NavItem[];
  isActive?: boolean;
  defaultOpen?: boolean;
  badge?: string;
};

/* เมนูเจ้าหน้าที่จัดตาม "คิวงาน": คำขอแต่ละประเภทมีตัวเลขงานค้าง
   หน้าตรวจคำขอไม่อยู่ในเมนู เพราะเปิดจากแถวในตาราง */
export const navData: NavItem[] = [
  { title: "แดชบอร์ด", icon: BarChart3, href: "/backoffice" },

  { label: "คิวงานคำขอ", isSection: true },
  { title: "รายการคำขอ", icon: ClipboardList, href: "/backoffice/applications", badge: "32" },
  { title: "ต่ออายุสมาชิก", icon: IdCard, href: "#", badge: "14" },
  { title: "เปลี่ยนแปลงข้อมูล", icon: ClipboardCheck, href: "#", badge: "5" },
  { title: "ชั่วโมง CPD", icon: TimerReset, href: "#", badge: "21" },

  { label: "ทะเบียน", isSection: true },
  { title: "ทะเบียนสมาชิก", icon: CircleUserRound, href: "#" },
  { title: "หลักสูตรที่รับรอง", icon: BookOpen, href: "#" },

  { label: "ผู้ดูแลระบบ", isSection: true },
  { title: "ผู้ใช้และสิทธิ์", icon: ShieldCheck, href: "#" },
  { title: "ประวัติการใช้งาน", icon: History, href: "#" },
  { title: "แนวคิดออกแบบ", icon: Lightbulb, href: "/guide" },
];

/* -------------------------------------------------------------------------- */
/*                                   Page                                     */
/* -------------------------------------------------------------------------- */

const AppSidebar = ({ children }: { children: React.ReactNode }) => {
  return (
    <SidebarProvider>
      <Sidebar className="py-4 px-0 bg-background">
        <div className="flex flex-col gap-6 bg-background">
          {/* ---------------- Header ---------------- */}
          <SidebarHeader className="py-0 px-4">
            <SidebarMenu>
              <SidebarMenuItem>
                <a href="/backoffice" className="flex items-center gap-3 w-full h-full">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
                    TF
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-base font-semibold">TFAC Backoffice</span>
                    <span className="text-xs text-muted-foreground">
                      ระบบเจ้าหน้าที่
                    </span>
                  </span>
                </a>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>

          {/* ---------------- Content ---------------- */}
          <SidebarContent className="overflow-hidden gap-0 px-0">
            <ScrollArea className="h-[calc(100vh-290px)] border-b border-border">
              <div className="px-4">
                <NavMain items={navData} />
              </div>
            </ScrollArea>
            {/* card */}
            <div className="pt-4 px-4">
              <Card className="shadow-none ring-0 bg-primary/10 px-4 py-5">
                <CardContent className="p-0 flex flex-col gap-3 items-center">
                  <div className="flex flex-col gap-3 items-center">
                    <div>
                      <p className="text-base font-semibold text-card-foreground text-center">
                        ต้องการความช่วยเหลือ
                      </p>
                      <p className="text-sm font-regular text-muted-foreground text-center">
                        ติดต่อฝ่ายเทคโนโลยีสารสนเทศ
                      </p>
                    </div>
                    <Button className="w-fit px-4 py-2 shadow-none cursor-pointer rounded-lg font-medium h-9">
                      แจ้งปัญหาการใช้งาน
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </SidebarContent>
        </div>
      </Sidebar>

      {/* ---------------- Main ---------------- */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-50 flex items-center border-b px-6 py-3 bg-background">
          <SiteHeader />
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </SidebarProvider>
  );
};

export default AppSidebar;
