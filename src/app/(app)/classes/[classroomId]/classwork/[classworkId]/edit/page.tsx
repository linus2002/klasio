import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { getClassworkForEdit, getFormOptions } from "@/features/classwork/queries";
import { readPeerConfig, readQuestionConfig } from "@/features/classwork/server";
import { ClassworkForm } from "@/features/classwork/components/classwork-form";

export const metadata: Metadata = { title: "Edit classwork" };

export default async function EditClassworkPage({ params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const { classroomId, classworkId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.teach) redirect(`/classes/${classroomId}/classwork/${classworkId}`);
  const [cw, options] = await Promise.all([getClassworkForEdit(classworkId), getFormOptions(access, viewer.user.id)]);
  if (!cw || cw.deletedAt || cw.classroomId !== classroomId) notFound();
  return (
    <>
      <PageHeader title={`Edit: ${cw.title}`} back={{ href: `/classes/${classroomId}/classwork/${cw.id}`, label: "Back" }} />
      <ClassworkForm
        classroomId={classroomId}
        type={cw.type}
        options={options}
        initial={{
          id: cw.id,
          type: cw.type,
          title: cw.title,
          instructions: cw.instructions,
          topicId: cw.topicId,
          maxPoints: cw.maxPoints,
          gradeCategoryId: cw.gradeCategoryId,
          rubricId: cw.rubricId,
          dueAt: cw.dueAt,
          allowLate: cw.allowLate,
          allowResubmission: cw.allowResubmission,
          assignToAll: cw.assignToAll,
          assigneeIds: cw.assignees.map((a) => a.userId),
          status: cw.status,
          publishAt: cw.publishAt,
          attachments: cw.attachments,
          question: readQuestionConfig(cw.questionConfig),
          peer: readPeerConfig(cw.peerReview),
        }}
      />
    </>
  );
}
