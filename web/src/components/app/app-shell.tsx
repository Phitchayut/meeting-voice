"use client";

/* App shell built on shadcnspace dashboard-shell-01 (Sidebar + NavMain).
   One menu for everyone: "ใช้งาน" for the people who test, "หลังบ้าน" (sample data) for admins. */
import React from "react";
import { usePathname } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { NavMain } from "@/components/shadcn-space/blocks/dashboard-shell-01/nav-main";
import type { NavItem } from "@/components/shadcn-space/blocks/dashboard-shell-01/app-sidebar";
import {
  AudioLines,
  BookA,
  FileText,
  History,
  LayoutDashboard,
  Mic,
  Plus,
  Settings,
  Users,
} from "lucide-react";
import { useRunningCount } from "@/lib/use-jobs";

const TITLES: Record<string, string> = {
  "/": "ประชุมใหม่",
  "/record": "อัดเสียงประชุม",
  "/meetings": "ประวัติการประชุมของฉัน",
  "/admin": "ภาพรวม",
  "/admin/meetings": "ประวัติการประชุมทั้งหมด",
  "/admin/templates": "Template สรุป",
  "/admin/glossary": "คำศัพท์องค์กร",
  "/admin/users": "ผู้ใช้งาน",
  "/admin/settings": "ตั้งค่าระบบ",
};

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const running = useRunningCount();

  const nav: NavItem[] = [
    { label: "ใช้งาน", isSection: true },
    { title: "ประชุมใหม่", icon: Plus, href: "/" },
    { title: "อัดเสียงสด", icon: Mic, href: "/record" },
    {
      title: "ประวัติของฉัน",
      icon: History,
      href: "/meetings",
      isActive: pathname === "/meetings" || pathname.startsWith("/meetings/"),
      badge: running ? `${running}` : undefined,
    },
    { label: "หลังบ้าน (ตัวอย่าง)", isSection: true },
    { title: "ภาพรวม", icon: LayoutDashboard, href: "/admin" },
    { title: "ประวัติการประชุม", icon: AudioLines, href: "/admin/meetings" },
    { title: "Template สรุป", icon: FileText, href: "/admin/templates" },
    { title: "คำศัพท์องค์กร", icon: BookA, href: "/admin/glossary" },
    { title: "ผู้ใช้งาน", icon: Users, href: "/admin/users" },
    { title: "ตั้งค่าระบบ", icon: Settings, href: "/admin/settings" },
  ];

  const title = TITLES[pathname] ?? (pathname.startsWith("/meetings/") ? "บันทึกการประชุม" : "");

  return (
    <SidebarProvider>
      <Sidebar className="py-4 px-0 bg-background">
        <div className="flex h-full flex-col gap-6 bg-background">
          <SidebarHeader className="py-0 px-4">
            <SidebarMenu>
              <SidebarMenuItem>
                <a href="/" className="flex items-center gap-3 w-full h-full">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <AudioLines className="size-5" />
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-base font-semibold">ถอดเสียงประชุม</span>
                    <span className="text-xs text-muted-foreground">บันทึก · แยกคนพูด · สรุป</span>
                  </span>
                </a>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>

          <SidebarContent className="overflow-hidden gap-0 px-0">
            <ScrollArea className="h-[calc(100vh-170px)]">
              <div className="px-4">
                <NavMain items={nav} />
              </div>
            </ScrollArea>
          </SidebarContent>

          <div className="mt-auto flex items-center gap-3 border-t px-4 pt-4">
            <Avatar className="size-9">
              <AvatarFallback className="bg-brand/15 text-sm font-semibold text-orange-700">พช</AvatarFallback>
            </Avatar>
            <div className="leading-tight">
              <p className="text-sm font-medium">ผู้ทดสอบ</p>
              <p className="text-xs text-muted-foreground">สิทธิ์ผู้ดูแลระบบ</p>
            </div>
          </div>
        </div>
      </Sidebar>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <SidebarTrigger className="-ml-1 size-8 cursor-pointer" />
          <h1 className="truncate text-base font-semibold">{title}</h1>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </SidebarProvider>
  );
}
