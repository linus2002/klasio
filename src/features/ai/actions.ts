"use server";

import { db } from "@/server/db";
import { defineAction, ok } from "@/server/action";
import { AppError, forbidden, notFound } from "@/server/errors";
import { actionInstitutionViewer } from "@/server/authz/viewer";
import { requireClassroomAbility } from "@/server/authz/classroom";
import { audit } from "@/server/audit";
import { effectiveStatus } from "@/server/work-status";
import {
  assertAiAllowed,
  classroomContext,
  generateStructured,
  logInteraction,
  teacherSystemPrompt,
  tutorSystemPrompt,
} from "./server";
import {
  assignmentOut,
  classSummaryOut,
  classSummarySchema,
  feedbackOut,
  feedbackSchema,
  flashcardsOut,
  lessonOut,
  mistakesOut,
  practiceOut,
  quizOut,
  rubricOut,
  saveDraftSchema,
  studentToolSchema,
  studyGuideOut,
  summarizeResourceSchema,
  summaryOut,
  teacherToolSchema,
} from "./schemas";

export const studentToolAction = defineAction(studentToolSchema, async ({ task, topic, classroomId, count }) => {
  const viewer = await actionInstitutionViewer();
  await assertAiAllowed(viewer, "student_tutor", classroomId);
  const context = classroomId ? await classroomContext(classroomId) : undefined;
  const system = tutorSystemPrompt({ mode: viewer.policy.aiStudentMode, studentName: viewer.user.name, context });
  const prompts = {
    flashcards: [`Create ${count} flashcards to help me study this topic. Keep each side short.\n\nTopic or notes:\n${topic}`, flashcardsOut],
    practice: [`Create ${count} practice questions (mix of multiple choice and short open questions) with answers and explanations so I can check myself. Make them new questions, not copies of anything I might be graded on.\n\nTopic:\n${topic}`, practiceOut],
    study_guide: [`Make a concise study guide for this topic with sections, key terms and self-check questions.\n\nTopic or notes:\n${topic}`, studyGuideOut],
    summarize: [`Summarise this material for a student in plain language and list the key points.\n\nMaterial:\n${topic}`, summaryOut],
    mistakes: [`Help me understand my mistakes. Below is my work and/or my teacher's feedback. Explain the misconceptions kindly and how to improve. Do not rewrite the work for me.\n\n${topic}`, mistakesOut],
  } as const;
  const [prompt, schema] = prompts[task];
  const result = await generateStructured(system, prompt, schema, "medium");
  await logInteraction({ viewer, mode: "student_tutor", task, classroomId, prompt: topic, response: JSON.stringify(result.data), inputTokens: result.usage.input, outputTokens: result.usage.output, model: result.model });
  return ok({ task, data: result.data });
});

export const teacherToolAction = defineAction(teacherToolSchema, async ({ task, topic, gradeLevel, classroomId, count }) => {
  const viewer = await actionInstitutionViewer();
  await assertAiAllowed(viewer, "teacher_assistant", classroomId);
  const context = [classroomId ? await classroomContext(classroomId) : "", gradeLevel ? `Learners: ${gradeLevel}` : ""].filter(Boolean).join("\n");
  const system = teacherSystemPrompt({ teacherName: viewer.user.name, context });
  const prompts = {
    assignment: [`Draft an assignment on the following. Include clear student-facing instructions, success criteria and a suggested point value.\n\n${topic}`, assignmentOut],
    quiz: [`Write ${count} quiz questions on the following. Mix multiple choice, true/false and short answer. Every question must have exactly one defensible correct answer and an explanation.\n\n${topic}`, quizOut],
    rubric: [`Create an analytic rubric (3-5 criteria, 4 performance levels each, points descending from the highest level) for:\n\n${topic}`, rubricOut],
    lesson: [`Create a lesson outline for:\n\n${topic}`, lessonOut],
  } as const;
  const [prompt, schema] = prompts[task];
  const result = await generateStructured(system, prompt, schema, "high");
  await logInteraction({ viewer, mode: "teacher_assistant", task, classroomId, prompt: topic, response: JSON.stringify(result.data), inputTokens: result.usage.input, outputTokens: result.usage.output, model: result.model });
  return ok({ task, data: result.data });
});

