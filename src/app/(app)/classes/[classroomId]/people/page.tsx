import Link from "next/link";
import type { Metadata } from "next";
import { Users } from "lucide-react";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { EmptyState } from "@/components/app/empty-state";
import { UserAvatar } from "@/components/app/user-avatar";
import { Pill } from "@/components/app/status-badge";
import { pluralize, relativeTime } from "@/lib/format";
import { InviteDialog, InviteLinkButton, MemberMenu, RevokeInvitationButton, MessageStudentsButton } from "@/features/classrooms/components/people-manage";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.seeRoster) {
    return <EmptyState icon={Users} title="The class roster isn't available in guardian view" />;
  }
  const manage = access.can.manage;
  const [members, invitations, otherClasses] = await Promise.all([
    db.classroomMember.findMany({
      where: { classroomId, status: "ACTIVE" },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { user: { name: "asc" } },
    }),
    manage
      ? db.classroomInvitation.findMany({ where: { classroomId, status: "PENDING" }, orderBy: { createdAt: "desc" } })
      : [],
    manage
      ? db.classroom.findMany({
          where: {
            id: { not: classroomId },
            institutionId: access.classroom.institutionId,
            deletedAt: null,
            archivedAt: null,
            ...(access.isOverseer ? {} : { members: { some: { userId: viewer.user.id, status: "ACTIVE", role: { in: ["TEACHER", "CO_TEACHER"] } } } }),
          },
          select: { id: true, name: true, section: true },
          orderBy: { name: "asc" },
        })
      : [],
  ]);
  const ownerId = access.classroom.ownerId;
  const teachers = members.filter((m) => m.role === "TEACHER" || m.role === "CO_TEACHER").sort((a, b) => (a.userId === ownerId ? -1 : b.userId === ownerId ? 1 : 0));
  const tas = members.filter((m) => m.role === "TEACHING_ASSISTANT");
  const students = members.filter((m) => m.role === "STUDENT");
  const canOwn = access.isOwner || access.isOverseer;
  const showEmail = access.can.staff;
  const inviteLink = `${env.APP_URL}/join/${access.classroom.inviteToken}`;

  const Row = ({ m, kind }: { m: (typeof members)[number]; kind: "teacher" | "ta" | "student" }) => {
    const profileHref = `/classes/${classroomId}/people/${m.userId}`;
    const canOpenProfile = kind === "student" && (access.can.staff || m.userId === viewer.user.id);
    return (
      <li className="flex items-center gap-3 py-2.5">
        <UserAvatar name={m.user.name} id={m.user.id} />
        <div className="min-w-0 flex-1">
          {canOpenProfile ? (
            <Link href={profileHref} className="block truncate text-sm font-medium hover:underline">
              {m.user.name}
            </Link>
          ) : (
            <p className="truncate text-sm font-medium">{m.user.name}</p>
          )}
          {showEmail && <p className="truncate text-xs text-muted-foreground">{m.user.email}</p>}
        </div>
        {m.userId === ownerId && <Pill tone="info">Owner</Pill>}
        {m.userId === viewer.user.id && <Pill>You</Pill>}
        {manage && m.userId !== viewer.user.id && m.userId !== ownerId && (
          <MemberMenu
            classroomId={classroomId}
            member={{ userId: m.userId, name: m.user.name, role: m.role }}
            canOwn={canOwn}
            otherClasses={otherClasses}
          />
        )}
      </li>
    );
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-8">
      <section aria-labelledby="teachers-h">
        <div className="mb-1 flex items-center justify-between border-b border-primary pb-3">
          <h2 id="teachers-h" className="text-[1.75rem] leading-tight font-normal text-primary">
            Teachers
          </h2>
          {manage && !access.archived && <InviteDialog classroomId={classroomId} defaultRole="CO_TEACHER" label="Invite teachers" />}
        </div>
        <ul className="divide-y">
          {teachers.map((m) => (
            <Row key={m.id} m={m} kind="teacher" />
          ))}
        </ul>
      </section>

      {(tas.length > 0 || manage) && (
        <section aria-labelledby="tas-h">
          <div className="mb-1 flex items-center justify-between border-b border-primary pb-3">
            <h2 id="tas-h" className="text-[1.75rem] leading-tight font-normal text-primary">
              Teaching assistants
            </h2>
            {manage && !access.archived && <InviteDialog classroomId={classroomId} defaultRole="TEACHING_ASSISTANT" label="Invite assistants" />}
          </div>
          {tas.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">No teaching assistants yet.</p>
          ) : (
            <ul className="divide-y">
              {tas.map((m) => (
                <Row key={m.id} m={m} kind="ta" />
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="students-h">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 border-b border-primary pb-3">
          <h2 id="students-h" className="text-[1.75rem] leading-tight font-normal text-primary">
            Students <span className="text-sm font-normal text-muted-foreground">{pluralize(students.length, "student")}</span>
          </h2>
          {manage && (
            <div className="flex flex-wrap gap-2">
              {students.length > 0 && <MessageStudentsButton classroomId={classroomId} />}
              {!access.archived && access.classroom.joinCodeEnabled && <InviteLinkButton link={inviteLink} />}
              {!access.archived && <InviteDialog classroomId={classroomId} defaultRole="STUDENT" label="Invite students" />}
            </div>
          )}
        </div>
        {students.length === 0 ? (
          <EmptyState
            compact
            className="mt-3"
            icon={Users}
            title="No students yet"
            description={manage ? "Invite students by email, or share the class code or invite link." : undefined}
          />
        ) : (
          <ul className="divide-y">
            {students.map((m) => (
              <Row key={m.id} m={m} kind="student" />
            ))}
          </ul>
        )}
      </section>

      {manage && invitations.length > 0 && (
        <section aria-labelledby="invites-h">
          <h2 id="invites-h" className="mb-1 border-b pb-2 text-lg font-semibold">
            Pending invitations
          </h2>
          <ul className="divide-y">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <Pill>{i.role === "STUDENT" ? "Student" : i.role === "CO_TEACHER" ? "Co-teacher" : "Teaching assistant"}</Pill>
                <span className="text-xs text-muted-foreground">{i.expiresAt < new Date() ? "Expired" : `Sent ${relativeTime(i.createdAt)}`}</span>
                <RevokeInvitationButton id={i.id} email={i.email} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
