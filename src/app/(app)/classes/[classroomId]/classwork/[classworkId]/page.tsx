import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { effectiveStatus } from "@/server/work-status";
import { buttonVariants } from "@/components/ui/button";
import { AttachmentList } from "@/components/app/attachments";
import { LiveRefresh } from "@/components/app/live-refresh";
import { RichText } from "@/components/app/rich-text";
import { Pill, StatusBadge } from "@/components/app/status-badge";
import { dueLabel, formatDate, formatDateTime, formatScore } from "@/lib/format";
import { getClassworkDetail, getPeerReviews, getStudentWorkList, getSubmission, studentView } from "@/features/classwork/queries";
import { isAssigned, recordView } from "@/features/classwork/server";
import { TypeIcon, TYPE_LABELS } from "@/features/classwork/components/type-icon";
import { ClassComments, PrivateComments } from "@/features/classwork/components/comments";
import { StaffActions } from "@/features/classwork/components/staff-actions";
import { StudentWorkPanel } from "@/features/classwork/components/student-work-panel";
import { StudentWorkList } from "@/features/grading/components/student-work-list";
import { PeerReviewsReceived, PeerReviewsToDo, PeerTracking } from "@/features/grading/components/peer-review";

export const metadata: Metadata = { title: "Classwork" };

