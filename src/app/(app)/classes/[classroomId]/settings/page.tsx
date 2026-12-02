import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { env } from "@/server/env";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { readPolicy } from "@/config/policies";
import { db } from "@/server/db";
import { academicOptions } from "@/features/classrooms/queries";
import { SettingsForm, JoinCodePanel, LifecyclePanel } from "@/features/classrooms/components/settings-panels";

export const metadata: Metadata = { title: "Class settings" };

export default async function ClassSettingsPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.manage) notFound();
  const c = access.classroom;
  const [options, institution] = await Promise.all([
    academicOptions(c.institutionId),
    db.institution.findUniqueOrThrow({ where: { id: c.institutionId }, select: { settings: true } }),
  ]);
  const policy = readPolicy(institution.settings);
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <SettingsForm
        classroom={{
          id: c.id,
          name: c.name,
          section: c.section,
          description: c.description,
          room: c.room,
          subjectId: c.subjectId,
          termId: c.termId,
          coverColor: c.coverColor,
          joinCodeEnabled: c.joinCodeEnabled,
        }}
        settings={access.settings}
        options={options}
        policy={{ gamification: policy.gamification, leaderboards: policy.leaderboards, ai: policy.aiStudentAssistant }}
        disabled={access.archived}
      />
      <JoinCodePanel classroomId={c.id} code={c.joinCode} enabled={c.joinCodeEnabled} inviteLink={`${env.APP_URL}/join/${c.inviteToken}`} />
      <LifecyclePanel classroomId={c.id} archived={access.archived} canDelete={access.isOwner || access.isOverseer} name={c.name} />
    </div>
  );
}
