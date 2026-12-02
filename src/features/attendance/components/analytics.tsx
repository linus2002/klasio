import Link from "next/link";
import { BarChart, LineChart, StackedBar } from "@/components/app/charts";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { Pill } from "@/components/app/status-badge";
import { formatDate } from "@/lib/format";
import type { attendanceAnalytics } from "../server";

type Analytics = Awaited<ReturnType<typeof attendanceAnalytics>>;

export const STATUS_SEGMENTS = [
  { key: "present", label: "Present", className: "bg-success" },
  { key: "late", label: "Late", className: "bg-warning" },
  { key: "absent", label: "Absent", className: "bg-destructive" },
  { key: "excused", label: "Excused", className: "bg-info" },
] as const;

/** Class-level attendance analytics for staff. Students reaching the absence threshold are shown, not labelled. */
export function ClassAttendanceAnalytics({ a, classroomId }: { a: Analytics; classroomId: string }) {
  const reached = a.students.filter((s) => s.reachedThreshold);
  const recent = a.sessions.slice(-20);
  return (
    <div className="grid gap-4">
      <StatGrid>
        <Stat label="Sessions" value={a.sessions.length} />
        <Stat label="Attendance rate" value={a.overallRate === null ? "—" : `${a.overallRate}%`} hint="Present or late, excused excluded" />
        <Stat label="Absences" value={a.total.absent} hint={`${a.total.late} late · ${a.total.excused} excused`} />
        <Stat label={`${a.threshold}+ absences`} value={reached.length} tone={reached.length ? "warning" : "default"} hint="Institution alert threshold" />
      </StatGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Attendance by session">
          {recent.length > 1 ? (
            <LineChart data={recent.map((s) => ({ label: formatDate(s.date, { month: "short", day: "numeric" }), value: s.rate }))} label="Attendance rate per session" />
          ) : (
            <p className="text-sm text-muted-foreground">A trend appears after two sessions.</p>
          )}
        </Panel>
        <Panel title="Absences by weekday">
          {a.weekday.length ? <BarChart data={a.weekday} label="Number of absences on each weekday" /> : <p className="text-sm text-muted-foreground">No sessions yet.</p>}
        </Panel>
      </div>
      <Panel title="Overall mix">
        <StackedBar label="Share of attendance marks by status" segments={STATUS_SEGMENTS.map((s) => ({ label: s.label, value: a.total[s.key], className: s.className }))} />
      </Panel>
      <Panel title="Students" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="px-4 py-2 font-medium">Student</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Present</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Late</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Absent</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Excused</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Rate</th>
              </tr>
            </thead>
            <tbody>
              {a.students.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="px-4 py-2">
                    <Link href={`/classes/${classroomId}/attendance?student=${s.id}`} className="hover:underline">
                      {s.name}
                    </Link>
                    {s.reachedThreshold && (
                      <Pill tone="warning" className="ml-2">
                        {s.counts.absent} absences — worth a check-in
                      </Pill>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.counts.present}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.counts.late}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.counts.absent}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{s.counts.excused}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{s.rate === null ? "—" : `${s.rate}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

const STATUS_TONE = { PRESENT: "success", LATE: "warning", ABSENT: "danger", EXCUSED: "info" } as const;
const STATUS_LABEL = { PRESENT: "Present", LATE: "Late", ABSENT: "Absent", EXCUSED: "Excused" } as const;

/** One student's own attendance history (student, guardian, or staff drill-down). */
export function StudentAttendance({ a, name }: { a: Analytics; name?: string }) {
  const s = a.students[0];
  const records = [...a.records].sort((x, y) => y.date.getTime() - x.date.getTime());
  return (
    <div className="grid gap-4">
      {name && <h2 className="text-lg font-semibold">{name}</h2>}
      <StatGrid>
        <Stat label="Attendance rate" value={s?.rate == null ? "—" : `${s.rate}%`} />
        <Stat label="Present" value={s?.counts.present ?? 0} />
        <Stat label="Late" value={s?.counts.late ?? 0} />
        <Stat label="Absent" value={s?.counts.absent ?? 0} tone={s?.reachedThreshold ? "warning" : "default"} hint={`${s?.counts.excused ?? 0} excused`} />
      </StatGrid>
      <Panel title="History" bodyClassName="p-0">
        {records.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No attendance has been taken yet.</p>
        ) : (
          <ul className="divide-y">
            {records.map((r) => (
              <li key={r.sessionId} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-32 text-muted-foreground">{formatDate(r.date, { weekday: "short", month: "short", day: "numeric" })}</span>
                <span className="min-w-0 flex-1 truncate">{r.title ?? "Class session"}</span>
                {r.note && <span className="text-xs text-muted-foreground">{r.note}</span>}
                <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
