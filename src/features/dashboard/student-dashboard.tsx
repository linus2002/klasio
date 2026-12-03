import Link from "next/link";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { studentAnalytics } from "@/features/analytics/server";
import { HeroStat, HeroStatGrid } from "@/components/app/hero-stat";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { ProgressBar } from "@/components/app/charts";
import { EmptyState } from "@/components/app/empty-state";
import { JoinClassDialog } from "@/features/classrooms/components/class-dialogs";
import { formatScore, percent, relativeTime } from "@/lib/format";
import { Announcements, ClassChips, Schedule, WorkList, greeting, recentAnnouncements, todaysEvents } from "./shared";
import { BookOpen } from "lucide-react";

export async function StudentDashboard({ viewer }: { viewer: Viewer & { institution: NonNullable<Viewer["institution"]> } }) {
  const classes = await db.classroom.findMany({
    where: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null, members: { some: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE" } } },
    select: { id: true, name: true, coverColor: true, section: true },
    orderBy: { name: "asc" },
  });
  if (classes.length === 0) {
    return (
      <>
        <PageHeader title={greeting(viewer.user.name)} />
        <EmptyState icon={BookOpen} title="You're not in any classes yet" description="Ask your teacher for a class code or an invite link." action={<JoinClassDialog variant="default" />} />
      </>
    );
  }
  const ids = classes.map((c) => c.id);
  const [a, events, posts, openQuizzes] = await Promise.all([
    studentAnalytics(viewer.user.id, ids),
    todaysEvents(viewer.user.id, viewer.institution.id, ids),
    recentAnnouncements(ids, viewer.user.id),
    db.classwork.findMany({
      where: {
        classroomId: { in: ids },
        type: "QUIZ",
        status: "PUBLISHED",
        deletedAt: null,
        quiz: { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
        OR: [{ assignToAll: true }, { assignees: { some: { userId: viewer.user.id } } }],
        submissions: { none: { studentId: viewer.user.id, status: { in: ["SUBMITTED", "LATE", "GRADED", "RETURNED"] } } },
      },
      select: { id: true, title: true, classroomId: true, dueAt: true, classroom: { select: { name: true } } },
      take: 5,
    }),
  ]);
  const recentGrades = a.graded.slice(-5).reverse();
  return (
    <>
      <PageHeader title={greeting(viewer.user.name)} description="Here's what needs your attention." />
      <HeroStatGrid className="mb-6">
        <HeroStat tone="blue" art="calendar" label="Due this week" value={a.upcoming.filter((u) => u.dueAt!.getTime() - Date.now() < 7 * 86400_000).length} description="Assignments and quizzes coming up" href="/todo" cta="Open to-do" />
        <HeroStat tone="yellow" art="missing" label="Missing" value={a.missing.length} description={a.missing.length ? "Past due and not turned in yet" : "Nothing missing — great work"} href={a.missing.length ? "/todo?tab=missing" : undefined} cta="Catch up" />
        <HeroStat tone="sky" art="chart" label="Average grade" value={percent(a.averagePct)} description="Based on work your teachers returned" href="/grades" cta="See grades" />
        <HeroStat tone="mint" art="attendance" label="Attendance" value={percent(a.attendance.rate30)} description="Present, late or excused in the last 30 days" />
      </HeroStatGrid>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Panel title="Upcoming work" action={<Link href="/todo" className="text-sm text-primary hover:underline">View all</Link>}>
            <WorkList items={a.upcoming} empty="Nothing due soon. Nice work." />
          </Panel>
          {a.missing.length > 0 && (
            <Panel title="Missing work">
              <WorkList items={a.missing.slice(0, 5)} empty="" />
            </Panel>
          )}
          {openQuizzes.length > 0 && (
            <Panel title="Quizzes and exams open now">
              <WorkList
                items={openQuizzes.map((q) => ({ ...q, classroomName: q.classroom.name }))}
                hrefFor={(i) => `/classes/${i.classroomId}/quiz/${i.id}`}
                empty=""
              />
            </Panel>
          )}
          <Panel title="Recent grades" action={<Link href="/grades" className="text-sm text-primary hover:underline">All grades</Link>}>
            {recentGrades.length === 0 ? (
              <p className="text-sm text-muted-foreground">Returned grades will appear here.</p>
            ) : (
              <ul className="divide-y">
                {recentGrades.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <Link href={`/classes/${g.classroomId}/classwork/${g.id}`} className="block truncate text-sm font-medium hover:underline">
                        {g.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {g.classroomName} · returned {relativeTime(g.returnedAt)}
                      </p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">{formatScore(g.grade, g.maxPoints)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Recent announcements">
            <Announcements posts={posts} />
          </Panel>
        </div>
        <div className="grid content-start gap-4">
          <Panel title="Today">
            <Schedule events={events} />
          </Panel>
          <Panel title="Learning progress" action={<Link href="/insights" className="text-sm text-primary hover:underline">Details</Link>}>
            <div className="grid gap-3 text-sm">
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Work completed</span>
                  <span className="tabular-nums">{percent(a.completionRate)}</span>
                </div>
                <ProgressBar value={a.completionRate ?? 0} label="Work completed" />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Turned in on time</span>
                  <span className="tabular-nums">{percent(a.onTimeRate)}</span>
                </div>
                <ProgressBar value={a.onTimeRate ?? 0} label="On time" />
              </div>
              <p className="text-muted-foreground">
                {a.streak > 1 ? `${a.streak}-day learning streak.` : "Learn something today to start a streak."} Active on {a.activeDays28} of the last 28 days.
              </p>
            </div>
          </Panel>
          <Panel title="Your classes">
            <ClassChips classes={classes} />
          </Panel>
        </div>
      </div>
    </>
  );
}
