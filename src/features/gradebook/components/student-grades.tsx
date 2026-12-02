import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { LineChart, ProgressBar } from "@/components/app/charts";
import { EmptyState } from "@/components/app/empty-state";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { StatusBadge } from "@/components/app/status-badge";
import { dueLabel, formatDate } from "@/lib/format";
import type { Gradebook } from "../server";

type Row = Gradebook["rows"][number];

/** A single student's view of one class gradebook (student or guardian). */
export function StudentGrades({ gb, row, classroomId }: { gb: Gradebook; row: Row; classroomId: string }) {
  const r = row.result;
  const ungraded = gb.settings.gradingMethod === "ungraded";
  if (gb.columns.length === 0) {
    return <EmptyState icon={GraduationCap} title="No graded work yet" description="Grades will appear here once your teacher returns graded work." />;
  }
  return (
    <div className="grid gap-6">
      <StatGrid>
        <Stat label="Overall" value={ungraded ? "Not graded" : r.percent === null ? "—" : `${r.percent}%`} hint={row.descriptor ?? (ungraded ? "This class doesn't calculate an overall grade" : "Based on returned work")} />
        <Stat label="Points earned" value={`${r.earned}/${r.possible}`} hint="Returned work only" />
        <Stat label="Missing work" value={row.missing.length} tone={row.missing.length ? "danger" : "default"} />
        {gb.attendanceEnabled ? (
          <Stat label="Attendance" value={row.attendanceRate === null ? "—" : `${row.attendanceRate}%`} hint={`Counts for ${gb.options.attendanceWeight}% of the grade`} />
        ) : (
          <Stat label="Class average" value={gb.classStats.average === null ? "—" : `${gb.classStats.average}%`} hint="All students, returned work" />
        )}
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Progress over time">
          {row.trend.length > 1 ? (
            <LineChart data={row.trend.map((t) => ({ label: t.label, value: t.value }))} label="Overall percentage after each graded item" />
          ) : (
            <p className="text-sm text-muted-foreground">Your trend appears after two or more graded items.</p>
          )}
        </Panel>
        <Panel title={gb.settings.gradingMethod === "weighted" ? "By category (weighted)" : "By category"}>
          {r.categories.length === 0 ? (
            <p className="text-sm text-muted-foreground">This class doesn&apos;t use grade categories.</p>
          ) : (
            <ul className="grid gap-3">
              {r.categories.map((c) => (
                <li key={c.id}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>
                      {c.name}
                      {gb.settings.gradingMethod === "weighted" && <span className="text-muted-foreground"> · {c.weight}%</span>}
                    </span>
                    <span className="tabular-nums">{c.percent === null ? "No grades yet" : `${Math.round(c.percent * 10) / 10}%`}</span>
                  </div>
                  <ProgressBar value={c.percent ?? 0} label={`${c.name} percentage`} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {row.missing.length > 0 && (
        <Panel title="Missing work">
          <ul className="grid gap-2">
            {row.missing.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <Link href={`/classes/${classroomId}/classwork/${m.id}`} className="hover:underline">
                  {m.title}
                </Link>
                <span className="text-xs text-destructive">{dueLabel(m.dueAt)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="All graded work" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2 font-medium">Work</th>
                <th scope="col" className="px-4 py-2 font-medium">Due</th>
                <th scope="col" className="px-4 py-2 font-medium">Status</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Grade</th>
              </tr>
            </thead>
            <tbody>
              {gb.columns.map((c) => {
                const cell = row.cells[c.id]!;
                if (!cell.assigned) return null;
                return (
                  <tr key={c.id} className="border-b last:border-0">
                    <td className="px-4 py-2.5">
                      <Link href={`/classes/${classroomId}/classwork/${c.id}`} className="hover:underline">
                        {c.title}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{c.dueAt ? formatDate(c.dueAt) : "—"}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={cell.status} />
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {cell.returned ? (
                        <span>
                          {cell.grade}/{c.maxPoints}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—/{c.maxPoints}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
