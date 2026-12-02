import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { coverClass } from "@/config/cover";
import { InvitationActions, SignOutAndSwitch } from "@/features/classrooms/components/people-invitation";

export const metadata: Metadata = { title: "Class invitation" };

const ROLE_TEXT = { STUDENT: "a student", CO_TEACHER: "a co-teacher", TEACHING_ASSISTANT: "a teaching assistant", TEACHER: "a teacher" } as const;

export default async function InvitationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await requireViewer();
  const inv = await db.classroomInvitation.findUnique({
    where: { id },
    include: { classroom: { select: { id: true, name: true, section: true, coverColor: true, deletedAt: true, archivedAt: true, owner: { select: { name: true } } } }, invitedBy: { select: { name: true } } },
  });

  const wrap = (children: React.ReactNode) => <div className="mx-auto mt-6 max-w-md rounded-xl border bg-card p-6">{children}</div>;

  if (!inv || inv.classroom.deletedAt) {
    return wrap(
      <>
        <h1 className="text-lg font-semibold">Invitation not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">The invitation may have been revoked or the class deleted. Ask your teacher for a new invitation.</p>
      </>,
    );
  }
  const mine = inv.email === viewer.user.email.toLowerCase();
  const expired = inv.expiresAt < new Date();
  const alreadyMember = await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: inv.classroomId, userId: viewer.user.id } } });

  return wrap(
    <>
      <div className={`-mx-6 -mt-6 mb-5 rounded-t-xl px-6 py-5 text-white ${coverClass(inv.classroom.coverColor)}`}>
        <p className="text-sm text-white/85">You&apos;re invited to join</p>
        <h1 className="text-xl font-semibold">{inv.classroom.name}</h1>
        {inv.classroom.section && <p className="text-sm text-white/85">{inv.classroom.section}</p>}
      </div>
      <p className="text-sm">
        {inv.invitedBy.name} invited <span className="font-medium">{inv.email}</span> to join as {ROLE_TEXT[inv.role]}.
      </p>
      {alreadyMember?.status === "ACTIVE" ? (
        <p className="mt-4 text-sm text-muted-foreground">
          You&apos;re already in this class.{" "}
          <a href={`/classes/${inv.classroomId}`} className="text-primary hover:underline">
            Open class
          </a>
        </p>
      ) : inv.status !== "PENDING" ? (
        <p className="mt-4 text-sm text-muted-foreground">This invitation has already been {inv.status === "ACCEPTED" ? "accepted" : "withdrawn"}.</p>
      ) : expired ? (
        <p className="mt-4 text-sm text-muted-foreground">This invitation expired. Ask {inv.invitedBy.name} to send a new one.</p>
      ) : inv.classroom.archivedAt ? (
        <p className="mt-4 text-sm text-muted-foreground">This class has been archived and isn&apos;t accepting new members.</p>
      ) : !mine ? (
        <div className="mt-4 grid gap-3">
          <p className="text-sm text-muted-foreground">
            You&apos;re signed in as <span className="font-medium text-foreground">{viewer.user.email}</span>. Sign in with {inv.email} to accept this invitation.
          </p>
          <SignOutAndSwitch next={`/classes/invitations/${inv.id}`} />
        </div>
      ) : (
        <InvitationActions id={inv.id} />
      )}
    </>,
  );
}