/** Draft personalised feedback on a turned-in submission. The teacher edits and sends it themselves. */
export const draftFeedbackAction = defineAction(feedbackSchema, async ({ submissionId }) => {
  const viewer = await actionInstitutionViewer();
  const sub = await db.submission.findUnique({
    where: { id: submissionId },
    include: {
      classwork: { select: { classroomId: true, title: true, instructions: true, maxPoints: true } },
      versions: { orderBy: { version: "desc" }, take: 1, select: { textResponse: true } },
    },
  });
  if (!sub) throw notFound();
  await requireClassroomAbility(viewer, sub.classwork.classroomId, "grade");
  await assertAiAllowed(viewer, "teacher_assistant", sub.classwork.classroomId);
  const work = sub.versions[0]?.textResponse?.trim();
  if (!work) throw new AppError("This submission has no written response to read. Feedback drafts work on text responses.");
  // Only the work itself is sent — not the student's name or other records.
  const prompt = `Assignment: ${sub.classwork.title}\nInstructions: ${sub.classwork.instructions || "(none)"}\n${sub.classwork.maxPoints ? `Points: ${sub.classwork.maxPoints}\n` : ""}\nStudent's response:\n"""\n${work.slice(0, 20000)}\n"""\n\nDraft feedback for this student.`;
  const result = await generateStructured(teacherSystemPrompt({ teacherName: viewer.user.name }), prompt, feedbackOut, "medium");
  await logInteraction({ viewer, mode: "teacher_assistant", task: "feedback", classroomId: sub.classwork.classroomId, prompt: `feedback:${submissionId}`, response: JSON.stringify(result.data), inputTokens: result.usage.input, outputTokens: result.usage.output, model: result.model });
  return ok(result.data);
});

/**
 * Summarise class performance and suggest who to check in with. Student names
 * are replaced with pseudonyms before anything is sent to the AI provider and
 * mapped back here.
 */
