"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Download, Link2, MapPin, Repeat } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { coverClass } from "@/config/cover";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CalendarItem } from "../server";
import { deleteEventAction } from "../actions";
import { EventDialog, type EventDraft } from "./event-dialog";

export type CalendarViewName = "month" | "week" | "day" | "agenda";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en", o).format(d);

function parseLocal(date: string | null) {
  if (!date) {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

/** Items overlapping the local calendar day. */
function itemsOn(items: CalendarItem[], day: Date) {
  const start = day.getTime();
  const end = addDays(day, 1).getTime();
  return items.filter((i) => {
    const s = new Date(i.start).getTime();
    const e = Math.max(new Date(i.end).getTime(), s + 1);
    return s < end && e > start;
  });
}

const TYPE_TONE: Record<string, string> = {
  DEADLINE: "border-l-destructive",
  QUIZ: "border-l-warning",
  EXAM: "border-l-warning",
  HOLIDAY: "border-l-success",
  CLASS: "border-l-primary",
  EVENT: "border-l-info",
  ACTIVITY: "border-l-info",
  REMINDER: "border-l-muted-foreground",
};

export function CalendarView({
  items,
  view,
  date,
  classes,
  canInstitution,
  feedUrl,
}: {
  items: CalendarItem[];
  view: CalendarViewName;
  date: string | null;
  classes: { id: string; name: string }[];
  canInstitution: boolean;
  feedUrl: string;
}) {
  const anchor = useMemo(() => parseLocal(date), [date]);
  const today = new Date();
  const [selected, setSelected] = useState<CalendarItem | null>(null);
  const [editing, setEditing] = useState<EventDraft | null>(null);
  const [subscribeOpen, setSubscribeOpen] = useState(false);

  const href = (v: CalendarViewName, d: Date) => `/calendar?view=${v}&date=${ymd(d)}`;
  const step = (dir: 1 | -1) =>
    view === "month" ? new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1) : addDays(anchor, dir * (view === "week" ? 7 : view === "day" ? 1 : 30));

  const title =
    view === "month"
      ? fmt(anchor, { month: "long", year: "numeric" })
      : view === "week"
        ? `Week of ${fmt(addDays(anchor, -anchor.getDay()), { month: "short", day: "numeric", year: "numeric" })}`
        : view === "day"
          ? fmt(anchor, { weekday: "long", month: "long", day: "numeric", year: "numeric" })
          : `From ${fmt(anchor, { month: "long", day: "numeric" })}`;

  const newEvent = (day: Date) => {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
    setEditing({ title: "", startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600_000).toISOString(), allDay: false, visibility: "PERSONAL", type: "EVENT" });
  };

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <h1 className="mr-2 text-2xl font-semibold">Calendar</h1>
          <Link href={href(view, step(-1))} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Previous">
            <ChevronLeft />
          </Link>
          <Link href={href(view, today)} className={buttonVariants({ variant: "outline" })}>
            Today
          </Link>
          <Link href={href(view, step(1))} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Next">
            <ChevronRight />
          </Link>
          <p className="ml-2 text-sm font-medium" aria-live="polite">
            {title}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Calendar view" className="flex rounded-lg border p-0.5">
            {(["month", "week", "day", "agenda"] as const).map((v) => (
              <Link
                key={v}
                href={href(v, anchor)}
                aria-current={view === v ? "page" : undefined}
                className={cn("rounded-md px-3 py-1 text-sm capitalize", view === v ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:text-foreground")}
              >
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </Link>
            ))}
          </nav>
          <Button variant="outline" onClick={() => setSubscribeOpen(true)}>
            <Link2 /> Subscribe
          </Button>
          <Button onClick={() => newEvent(view === "month" && !sameDay(anchor, today) && anchor.getMonth() !== today.getMonth() ? anchor : today)}>
            <CalendarPlus /> New event
          </Button>
        </div>
      </div>

      {view === "month" && <MonthGrid anchor={anchor} items={items} today={today} onSelect={setSelected} dayHref={(d) => href("day", d)} onNew={newEvent} />}
      {view === "week" && <WeekGrid anchor={anchor} items={items} today={today} onSelect={setSelected} dayHref={(d) => href("day", d)} />}
      {view === "day" && <DayList day={anchor} items={itemsOn(items, anchor)} onSelect={setSelected} onNew={() => newEvent(anchor)} />}
      {view === "agenda" && <Agenda anchor={anchor} items={items} onSelect={setSelected} />}

      <Legend />

      <ItemDialog item={selected} onClose={() => setSelected(null)} onEdit={(d) => { setSelected(null); setEditing(d); }} />
      {editing && <EventDialog draft={editing} onClose={() => setEditing(null)} classes={classes} canInstitution={canInstitution} />}
      <SubscribeDialog open={subscribeOpen} onOpenChange={setSubscribeOpen} feedUrl={feedUrl} />
    </div>
  );
}

function Chip({ item, onSelect, compact }: { item: CalendarItem; onSelect: (i: CalendarItem) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={cn("block w-full truncate rounded-md border-l-[3px] bg-surface px-1.5 py-0.5 text-left text-xs hover:bg-accent", TYPE_TONE[item.type] ?? "border-l-primary")}
      title={item.title}
    >
      {!item.allDay && !compact && <span className="mr-1 text-muted-foreground tabular-nums">{formatTime(item.start)}</span>}
      {item.title}
    </button>
  );
}

function MonthGrid({ anchor, items, today, onSelect, dayHref, onNew }: { anchor: Date; items: CalendarItem[]; today: Date; onSelect: (i: CalendarItem) => void; dayHref: (d: Date) => string; onNew: (d: Date) => void }) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = addDays(first, -first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b bg-surface text-center text-xs text-muted-foreground" aria-hidden>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <ol className="grid grid-cols-7">
        {days.map((d) => {
          const list = itemsOn(items, d);
          const inMonth = d.getMonth() === anchor.getMonth();
          return (
            <li key={ymd(d)} className={cn("group min-h-24 border-r border-b p-1 sm:min-h-28 [&:nth-child(7n)]:border-r-0", !inMonth && "bg-surface/60")}>
              <div className="mb-1 flex items-center justify-between">
                <Link
                  href={dayHref(d)}
                  className={cn("flex size-6 items-center justify-center rounded-full text-xs", sameDay(d, today) ? "bg-primary text-primary-foreground" : inMonth ? "hover:bg-accent" : "text-muted-foreground")}
                  aria-label={fmt(d, { weekday: "long", month: "long", day: "numeric" })}
                >
                  {d.getDate()}
                </Link>
                <button type="button" onClick={() => onNew(d)} className="hidden rounded px-1 text-xs text-muted-foreground group-hover:block hover:bg-accent" aria-label={`Add event on ${fmt(d, { month: "long", day: "numeric" })}`}>
                  +
                </button>
              </div>
              <div className="grid gap-0.5">
                {list.slice(0, 3).map((i) => (
                  <Chip key={i.id} item={i} onSelect={onSelect} compact />
                ))}
                {list.length > 3 && (
                  <Link href={dayHref(d)} className="px-1 text-[11px] text-muted-foreground hover:underline">
                    +{list.length - 3} more
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function WeekGrid({ anchor, items, today, onSelect, dayHref }: { anchor: Date; items: CalendarItem[]; today: Date; onSelect: (i: CalendarItem) => void; dayHref: (d: Date) => string }) {
  const start = addDays(anchor, -anchor.getDay());
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <ol className="grid gap-2 sm:grid-cols-7">
      {days.map((d) => {
        const list = itemsOn(items, d).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
        return (
          <li key={ymd(d)} className={cn("min-h-40 rounded-xl border bg-card p-2", sameDay(d, today) && "border-primary")}>
            <Link href={dayHref(d)} className="mb-2 block text-xs text-muted-foreground hover:text-foreground">
              <span className="block">{fmt(d, { weekday: "short" })}</span>
              <span className={cn("text-lg font-semibold text-foreground", sameDay(d, today) && "text-primary")}>{d.getDate()}</span>
            </Link>
            <div className="grid gap-1">
              {list.length === 0 && <p className="text-xs text-muted-foreground">Nothing scheduled</p>}
              {list.map((i) => (
                <Chip key={i.id} item={i} onSelect={onSelect} />
              ))}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function DayList({ day, items, onSelect, onNew }: { day: Date; items: CalendarItem[]; onSelect: (i: CalendarItem) => void; onNew: () => void }) {
  const allDay = items.filter((i) => i.allDay);
  const timed = items.filter((i) => !i.allDay).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="rounded-xl border bg-card">
      {allDay.length > 0 && (
        <div className="grid gap-1 border-b p-3">
          <p className="text-xs text-muted-foreground">All day</p>
          {allDay.map((i) => (
            <Chip key={i.id} item={i} onSelect={onSelect} />
          ))}
        </div>
      )}
      {timed.length === 0 && allDay.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm text-muted-foreground">Nothing scheduled on {fmt(day, { weekday: "long" })}.</p>
          <Button variant="outline" className="mt-3" onClick={onNew}>
            Add an event
          </Button>
        </div>
      ) : (
        <ul className="divide-y">
          {timed.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => onSelect(i)} className="flex w-full gap-4 px-4 py-3 text-left hover:bg-accent">
                <span className="w-28 shrink-0 text-sm text-muted-foreground tabular-nums">
                  {formatTime(i.start)}
                  {i.end !== i.start && ` – ${formatTime(i.end)}`}
                </span>
                <span className={cn("min-w-0 flex-1 border-l-[3px] pl-3", TYPE_TONE[i.type])}>
                  <span className="block truncate text-sm font-medium">{i.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[i.classroom?.name, i.location].filter(Boolean).join(" · ")}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Agenda({ anchor, items, onSelect }: { anchor: Date; items: CalendarItem[]; onSelect: (i: CalendarItem) => void }) {
  const days = Array.from({ length: 30 }, (_, i) => addDays(anchor, i));
  const groups = days.map((d) => ({ d, list: itemsOn(items, d) })).filter((g) => g.list.length);
  if (!groups.length) return <p className="rounded-xl border p-8 text-center text-sm text-muted-foreground">Nothing scheduled in the next 30 days.</p>;
  return (
    <div className="grid gap-4">
      {groups.map(({ d, list }) => (
        <section key={ymd(d)} className="rounded-xl border bg-card" aria-label={fmt(d, { weekday: "long", month: "long", day: "numeric" })}>
          <h2 className="border-b px-4 py-2 text-sm font-semibold">{fmt(d, { weekday: "long", month: "long", day: "numeric" })}</h2>
          <ul className="divide-y">
            {list.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => onSelect(i)} className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-accent">
                  <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">{i.allDay ? "All day" : formatTime(i.start)}</span>
                  <span className={cn("min-w-0 flex-1 truncate border-l-[3px] pl-3 text-sm", TYPE_TONE[i.type])}>{i.title}</span>
                  {i.classroom && (
                    <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
                      <span className={cn("size-2 rounded-full", coverClass(i.classroom.color))} aria-hidden />
                      {i.classroom.name}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Legend() {
  const entries = [
    ["Deadlines", "bg-destructive"],
    ["Quizzes and exams", "bg-warning"],
    ["Classes", "bg-primary"],
    ["Events", "bg-info"],
    ["Holidays", "bg-success"],
  ];
  return (
    <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {entries.map(([label, cls]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span className={cn("size-2 rounded-full", cls)} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

function ItemDialog({ item, onClose, onEdit }: { item: CalendarItem | null; onClose: () => void; onEdit: (d: EventDraft) => void }) {
  const del = useServerAction(deleteEventAction, { success: "Event deleted.", onSuccess: onClose });
  return (
    <Dialog open={Boolean(item)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle>{item.title}</DialogTitle>
              <DialogDescription>
                {item.allDay
                  ? fmt(new Date(item.start), { weekday: "long", month: "long", day: "numeric" })
                  : `${fmt(new Date(item.start), { weekday: "long", month: "long", day: "numeric" })}, ${formatTime(item.start)}${item.end !== item.start ? ` – ${formatTime(item.end)}` : ""}`}
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 text-sm">
              {item.classroom && <p className="text-muted-foreground">{item.classroom.name}</p>}
              {item.location && (
                <p className="flex items-center gap-1.5">
                  <MapPin className="size-4 text-muted-foreground" aria-hidden /> {item.location}
                </p>
              )}
              {item.recurring && (
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Repeat className="size-4" aria-hidden /> Repeats weekly
                </p>
              )}
              {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {item.href && (
                <Link href={item.href} className={buttonVariants()} onClick={onClose}>
                  Open classwork
                </Link>
              )}
              {item.editable && item.eventId && (
                <>
                  <Confirm
                    title="Delete this event?"
                    description={item.recurring ? "All occurrences of this repeating event will be deleted." : undefined}
                    confirmLabel="Delete"
                    onConfirm={() => del.run({ eventId: item.eventId! })}
                    trigger={(open) => (
                      <Button variant="outline" onClick={open}>
                        Delete
                      </Button>
                    )}
                  />
                  <Button
                    onClick={() =>
                      onEdit({
                        eventId: item.eventId!,
                        title: item.title,
                        // Editing a repeating event edits the whole series (from its first occurrence).
                        startsAt: item.seriesStart ?? item.start,
                        endsAt: item.seriesEnd ?? item.end,
                        allDay: item.allDay,
                        location: item.location ?? "",
                        description: item.description ?? "",
                        visibility: item.visibility ?? "PERSONAL",
                        classroomId: item.classroom?.id,
                        type: item.type as EventDraft["type"],
                        weekly: item.recurring,
                        seriesEdit: item.recurring,
                      })
                    }
                  >
                    Edit
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SubscribeDialog({ open, onOpenChange, feedUrl }: { open: boolean; onOpenChange: (o: boolean) => void; feedUrl: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Klasio to another calendar</DialogTitle>
          <DialogDescription>
            Subscribe to your private calendar feed. Google Calendar and Outlook refresh subscribed calendars periodically (usually every few hours), and the feed is read-only.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          <div className="flex gap-2">
            <Input readOnly value={feedUrl} aria-label="Calendar feed address" onFocus={(e) => e.currentTarget.select()} />
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(feedUrl);
                  toast.success("Feed address copied.");
                } catch {
                  toast.error("Couldn't copy.");
                }
              }}
            >
              Copy
            </Button>
          </div>
          <div>
            <p className="font-medium">Google Calendar</p>
            <p className="text-muted-foreground">Other calendars → “+” → From URL → paste the address.</p>
          </div>
          <div>
            <p className="font-medium">Outlook</p>
            <p className="text-muted-foreground">Add calendar → Subscribe from web → paste the address.</p>
          </div>
          <p className="text-xs text-muted-foreground">Keep this address private — anyone with it can read your calendar. Two-way sync with Google or Microsoft accounts isn&apos;t available yet.</p>
          <a href={`${feedUrl}&download=1`} className={buttonVariants({ variant: "outline", className: "justify-self-start" })}>
            <Download /> Download .ics file
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
