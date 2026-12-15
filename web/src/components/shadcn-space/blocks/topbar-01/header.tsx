"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import ProfileDropdown from "@/components/shadcn-space/blocks/topbar-01/dropdown-profile";
import NotificationDropdown from "@/components/shadcn-space/blocks/topbar-01/notification-dropdown";
import { BellRing } from "lucide-react";
import { Separator } from "@/components/ui/separator";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { label: "หน้าหลัก", href: "/" },
  { label: "ชั่วโมง CPD", href: "/cpd" },
  { label: "ต่ออายุสมาชิก", href: "/renew" },
  { label: "สมัครสมาชิก", href: "/apply" },
  { label: "แนวคิดออกแบบ", href: "/guide" },
];

const Header = () => {
  const pathname = usePathname();
  return (
    <header className="bg-card sticky top-0 z-50 border-b">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-2 sm:px-6">
        <div className="flex items-center gap-4">
          <a href="/" className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
              TF
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-base font-semibold">TFAC สมาชิก</span>
              <span className="text-xs text-muted-foreground">
                สภาวิชาชีพบัญชี
              </span>
            </span>
          </a>
          <Separator orientation="vertical" className="hidden sm:block" />
          <NavigationMenu className="hidden md:flex">
            <NavigationMenuList>
              {links.map((l) => (
                <NavigationMenuItem key={l.href}>
                  <NavigationMenuLink
                    href={l.href}
                    className={cn(
                      "text-sm",
                      pathname === l.href && "bg-primary/10 text-primary font-medium",
                    )}
                  >
                    {l.label}
                  </NavigationMenuLink>
                </NavigationMenuItem>
              ))}
            </NavigationMenuList>
          </NavigationMenu>
        </div>
        <div className="flex items-center gap-2.5">
          <NotificationDropdown
            defaultOpen={false}
            align="center"
            trigger={
              <div className="rounded-full p-2 hover:bg-accent relative before:absolute before:bottom-0 before:left-1/2 before:z-10 before:w-2 before:h-2 before:rounded-full before:bg-red-500 before:top-1">
                <BellRing className="size-4" />
              </div>
            }
          />
          <ProfileDropdown
            trigger={
              <div
                id="profile-dropdown-trigger"
                className="rounded-full cursor-pointer"
              >
                <Avatar className="size-8 rounded-full">
                  <AvatarImage src="https://images.shadcnspace.com/assets/profiles/user-11.jpg" />
                  <AvatarFallback>สช</AvatarFallback>
                </Avatar>
              </div>
            }
          />
        </div>
      </div>
    </header>
  );
};

export default Header;
