import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { effectiveStatus } from "@/server/work-status";
import { PageHeader } from "@/components/app/page-header";
import { assignedStudentIds } from "@/features/classwork/server";
import { getSubmission } from "@/features/classwork/queries";
import { PrivateComments } from "@/features/classwork/components/comments";
import { GradingView } from "@/features/grading/components/grading-view";

export const metadata: Metadata = { title: "Grade work" };

export default async function GradePage({ params }: { params: Promise<{ classroomId: string; classworkId: string; studentId: string }> }) {
  const { classroomId, classworkId, studentId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.grade) redirect(`/classes/${classroomId}/classwork/${classworkId}`);
  const cw = await db.classwork.findFirst({
    where: { id: classworkId, classroomId, deletedAt: null },
    include: {
      assignees: { select: { userId: true } },
      rubric: { include: { criteria: { orderBy: { position: "asc" }, include: { levels: { orderBy: { position: "asc" } } } } } },
    },
  });
  if (!cw || cw.type === "MATERIAL") notFound();
  if (cw.type === "QUIZ") redirect(`/classes/${classroomId}/quiz/${cw.id}/results`);
  const ids = await assignedStudentIds(cw);
  const students = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const idx = students.findIndex((s) => s.id === studentId);
  if (idx < 0) notFound();
  const student = students[idx]!;
  const submission = await getSubmission(cw.id, student.id);
  const status = effectiveStatus(submission, cw);
  return (
    <>
      <PageHeader title={cw.title} description={cw.maxPoints !== null ? `${cw.maxPoints} points` : "Ungraded"} back={{ href: `/classes/${classroomId}/classwork/${cw.id}`, label: "All students" }} />
      <GradingView
        classroom={{ id: classroomId }}
        classwork={{ id: cw.id, title: cw.title, maxPoints: cw.maxPoints, type: cw.type }}
        student={student}
        status={status}
        submission={submission}
        rubric={cw.rubric ? { id: cw.rubric.id, title: cw.rubric.title, criteria: cw.rubric.criteria.map((c) => ({ id: c.id, title: c.title, description: c.description, levels: c.levels })) } : null}
        prevId={students[idx - 1]?.id ?? null}
        nextId={students[idx + 1]?.id ?? null}
        canReturn={access.isTeacher || access.isOverseer}
      />
      {cw.type !== "OFFLINE" && (
        <div className="mt-6 max-w-3xl">
          <PrivateComments submissionId={submission?.id} classworkId={cw.id} comments={submission?.comments ?? []} canComment={Boolean(submission)} />
        </div>
      )}
    </>
  );
}
