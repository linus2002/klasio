"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bell, Building2, Check, ChevronRight, ChevronsUpDown, LogOut, Menu, Moon, Plus, Search, Settings, Sun, User, Monitor } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Confirm } from "@/components/app/confirm";
import { UserAvatar } from "@/components/app/user-avatar";
import { Logo } from "@/components/app/logo";
import { useRealtime } from "@/hooks/use-realtime";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { NavGroup } from "@/config/navigation";
import type { ThemeName } from "@/config/appearance";
import { SidebarNav, type SidebarClass } from "./sidebar";
import { startNavigationProgress, useCurrentClass } from "./current-class";
import { clearOfflineData, unsyncedDraftCount } from "@/components/app/offline";
import { logoutAction, switchInstitutionAction } from "@/features/auth/actions";
import { setThemeAction } from "@/features/settings/appearance-actions";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  recentNotificationsAction,
} from "@/features/notifications/actions";

type Institution = { id: string; name: string };
type Props = {
  user: { id: string; name: string; email: string };
  roleLabel: string | null;
  institutions: Institution[];
  activeInstitutionId: string | null;
  unread: number;
  groups: NavGroup[];
  classes: SidebarClass[];
  moreClasses: boolean;
  theme: ThemeName;
  canCreateClass: boolean;
  canJoinClass: boolean;
  onToggleSidebar: () => void;
};

/** Navigate from code (menus, forms) and start the top progress bar. */
function useGo() {
  const router = useRouter();
  return (href: string) => {
    startNavigationProgress();
    router.push(href);
  };
}

/**
 * Top app bar in the classroom-app style: menu toggle + product logo, a
 * breadcrumb to the current class, and actions (search, create/join,
 * notifications, account) on the right.
 */
export function Topbar(props: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const classId = pathname.match(/^\/classes\/([^/]+)/)?.[1];
  const registered = useCurrentClass();
  const fromDrawer = classId ? props.classes.find((c) => c.id === classId) : undefined;
  const current = classId ? (registered?.id === classId ? registered : fromDrawer) : undefined;
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-1 border-b bg-background px-2 sm:px-3">
      <Button
        variant="ghost"
        size="icon-lg"
        className="rounded-full"
        onClick={() => (window.matchMedia("(min-width: 1024px)").matches ? props.onToggleSidebar() : setMobileOpen(true))}
        aria-label="Main menu"
      >
        <Menu className="size-5" />
      </Button>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-80 p-0" showCloseButton={false}>
          <SheetTitle className="flex h-16 items-center border-b px-6">
            <Logo />
          </SheetTitle>
          <SidebarNav groups={props.groups} classes={props.classes} moreClasses={props.moreClasses} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
      <Link href="/dashboard" className={cn("ml-1 shrink-0 rounded-md", current && "hidden sm:block")} aria-label="Klasio home">
        <Logo size="md" />
      </Link>
      {current && (
        <div className="flex min-w-0 items-center">
          <ChevronRight className="mx-1 hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
          <Link href={`/classes/${current.id}`} className="min-w-0 rounded-md px-1 leading-tight hover:underline">
            <span className="block truncate text-lg">{current.name}</span>
            {current.section && <span className="block truncate text-xs text-muted-foreground">{current.section}</span>}
          </Link>
        </div>
      )}

      <div className="ml-auto flex items-center gap-0.5">
        <SearchBox />
        <CreateMenu canCreate={props.canCreateClass} canJoin={props.canJoinClass} />
        {props.institutions.length > 1 && <InstitutionSwitcher institutions={props.institutions} activeId={props.activeInstitutionId} />}
        <NotificationBell initialUnread={props.unread} />
        <UserMenu user={props.user} roleLabel={props.roleLabel} theme={props.theme} institutions={props.institutions} activeInstitutionId={props.activeInstitutionId} />
      </div>
    </header>
  );
}

function CreateMenu({ canCreate, canJoin }: { canCreate: boolean; canJoin: boolean }) {
  const go = useGo();
  if (!canCreate && !canJoin) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" className="rounded-full" aria-label={canCreate ? "Create or join a class" : "Join a class"} />}>
        <Plus className="size-6" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {canJoin && <DropdownMenuItem onClick={() => go("/classes?join=1")}>Join class</DropdownMenuItem>}
        {canCreate && <DropdownMenuItem onClick={() => go("/classes?create=1")}>Create class</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SearchBox() {
  const go = useGo();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) document.getElementById("global-search")?.focus();
  }, [open]);
  if (!open) {
    return (
      <Button variant="ghost" size="icon-lg" className="rounded-full" onClick={() => setOpen(true)} aria-label="Search (Ctrl K)">
        <Search className="size-5" />
      </Button>
    );
  }
  return (
    <form
      role="search"
      className="relative w-[min(60vw,22rem)]"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <label htmlFor="global-search" className="sr-only">
        Search
      </label>
      <input
        id="global-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onBlur={() => !q && setOpen(false)}
        onKeyDown={(e) => e.key === "Escape" && (setQ(""), setOpen(false))}
        placeholder="Search classes, people, work…"
        className="h-10 w-full rounded-full border-0 bg-muted pr-4 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring/50"
      />
    </form>
  );
}

