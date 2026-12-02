import { Award, CalendarCheck, Clock, Flame, Footprints, HeartHandshake, Star, Trophy, type LucideIcon } from "lucide-react";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  award: Award,
  "calendar-check": CalendarCheck,
  clock: Clock,
  flame: Flame,
  footprints: Footprints,
  "heart-handshake": HeartHandshake,
  star: Star,
  trophy: Trophy,
};

export function badgeIcon(name: string): LucideIcon {
  return ICONS[name] ?? Award;
}

export type ShelfBadge = {
  id: string;
  name: string;
  description: string;
  icon: string;
  awardedAt: Date;
  classroomName?: string | null;
  note?: string | null;
};

/** Earned badges plus the current learning streak. */
export function BadgeShelf({ badges, streak, className }: { badges: ShelfBadge[]; streak?: { current: number; longest: number }; className?: string }) {
  return (
    <div className={cn("grid gap-4", className)}>
      {streak && (
        <div className="flex items-center gap-3 rounded-xl border bg-card p-4">
          <span className={cn("flex size-10 items-center justify-center rounded-full", streak.current > 0 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")}>
            <Flame className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-medium">
              {streak.current > 0 ? `${streak.current}-day learning streak` : "No active streak"}
            </p>
            <p className="text-xs text-muted-foreground">
              Longest in the last four months: {streak.longest} {streak.longest === 1 ? "day" : "days"}. Any submission or class activity counts.
            </p>
          </div>
        </div>
      )}
      {badges.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No badges yet. Turning work in on time and staying active earns them.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {badges.map((b) => {
            const Icon = badgeIcon(b.icon);
            return (
              <li key={b.id} className="flex gap-3 rounded-xl border bg-card p-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{b.name}</p>
                  <p className="text-xs text-muted-foreground">{b.note || b.description}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {formatDate(b.awardedAt)}
                    {b.classroomName ? ` · ${b.classroomName}` : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
