import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { audit } from "@/server/audit";
import { buttonVariants } from "@/components/ui/button";
import { resolveReportTarget, studentReport } from "@/features/gradebook/queries";
import { stats } from "@/features/gradebook/calc";
import { PrintButton, PrintStyles } from "@/features/gradebook/components/print";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Report card" };

export default async function ReportCardPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const viewer = await requireInstitutionViewer();
  const { student } = await searchParams;
  const target = await resolveReportTarget(viewer, student);
  if (!target) notFound();
  const report = await studentReport(target.studentId, viewer.institution.id);
  if (target.mode === "staff") {
    await audit({ actorId: viewer.user.id, institutionId: viewer.institution.id, action: "records.report_card_view", entityType: "User", entityId: target.studentId });
  }
  const avg = stats(report.classes.map((c) => c.percent)).average;
  const terms = Array.from(new Set(report.classes.map((c) => c.term).filter(Boolean)));
  const back = target.mode === "self" ? "/grades" : `/grades?student=${target.studentId}`;
  return (
    <div className="grid gap-4">
      <PrintStyles />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={back} className={buttonVariants({ variant: "ghost" })}>
          Back to grades
        </Link>
        <PrintButton />
      </div>
      <p className="no-print text-xs text-muted-foreground">
        This is a progress report generated from Klasio. To create a PDF, use your browser&apos;s print dialog and choose &quot;Save as PDF&quot;. Official transcripts are issued by your school.
      </p>
      <article className="print-sheet mx-auto w-full max-w-3xl rounded-xl border bg-card p-6 sm:p-8">
        <header className="mb-6 border-b pb-4">
          <p className="text-sm text-muted-foreground">{report.student.institution ?? viewer.institution.name}</p>
          <h1 className="text-2xl font-semibold">Progress report</h1>
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Student</dt>
              <dd className="font-medium">{report.student.name}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Student ID</dt>
              <dd>{report.student.externalId ?? "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Term</dt>
              <dd>{terms.length ? terms.join(", ") : "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Generated</dt>
              <dd>{formatDate(new Date())}</dd>
            </div>
          </dl>
        </header>
        {report.classes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No class enrollments to report.</p>
        ) : (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                <th scope="col" className="py-2 pr-3 font-medium">Teacher</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Overall</th>
                <th scope="col" className="py-2 pr-3 font-medium">Descriptor</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Attendance</th>
                <th scope="col" className="py-2 text-right font-medium">Missing</th>
              </tr>
            </thead>
            <tbody>
              {report.classes.map((c) => (
                <tr key={c.id} className="border-b align-top">
                  <td className="py-2 pr-3">
                    {c.name}
                    {c.section && <span className="block text-xs text-muted-foreground">{c.section}</span>}
                  </td>
                  <td className="py-2 pr-3">{c.teacher}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{c.method === "ungraded" || c.percent === null ? "—" : `${c.percent}%`}</td>
                  <td className="py-2 pr-3">{c.descriptor ?? "—"}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {c.attendance?.rate != null ? `${c.attendance.rate}%` : "—"}
                    {c.attendance && (
                      <span className="block text-xs text-muted-foreground">
                        {c.attendance.absent} absent · {c.attendance.late} late
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">{c.missing}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2} className="pt-3 text-left font-medium">
                  General average
                </th>
                <td className="pt-3 text-right font-semibold tabular-nums">{avg === null ? "—" : `${avg}%`}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        )}
        <p className="mt-6 text-xs text-muted-foreground">
          Percentages reflect grades returned by teachers as of the generation date and follow each class&apos;s grading policy. Attendance rate = (present + late) ÷ sessions not excused.
        </p>
      </article>
    </div>
  );
}