export const classSummaryAction = defineAction(classSummarySchema, async ({ classroomId }) => {
  const viewer = await actionInstitutionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "staff");
  await assertAiAllowed(viewer, "teacher_assistant", classroomId);
  const now = new Date();
  const [students, work, attendance] = await Promise.all([
    db.classroomMember.findMany({ where: { classroomId, status: "ACTIVE", role: "STUDENT" }, select: { user: { select: { id: true, name: true } } }, orderBy: { joinedAt: "asc" } }),
    db.classwork.findMany({
      where: { classroomId, deletedAt: null, status: "PUBLISHED", type: { in: ["ASSIGNMENT", "QUIZ", "QUESTION", "OFFLINE"] } },
      select: { id: true, title: true, type: true, dueAt: true, maxPoints: true, assignToAll: true, assignees: { select: { userId: true } }, submissions: { select: { studentId: true, status: true, grade: true, returnedAt: true } } },
      orderBy: { dueAt: "asc" },
    }),
    db.attendanceRecord.findMany({ where: { session: { classroomId, date: { gte: new Date(now.getTime() - 30 * 86400_000) } } }, select: { studentId: true, status: true } }),
  ]);
  if (students.length === 0) throw new AppError("This class has no students yet.");
  const lines: string[] = [];
  const refMap = new Map<string, { id: string; name: string }>();
  students.forEach(({ user }, i) => {
    const ref = `Student ${i + 1}`;
    refMap.set(ref, user);
    let earned = 0;
    let possible = 0;
    let missing = 0;
    const recent: string[] = [];
    for (const w of work) {
      if (!w.assignToAll && !w.assignees.some((a) => a.userId === user.id)) continue;
      const s = w.submissions.find((x) => x.studentId === user.id);
      if (effectiveStatus(s, w, now) === "MISSING") missing++;
      if (s?.returnedAt && s.grade !== null && w.maxPoints) {
        earned += s.grade;
        possible += w.maxPoints;
        recent.push(`${Math.round((s.grade / w.maxPoints) * 100)}%`);
      }
    }
    const att = attendance.filter((a) => a.studentId === user.id);
    const absent = att.filter((a) => a.status === "ABSENT").length;
    const late = att.filter((a) => a.status === "LATE").length;
    lines.push(
      `${ref}: average ${possible ? Math.round((earned / possible) * 100) + "%" : "n/a"}; recent scores ${recent.slice(-4).join(", ") || "n/a"}; missing ${missing}; absences last 30 days ${absent}; lates ${late}`,
    );
  });
  const workLines = work
    .filter((w) => w.maxPoints)
    .map((w) => {
      const graded = w.submissions.filter((s) => s.returnedAt && s.grade !== null);
      const avg = graded.length ? Math.round((graded.reduce((a, s) => a + s.grade!, 0) / graded.length / w.maxPoints!) * 100) : null;
      return `${w.title}: class average ${avg === null ? "n/a" : avg + "%"} (${graded.length} graded)`;
    });
  const prompt = `Class performance data (students are pseudonymised):\n${lines.join("\n")}\n\nWork:\n${workLines.join("\n")}\n\nSummarise how the class is doing, note patterns, list students a teacher may want to check in with (with supportive actions, not labels), and suggest remediation activities for weak areas.`;
  const result = await generateStructured(teacherSystemPrompt({ teacherName: viewer.user.name, context: await classroomContext(classroomId) }), prompt, classSummaryOut, "high");
  await logInteraction({ viewer, mode: "teacher_assistant", task: "class_summary", classroomId, prompt: `class_summary:${access.classroom.name}`, response: JSON.stringify(result.data), inputTokens: result.usage.input, outputTokens: result.usage.output, model: result.model });
  return ok({
    ...result.data,
    studentsToCheckIn: result.data.studentsToCheckIn.map((s) => ({ ...s, student: refMap.get(s.ref.trim()) ?? null })),
  });
});

