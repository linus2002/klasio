import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { db } from "@/server/db";
import { features } from "@/server/env";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Panel } from "@/components/app/stat";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AssistantChat } from "@/features/ai/components/chat";
import { StudentTools } from "@/features/ai/components/student-tools";
import { ClassSummary, ContentGenerator, FeedbackDrafter } from "@/features/ai/components/teacher-tools";

export const metadata: Metadata = { title: "Assistant" };

export default async function AssistantPage() {
  const viewer = await requireInstitutionViewer();
  const isTeacher = viewer.hasRole("TEACHER", "TEACHING_ASSISTANT") && viewer.policy.aiTeacherAssistant && viewer.can("ai.teacher");
  const isStudent = viewer.hasRole("STUDENT") && viewer.policy.aiStudentAssistant && viewer.can("ai.student");

  if (!isTeacher && !isStudent) {
    return (
      <>
        <PageHeader title="Assistant" />
        <EmptyState icon={Sparkles} title="The assistant isn't available for your account" description="Your institution has turned it off, or your role doesn't include it." />
      </>
    );
  }
  if (!features.ai) {
    return (
      <>
        <PageHeader title="Assistant" />
        <EmptyState
          icon={Sparkles}
          title="The assistant isn't configured yet"
          description="An administrator needs to add an Anthropic API key (ANTHROPIC_API_KEY) to the server environment. Until then, AI features are switched off."
        />
      </>
    );
  }

  const memberships = await db.classroomMember.findMany({
    where: { userId: viewer.user.id, status: "ACTIVE", classroom: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null } },
    select: { role: true, classroom: { select: { id: true, name: true, settings: true } } },
    orderBy: { classroom: { name: "asc" } },
  });
  const teachingClasses = memberships.filter((m) => m.role !== "STUDENT").map((m) => ({ id: m.classroom.id, name: m.classroom.name }));
  const learningClasses = memberships
    .filter((m) => m.role === "STUDENT" && (m.classroom.settings as { aiAssistant?: boolean } | null)?.aiAssistant !== false)
    .map((m) => ({ id: m.classroom.id, name: m.classroom.name }));

  const pending = isTeacher
    ? await db.submission.findMany({
        where: {
          status: { in: ["SUBMITTED", "LATE"] },
          versions: { some: { textResponse: { not: null } } },
          classwork: { deletedAt: null, classroomId: { in: teachingClasses.map((c) => c.id) } },
        },
        select: { id: true, student: { select: { name: true } }, classwork: { select: { id: true, title: true, classroomId: true } } },
        orderBy: { submittedAt: "desc" },
        take: 40,
      })
    : [];

  return (
    <>
      <PageHeader
        title="Assistant"
        description={
          isStudent && !isTeacher
            ? viewer.policy.aiStudentMode === "guided"
              ? "A learning coach that helps you understand — it gives hints and explanations rather than answers to graded work."
              : "A learning coach for explanations, practice and study help."
            : "Draft lessons, quizzes, rubrics and feedback faster. Everything it creates is a draft for you to review."
        }
      />
      <Tabs defaultValue={isTeacher ? "create" : "chat"}>
        <TabsList className="mb-4 flex-wrap">
          {isTeacher && <TabsTrigger value="create">Create</TabsTrigger>}
          {isTeacher && <TabsTrigger value="feedback">Feedback</TabsTrigger>}
          {isTeacher && <TabsTrigger value="summary">Class summary</TabsTrigger>}
          <TabsTrigger value="chat">Chat</TabsTrigger>
          {isStudent && <TabsTrigger value="study">Study tools</TabsTrigger>}
        </TabsList>
        {isTeacher && (
          <TabsContent value="create">
            <ContentGenerator classes={teachingClasses} />
          </TabsContent>
        )}
        {isTeacher && (
          <TabsContent value="feedback">
            <Panel title="Draft personalised feedback">
              <FeedbackDrafter
                submissions={pending.map((p) => ({
                  id: p.id,
                  label: `${p.student.name} — ${p.classwork.title}`,
                  href: `/classes/${p.classwork.classroomId}/classwork/${p.classwork.id}?student=${p.id}`,
                }))}
              />
            </Panel>
          </TabsContent>
        )}
        {isTeacher && (
          <TabsContent value="summary">
            <Panel title="Class performance summary">
              <ClassSummary classes={teachingClasses} />
            </Panel>
          </TabsContent>
        )}
        <TabsContent value="chat">
          <AssistantChat
            mode={isTeacher ? "teacher_assistant" : "student_tutor"}
            classes={isTeacher ? teachingClasses : learningClasses}
            suggestions={
              isTeacher
                ? ["Suggest three hands-on activities for teaching osmosis", "How can I differentiate a lesson for students who are struggling with fractions?", "Write a warm reminder message about an upcoming deadline"]
                : ["Explain cellular respiration like I'm new to it", "Quiz me on the parts of a cell", "How should I plan my study time for an exam next week?"]
            }
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Conversations are stored only in this browser tab. Usage is logged for safety and institutional oversight. AI can make mistakes — check important facts.
          </p>
        </TabsContent>
        {isStudent && (
          <TabsContent value="study">
            <StudentTools classes={learningClasses} />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
