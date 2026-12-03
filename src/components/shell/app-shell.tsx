"use client";

import { useEffect, useState } from "react";
import type { NavGroup } from "@/config/navigation";
import type { ThemeName } from "@/config/appearance";
import { cn } from "@/lib/utils";
import { SidebarNav, type SidebarClass } from "./sidebar";
import { Topbar } from "./topbar";
import { CurrentClassProvider } from "./current-class";

const KEY = "klasio:drawer-collapsed";

/** Top app bar + collapsible navigation drawer (full list ↔ icon rail on desktop, sheet on mobile). */
export function AppShell({
  children,
  banners,
  ...top
}: {
  children: React.ReactNode;
  banners: React.ReactNode;
  user: { id: string; name: string; email: string };
  roleLabel: string | null;
  institutions: { id: string; name: string }[];
  activeInstitutionId: string | null;
  unread: number;
  groups: NavGroup[];
  classes: SidebarClass[];
  moreClasses: boolean;
  theme: ThemeName;
  canCreateClass: boolean;
  canJoinClass: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(KEY) === "1");
    } catch {
      /* storage unavailable */
    }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });

  return (
    <CurrentClassProvider>
      <div className="min-h-dvh">
        <Topbar {...top} onToggleSidebar={toggle} />
        <aside
          className={cn(
            "fixed top-16 bottom-0 left-0 z-20 hidden border-r border-sidebar-border transition-[width] duration-200 lg:block",
            collapsed ? "w-[64px]" : "w-64",
          )}
        >
          <SidebarNav groups={top.groups} classes={top.classes} moreClasses={top.moreClasses} collapsed={collapsed} />
        </aside>
        <div className={cn("flex min-w-0 flex-col transition-[padding] duration-200", collapsed ? "lg:pl-[64px]" : "lg:pl-64")}>
          {banners}
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </CurrentClassProvider>
  );
}
