import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Award } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader, SectionTitle } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/stat";
import { UserAvatar } from "@/components/app/user-avatar";
import { portfolioAccess } from "@/features/portfolio/server";
import { portfolioItems, returnedSubmissions } from "@/features/portfolio/queries";
import { AddItemButton, PortfolioCard } from "@/features/portfolio/components/portfolio-items";
import { BadgeShelf } from "@/features/gamification/components/badge-shelf";
import { Leaderboard } from "@/features/gamification/components/leaderboard";
import { AwardBadgeForm } from "@/features/gamification/components/award-badge-form";
import { badgesFor, classLeaderboard, gamificationFlags, learningStreak } from "@/features/gamification/server";
import { CheckBadgesButton } from "@/features/gamification/components/check-badges";

export const metadata: Metadata = { title: "Portfolio" };

export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const { student } = await searchParams;
  const isStudent = viewer.hasRole("STUDENT");
  const studentId = student ?? (isStudent ? viewer.user.id : null);

  if (!studentId) return <StaffOrGuardianHome viewerId={viewer.user.id} institutionId={viewer.institution.id} gamificationOn={viewer.policy.gamification} />;

  const access = await portfolioAccess(viewer, studentId);
  if (!access) notFound();
  const self = access.relation === "self";
  const [owner, items, badges, streak, submissions] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: studentId }, select: { id: true, name: true } }),
    portfolioItems(studentId, access.visibilities),
    badgesFor(studentId),
    learningStreak(studentId),
    self ? returnedSubmissions(studentId) : Promise.resolve([]),
  ]);

  let boards: { classroomId: string; name: string; top: Awaited<ReturnType<typeof classLeaderboard>>["top"]; me: Awaited<ReturnType<typeof classLeaderboard>>["me"] }[] = [];
  if (self && viewer.policy.gamification && viewer.policy.leaderboards) {
    const classes = await db.classroom.findMany({
      where: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null, members: { some: { userId: viewer.user.id, role: "STUDENT", status: "ACTIVE" } } },
      select: { id: true, name: true, settings: true, institution: { select: { settings: true } } },
    });
    const enabled = classes.filter((c) => gamificationFlags(c.institution.settings, c.settings).leaderboard);
    boards = await Promise.all(enabled.map(async (c) => ({ classroomId: c.id, name: c.name, ...(await classLeaderboard(c.id, viewer.user.id)) })));
  }

  return (
    <>
      <PageHeader
        back={self ? undefined : { href: access.relation === "guardian" ? `/children/${studentId}` : "/portfolio", label: access.relation === "guardian" ? owner.name : "Portfolios" }}
        title={self ? "My portfolio" : `${owner.name}'s portfolio`}
        description={self ? "Your best work, achievements and reflections. You choose who can see each item." : "Items the student has chosen to share with you."}
        actions={
          self ? (
            <>
              {viewer.policy.gamification && <CheckBadgesButton />}
              <AddItemButton submissions={submissions} />
            </>
          ) : undefined
        }
      />
      {viewer.policy.gamification && (
        <section className="mb-8">
          <SectionTitle>Badges and streaks</SectionTitle>
          <BadgeShelf
            streak={streak}
            badges={badges.map((b) => ({
              id: b.id,
              name: b.achievement.name,
              description: b.achievement.description,
              icon: b.achievement.icon,
              awardedAt: b.awardedAt,
              classroomName: b.classroom?.name,
              note: b.note,
            }))}
          />
        </section>
      )}
      {boards.length > 0 && (
        <section className="mb-8">
          <SectionTitle>Class leaderboards</SectionTitle>
          <div className="grid gap-4 md:grid-cols-2">
            {boards.map((b) => (
              <Leaderboard key={b.classroomId} title={b.name} top={b.top} me={b.me} viewerId={viewer.user.id} />
            ))}
          </div>
        </section>
      )}
      <section>
        <SectionTitle>Work and reflections</SectionTitle>
        {items.length === 0 ? (
          <EmptyState
            icon={Award}
            title={self ? "Start your portfolio" : "Nothing shared yet"}
            description={self ? "Add projects, returned assignments, certificates and reflections on what you've learned." : "This student hasn't shared any portfolio items with you."}
            action={self ? <AddItemButton submissions={submissions} /> : undefined}
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((i) => (
              <PortfolioCard key={i.id} item={i} editable={self} submissions={submissions} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function StaffOrGuardianHome({ viewerId, institutionId, gamificationOn }: { viewerId: string; institutionId: string; gamificationOn: boolean }) {
  const children = await db.guardianLink.findMany({
    where: { guardianId: viewerId, status: "ACTIVE", institutionId },
    select: { student: { select: { id: true, name: true } } },
  });
  const teaching = await db.classroom.findMany({
    where: {
      institutionId,
      deletedAt: null,
      archivedAt: null,
      members: { some: { userId: viewerId, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } } },
    },
    select: {
      id: true,
      name: true,
      settings: true,
      institution: { select: { settings: true } },
      members: { where: { status: "ACTIVE", role: "STUDENT" }, select: { user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } },
    },
    orderBy: { name: "asc" },
  });
  const badgeClasses = teaching.filter((c) => gamificationFlags(c.institution.settings, c.settings).badges);
  const achievements = gamificationOn
    ? await db.achievement.findMany({ where: { OR: [{ institutionId }, { institutionId: null }] }, select: { id: true, name: true, rule: true }, orderBy: { name: "asc" } })
    : [];
  const students = new Map<string, { id: string; name: string; classes: string[] }>();
  for (const c of teaching) for (const m of c.members) {
    const s = students.get(m.user.id) ?? { id: m.user.id, name: m.user.name, classes: [] };
    s.classes.push(c.name);
    students.set(m.user.id, s);
  }
  if (!children.length && !teaching.length) {
    return (
      <>
        <PageHeader title="Portfolios" />
        <EmptyState icon={Award} title="No portfolios to show" description="Student portfolios appear here for their teachers and families when students choose to share them." />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Portfolios" description="See the work students choose to share, and recognise their efforts." />
      {children.length > 0 && (
        <Panel title="My children" className="mb-6">
          <ul className="grid gap-2 sm:grid-cols-2">
            {children.map(({ student }) => (
              <li key={student.id}>
                <Link href={`/portfolio?student=${student.id}`} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent">
                  <UserAvatar name={student.name} id={student.id} size="sm" />
                  <span className="text-sm font-medium">{student.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {badgeClasses.length > 0 && achievements.length > 0 && (
        <Panel title="Recognise a student" className="mb-6">
          <AwardBadgeForm
            classes={badgeClasses.map((c) => ({ id: c.id, name: c.name, students: c.members.map((m) => m.user) }))}
            badges={achievements.map((a) => ({ id: a.id, name: a.name, manual: a.rule === null }))}
          />
        </Panel>
      )}
      {students.size > 0 && (
        <Panel title="Students in your classes">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from(students.values()).map((s) => (
              <li key={s.id}>
                <Link href={`/portfolio?student=${s.id}`} className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent">
                  <UserAvatar name={s.name} id={s.id} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{s.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{s.classes.join(", ")}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
