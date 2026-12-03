"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Archive,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardCheck,
  FileText,
  FolderOpen,
  Home,
  Library,
  ListChecks,
  MessageSquare,
  Route,
  ScrollText,
  Settings,
  Shield,
  Siren,
  Sparkles,
  UserPlus,
  Users,
  Workflow,
  GraduationCap,
  type LucideIcon,
} from "lucide-react";
import type { NavGroup, NavIcon, NavItem } from "@/config/navigation";
import { coverClass } from "@/config/cover";
import { cn } from "@/lib/utils";

const ICONS: Record<NavIcon, LucideIcon> = {
  home: Home,
  classes: BookOpen,
  todo: CheckSquare,
  review: ClipboardCheck,
  calendar: Calendar,
  messages: MessageSquare,
  resources: Library,
  grades: GraduationCap,
  assistant: Sparkles,
  analytics: BarChart3,
  paths: Route,
  portfolio: Award,
  banks: ListChecks,
  children: Users,
  admin: Building2,
  people: Users,
  academics: FolderOpen,
  enrollment: UserPlus,
  reports: FileText,
  automation: Workflow,
  audit: ScrollText,
  settings: Settings,
  system: Shield,
  alerts: Siren,
};

export type SidebarClass = { id: string; name: string; section: string | null; color: string; role: "teaching" | "enrolled" };

/**
 * Navigation drawer in the classroom-app style: full-height list, rounded
 * "pill" highlight on the right edge of the active row, class lists grouped
 * into Teaching / Enrolled. `collapsed` renders an icon-only rail.
 */
export function SidebarNav({
  groups,
  classes,
  moreClasses = false,
  collapsed = false,
  onNavigate,
}: {
  groups: NavGroup[];
  classes: SidebarClass[];
  moreClasses?: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  const isActive = (href: string) =>
    href === "/dashboard" || href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const all = groups.flatMap((g) => g.items);
  const take = (href: string) => all.find((i) => i.href === href);
  const primary = [take("/dashboard"), take("/calendar")].filter(Boolean) as NavItem[];
  const teaching = classes.filter((c) => c.role === "teaching");
  const enrolled = classes.filter((c) => c.role === "enrolled");
  const used = new Set(["/dashboard", "/calendar", "/review", "/todo", "/classes"]);
  const rest = groups.map((g) => ({ ...g, items: g.items.filter((i) => !used.has(i.href)) })).filter((g) => g.items.length > 0);
  const review = take("/review");
  const todo = take("/todo");
  const classesItem = take("/classes");

  return (
    <nav aria-label="Main" className="scrollbar-thin flex h-full flex-col overflow-x-hidden overflow-y-auto bg-sidebar pt-1.5 pb-4 text-sidebar-foreground">
      <ul className="grid">
        {primary.map((i) => (
          <Row key={i.href} item={i} active={isActive(i.href)} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
      </ul>

      {(teaching.length > 0 || review) && (
        <Section label="Teaching" collapsed={collapsed}>
          {review && <Row item={review} active={isActive(review.href)} collapsed={collapsed} onNavigate={onNavigate} />}
          {teaching.map((c) => (
            <ClassRow key={c.id} c={c} active={pathname.startsWith(`/classes/${c.id}`)} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </Section>
      )}

      {(enrolled.length > 0 || todo) && (
        <Section label="Enrolled" collapsed={collapsed}>
          {todo && <Row item={todo} active={isActive(todo.href)} collapsed={collapsed} onNavigate={onNavigate} />}
          {enrolled.map((c) => (
            <ClassRow key={c.id} c={c} active={pathname.startsWith(`/classes/${c.id}`)} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </Section>
      )}

      {classesItem && (
        <Section collapsed={collapsed}>
          <Row item={{ ...classesItem, label: moreClasses ? "Show all classes" : "Classes" }} active={pathname === "/classes" && view !== "archived"} collapsed={collapsed} onNavigate={onNavigate} />
          <Row item={{ href: "/classes?view=archived", label: "Archived classes", icon: "classes" }} iconOverride={Archive} active={pathname === "/classes" && view === "archived"} collapsed={collapsed} onNavigate={onNavigate} />
        </Section>
      )}

      {rest.map((g, gi) => (
        <Section key={gi} label={g.label} collapsed={collapsed}>
          {g.items.map((i) => (
            <Row key={i.href} item={i} active={isActive(i.href)} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </Section>
      ))}

      <Section collapsed={collapsed}>
        <Row item={{ href: "/settings", label: "Settings", icon: "settings" }} active={isActive("/settings")} collapsed={collapsed} onNavigate={onNavigate} />
      </Section>
    </nav>
  );
}

function Section({ label, collapsed, children }: { label?: string; collapsed: boolean; children: React.ReactNode }) {
  return (
    <div className="mt-2 border-t border-sidebar-border pt-2">
      {label && !collapsed && <p className="px-5 pt-1 pb-1 text-[13px] font-medium text-sidebar-muted">{label}</p>}
      <ul className="grid">{children}</ul>
    </div>
  );
}

const rowClass = (active: boolean, collapsed: boolean) =>
  cn(
    "flex h-10 items-center gap-3.5 text-[13.5px] transition-colors",
    collapsed ? "mx-2 justify-center rounded-full px-0" : "mr-3 rounded-r-full pr-3 pl-5",
    active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60",
  );

function Row({
  item,
  active,
  collapsed,
  onNavigate,
  iconOverride,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate?: () => void;
  iconOverride?: LucideIcon;
}) {
  const Icon = iconOverride ?? ICONS[item.icon];
  return (
    <li>
      <Link href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined} title={collapsed ? item.label : undefined} className={rowClass(active, collapsed)}>
        <Icon className={cn("size-[18px] shrink-0", active ? "text-sidebar-primary" : "text-sidebar-muted")} aria-hidden />
        {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
      </Link>
    </li>
  );
}

function ClassRow({ c, active, collapsed, onNavigate }: { c: SidebarClass; active: boolean; collapsed: boolean; onNavigate?: () => void }) {
  return (
    <li>
      <Link href={`/classes/${c.id}`} onClick={onNavigate} aria-current={active ? "page" : undefined} title={collapsed ? c.name : undefined} className={rowClass(active, collapsed)}>
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white", coverClass(c.color))} aria-hidden>
          {c.name.charAt(0).toUpperCase()}
        </span>
        {collapsed ? (
          <span className="sr-only">{c.name}</span>
        ) : (
          <span className="min-w-0 leading-tight">
            <span className="block truncate">{c.name}</span>
            {c.section && <span className="block truncate text-xs text-sidebar-muted">{c.section}</span>}
          </span>
        )}
      </Link>
    </li>
  );
}
