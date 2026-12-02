import Link from "next/link";
import type { Metadata } from "next";
import { Download, GraduationCap, Printer } from "lucide-react";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { BarChart } from "@/components/app/charts";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { loadGradebook } from "@/features/gradebook/server";
import { GradebookGrid } from "@/features/gradebook/components/gradebook-grid";
import { GradebookSettings } from "@/features/gradebook/components/gradebook-settings";
import { StudentGrades } from "@/features/gradebook/components/student-grades";
import { LiveRefresh } from "@/components/app/live-refresh";

export const metadata: Metadata = { title: "Grades" };

export default async function ClassGradesPage({ params, searchParams }: { params: Promise<{ classroomId: string }>; searchParams: Promise<{ student?: string }> }) {
  const { classroomId } = await params;
  const { student } = await searchParams;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);

  if (!access.can.staff) {
    // Students see themselves; guardians see their linked children enrolled here.
    const allowed = access.isGuardian ? access.guardianOf : [viewer.user.id];
    const target = student && allowed.includes(student) ? student : allowed[0]!;
    const gb = await loadGradebook(classroomId, { studentIds: [target], staff: false });
    const row = gb.rows[0];
    const children = access.isGuardian ? await db.user.findMany({ where: { id: { in: allowed } }, select: { id: true, name: true } }) : [];
    return (
      <div className="grid gap-4">
        <LiveRefresh types={["submission"]} classroomId={classroomId} />
        {access.isGuardian && allowed.length > 1 && (
          <nav aria-label="Choose child" className="flex flex-wrap gap-2">
            {children.map((c) => (
              <Link key={c.id} href={`?student=${c.id}`} className={buttonVariants({ variant: c.id === target ? "default" : "outline", size: "sm" })}>
                {c.name}
              </Link>
            ))}
          </nav>
        )}
        {row ? (
          <StudentGrades gb={gb} row={row} classroomId={classroomId} />
        ) : (
          <EmptyState icon={GraduationCap} title="No grades to show" description="This student isn't active in the class." />
        )}
      </div>
    );
  }

  const gb = await loadGradebook(classroomId, { staff: true });
  const canReturn = access.isTeacher || access.isOverseer;
  const catName = new Map(gb.categories.map((c) => [c.id, c.name]));
  const weighted = gb.settings.gradingMethod === "weighted";
  return (
    <div className="grid gap-5">
      <LiveRefresh types={["submission"]} classroomId={classroomId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Gradebook</h2>
          <p className="text-sm text-muted-foreground">
            {gb.settings.gradingMethod === "total_points" ? "Total points" : weighted ? "Weighted by category" : "No overall grade"}
            {gb.scale ? ` · ${gb.scale.name}` : ""}
            {gb.options.missingAsZero ? " · Missing work counts as zero" : " · Missing work not counted"}
            {gb.attendanceEnabled ? ` · Attendance ${gb.options.attendanceWeight}%` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {access.can.teach && (
            <GradebookSettings
              classroomId={classroomId}
              method={gb.settings.gradingMethod}
              scaleId={gb.settings.gradingScaleId}
              scales={gb.scales}
              missingAsZero={gb.options.missingAsZero}
              attendanceWeight={gb.options.attendanceWeight}
              attendanceAllowed={gb.policy.attendanceAffectsGrades}
              canManage={access.can.manage}
              categories={gb.categories}
            />
          )}
          <a href={`/api/export/gradebook/${classroomId}`} className={buttonVariants({ variant: "outline" })}>
            <Download /> Export CSV (opens in Excel)
          </a>
          <Link href={`/classes/${classroomId}/grades/print`} className={buttonVariants({ variant: "outline" })}>
            <Printer /> Printable report
          </Link>
        </div>
      </div>

      {weighted && gb.categories.length > 0 && gb.weightTotal !== 100 && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" role="status">
          Category weights add up to {gb.weightTotal}%, not 100%. Grades are normalised over categories with graded work.
        </p>
      )}
      {weighted && gb.uncategorisedCount > 0 && gb.weightTotal >= 100 && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" role="status">
          {gb.uncategorisedCount} graded item{gb.uncategorisedCount === 1 ? " has" : "s have"} no category and won&apos;t count toward weighted grades.
        </p>
      )}

      {gb.rows.length === 0 || gb.columns.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title={gb.rows.length === 0 ? "No students yet" : "No graded work yet"}
          description={gb.rows.length === 0 ? "Invite students from the People tab." : "Published classwork with points will appear here as columns."}
        />
      ) : (
        <>
          <StatGrid>
            <Stat label="Class average" value={gb.classStats.average === null ? "—" : `${gb.classStats.average}%`} hint="Returned grades" />
            <Stat label="Highest" value={gb.classStats.highest === null ? "—" : `${gb.classStats.highest}%`} />
            <Stat label="Lowest" value={gb.classStats.lowest === null ? "—" : `${gb.classStats.lowest}%`} />
            <Stat label="Grades to return" value={gb.columns.reduce((s, c) => s + c.toReturn, 0)} />
          </StatGrid>
          <GradebookGrid
            classroomId={classroomId}
            columns={gb.columns.map((c) => ({ ...c, categoryName: c.categoryId ? (catName.get(c.categoryId) ?? null) : null }))}
            rows={gb.rows.map((r) => ({ student: r.student, cells: r.cells, percent: r.result.percent, descriptor: r.descriptor }))}
            canReturn={canReturn}
            readOnly={access.archived}
          />
          <p className="text-xs text-muted-foreground">
            Italic grades are drafts that students can&apos;t see yet. {canReturn ? "Return them per column or per student." : "A teacher returns grades to students."} Overall percentages use returned grades only.
          </p>
          <Panel title="Grade distribution">
            <BarChart data={gb.distribution} label="Number of students in each overall grade range" />
          </Panel>
        </>
      )}
    </div>
  );
}