function useSwitchInstitution() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const switchTo = (id: string) =>
    start(async () => {
      startNavigationProgress();
      const res = await switchInstitutionAction({ institutionId: id });
      if (res.ok) {
        router.push("/dashboard");
        router.refresh();
      } else toast.error(res.error);
    });
  return { switchTo, pending };
}

/** Wide screens: dedicated switcher. Phones use the same list inside the account menu. */
function InstitutionSwitcher({ institutions, activeId }: { institutions: Institution[]; activeId: string | null }) {
  const { switchTo, pending } = useSwitchInstitution();
  const active = institutions.find((i) => i.id === activeId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" className="hidden max-w-48 sm:inline-flex" disabled={pending} />}>
        <span className="truncate">{active?.name ?? "Institution"}</span>
        <ChevronsUpDown className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Switch institution</DropdownMenuLabel>
          {institutions.map((i) => (
            <DropdownMenuItem key={i.id} onClick={() => switchTo(i.id)}>
              <span className="truncate">{i.name}</span>
              {i.id === activeId && <Check className="ml-auto" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type NotificationItem = { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const go = useGo();

  useRealtime((e) => {
    if (e.type === "notification" && typeof e.unread === "number") {
      setUnread(e.unread);
      if (open) void load();
      else setItems(null);
    }
  });

  async function load() {
    const res = await recentNotificationsAction({});
    if (res.ok) setItems(res.data);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <PopoverTrigger render={<Button variant="ghost" size="icon-lg" className="relative rounded-full" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} />}>
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-medium text-primary-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,380px)] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button
            variant="ghost"
            size="xs"
            disabled={unread === 0}
            onClick={async () => {
              await markAllNotificationsReadAction({});
              setUnread(0);
              void load();
            }}
          >
            Mark all as read
          </Button>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {items === null && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Loading…</li>}
          {items?.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>}
          {items?.map((n) => (
            <li key={n.id}>
              <button
                className={cn("flex w-full gap-2 border-b px-3 py-2.5 text-left last:border-0 hover:bg-accent", !n.readAt && "bg-primary-soft/40")}
                onClick={async () => {
                  setOpen(false);
                  if (!n.readAt) {
                    const res = await markNotificationReadAction({ id: n.id });
                    if (res.ok) setUnread(res.data);
                  }
                  if (n.link) go(n.link);
                }}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{n.title}</span>
                  {n.body && <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{relativeTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t p-1.5">
          <Link href="/notifications" onClick={() => setOpen(false)} className="block rounded-md px-2 py-1.5 text-center text-sm text-primary hover:bg-accent">
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function UserMenu({
  user,
  roleLabel,
  theme,
  institutions,
  activeInstitutionId,
}: {
  user: Props["user"];
  roleLabel: string | null;
  theme: ThemeName;
  institutions: Institution[];
  activeInstitutionId: string | null;
}) {
  const router = useRouter();
  const go = useGo();
  const { switchTo } = useSwitchInstitution();
  const [pendingDrafts, setPendingDrafts] = useState(0);
  const choose = async (t: ThemeName) => {
    document.documentElement.dataset.theme = t;
    await setThemeAction({ theme: t });
    router.refresh();
  };
  const signOut = async () => {
    await clearOfflineData();
    await logoutAction();
  };
  const themes: { value: ThemeName; label: string; icon: typeof Sun }[] = [
    { value: "default", label: "Default", icon: Monitor },
    { value: "light", label: "Light", icon: Sun },
    { value: "dark", label: "Dark", icon: Moon },
  ];
  return (
    <Confirm
      title="Sign out and discard unsaved drafts?"
      description={`${pendingDrafts === 1 ? "One draft" : `${pendingDrafts} drafts`} on this device haven't reached the server yet (usually because you're offline). Signing out removes them from this device. Reconnect and open the assignment to sync first, or sign out anyway.`}
      confirmLabel="Sign out anyway"
      onConfirm={signOut}
      trigger={(openConfirm) => (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-lg" className="ml-1 rounded-full" aria-label="Account menu" />}>
            <UserAvatar name={user.name} id={user.id} size="sm" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                {roleLabel && <p className="mt-0.5 text-xs text-muted-foreground">{roleLabel}</p>}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => go("/settings")}>
              <User /> Profile and account
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => go("/settings/notifications")}>
              <Settings /> Notification settings
            </DropdownMenuItem>
            {institutions.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs text-muted-foreground">Institution</DropdownMenuLabel>
                  {institutions.map((i) => (
                    <DropdownMenuItem key={i.id} onClick={() => i.id !== activeInstitutionId && switchTo(i.id)}>
                      <Building2 /> <span className="truncate">{i.name}</span>
                      {i.id === activeInstitutionId && <Check className="ml-auto" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">Appearance</DropdownMenuLabel>
              {themes.map((t) => (
                <DropdownMenuItem key={t.value} onClick={() => choose(t.value)}>
                  <t.icon /> {t.label}
                  {theme === t.value && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                const n = unsyncedDraftCount();
                if (n > 0) {
                  setPendingDrafts(n);
                  openConfirm();
                } else await signOut();
              }}
            >
              <LogOut /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    />
  );
}
