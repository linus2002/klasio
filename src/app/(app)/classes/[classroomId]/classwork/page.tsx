import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { publishDue } from "@/server/scheduling";
import { EmptyState } from "@/components/app/empty-state";
import { LiveRefresh } from "@/components/app/live-refresh";
import { getClassworkList, getTemplates } from "@/features/classwork/queries";
import { ClassworkBoard } from "@/features/classwork/components/classwork-board";
import { CreateMenu } from "@/features/classwork/components/create-menu";

export const metadata: Metadata = { title: "Classwork" };

export default async function ClassworkPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  await publishDue(classroomId);
  const [{ topics, items }, templates] = await Promise.all([
    getClassworkList(access, viewer.user.id),
    access.can.teach ? getTemplates(access.classroom.institutionId, viewer.user.id) : [],
  ]);
  return (
    <>
      <LiveRefresh types={["stream", "submission"]} classroomId={classroomId} />
      {access.can.teach && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <CreateMenu classroomId={classroomId} templates={templates} viewerId={viewer.user.id} />
        </div>
      )}
      {items.length === 0 && topics.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={access.can.teach ? "Assign work to your class" : "No classwork yet"}
          description={
            access.can.teach
              ? "Create assignments, quizzes, questions and materials, then organise them into topics."
              : "When your teacher posts assignments and materials, they'll appear here."
          }
        />
      ) : (
        <ClassworkBoard classroomId={classroomId} topics={topics} items={items} canEdit={access.can.teach} staff={access.can.staff} />
      )}
    </>
  );
}
