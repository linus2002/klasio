import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { coverClass } from "@/config/cover";
import { JoinByLinkButton } from "@/features/classrooms/components/people-invitation";

export const metadata: Metadata = { title: "Join class" };

export default async function JoinByLinkPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const viewer = await requireViewer();
  const c = await db.classroom.findUnique({
    where: { inviteToken: token },
    select: { id: true, name: true, section: true, coverColor: true, archivedAt: true, deletedAt: true, joinCodeEnabled: true, owner: { select: { name: true } }, institution: { select: { name: true } } },
  });
  const usable = c && !c.deletedAt && !c.archivedAt && c.joinCodeEnabled;
  const member = usable ? await db.classroomMember.findUnique({ where: { classroomId_userId: { classroomId: c.id, userId: viewer.user.id } } }) : null;

  return (
    <div className="mx-auto mt-6 max-w-md rounded-xl border bg-card p-6">
      {!usable ? (
        <>
          <h1 className="text-lg font-semibold">This invite link doesn&apos;t work</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {c?.archivedAt ? "The class has been archived." : "The link was reset or turned off by the teacher. Ask them for a new link or the class code."}
          </p>
        </>
      ) : (
        <>
          <div className={`-mx-6 -mt-6 mb-5 rounded-t-xl px-6 py-5 text-white ${coverClass(c.coverColor)}`}>
            <p className="text-sm text-white/85">{c.institution.name}</p>
            <h1 className="text-xl font-semibold">{c.name}</h1>
            {c.section && <p className="text-sm text-white/85">{c.section}</p>}
          </div>
          <p className="text-sm">
            Taught by {c.owner.name}. You&apos;ll join as a student using <span className="font-medium">{viewer.user.email}</span>.
          </p>
          {member?.status === "ACTIVE" ? (
            <a href={`/classes/${c.id}`} className="mt-5 block text-center text-sm text-primary hover:underline">
              You&apos;re already in this class — open it
            </a>
          ) : (
            <JoinByLinkButton token={token} />
          )}
        </>
      )}
    </div>
  );
}
