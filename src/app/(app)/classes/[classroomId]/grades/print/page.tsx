import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireViewer } from "@/server/authz/viewer";
import { requireClassroomPage } from "@/server/authz/classroom";
import { buttonVariants } from "@/components/ui/button";
import { loadGradebook } from "@/features/gradebook/server";
import { PrintButton, PrintStyles } from "@/features/gradebook/components/print";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Class performance report" };

export default async function PrintGradebookPage({ params }: { params: Promise<{ classroomId: string }> }) {
  const { classroomId } = await params;
  const viewer = await requireViewer();
  const access = await requireClassroomPage(viewer, classroomId);
  if (!access.can.staff) notFound();
  const gb = await loadGradebook(classroomId, { staff: true });
  return (
    <div className="grid gap-4">
      <PrintStyles />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={`/classes/${classroomId}/grades`} className={buttonVariants({ variant: "ghost" })}>
          Back to gradebook
        </Link>
        <PrintButton />
      </div>
      <p className="no-print text-xs text-muted-foreground">Use your browser&apos;s print dialog and choose &quot;Save as PDF&quot; to create a PDF file.</p>
      <article className="print-sheet rounded-xl border bg-card p-6">
        <header className="mb-4">
          <p className="text-sm text-muted-foreground">{gb.classroom.institutionName}</p>
          <h1 className="text-xl font-semibold">Class performance report — {gb.classroom.name}</h1>
          <p className="text-sm text-muted-foreground">
            {[gb.classroom.section, gb.classroom.term, `Teacher: ${gb.classroom.teacher}`, `Generated ${formatDate(new Date())}`].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-2 text-sm">
            Class average {gb.classStats.average ?? "—"}% · highest {gb.classStats.highest ?? "—"}% · lowest {gb.classStats.lowest ?? "—"}% · {gb.rows.length} students
          </p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="py-1.5 pr-3 font-medium">Student</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">ID</th>
                {gb.categories.map((c) => (
                  <th key={c.id} scope="col" className="py-1.5 pr-3 font-medium">
                    {c.name}
                  </th>
                ))}
                <th scope="col" className="py-1.5 pr-3 font-medium">Missing</th>
                <th scope="col" className="py-1.5 pr-3 font-medium">Overall</th>
                <th scope="col" className="py-1.5 font-medium">Descriptor</th>
              </tr>
            </thead>
            <tbody>
              {gb.rows.map((r) => (
                <tr key={r.student.id} className="border-b">
                  <td className="py-1.5 pr-3">{r.student.name}</td>
                  <td className="py-1.5 pr-3 text-muted-foreground">{r.student.externalId ?? "—"}</td>
                  {gb.categories.map((c) => {
                    const cr = r.result.categories.find((x) => x.id === c.id);
                    return (
                      <td key={c.id} className="py-1.5 pr-3 tabular-nums">
                        {cr?.percent == null ? "—" : `${Math.round(cr.percent * 10) / 10}%`}
                      </td>
                    );
                  })}
                  <td className="py-1.5 pr-3 tabular-nums">{r.missing.length}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{r.result.percent === null ? "—" : `${r.result.percent}%`}</td>
                  <td className="py-1.5">{r.descriptor ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Overall grades use returned grades only{gb.options.missingAsZero ? "; missing past-due work counts as zero" : ""}.</p>
      </article>
    </div>
  );
}
