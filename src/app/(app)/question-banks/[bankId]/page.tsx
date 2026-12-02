import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { AppError } from "@/server/errors";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { Pill } from "@/components/app/status-badge";
import { canUseBanks, getReadableBank } from "@/features/assessments/banks";
import { BankQuestions } from "@/features/assessments/components/bank-questions";
import { EditBankForm } from "@/features/assessments/components/bank-form";
import { DeleteBankButton } from "@/features/assessments/components/delete-bank";

export const metadata: Metadata = { title: "Question bank" };

const VIS_LABEL = { PRIVATE: "Only me", DEPARTMENT: "Shared with department", INSTITUTION: "Shared with institution" } as const;

export default async function BankPage({ params }: { params: Promise<{ bankId: string }> }) {
  const { bankId } = await params;
  const viewer = await requireInstitutionViewer();
  if (!canUseBanks(viewer)) redirect("/dashboard?denied=1");
  let bank;
  try {
    bank = await getReadableBank(viewer, bankId);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const editable = bank.ownerId === viewer.user.id || viewer.hasRole("INSTITUTION_ADMIN") || viewer.isSystemAdmin;
  const [questions, categories, subjects, owner] = await Promise.all([
    db.question.findMany({ where: { bankId }, orderBy: { createdAt: "asc" } }),
    db.questionCategory.findMany({ where: { bankId }, orderBy: { name: "asc" }, include: { _count: { select: { questions: true } } } }),
    editable ? db.subject.findMany({ where: { institutionId: viewer.institution.id }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } }) : [],
    db.user.findUnique({ where: { id: bank.ownerId }, select: { name: true } }),
  ]);

  return (
    <>
      <PageHeader
        title={bank.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Pill tone={bank.visibility === "PRIVATE" ? "muted" : "info"}>{VIS_LABEL[bank.visibility]}</Pill>
            <span>{bank.ownerId === viewer.user.id ? "Owned by you" : `Owned by ${owner?.name ?? "a colleague"}`}</span>
            {!editable && <span>· read only — import its questions from any quiz builder</span>}
          </span>
        }
        back={{ href: "/question-banks", label: "Question banks" }}
        actions={editable ? <DeleteBankButton bankId={bank.id} count={questions.length} /> : undefined}
      />
      {bank.description && <p className="-mt-3 mb-5 max-w-3xl text-sm text-muted-foreground">{bank.description}</p>}
      <BankQuestions
        bankId={bank.id}
        editable={editable}
        categories={categories.map((c) => ({ id: c.id, name: c.name, count: c._count.questions }))}
        questions={questions.map((q) => ({
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          imageUrl: q.imageUrl,
          points: q.points,
          explanation: q.explanation,
          difficulty: q.difficulty,
          categoryId: q.categoryId,
          versionLabel: null,
          options: q.options as Record<string, unknown>,
          answer: q.answer as Record<string, unknown>,
        }))}
      />
      {editable && (
        <Panel title="Bank settings" className="mt-6 max-w-2xl">
          <EditBankForm bank={bank} subjects={subjects} canShareInstitution={viewer.can("questionbanks.share")} />
        </Panel>
      )}
    </>
  );
}
