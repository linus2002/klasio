import Link from "next/link";
import type { Metadata } from "next";
import { Users } from "lucide-react";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { UserAvatar } from "@/components/app/user-avatar";
import { Pill } from "@/components/app/status-badge";
import { dueLabel, percent, pluralize } from "@/lib/format";
import { childAttendance, childOverview, childWork, linkedChildren } from "@/features/guardian/queries";

export const metadata: Metadata = { title: "My children" };

export default async function ChildrenPage() {
  const viewer = await requireViewer();
  const links = await linkedChildren(viewer.user.id);
  if (!links.length) {
    return (
      <>
        <PageHeader title="My children" />
        <EmptyState
          icon={Users}
          title="No students linked to your account"
          description="Ask your child's school to link your account. Once linked, you'll see grades, attendance and upcoming work here."
        />
      </>
    );
  }
  const cards = await Promise.all(
    links.map(async (l) => {
      const [overview, work, attendance] = await Promise.all([
        childOverview(l.student.id, l.institutionId),
        childWork(l.student.id, l.institutionId),
        childAttendance(l.student.id, l.institutionId),
      ]);
      return { link: l, overview, work, attendance };
    }),
  );
  return (
    <>
      <PageHeader title="My children" description="An overview of each child's learning. Open a child for details, reports and teacher contacts." />
      <ul className="grid gap-4 lg:grid-cols-2">
        {cards.map(({ link, overview, work, attendance }) => (
          <li key={link.student.id}>
            <Link href={`/children/${link.student.id}`} className="block rounded-xl border bg-card p-5 transition-colors hover:bg-accent/50">
              <div className="flex items-center gap-3">
                <UserAvatar name={link.student.name} id={link.student.id} size="lg" />
                <div className="min-w-0">
                  <p className="text-lg font-semibold">{link.student.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {link.institution.name} · {pluralize(overview.report.classes.length, "class", "classes")}
                  </p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Average</dt>
                  <dd className="text-xl font-semibold tabular-nums">{percent(overview.average, 1)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Attendance</dt>
                  <dd className="text-xl font-semibold tabular-nums">{percent(attendance.rate, 1)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Missing work</dt>
                  <dd className={`text-xl font-semibold tabular-nums ${work.missing.length ? "text-destructive" : ""}`}>{work.missing.length}</dd>
                </div>
              </dl>
              {work.upcoming[0] ? (
                <p className="mt-4 text-sm">
                  <span className="text-muted-foreground">Next due: </span>
                  {work.upcoming[0].title} <span className="text-muted-foreground">· {dueLabel(work.upcoming[0].dueAt)}</span>
                </p>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">No work due in the next three weeks.</p>
              )}
              {attendance.recent.some((r) => r.status === "ABSENT") && (
                <Pill tone="warning" className="mt-3">
                  {pluralize(attendance.recent.filter((r) => r.status === "ABSENT").length, "absence")} in the last 60 days
                </Pill>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
