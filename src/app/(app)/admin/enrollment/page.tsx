import type { Metadata } from "next";
import type { EnrollmentStatus } from "@prisma/client";
import { UserPlus } from "lucide-react";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { SubNav } from "@/features/admin/components/sub-nav";
import { CreateEnrollmentDialog, EnrollmentRowActions } from "@/features/admin/components/enrollment";
import { studentOptions } from "@/features/admin/people-queries";
import { formatDate, formatDateTime, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Enrollment" };

const STATUSES: EnrollmentStatus[] = ["PENDING", "APPROVED", "REJECTED", "WITHDRAWN", "TRANSFERRED"];
const TONE = { PENDING: "warning", APPROVED: "success", REJECTED: "danger", WITHDRAWN: "muted", TRANSFERRED: "info" } as const;

export default async function EnrollmentPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const viewer = await requirePermissionPage("enrollment.manage");
  const { status: raw } = await searchParams;
  const status = STATUSES.includes(raw as EnrollmentStatus) ? (raw as EnrollmentStatus) : "PENDING";
  const institutionId = viewer.institution.id;
  const [counts, enrollments, students, years, programs, sections, sectionFill] = await Promise.all([
    db.enrollment.groupBy({ by: ["status"], where: { institutionId }, _count: true }),
    db.enrollment.findMany({
      where: { institutionId, status },
      include: {
        student: { select: { id: true, name: true, email: true } },
        academicYear: { select: { name: true } },
        program: { select: { name: true } },
        section: { select: { name: true } },
        events: { orderBy: { createdAt: "desc" }, take: 10 },
      },
      orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
      take: 200,
    }),
    studentOptions(institutionId),
    db.academicYear.findMany({ where: { institutionId }, select: { id: true, name: true }, orderBy: { startDate: "desc" } }),
    db.program.findMany({ where: { institutionId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.section.findMany({ where: { institutionId }, select: { id: true, name: true, capacity: true }, orderBy: { name: "asc" } }),
    db.enrollment.groupBy({ by: ["sectionId"], where: { institutionId, status: "APPROVED" }, _count: true }),
  ]);
  const actors = await db.user.findMany({ where: { id: { in: Array.from(new Set(enrollments.flatMap((e) => e.events.map((ev) => ev.actorId).filter(Boolean) as string[]))) } }, select: { id: true, name: true } });
  const options = {
    years,
    programs,
    sections: sections.map((s) => ({ id: s.id, name: s.name, full: Boolean(s.capacity && (sectionFill.find((f) => f.sectionId === s.id)?._count ?? 0) >= s.capacity) })),
  };
  return (
    <>
      <PageHeader title="Enrollment" description="Admissions, approvals, section placement and transfers." actions={<CreateEnrollmentDialog students={students} options={options} />} />
      <SubNav
        label="Enrollment status"
        items={STATUSES.map((s) => ({ href: `/admin/enrollment?status=${s}`, label: humanize(s), active: s === status, count: counts.find((c) => c.status === s)?._count ?? 0 }))}
      />
      <div className="pt-5">
        {enrollments.length === 0 ? (
          <EmptyState icon={UserPlus} title={`No ${humanize(status).toLowerCase()} enrollments`} compact />
        ) : (
          <ul className="grid gap-3">
            {enrollments.map((e) => (
              <li key={e.id} className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {e.student.name} <Pill tone={TONE[e.status]}>{humanize(e.status)}</Pill>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {[e.academicYear?.name, e.program?.name, e.section?.name].filter(Boolean).join(" · ") || "Not placed yet"} · applied {formatDate(e.createdAt)}
                    </p>
                    {e.notes && <p className="mt-1 text-sm">{e.notes}</p>}
                  </div>
                  <EnrollmentRowActions
                    enrollment={{ id: e.id, status: e.status, studentName: e.student.name, academicYearId: e.academicYearId, programId: e.programId, sectionId: e.sectionId }}
                    options={options}
                  />
                </div>
                {e.events.length > 0 && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs text-muted-foreground">History ({e.events.length})</summary>
                    <ol className="mt-2 grid gap-1 border-l pl-3 text-xs">
                      {e.events.map((ev) => (
                        <li key={ev.id}>
                          <span className="text-muted-foreground">{formatDateTime(ev.createdAt)}</span> · {humanize(ev.type)}
                          {ev.fromValue || ev.toValue ? ` (${[ev.fromValue, ev.toValue].filter(Boolean).join(" → ")})` : ""}
                          {ev.actorId && ` · ${actors.find((a) => a.id === ev.actorId)?.name ?? "Staff"}`}
                          {ev.note && <span className="block text-muted-foreground">“{ev.note}”</span>}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
