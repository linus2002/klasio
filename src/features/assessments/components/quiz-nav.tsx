"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Secondary navigation between a quiz's staff views. */
export function QuizNav({ base, canEdit }: { base: string; canEdit: boolean }) {
  const pathname = usePathname();
  const items = [
    ...(canEdit ? [{ href: `${base}/edit`, label: "Questions and settings" }] : []),
    { href: `${base}/results`, label: "Results" },
    { href: base, label: "Student view", exact: true },
  ];
  return (
    <nav aria-label="Quiz sections" className="mb-5 flex flex-wrap gap-1">
      {items.map((i) => {
        const active = i.exact ? pathname === i.href : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? "page" : undefined}
            className={cn("rounded-lg px-3 py-1.5 text-sm transition-colors", active ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function SectionTabs({ tabs, active, onChange }: { tabs: { key: string; label: string }[]; active: string; onChange: (k: string) => void }) {
  return (
    <div role="tablist" aria-label="Builder sections" className="mb-4 flex gap-1 border-b">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          type="button"
          aria-selected={active === t.key}
          onClick={() => onChange(t.key)}
          className={cn("-mb-px border-b-2 px-3 py-2 text-sm", active === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
