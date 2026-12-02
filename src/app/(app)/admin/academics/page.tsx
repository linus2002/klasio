import type { Metadata } from "next";
import { FolderOpen } from "lucide-react";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { SubNav } from "@/features/admin/components/sub-nav";
import { DeleteEntityButton, EntityDialog, type FieldDef } from "@/features/admin/components/entity-dialog";
import { GradingScaleDialog } from "@/features/admin/components/grading-scale-dialog";
import {
  saveDepartmentAction,
  saveProgramAction,
  saveSectionAction,
  saveSubjectAction,
  saveTermAction,
  saveYearAction,
} from "@/features/admin/academics-actions";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Academics" };

const TABS = [
  { key: "years", label: "School years and terms" },
  { key: "departments", label: "Departments" },
  { key: "programs", label: "Programs" },
  { key: "subjects", label: "Subjects" },
  { key: "sections", label: "Sections" },
  { key: "grading", label: "Grading scales" },
] as const;

export default async function AcademicsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requirePermissionPage("academics.manage");
  const { tab: rawTab } = await searchParams;
  const tab = TABS.find((t) => t.key === rawTab)?.key ?? "years";
  const institutionId = viewer.institution.id;
  const [years, departments, programs, subjects, sections, scales, teachers] = await Promise.all([
    db.academicYear.findMany({ where: { institutionId }, include: { terms: { orderBy: { startDate: "asc" } } }, orderBy: { startDate: "desc" } }),
    db.department.findMany({ where: { institutionId }, include: { _count: { select: { subjects: true, members: true } } }, orderBy: { name: "asc" } }),
    db.program.findMany({ where: { institutionId }, include: { department: { select: { name: true } }, _count: { select: { sections: true } } }, orderBy: { name: "asc" } }),
    db.subject.findMany({ where: { institutionId }, include: { department: { select: { name: true } }, _count: { select: { classrooms: true } } }, orderBy: { code: "asc" } }),
    db.section.findMany({
      where: { institutionId },
      include: { academicYear: { select: { name: true } }, program: { select: { name: true } }, _count: { select: { enrollments: { where: { status: "APPROVED" } } } } },
      orderBy: { name: "asc" },
    }),
    db.gradingScale.findMany({ where: { institutionId }, orderBy: { name: "asc" } }),
    db.institutionMembership.findMany({
      where: { institutionId, status: "ACTIVE", role: { in: ["TEACHER", "TEACHING_ASSISTANT", "INSTITUTION_ADMIN"] } },
      select: { user: { select: { id: true, name: true } } },
      distinct: ["userId"],
      orderBy: { user: { name: "asc" } },
    }),
  ]);
  const deptOptions = departments.map((d) => ({ value: d.id, label: d.name }));
  const teacherOptions = teachers.map((t) => ({ value: t.user.id, label: t.user.name }));
  const teacherName = (id: string | null) => teachers.find((t) => t.user.id === id)?.user.name;

  const yearFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name", placeholder: "e.g. 2026–2027" },
    { type: "date", name: "startDate", label: "Starts" },
    { type: "date", name: "endDate", label: "Ends" },
    { type: "checkbox", name: "isCurrent", label: "Current school year" },
  ];
  const termFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name", placeholder: "e.g. First semester" },
    { type: "date", name: "startDate", label: "Starts" },
    { type: "date", name: "endDate", label: "Ends" },
  ];
  const deptFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name" },
    { type: "text", name: "code", label: "Code", placeholder: "e.g. SCI" },
    { type: "select", name: "headUserId", label: "Department head", optional: true, options: teacherOptions },
    { type: "textarea", name: "description", label: "Description", optional: true },
  ];
  const programFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name" },
    { type: "text", name: "code", label: "Code" },
    { type: "text", name: "level", label: "Level", optional: true, placeholder: "e.g. Senior high school" },
    { type: "select", name: "departmentId", label: "Department", optional: true, options: deptOptions },
  ];
  const subjectFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name" },
    { type: "text", name: "code", label: "Code" },
    { type: "number", name: "units", label: "Units", optional: true, step: 0.5 },
    { type: "select", name: "departmentId", label: "Department", optional: true, options: deptOptions },
    { type: "textarea", name: "description", label: "Description", optional: true },
  ];
  const sectionFields: FieldDef[] = [
    { type: "text", name: "name", label: "Name", placeholder: "e.g. Grade 11 — Rizal" },
    { type: "text", name: "gradeLevel", label: "Grade level", optional: true },
    { type: "select", name: "academicYearId", label: "School year", optional: true, options: years.map((y) => ({ value: y.id, label: y.name })) },
    { type: "select", name: "programId", label: "Program", optional: true, options: programs.map((p) => ({ value: p.id, label: p.name })) },
    { type: "select", name: "adviserId", label: "Adviser", optional: true, options: teacherOptions },
    { type: "number", name: "capacity", label: "Capacity", optional: true },
  ];

  return (
    <>
      <PageHeader title="Academics" description="School years, departments, programs, subjects, sections and grading policies." />
      <SubNav label="Academic records" items={TABS.map((t) => ({ href: `/admin/academics?tab=${t.key}`, label: t.label, active: t.key === tab }))} />
      <div className="grid gap-4 pt-5">
        {tab === "years" && (
          <>
            <div className="flex justify-end">
              <EntityDialog title="New school year" action={saveYearAction} fields={yearFields} triggerLabel="Add school year" />
            </div>
            {years.length === 0 && <EmptyState icon={FolderOpen} title="No school years yet" description="Create the current school year, then add its terms." compact />}
            {years.map((y) => (
              <section key={y.id} className="rounded-xl border bg-card">
                <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
                  <h2 className="font-semibold">{y.name}</h2>
                  {y.isCurrent && <Pill tone="success">Current</Pill>}
                  <span className="text-sm text-muted-foreground">
                    {formatDate(y.startDate)} – {formatDate(y.endDate)}
                  </span>
                  <span className="ml-auto flex items-center gap-1">
                    <EntityDialog title="Edit school year" action={saveYearAction} fields={yearFields} values={{ id: y.id, name: y.name, startDate: y.startDate, endDate: y.endDate, isCurrent: y.isCurrent }} />
                    <DeleteEntityButton kind="year" id={y.id} name={y.name} />
                  </span>
                </header>
                <ul className="divide-y">
                  {y.terms.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 px-4 py-2 text-sm">
                      <span className="font-medium">{t.name}</span>
                      <span className="text-muted-foreground">
                        {formatDate(t.startDate)} – {formatDate(t.endDate)}
                      </span>
                      <span className="ml-auto flex items-center gap-1">
                        <EntityDialog title="Edit term" action={saveTermAction} fields={termFields} values={{ id: t.id, name: t.name, startDate: t.startDate, endDate: t.endDate }} hidden={{ academicYearId: y.id }} />
                        <DeleteEntityButton kind="term" id={t.id} name={t.name} />
                      </span>
                    </li>
                  ))}
                  <li className="px-4 py-2">
                    <EntityDialog title={`New term in ${y.name}`} action={saveTermAction} fields={termFields} hidden={{ academicYearId: y.id }} triggerLabel="Add term" />
                  </li>
                </ul>
              </section>
            ))}
          </>
        )}

        {tab === "departments" && (
          <Table
            add={<EntityDialog title="New department" action={saveDepartmentAction} fields={deptFields} triggerLabel="Add department" />}
            headers={["Department", "Head", "Subjects", "Members"]}
            empty="No departments yet"
            rows={departments.map((d) => ({
              id: d.id,
              cells: [`${d.name} (${d.code})`, teacherName(d.headUserId) ?? "—", d._count.subjects, d._count.members],
              actions: (
                <>
                  <EntityDialog title="Edit department" action={saveDepartmentAction} fields={deptFields} values={{ id: d.id, name: d.name, code: d.code, description: d.description, headUserId: d.headUserId }} />
                  <DeleteEntityButton kind="department" id={d.id} name={d.name} />
                </>
              ),
            }))}
          />
        )}

        {tab === "programs" && (
          <Table
            add={<EntityDialog title="New program" action={saveProgramAction} fields={programFields} triggerLabel="Add program" />}
            headers={["Program", "Level", "Department", "Sections"]}
            empty="No programs yet"
            rows={programs.map((p) => ({
              id: p.id,
              cells: [`${p.name} (${p.code})`, p.level ?? "—", p.department?.name ?? "—", p._count.sections],
              actions: (
                <>
                  <EntityDialog title="Edit program" action={saveProgramAction} fields={programFields} values={{ id: p.id, name: p.name, code: p.code, level: p.level, departmentId: p.departmentId }} />
                  <DeleteEntityButton kind="program" id={p.id} name={p.name} />
                </>
              ),
            }))}
          />
        )}

        {tab === "subjects" && (
          <Table
            add={<EntityDialog title="New subject" action={saveSubjectAction} fields={subjectFields} triggerLabel="Add subject" />}
            headers={["Subject", "Department", "Units", "Classes"]}
            empty="No subjects yet"
            rows={subjects.map((s) => ({
              id: s.id,
              cells: [`${s.code} — ${s.name}`, s.department?.name ?? "—", s.units ?? "—", s._count.classrooms],
              actions: (
                <>
                  <EntityDialog title="Edit subject" action={saveSubjectAction} fields={subjectFields} values={{ id: s.id, name: s.name, code: s.code, units: s.units, departmentId: s.departmentId, description: s.description }} />
                  <DeleteEntityButton kind="subject" id={s.id} name={s.name} />
                </>
              ),
            }))}
          />
        )}

        {tab === "sections" && (
          <Table
            add={<EntityDialog title="New section" action={saveSectionAction} fields={sectionFields} triggerLabel="Add section" />}
            headers={["Section", "School year", "Program", "Adviser", "Enrolled"]}
            empty="No sections yet"
            rows={sections.map((s) => ({
              id: s.id,
              cells: [
                s.gradeLevel ? `${s.name} · ${s.gradeLevel}` : s.name,
                s.academicYear?.name ?? "—",
                s.program?.name ?? "—",
                teacherName(s.adviserId) ?? "—",
                s.capacity ? `${s._count.enrollments} / ${s.capacity}` : s._count.enrollments,
              ],
              actions: (
                <>
                  <EntityDialog
                    title="Edit section"
                    action={saveSectionAction}
                    fields={sectionFields}
                    values={{ id: s.id, name: s.name, gradeLevel: s.gradeLevel, academicYearId: s.academicYearId, programId: s.programId, adviserId: s.adviserId, capacity: s.capacity }}
                  />
                  <DeleteEntityButton kind="section" id={s.id} name={s.name} />
                </>
              ),
            }))}
          />
        )}

        {tab === "grading" && (
          <Table
            add={<GradingScaleDialog />}
            headers={["Scale", "Bands"]}
            empty="No grading scales yet"
            rows={scales.map((s) => {
              const bands = (s.bands as { label: string; min: number }[]) ?? [];
              return {
                id: s.id,
                cells: [s.isDefault ? `${s.name} (default)` : s.name, bands.map((b) => `${b.label} ≥ ${b.min}%`).join(" · ")],
                actions: (
                  <>
                    <GradingScaleDialog scale={{ id: s.id, name: s.name, isDefault: s.isDefault, bands }} />
                    <DeleteEntityButton kind="scale" id={s.id} name={s.name} />
                  </>
                ),
              };
            })}
          />
        )}
      </div>
    </>
  );
}

function Table({ add, headers, rows, empty }: { add: React.ReactNode; headers: string[]; rows: { id: string; cells: React.ReactNode[]; actions: React.ReactNode }[]; empty: string }) {
  return (
    <>
      <div className="flex justify-end">{add}</div>
      {rows.length === 0 ? (
        <EmptyState icon={FolderOpen} title={empty} compact />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                {headers.map((h) => (
                  <th key={h} className="px-4 py-2.5 font-medium">
                    {h}
                  </th>
                ))}
                <th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  {r.cells.map((c, i) => (
                    <td key={i} className={i === 0 ? "px-4 py-2.5 font-medium" : "px-4 py-2.5 text-muted-foreground"}>
                      {c}
                    </td>
                  ))}
                  <td className="px-2 py-2.5">
                    <span className="flex justify-end gap-1">{r.actions}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
