import { cn } from "@/lib/utils";

type Row = { userId: string; name: string; points: number; rank: number };

/** Top-10 leaderboard plus the viewer's own position — never the full ranking. */
export function Leaderboard({ title, top, me, viewerId }: { title: string; top: Row[]; me: Row | null; viewerId: string }) {
  return (
    <section className="rounded-xl border bg-card">
      <header className="border-b px-4 py-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">Points: 1 per on-time submission, 5 per badge. Only the top ten are listed.</p>
      </header>
      <ol className="divide-y">
        {top.map((r) => (
          <li key={r.userId} className={cn("flex items-center gap-3 px-4 py-2 text-sm", r.userId === viewerId && "bg-primary-soft/60")}>
            <span className="w-6 text-right tabular-nums text-muted-foreground">{r.rank}</span>
            <span className="min-w-0 flex-1 truncate">{r.userId === viewerId ? `${r.name} (you)` : r.name}</span>
            <span className="tabular-nums">{r.points}</span>
          </li>
        ))}
        {me && (
          <li className="flex items-center gap-3 bg-primary-soft/60 px-4 py-2 text-sm">
            <span className="w-6 text-right tabular-nums text-muted-foreground">{me.rank}</span>
            <span className="min-w-0 flex-1 truncate">You</span>
            <span className="tabular-nums">{me.points}</span>
          </li>
        )}
      </ol>
    </section>
  );
}