/** Save a reviewed AI draft into a class as an unpublished draft (assignment, quiz) or as a rubric. */
export const saveAiDraftAction = defineAction(saveDraftSchema, async ({ classroomId, kind, payload }) => {
  const viewer = await actionInstitutionViewer();
  const access = await requireClassroomAbility(viewer, classroomId, "teach");
  let json: unknown;
  try {
    json = JSON.parse(payload);
  } catch {
    throw new AppError("The draft could not be read.");
  }
  if (kind === "assignment") {
    const a = assignmentOut.parse(json);
    const cw = await db.classwork.create({
      data: {
        classroomId,
        authorId: viewer.user.id,
        type: "ASSIGNMENT",
        title: a.title.slice(0, 200),
        instructions: `${a.instructions}\n\nSuccess criteria:\n${a.successCriteria.map((c) => `- ${c}`).join("\n")}`,
        maxPoints: Math.max(0, Math.round(a.suggestedPoints)),
        status: "DRAFT",
      },
    });
    await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "ai.draft_saved", entityType: "Classwork", entityId: cw.id });
    return ok({ href: `/classes/${classroomId}/classwork/${cw.id}` }, "Saved as a draft assignment. Review it before publishing.");
  }
  if (kind === "quiz") {
    const q = quizOut.parse(json);
    if (q.questions.length === 0) throw new AppError("The quiz has no questions.");
    const cw = await db.$transaction(async (tx) => {
      const cw = await tx.classwork.create({
        data: { classroomId, authorId: viewer.user.id, type: "QUIZ", title: q.title.slice(0, 200), status: "DRAFT", maxPoints: q.questions.length },
      });
      const quiz = await tx.quiz.create({ data: { classworkId: cw.id } });
      for (let i = 0; i < q.questions.length; i++) {
        const item = q.questions[i]!;
        const choices = item.choices.map((text, idx) => ({ id: String.fromCharCode(97 + idx), text }));
        const base = { quizId: quiz.id, createdById: viewer.user.id, prompt: item.prompt, points: 1, position: i, explanation: item.explanation, difficulty: item.difficulty };
        if (item.type === "MULTIPLE_CHOICE" && choices[item.correctChoiceIndex]) {
          await tx.question.create({ data: { ...base, type: "MULTIPLE_CHOICE", options: { choices }, answer: { correct: choices[item.correctChoiceIndex]!.id } } });
        } else if (item.type === "TRUE_FALSE") {
          await tx.question.create({ data: { ...base, type: "TRUE_FALSE", options: {}, answer: { correct: item.trueFalseAnswer } } });
        } else {
          await tx.question.create({ data: { ...base, type: "SHORT_ANSWER", options: {}, answer: { accepted: item.acceptedAnswers } } });
        }
      }
      return cw;
    });
    await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "ai.draft_saved", entityType: "Classwork", entityId: cw.id });
    return ok({ href: `/classes/${classroomId}/quiz/${cw.id}/edit` }, "Saved as a draft quiz. Review every question before publishing.");
  }
  const r = rubricOut.parse(json);
  const rubric = await db.rubric.create({
    data: {
      institutionId: access.classroom.institutionId,
      ownerId: viewer.user.id,
      title: r.title.slice(0, 200),
      criteria: {
        create: r.criteria.map((c, i) => ({
          title: c.title,
          description: c.description,
          position: i,
          levels: { create: c.levels.map((l, j) => ({ label: l.label, description: l.description, points: l.points, position: j })) },
        })),
      },
    },
  });
  await audit({ actorId: viewer.user.id, institutionId: access.classroom.institutionId, action: "ai.draft_saved", entityType: "Rubric", entityId: rubric.id });
  return ok({ href: `/rubrics` }, "Rubric saved. You can attach it to an assignment.");
});

/** Generate a summary for a library resource from its extracted text (owner or approver only). */
export const summarizeResourceAction = defineAction(summarizeResourceSchema, async ({ resourceId }) => {
  const viewer = await actionInstitutionViewer();
  const resource = await db.resource.findFirst({
    where: { id: resourceId, institutionId: viewer.institution.id, deletedAt: null },
    include: { versions: { orderBy: { version: "desc" }, take: 1, include: { file: { select: { extractedText: true } } } } },
  });
  if (!resource) throw notFound();
  if (resource.ownerId !== viewer.user.id && !viewer.can("resources.approve")) throw forbidden();
  await assertAiAllowed(viewer, "teacher_assistant");
  const text = [resource.title, resource.description, resource.versions[0]?.file?.extractedText].filter(Boolean).join("\n\n");
  if (text.length < 200) throw new AppError("There isn't enough readable text in this resource to summarise. Summaries work on text documents and descriptions (scanned files and PDFs are not text-extracted yet).");
  const result = await generateStructured(teacherSystemPrompt({ teacherName: viewer.user.name }), `Summarise this learning resource for students:\n\n${text.slice(0, 60000)}`, summaryOut, "medium");
  const summary = `${result.data.summary}\n\nKey points:\n${result.data.keyPoints.map((p) => `- ${p}`).join("\n")}`;
  await db.resource.update({ where: { id: resourceId }, data: { summary } });
  await logInteraction({ viewer, mode: "teacher_assistant", task: "resource_summary", prompt: `resource:${resourceId}`, response: summary, inputTokens: result.usage.input, outputTokens: result.usage.output, model: result.model });
  return ok(summary, "Summary generated. Review it — it's shown to students as AI-generated.");
});
