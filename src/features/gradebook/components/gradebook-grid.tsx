"use client";

import Link from "next/link";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SubmissionStatus } from "@prisma/client";
import { returnGradesAction, setDraftGradeAction } from "../actions";

type Column = {
  id: string;
  title: string;
  maxPoints: number;
  dueAt: Date | null;
  categoryName: string | null;
  stats: { average: number | null; highest: number | null; lowest: number | null };
  averagePercent: number | null;
  missing: number;
  toReturn: number;
};
type Cell = { assigned: boolean; status: SubmissionStatus; grade: number | null; draftGrade: number | null; returned: boolean; isLate: boolean };
type Row = { student: { id: string; name: string }; cells: Record<string, Cell>; percent: number | null; descriptor: string | null };

const STATUS_HINT: Partial<Record<SubmissionStatus, { label: string; className: string }>> = {
  MISSING: { label: "Missing", className: "text-destructive" },
  SUBMITTED: { label: "Turned in", className: "text-success" },
  LATE: { label: "Done late", className: "text-warning" },
  RESUBMISSION_REQUESTED: { label: "Revising", className: "text-warning" },
  IN_PROGRESS: { label: "Draft", className: "text-muted-foreground" },
};

export function GradebookGrid({
  classroomId,
  columns,
  rows,
  canReturn,
  readOnly,
}: {
  classroomId: string;
  columns: Column[];
  rows: Row[];
  canReturn: boolean;
  readOnly: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const tableRef = useRef<HTMLTableElement>(null);

  function focusCell(r: number, c: number) {
    const el = tableRef.current?.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]`);
    if (el) {
      el.focus();
      el.select();
    }
  }

  function save(input: HTMLInputElement, classworkId: string, studentId: string, original: number | null, max: number) {
    const raw = input.value.trim();
    const value = raw === "" ? null : Number(raw);
    if (value === original) return;
    if (value !== null && (!Number.isFinite(value) || value < 0)) {
      toast.error("Enter a number of points, or leave the cell empty.");
      input.value = original === null ? "" : String(original);
      return;
    }
    if (value !== null && value > max * 2) {
      toast.error(`That's more than double the ${max} points available.`);
      input.value = original === null ? "" : String(original);
      return;
    }
    start(async () => {
      const res = await setDraftGradeAction({ classworkId, studentId, grade: value });
      if (!res.ok) {
        toast.error(res.error);
        input.value = original === null ? "" : String(original);
      } else router.refresh();
    });
  }

  async function returnGrades(classworkId: string, studentIds?: string[]) {
    const res = await returnGradesAction({ classworkId, studentIds });
    if (res.ok) {
      toast.success(res.message ?? "Returned.");
      router.refresh();
    } else toast.error(res.error);
  }

  return (
    <div className="relative max-h-[70vh] overflow-auto rounded-xl border bg-card" aria-busy={pending}>
      <table ref={tableRef} className="w-max min-w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">Gradebook. Use arrow keys to move between grade cells; Enter saves and moves down.</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky top-0 left-0 z-30 min-w-56 border-r border-b bg-card px-3 py-2 text-left align-bottom font-medium">
              Student
            </th>
            <th scope="col" className="sticky top-0 z-20 min-w-24 border-r border-b bg-card px-3 py-2 text-left align-bottom font-medium">
              Overall
            </th>
            {columns.map((c) => (
              <th key={c.id} scope="col" className="sticky top-0 z-20 w-36 min-w-36 border-r border-b bg-card px-3 py-2 text-left align-bottom font-normal">
                <p className="text-xs text-muted-foreground">{c.dueAt ? `Due ${formatDate(c.dueAt, { month: "short", day: "numeric" })}` : "No due date"}</p>
                <Link href={`/classes/${classroomId}/classwork/${c.id}`} className="line-clamp-2 font-medium hover:underline" title={c.title}>
                  {c.title}
                </Link>
                <p className="text-xs text-muted-foreground">
                  out of {c.maxPoints}
                  {c.categoryName ? ` · ${c.categoryName}` : ""}
                </p>
                {canReturn && c.toReturn > 0 && !readOnly && (
                  <Confirm
                    title={`Return ${c.toReturn} grade${c.toReturn === 1 ? "" : "s"}?`}
                    description="Students will see their grades and get a notification."
                    confirmLabel="Return"
                    destructive={false}
                    onConfirm={() => returnGrades(c.id)}
                    trigger={(open) => (
                      <Button size="xs" variant="outline" className="mt-1" onClick={open}>
                        <Send /> Return {c.toReturn}
                      </Button>
                    )}
                  />
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={row.student.id} className="group">
              <th scope="row" className="sticky left-0 z-10 border-r border-b bg-card px-3 py-2 text-left font-medium group-hover:bg-accent">
                {row.student.name}
              </th>
              <td className="border-r border-b px-3 py-2 tabular-nums group-hover:bg-accent/50">
                <span className="font-medium">{row.percent === null ? "—" : `${row.percent}%`}</span>
                {row.descriptor && <span className="block text-[11px] leading-tight text-muted-foreground">{row.descriptor}</span>}
              </td>
              {columns.map((c, ci) => {
                const cell = row.cells[c.id]!;
                if (!cell.assigned) {
                  return (
                    <td key={c.id} className="border-r border-b px-3 py-2 text-muted-foreground group-hover:bg-accent/50">
                      <span aria-label="Not assigned">—</span>
                    </td>
                  );
                }
                const shown = cell.draftGrade ?? cell.grade;
                const unreturned = cell.draftGrade !== null && (!cell.returned || cell.draftGrade !== cell.grade);
                const hint = STATUS_HINT[cell.status];
                return (
                  <td key={c.id} className={cn("border-r border-b px-2 py-1.5 group-hover:bg-accent/50", cell.status === "MISSING" && shown === null && "bg-destructive/5")}>
                    <div className="flex items-center gap-1">
                      {readOnly ? (
                        <span className={cn("w-14 px-1 tabular-nums", unreturned && "text-muted-foreground italic")}>{shown ?? "—"}</span>
                      ) : (
                        <input
                          key={`${shown}`}
                          data-r={ri}
                          data-c={ci}
                          defaultValue={shown ?? ""}
                          inputMode="decimal"
                          aria-label={`${row.student.name}, ${c.title}, out of ${c.maxPoints}`}
                          className={cn(
                            "h-8 w-14 rounded-md border border-transparent bg-transparent px-1.5 tabular-nums outline-none hover:border-input focus:border-ring focus:ring-2 focus:ring-ring/40",
                            unreturned && "text-muted-foreground italic",
                          )}
                          onBlur={(e) => save(e.currentTarget, c.id, row.student.id, cell.draftGrade, c.maxPoints)}
                          onKeyDown={(e) => {
                            const el = e.currentTarget;
                            if (e.key === "Enter" || e.key === "ArrowDown") {
                              e.preventDefault();
                              focusCell(ri + 1, ci);
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              focusCell(ri - 1, ci);
                            } else if (e.key === "ArrowRight" && el.selectionStart === el.value.length) {
                              e.preventDefault();
                              focusCell(ri, ci + 1);
                            } else if (e.key === "ArrowLeft" && el.selectionStart === 0 && el.selectionEnd === 0) {
                              e.preventDefault();
                              focusCell(ri, ci - 1);
                            } else if (e.key === "Escape") {
                              el.value = shown === null ? "" : String(shown);
                              el.blur();
                            }
                          }}
                        />
                      )}
                      <span className="text-xs text-muted-foreground">/{c.maxPoints}</span>
                      {canReturn && unreturned && !readOnly && (
                        <button
                          type="button"
                          className="ml-auto rounded p-1 text-primary hover:bg-primary-soft"
                          aria-label={`Return grade to ${row.student.name}`}
                          title="Return this grade"
                          onClick={() => returnGrades(c.id, [row.student.id])}
                        >
                          <Send className="size-3.5" />
                        </button>
                      )}
                    </div>
                    {(hint || unreturned) && (
                      <p className={cn("px-1 text-[11px] leading-tight", unreturned ? "text-muted-foreground" : hint?.className)}>{unreturned ? "Draft — not returned" : hint?.label}</p>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {(
            [
              ["Class average", (c: Column) => (c.stats.average === null ? "—" : `${c.stats.average} (${c.averagePercent}%)`)],
              ["Highest", (c: Column) => c.stats.highest ?? "—"],
              ["Lowest", (c: Column) => c.stats.lowest ?? "—"],
              ["Missing", (c: Column) => c.missing],
            ] as const
          ).map(([label, fn]) => (
            <tr key={label} className="text-xs text-muted-foreground">
              <th scope="row" className="sticky left-0 z-10 border-r border-b bg-surface px-3 py-1.5 text-left font-medium">
                {label}
              </th>
              <td className="border-r border-b bg-surface" />
              {columns.map((c) => (
                <td key={c.id} className="border-r border-b bg-surface px-3 py-1.5 tabular-nums">
                  {fn(c)}
                </td>
              ))}
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  );
}
