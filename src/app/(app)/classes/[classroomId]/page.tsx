import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { publishDue } from "@/server/scheduling";
import { getStream } from "@/features/stream/queries";
import { Composer } from "@/features/stream/components/composer";
import { PostCard } from "@/features/stream/components/post-card";
import { ScheduledPosts } from "@/features/stream/components/scheduled-posts";
import { ClassCodeCard } from "@/features/classrooms/components/class-code";
import { EmptyState } from "@/components/app/empty-state";
import { LiveRefresh } from "@/components/app/live-refresh";
import { ClassBannerArt } from "@/components/app/class-banner-art";
import { coverClass } from "@/config/cover";
import { dueLabel } from "@/lib/format";

export default async function StreamPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  await publishDue(classroomId);
  const c = access.classroom;
  const [stream, students, upcoming] = await Promise.all([
    getStream(access, viewer.user.id),
    access.can.staff
      ? db.classroomMember.findMany({
          where: { classroomId, status: "ACTIVE", role: "STUDENT" },
          select: { user: { select: { id: true, name: true } } },
          orderBy: { user: { name: "asc" } },
        })
      : [],
    db.classwork.findMany({
      where: {
        classroomId,
        deletedAt: null,
        status: "PUBLISHED",
        dueAt: { gte: new Date() },
        ...(access.isStudent ? { OR: [{ assignToAll: true }, { assignees: { some: { userId: viewer.user.id } } }] } : {}),
      },
      orderBy: { dueAt: "asc" },
      take: 4,
      select: { id: true, title: true, dueAt: true },
    }),
  ]);
  const caps = { moderate: access.can.moderate, comment: access.can.comment, react: access.can.comment };
  const showCode = c.joinCodeEnabled && (access.can.manage || (access.isStudent && access.settings.showClassCode));

  return (
    <div className="grid gap-6">
      <LiveRefresh types={["stream"]} classroomId={classroomId} />
      <header className={`relative flex h-44 items-end overflow-hidden rounded-lg px-6 pb-5 text-white sm:h-60 ${coverClass(c.coverColor)}`}>
        <ClassBannerArt seed={c.id} />
        <div className="relative min-w-0">
          <h1 className="truncate text-3xl font-medium sm:text-4xl">{c.name}</h1>
          <p className="mt-1 truncate text-lg text-white/90">
            {[c.section, c.subject?.name].filter(Boolean).join(" · ") || " "}
          </p>
          {c.room && <p className="text-sm text-white/85">Room {c.room.replace(/^Room\s*/i, "")}</p>}
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-[195px_1fr]">
        <aside className="grid content-start gap-4 sm:grid-cols-2 md:grid-cols-1">
          {showCode && <ClassCodeCard code={c.joinCode} />}
          <section className="rounded-lg border bg-card p-4">
            <h2 className="text-sm font-medium">Upcoming</h2>
            {upcoming.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Woohoo, no work due soon!</p>
            ) : (
              <ul className="mt-2 grid gap-3">
                {upcoming.map((u) => (
                  <li key={u.id}>
                    <p className="text-xs text-muted-foreground">{dueLabel(u.dueAt)}</p>
                    <Link href={`/classes/${classroomId}/classwork/${u.id}`} className="text-sm hover:underline">
                      {u.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link href={`/classes/${classroomId}/classwork`} className="mt-4 block text-right text-sm font-medium text-primary hover:underline">
              View all
            </Link>
          </section>
        </aside>

        <div className="grid min-w-0 content-start gap-4">
          {access.can.post && (
            <Composer
              classroomId={classroomId}
              user={{ id: viewer.user.id, name: viewer.user.name }}
              staff={access.can.staff}
              anonymousAllowed={access.settings.anonymousQuestions}
              students={students.map((s) => s.user)}
            />
          )}
          {stream.scheduled.length > 0 && <ScheduledPosts posts={stream.scheduled} />}
          {stream.posts.length === 0 ? (
            <EmptyState
              icon={MessagesSquare}
              title="This is where you can talk to your class"
              description={access.can.staff ? "Use the stream to share announcements, post assignments and respond to student questions." : "Announcements and class discussions will appear here."}
            />
          ) : (
            stream.posts.map((p) => <PostCard key={p.id} post={p} classroomId={classroomId} caps={caps} />)
          )}
        </div>
      </div>
    </div>
  );
}
