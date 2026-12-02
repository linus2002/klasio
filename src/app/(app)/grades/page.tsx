import Link from "next/link";
import type { Metadata } from "next";
import { FileText, GraduationCap } from "lucide-react";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { ProgressBar } from "@/components/app/charts";
import { Stat, StatGrid } from "@/components/app/stat";
import { buttonVariants } from "@/components/ui/button";
import { coverClass } from "@/config/cover";
import { resolveReportTarget, studentReport } from "@/features/gradebook/queries";
import { stats } from "@/features/gradebook/calc";

export const metadata: Metadata = { title: "Grades" };

export default async function GradesPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const { student } = await searchParams;
  const target = await resolveReportTarget(viewer, student);
  if (!target) {
    return (
      <>
        <PageHeader title="Grades" />
        <EmptyState icon={GraduationCap} title="No grades to show" description="Grades appear here for students and for families linked to a student." />
      </>
    );
  }
  const report = await studentReport(target.studentId, viewer.institution.id);
  const avg = stats(report.classes.map((c) => c.percent)).average;
  const missing = report.classes.reduce((s, c) => s + c.missing, 0);
  const qs = target.mode === "self" ? "" : `?student=${target.studentId}`;
  return (
    <>
      <PageHeader
        title={target.mode === "self" ? "My grades" : `Grades — ${report.student.name}`}
        description="Returned grades across your classes. Teachers may still be grading recent work."
        actions={
          <Link href={`/grades/report${qs}`} className={buttonVariants({ variant: "outline" })}>
            <FileText /> Report card
          </Link>
        }
      />
      {target.children.length > 1 && (
        <nav aria-label="Choose child" className="mb-5 flex flex-wrap gap-2">
          {target.children.map((c) => (
            <Link key={c.id} href={`/grades?student=${c.id}`} className={buttonVariants({ variant: c.id === target.studentId ? "default" : "outline", size: "sm" })}>
              {c.name}
            </Link>
          ))}
        </nav>
      )}
      {report.classes.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No classes yet" description="Grades show up once you're enrolled in a class." />
      ) : (
        <div className="grid gap-6">
          <StatGrid>
            <Stat label="Average across classes" value={avg === null ? "—" : `${avg}%`} />
            <Stat label="Classes" value={report.classes.length} />
            <Stat label="Missing work" value={missing} tone={missing ? "danger" : "default"} />
            <Stat label="Graded items" value={report.classes.reduce((s, c) => s + c.graded, 0)} />
          </StatGrid>
          <ul className="grid gap-3 md:grid-cols-2">
            {report.classes.map((c) => (
              <li key={c.id} className="rounded-xl border bg-card">
                <Link href={`/classes/${c.id}/grades${qs}`} className="flex items-start gap-3 p-4 hover:bg-accent/40">
                  <span className={`mt-0.5 size-3 shrink-0 rounded-full ${coverClass(c.coverColor)}`} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{c.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {c.teacher}
                      {c.missing ? ` · ${c.missing} missing` : ""}
                      {c.attendance?.rate != null ? ` · ${c.attendance.rate}% attendance` : ""}
                    </span>
                    <span className="mt-3 block">
                      <ProgressBar value={c.percent ?? 0} label={`${c.name} overall`} />
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-lg font-semibold tabular-nums">{c.method === "ungraded" ? "—" : c.percent === null ? "—" : `${c.percent}%`}</span>
                    {c.descriptor && <span className="block text-xs text-muted-foreground">{c.descriptor}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
