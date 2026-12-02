import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { effectiveStatus, TURNED_IN } from "@/server/work-status";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { StackedBar } from "@/components/app/charts";
import { StatusBadge } from "@/components/app/status-badge";
import { UserAvatar } from "@/components/app/user-avatar";
import { buttonVariants } from "@/components/ui/button";
import { dueLabel, formatDate, formatScore, percent } from "@/lib/format";

export const metadata: Metadata = { title: "Student work" };

export default async function StudentInClassPage({ params }: { params: Promise<{ classroomId: string; userId: string }> }) {
  const { classroomId, userId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const allowed = access.can.staff || userId === viewer.user.id || access.guardianOf.includes(userId);
  if (!allowed) notFound();
  const member = await db.classroomMember.findUnique({
    where: { classroomId_userId: { classroomId, userId } },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!member || member.role !== "STUDENT") notFound();

  const [work, records] = await Promise.all([
    db.classwork.findMany({
      where: {
        classroomId,
        deletedAt: null,
        status: "PUBLISHED",
        type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION", "OFFLINE"] },
        OR: [{ assignToAll: true }, { assignees: { some: { userId } } }],
      },
      include: { submissions: { where: { studentId: userId } }, topic: { select: { name: true } } },
      orderBy: [{ dueAt: "desc" }, { createdAt: "desc" }],
    }),
    db.attendanceRecord.findMany({ where: { studentId: userId, session: { classroomId } }, select: { status: true } }),
  ]);

  const rows = work.map((w) => {
    const sub = w.submissions[0] ?? null;
    const status = effectiveStatus(sub, w);
    // Students and guardians only see grades that have been returned.
    const visibleGrade = access.can.staff ? (sub?.grade ?? sub?.draftGrade ?? null) : sub?.returnedAt ? sub.grade : null;
    return { w, sub, status, grade: visibleGrade };
  });
  const gradeable = rows.filter((r) => r.w.type !== "OFFLINE");
  const turnedIn = gradeable.filter((r) => TURNED_IN.includes(r.status)).length;
  const missing = rows.filter((r) => r.status === "MISSING").length;
  const graded = rows.filter((r) => r.grade !== null && r.w.maxPoints);
  const avg = graded.length ? (graded.reduce((s, r) => s + r.grade! / r.w.maxPoints!, 0) / graded.length) * 100 : null;
  const att = { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 };
  for (const r of records) att[r.status]++;
  const attRate = records.length ? ((att.PRESENT + att.LATE) / records.length) * 100 : null;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={{ href: access.can.seeRoster ? `/classes/${classroomId}/people` : `/classes/${classroomId}`, label: "People" }}
        title={
          <span className="flex items-center gap-3">
            <UserAvatar name={member.user.name} id={member.user.id} size="lg" />
            {member.user.name}
          </span>
        }
        description={access.can.staff ? member.user.email : undefined}
        actions={
          access.can.staff && userId !== viewer.user.id ? (
            <Link href={`/messages?to=${userId}`} className={buttonVariants({ variant: "outline" })}>
              Send message
            </Link>
          ) : undefined
        }
      />
      <StatGrid className="mb-6">
        <Stat label="Completion" value={gradeable.length ? percent((turnedIn / gradeable.length) * 100) : "—"} hint={`${turnedIn} of ${gradeable.length} turned in`} />
        <Stat label="Missing" value={missing} tone={missing > 0 ? "danger" : "default"} />
        <Stat label="Average score" value={percent(avg)} hint={`${graded.length} graded items`} />
        <Stat label="Attendance" value={percent(attRate)} hint={`${records.length} sessions`} />
      </StatGrid>
      {records.length > 0 && (
        <Panel title="Attendance" className="mb-6">
          <StackedBar
            label="Attendance breakdown"
            segments={[
              { label: "Present", value: att.PRESENT, className: "bg-success" },
              { label: "Late", value: att.LATE, className: "bg-warning" },
              { label: "Excused", value: att.EXCUSED, className: "bg-info" },
              { label: "Absent", value: att.ABSENT, className: "bg-destructive" },
            ]}
          />
        </Panel>
      )}
      <Panel title="Classwork" bodyClassName="p-0">
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No classwork assigned yet.</p>
        ) : (
          <ul className="divide-y">
            {rows.map(({ w, status, grade, sub }) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/classes/${classroomId}/classwork/${w.id}`} className="block truncate text-sm font-medium hover:underline">
                    {w.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {w.topic?.name ? `${w.topic.name} · ` : ""}
                    {w.dueAt ? dueLabel(w.dueAt) : "No due date"}
                    {sub?.submittedAt ? ` · Turned in ${formatDate(sub.submittedAt)}` : ""}
                  </p>
                </div>
                {w.type !== "OFFLINE" && <StatusBadge status={status} />}
                <span className="w-16 text-right text-sm tabular-nums">{w.maxPoints ? formatScore(grade, w.maxPoints) : "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
