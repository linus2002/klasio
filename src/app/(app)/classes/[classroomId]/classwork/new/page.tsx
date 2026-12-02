import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ClassworkType } from "@prisma/client";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { getFormOptions } from "@/features/classwork/queries";
import { ClassworkForm } from "@/features/classwork/components/classwork-form";
import { TYPE_LABELS } from "@/features/classwork/components/type-icon";

export const metadata: Metadata = { title: "Create classwork" };
const TYPES: ClassworkType[] = ["ASSIGNMENT", "QUIZ", "QUESTION", "MATERIAL", "OFFLINE"];

export default async function NewClassworkPage({ params, searchParams }: { params: Promise<{ classroomId: string }>; searchParams: Promise<{ type?: string; topic?: string }> }) {
  const { classroomId } = await params;
  const { type: rawType, topic } = await searchParams;
  const type = (rawType ?? "ASSIGNMENT").toUpperCase() as ClassworkType;
  if (!TYPES.includes(type)) notFound();
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.teach) redirect(`/classes/${classroomId}/classwork`);
  const options = await getFormOptions(access, viewer.user.id);
  return (
    <>
      <PageHeader title={`New ${TYPE_LABELS[type].toLowerCase()}`} back={{ href: `/classes/${classroomId}/classwork`, label: "Classwork" }} />
      <ClassworkForm classroomId={classroomId} type={type} options={options} defaultTopicId={options.topics.some((t) => t.id === topic) ? topic : undefined} />
    </>
  );
}