export default async function ClassworkDetailPage({ params }: { params: Promise<{ classroomId: string; classworkId: string }> }) {
  const { classroomId, classworkId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  const exists = await db.classwork.findFirst({ where: { id: classworkId, classroomId, deletedAt: null }, select: { id: true, status: true, assignToAll: true, assignees: { select: { userId: true } } } });
  if (!exists) notFound();
  if (!access.can.staff) {
    if (exists.status !== "PUBLISHED") notFound();
    if (access.isStudent && !isAssigned(exists, viewer.user.id)) notFound();
    if (access.isGuardian && !access.guardianOf.some((g) => isAssigned(exists, g))) notFound();
  }
  const cw = await getClassworkDetail(classworkId);
  if (access.isStudent) void recordView(viewer.user.id, access.classroom.institutionId, classroomId, cw.id).catch(() => {});

  const gradeable = cw.type !== "MATERIAL";
  const submittable = cw.type === "ASSIGNMENT" || cw.type === "QUESTION";
  const [mySubmission, workList, peers] = await Promise.all([
    access.isStudent && cw.type !== "MATERIAL" ? getSubmission(cw.id, viewer.user.id) : null,
    access.can.staff && gradeable && cw.type !== "QUIZ" ? getStudentWorkList(cw) : null,
    cw.type === "ASSIGNMENT" && cw.peerCfg.enabled ? getPeerReviews(cw.id, viewer.user.id, access.can.staff) : null,
  ]);
  const guardianRows =
    access.isGuardian && gradeable
      ? await db.submission.findMany({
          where: { classworkId: cw.id, studentId: { in: access.guardianOf } },
          include: { student: { select: { id: true, name: true } } },
        })
      : [];
  const guardianChildren = access.isGuardian ? await db.user.findMany({ where: { id: { in: access.guardianOf } }, select: { id: true, name: true } }) : [];

  // QUESTION: classmates' answers, shown after the student answers (or always to staff).
  const mine = studentView(mySubmission);
  const myStatus = mine ? effectiveStatus(mine, cw) : null;
  const answered = myStatus && ["SUBMITTED", "LATE", "GRADED", "RETURNED"].includes(myStatus);
  const classAnswers =
    cw.type === "QUESTION" && cw.questionCfg.studentsCanReply && (access.can.staff || answered)
      ? await db.submission.findMany({
          where: { classworkId: cw.id, answer: { not: null }, status: { in: ["SUBMITTED", "LATE", "GRADED", "RETURNED"] } },
          select: { id: true, answer: true, student: { select: { id: true, name: true } } },
          orderBy: { submittedAt: "asc" },
        })
      : [];

  const rubric = cw.rubric
    ? { id: cw.rubric.id, title: cw.rubric.title, criteria: cw.rubric.criteria.map((c) => ({ id: c.id, title: c.title, levels: c.levels.map((l) => ({ id: l.id, label: l.label, points: l.points })) })) }
    : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <LiveRefresh types={["submission"]} classroomId={classroomId} />
      <div className="grid min-w-0 content-start gap-5">
        <header className="flex gap-4">
          <TypeIcon type={cw.type} className="size-11" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold text-balance">{cw.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {cw.author.name} · {cw.publishedAt ? formatDate(cw.publishedAt) : cw.status === "SCHEDULED" ? `Scheduled for ${formatDateTime(cw.publishAt)}` : "Draft"}
              {cw.topic ? ` · ${cw.topic.name}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              {cw.maxPoints !== null && <span className="font-medium">{cw.maxPoints} points</span>}
              {cw.dueAt && <span className="text-muted-foreground">{dueLabel(cw.dueAt)}</span>}
              {cw.gradeCategory && <Pill>{cw.gradeCategory.name}</Pill>}
              {cw.status !== "PUBLISHED" && <Pill tone="warning">{cw.status === "DRAFT" ? "Draft" : "Scheduled"}</Pill>}
              {!cw.assignToAll && access.can.staff && <Pill>{cw.assignees.length} selected students</Pill>}
              <Pill tone="info">{TYPE_LABELS[cw.type]}</Pill>
            </div>
          </div>
        </header>

        {access.can.staff && (
          <StaffActions
            classworkId={cw.id}
            classroomId={classroomId}
            published={cw.status === "PUBLISHED"}
            canTeach={access.can.teach}
            canGrade={access.can.grade}
            isAssignment={cw.type === "ASSIGNMENT"}
            peerEnabled={cw.peerCfg.enabled}
          />
        )}

        {(cw.instructions || cw.attachments.length > 0) && (
          <section className="grid gap-3 border-b pb-5">
            {cw.instructions && <RichText text={cw.instructions} />}
            <AttachmentList items={cw.attachments} />
          </section>
        )}

        {cw.type === "QUIZ" && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-semibold">Quiz</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {cw.quiz ? `${cw.quiz._count.questions} questions` : "No questions yet"}
              {cw.quiz?.durationMinutes ? ` · ${cw.quiz.durationMinutes} minutes` : " · untimed"}
              {cw.quiz ? ` · ${cw.quiz.attemptsAllowed} attempt${cw.quiz.attemptsAllowed === 1 ? "" : "s"}` : ""}
              {cw.quiz?.startsAt ? ` · opens ${formatDateTime(cw.quiz.startsAt)}` : ""}
              {cw.quiz?.endsAt ? ` · closes ${formatDateTime(cw.quiz.endsAt)}` : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {access.isStudent && (
                <Link href={`/classes/${classroomId}/quiz/${cw.id}`} className={buttonVariants()}>
                  Open quiz
                </Link>
              )}
              {access.can.teach && (
                <Link href={`/classes/${classroomId}/quiz/${cw.id}/edit`} className={buttonVariants({ variant: "outline" })}>
                  Edit questions
                </Link>
              )}
              {access.can.staff && (
                <Link href={`/classes/${classroomId}/quiz/${cw.id}/results`} className={buttonVariants({ variant: "outline" })}>
                  Results
                </Link>
              )}
            </div>
          </section>
        )}

        {workList && (
          <StudentWorkList classworkId={cw.id} classroomId={classroomId} rows={workList.rows} counts={workList.counts} maxPoints={cw.maxPoints} offline={cw.type === "OFFLINE"} canReturn={access.isTeacher || access.isOverseer} />
        )}
        {access.can.staff && peers && <PeerTracking reviews={peers.all} />}

        {classAnswers.length > 0 && (
          <section className="rounded-xl border bg-card p-4" aria-label="Class answers">
            <h2 className="mb-3 text-sm font-semibold">Class answers</h2>
            <ul className="grid gap-2">
              {classAnswers.map((a) => (
                <li key={a.id} className="rounded-lg border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">{a.student.name}</p>
                  <RichText text={a.answer ?? ""} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {!access.isGuardian && <ClassComments classworkId={cw.id} comments={cw.comments} canComment={access.can.comment && cw.status === "PUBLISHED"} />}
      </div>

      <aside className="grid content-start gap-4">
        {access.isStudent && submittable && (
          <StudentWorkPanel
            classworkId={cw.id}
            userId={viewer.user.id}
            type={cw.type as "ASSIGNMENT" | "QUESTION"}
            dueAt={cw.dueAt}
            allowLate={cw.allowLate}
            allowResubmission={cw.allowResubmission}
            maxPoints={cw.maxPoints}
            question={cw.questionCfg}
            rubric={rubric}
            submission={mine}
          />
        )}
        {access.isStudent && cw.type === "OFFLINE" && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-semibold">Your grade</h2>
            <p className="mt-1 text-sm text-muted-foreground">This activity is completed in class — nothing to turn in online.</p>
            {mine?.returnedAt && cw.maxPoints !== null && <p className="mt-3 text-2xl font-semibold tabular-nums">{formatScore(mine.grade, cw.maxPoints)}</p>}
            {mine?.feedback && <RichText text={mine.feedback} className="mt-2" />}
          </section>
        )}
        {access.isStudent && cw.type !== "MATERIAL" && cw.type !== "QUIZ" && <PrivateComments submissionId={mine?.id} classworkId={cw.id} comments={mine?.comments ?? []} />}
        {access.isStudent && peers && <PeerReviewsToDo reviews={peers.toDo} maxPoints={cw.maxPoints} criteria={rubric?.criteria ?? []} dueAt={cw.peerCfg.dueAt} />}
        {access.isStudent && peers && <PeerReviewsReceived reviews={peers.received} anonymous={cw.peerCfg.anonymous} />}

        {access.isGuardian && gradeable && (
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 text-base font-semibold">Your child&apos;s work</h2>
            <ul className="grid gap-2">
              {guardianChildren.map((child) => {
                const s = guardianRows.find((r) => r.studentId === child.id) ?? null;
                return (
                  <li key={child.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{child.name}</span>
                    <span className="flex items-center gap-2">
                      {s?.returnedAt && cw.maxPoints !== null && <span className="tabular-nums">{formatScore(s.grade, cw.maxPoints)}</span>}
                      <StatusBadge status={effectiveStatus(s, cw)} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
