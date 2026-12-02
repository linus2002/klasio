import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { Pill } from "@/components/app/status-badge";
import { formatDateTime } from "@/lib/format";
import { getBuilderData } from "@/features/assessments/queries";
import { loadQuizClasswork } from "@/features/assessments/server";
import { readExtras } from "@/features/assessments/question-types";
import { QuizBuilder } from "@/features/assessments/components/quiz-builder";
import { Accommodations, QuizSettingsForm } from "@/features/assessments/components/quiz-settings";
import { BuilderTabs } from "@/features/assessments/components/builder-tabs";
import { QuizNav } from "@/features/assessments/components/quiz-nav";
import { PublishQuizButton } from "@/features/assessments/components/publish-button";

export const metadata: Metadata = { title: "Edit quiz" };

export default async function EditQuizPage({ params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const { classroomId, classworkId } = await params;
  const viewer = await requireInstitutionViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const base = `/classes/${classroomId}/quiz/${classworkId}`;
  if (!access.can.teach) redirect(access.can.grade ? `${base}/results` : base);
  const loaded = await loadQuizClasswork(classroomId, classworkId);
  if (!loaded) notFound();
  const { classwork, quiz } = loaded;
  const data = await getBuilderData(viewer, quiz, classroomId);
  const extras = readExtras(quiz.integrity);
  const statusLabel = classwork.status === "PUBLISHED" ? "Published" : classwork.status === "SCHEDULED" ? `Scheduled for ${formatDateTime(classwork.publishAt)}` : "Draft";

  return (
    <>
      <PageHeader
        title={classwork.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone={classwork.status === "PUBLISHED" ? "success" : "muted"}>{statusLabel}</Pill>
            <span>{quiz.isExam ? "Examination" : "Quiz"}</span>
            {classwork.maxPoints !== null && <span>· {classwork.maxPoints} points</span>}
          </span>
        }
        back={{ href: `/classes/${classroomId}/classwork`, label: "Classwork" }}
        actions={classwork.status !== "PUBLISHED" ? <PublishQuizButton classworkId={classworkId} disabled={data.questions.length === 0} /> : undefined}
      />
      <QuizNav base={base} canEdit />
      <BuilderTabs
        accommodationCount={data.accommodations.length}
        questions={<QuizBuilder quizId={quiz.id} classworkId={classworkId} classroomId={classroomId} data={data} />}
        settings={
          <QuizSettingsForm
            classworkId={classworkId}
            value={{
              isExam: quiz.isExam,
              durationMinutes: quiz.durationMinutes,
              startsAt: quiz.startsAt?.toISOString() ?? null,
              endsAt: quiz.endsAt?.toISOString() ?? null,
              attemptsAllowed: quiz.attemptsAllowed,
              shuffleQuestions: quiz.shuffleQuestions,
              shuffleChoices: quiz.shuffleChoices,
              passingScore: quiz.passingScore,
              negativeMarking: quiz.negativeMarking,
              autoSubmit: quiz.autoSubmit,
              releaseResults: quiz.releaseResults,
              showExplanations: quiz.showExplanations,
              extras,
            }}
          />
        }
        accommodations={<Accommodations quizId={quiz.id} students={data.students} accommodations={data.accommodations} />}
      />
    </>
  );
}
