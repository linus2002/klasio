import Link from "next/link";
import { ClipboardList, FolderOpen, TrendingUp } from "lucide-react";
import { coverClass } from "@/config/cover";
import { ClassBannerArt } from "@/components/app/class-banner-art";
import { UserAvatar } from "@/components/app/user-avatar";
import { dueLabel, pluralize } from "@/lib/format";
import type { ClassroomCardData } from "../queries";

/** Class card in the classroom-app layout: coloured banner, overlapping teacher avatar, upcoming work, quick actions. */
export function ClassCard({ c }: { c: ClassroomCardData }) {
  const staff = c.role && c.role !== "STUDENT";
  return (
    <article className="group relative flex h-[296px] flex-col overflow-hidden rounded-lg border bg-card transition-shadow hover:shadow-md">
      <Link href={`/classes/${c.id}`} className={`relative block h-[100px] shrink-0 overflow-hidden px-4 pt-4 text-white ${coverClass(c.coverColor)}`}>
        <ClassBannerArt seed={c.id} />
        <div className="relative min-w-0 pr-16">
          <h2 className="truncate text-[1.375rem] leading-tight font-normal group-hover:underline">{c.name}</h2>
          <p className="truncate text-sm text-white/90">{c.section ?? c.subject ?? " "}</p>
          <p className="mt-1.5 truncate text-[13px] text-white/90">{staff ? pluralize(c.studentCount, "student") : c.owner.name}</p>
        </div>
      </Link>
      <UserAvatar name={c.owner.name} id={c.owner.id} size="lg" className="absolute top-[62px] right-4 size-[75px] border-2 border-card text-2xl" />
      <div className="min-h-0 flex-1 overflow-hidden px-4 pt-11 pb-3 text-sm">
        {c.upcoming.length > 0 ? (
          <ul className="grid gap-2">
            {c.upcoming.map((u) => (
              <li key={u.id} className="min-w-0">
                <p className="text-xs text-muted-foreground">{dueLabel(u.dueAt)}</p>
                <Link href={`/classes/${c.id}/classwork/${u.id}`} className="block truncate hover:underline">
                  {u.title}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {staff && c.toReview > 0 && (
          <Link href={`/review?class=${c.id}`} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
            {c.toReview} to review
          </Link>
        )}
        {!staff && c.todo > 0 && (
          <Link href={`/todo?class=${c.id}`} className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
            {c.todo} to do
          </Link>
        )}
      </div>
      <footer className="flex shrink-0 items-center justify-end gap-1 border-t px-2 py-1.5">
        {staff ? (
          <Link href={`/classes/${c.id}/grades`} className="rounded-full p-2.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Open gradebook for ${c.name}`} title="Gradebook">
            <TrendingUp className="size-5" />
          </Link>
        ) : (
          <Link href={`/todo?class=${c.id}`} className="rounded-full p-2.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Your work in ${c.name}`} title="Your work">
            <ClipboardList className="size-5" />
          </Link>
        )}
        <Link href={`/classes/${c.id}/classwork`} className="rounded-full p-2.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Open classwork for ${c.name}`} title="Classwork">
          <FolderOpen className="size-5" />
        </Link>
      </footer>
    </article>
  );
}
