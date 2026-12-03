import Link from "next/link";
import { Users } from "lucide-react";
import { db } from "@/server/db";
import type { Viewer } from "@/server/authz/viewer";
import { studentAnalytics } from "@/features/analytics/server";
import { HeroStat, HeroStatGrid } from "@/components/app/hero-stat";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { EmptyState } from "@/components/app/empty-state";
import { UserAvatar } from "@/components/app/user-avatar";
import { percent } from "@/lib/format";
import { Announcements, WorkList, greeting, recentAnnouncements } from "./shared";

export async function ParentDashboard({ viewer }: { viewer: Viewer & { institution: NonNullable<Viewer["institution"]> } }) {
  const links = await db.guardianLink.findMany({
    where: { guardianId: viewer.user.id, status: "ACTIVE", institutionId: viewer.institution.id },
    select: { relationship: true, student: { select: { id: true, name: true } } },
  });
  if (links.length === 0) {
    return (
      <>
        <PageHeader title={greeting(viewer.user.name)} />
        <EmptyState icon={Users} title="No students connected yet" description="Your school links guardian accounts to students. Contact the registrar if your child isn't listed." />
      </>
    );
  }
  const children = await Promise.all(
    links.map(async (l) => {
      const classes = await db.classroom.findMany({
        where: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null, members: { some: { userId: l.student.id, role: "STUDENT", status: "ACTIVE" } } },
        select: { id: true, name: true },
      });
      const a = await studentAnalytics(l.student.id, classes.map((c) => c.id));
      return { ...l, classes, a };
    }),
  );
  const allClassIds = Array.from(new Set(children.flatMap((c) => c.classes.map((x) => x.id))));
  const posts = await recentAnnouncements(allClassIds, viewer.user.id, links.map((l) => l.student.id));
  return (
    <>
      <PageHeader title={greeting(viewer.user.name)} description="An overview of your children's learning." />
      <div className="grid gap-6">
        {children.map((c) => (
          <section key={c.student.id} className="grid gap-4">
            <div className="flex items-center gap-3">
              <UserAvatar name={c.student.name} id={c.student.id} />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">{c.student.name}</h2>
                <p className="text-xs text-muted-foreground">{c.classes.length} classes</p>
              </div>
              <Link href={`/children/${c.student.id}`} className="text-sm text-primary hover:underline">
                Full overview
              </Link>
            </div>
            <HeroStatGrid>
              <HeroStat tone="blue" art="chart" label="Average grade" value={percent(c.a.averagePct)} description="Based on returned work" href={`/children/${c.student.id}`} cta="Full overview" />
              <HeroStat tone="sky" art="attendance" label="Attendance" value={percent(c.a.attendance.rate30)} description="Present, late or excused in the last 30 days" />
              <HeroStat tone="yellow" art="missing" label="Missing work" value={c.a.missing.length} description={c.a.missing.length ? "Past due and not turned in" : "Nothing missing"} />
              <HeroStat tone="mint" art="calendar" label="Due this week" value={c.a.upcoming.filter((u) => u.dueAt!.getTime() - Date.now() < 7 * 86400_000).length} description="Upcoming assignments and quizzes" />
            </HeroStatGrid>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Upcoming deadlines">
                <WorkList items={c.a.upcoming.slice(0, 5)} empty="Nothing due soon." />
              </Panel>
              <Panel title="Missing work">
                <WorkList items={c.a.missing.slice(0, 5)} empty="No missing work." />
              </Panel>
            </div>
          </section>
        ))}
        <Panel title="Recent teacher announcements">
          <Announcements posts={posts} />
        </Panel>
      </div>
    </>
  );
}
