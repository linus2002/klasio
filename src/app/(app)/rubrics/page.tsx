import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Table2 } from "lucide-react";
import { db } from "@/server/db";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { NewRubricButton, RubricList } from "@/features/grading/components/rubric-list";

export const metadata: Metadata = { title: "Rubrics" };

export default async function RubricsPage() {
  const viewer = await requireInstitutionViewer();
  if (!viewer.hasRole("TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN")) redirect("/dashboard");
  const rubrics = await db.rubric.findMany({
    where: { institutionId: viewer.institution.id },
    orderBy: { createdAt: "desc" },
    include: {
      criteria: { orderBy: { position: "asc" }, include: { levels: { orderBy: { position: "asc" } }, _count: { select: { scores: true } } } },
    },
  });
  const owners = await db.user.findMany({ where: { id: { in: [...new Set(rubrics.map((r) => r.ownerId))] } }, select: { id: true, name: true } });
  const canCreate = viewer.hasRole("TEACHER", "INSTITUTION_ADMIN");
  return (
    <>
      <PageHeader title="Rubrics" description="Reusable scoring guides for assignments. Rubrics from colleagues can be duplicated and adapted." actions={canCreate ? <NewRubricButton /> : undefined} />
      {rubrics.length === 0 ? (
        <EmptyState icon={Table2} title="No rubrics yet" description="Create a rubric, then choose it when you set up an assignment." action={canCreate ? <NewRubricButton /> : undefined} />
      ) : (
        <RubricList
          rubrics={rubrics.map((r) => ({
            id: r.id,
            title: r.title,
            mine: r.ownerId === viewer.user.id,
            owner: owners.find((o) => o.id === r.ownerId)?.name ?? "A colleague",
            used: r.criteria.some((c) => c._count.scores > 0),
            criteria: r.criteria.map((c) => ({ title: c.title, description: c.description, levels: c.levels.map((l) => ({ label: l.label, description: l.description, points: l.points })) })),
          }))}
        />
      )}
    </>
  );
}
