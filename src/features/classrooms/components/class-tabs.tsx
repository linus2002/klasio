"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Centred section tabs with a thick rounded underline on the active tab. */
export function ClassTabs({ tabs, accent }: { tabs: { href: string; label: string; exact?: boolean }[]; accent?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Class sections" className="flex justify-start overflow-x-auto px-2 sm:justify-center">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-12 shrink-0 items-center px-5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-accent",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {active && <span className={cn("absolute inset-x-2 bottom-0 h-1 rounded-t-full", accent ?? "bg-primary")} aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}
