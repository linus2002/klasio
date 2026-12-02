"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/app/status-badge";
import { useServerAction } from "@/components/app/use-action";
import { UserAvatar } from "@/components/app/user-avatar";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { StudentWorkRow } from "@/features/classwork/queries";
import { returnManyAction, setDraftGradeAction } from "../actions";

export function StudentWorkList({
  classworkId,
  classroomId,
  rows,
  counts,
  maxPoints,
  offline,
  canReturn = false,
}: {
  classworkId: string;
  classroomId: string;
  rows: StudentWorkRow[];
  counts: { assigned: number; turnedIn: number; missing: number; returned: number };
  maxPoints: number | null;
  offline: boolean;
  /** Teaching assistants can enter draft grades but only teachers return them. */
  canReturn?: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"all" | "turned_in" | "missing" | "not_returned">("all");
  const ret = useServerAction(returnManyAction, { onSuccess: () => setSelected(new Set()) });

  const visible = rows.filter((r) =>
    filter === "all"
      ? true
      : filter === "turned_in"
        ? ["SUBMITTED", "LATE", "GRADED", "RETURNED"].includes(r.status)
        : filter === "missing"
          ? r.status === "MISSING"
          : !r.returned,
  );
  const returnable = (r: StudentWorkRow) => offline || ["SUBMITTED", "LATE", "GRADED", "RETURNED", "MISSING", "RESUBMISSION_REQUESTED"].includes(r.status);
  const toggle = (id: string) => setSelected((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set(s).add(id)));

  return (
    <section aria-label="Student work" className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">Student work</h2>
        <dl className="flex gap-5 text-sm">
          <Count label="Turned in" value={counts.turnedIn} />
          <Count label="Assigned" value={counts.assigned} />
          <Count label="Missing" value={counts.missing} tone={counts.missing ? "text-destructive" : undefined} />
          <Count label="Returned" value={counts.returned} />
        </dl>
      </header>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        {(
          [
            ["all", "All"],
            ["turned_in", "Turned in"],
            ["missing", "Missing"],
            ["not_returned", "Not returned"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={cn("rounded-full px-3 py-1 text-xs", filter === k ? "bg-primary-soft font-medium text-primary" : "text-muted-foreground hover:bg-accent")}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {selected.size > 0 && <span className="text-xs text-muted-foreground">{selected.size} selected</span>}
          {canReturn && (
            <Button size="sm" disabled={selected.size === 0 || ret.pending} onClick={() => ret.run({ classworkId, studentIds: [...selected] })}>
              Return
            </Button>
          )}
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-muted-foreground">No students match this filter.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-4 py-2 font-medium">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    className="size-4 accent-[var(--primary)]"
                    checked={visible.length > 0 && visible.filter(returnable).every((r) => selected.has(r.student.id))}
                    onChange={(e) => setSelected(e.target.checked ? new Set(visible.filter(returnable).map((r) => r.student.id)) : new Set())}
                  />
                </th>
                <th className="px-2 py-2 font-medium">Student</th>
                <th className="px-2 py-2 font-medium">Status</th>
                {!offline && <th className="hidden px-2 py-2 font-medium md:table-cell">Turned in</th>}
                {maxPoints !== null && <th className="px-2 py-2 font-medium">Grade</th>}
                <th className="hidden px-2 py-2 font-medium lg:table-cell">Similarity</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.student.id} className="border-b last:border-0 hover:bg-accent/50">
                  <td className="px-4 py-2">
                    <input
                      type="checkbox"
                      aria-label={`Select ${r.student.name}`}
                      className="size-4 accent-[var(--primary)]"
                      disabled={!returnable(r)}
                      checked={selected.has(r.student.id)}
                      onChange={() => toggle(r.student.id)}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <Link href={`/classes/${classroomId}/classwork/${classworkId}/grade/${r.student.id}`} className="flex items-center gap-2 hover:underline">
                      <UserAvatar name={r.student.name} id={r.student.id} size="xs" />
                      {r.student.name}
                    </Link>
                  </td>
                  <td className="px-2 py-2">
                    <StatusBadge status={r.status} />
                  </td>
                  {!offline && <td className="hidden px-2 py-2 text-xs text-muted-foreground md:table-cell">{r.submittedAt ? formatDateTime(r.submittedAt) : "—"}</td>}
                  {maxPoints !== null && (
                    <td className="px-2 py-2">
                      <GradeInput classworkId={classworkId} studentId={r.student.id} initial={r.draftGrade ?? r.grade} max={maxPoints} returned={r.returned} studentName={r.student.name} />
                    </td>
                  )}
                  <td className="hidden px-2 py-2 text-xs lg:table-cell">
                    {r.similarity === null ? <span className="text-muted-foreground">—</span> : <span className={cn(r.similarity >= 0.4 && "font-medium text-warning")}>{Math.round(r.similarity * 100)}% overlap</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.some((r) => r.similarity !== null) && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Similarity shows word overlap with classmates&apos; responses. Shared prompts, quotations and templates also overlap — treat it as a prompt to read closely, never as proof of misconduct.
        </p>
      )}
    </section>
  );
}

function Count({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("font-semibold tabular-nums", tone)}>{value}</dd>
    </div>
  );
}

function GradeInput({ classworkId, studentId, initial, max, returned, studentName }: { classworkId: string; studentId: string; initial: number | null; max: number; returned: boolean; studentName: string }) {
  const [value, setValue] = useState(initial?.toString() ?? "");
  const [saved, setSaved] = useState(initial?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  async function commit() {
    if (value === saved) return;
    const grade = value.trim() === "" ? null : Number(value);
    if (grade !== null && (Number.isNaN(grade) || grade < 0)) {
      toast.error("Enter a number.");
      setValue(saved);
      return;
    }
    setBusy(true);
    const res = await setDraftGradeAction({ classworkId, studentId, grade });
    setBusy(false);
    if (res.ok) setSaved(value);
    else {
      toast.error(res.error);
      setValue(saved);
    }
  }
  return (
    <span className="inline-flex items-center gap-1">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        inputMode="decimal"
        aria-label={`Grade for ${studentName}`}
        className={cn("h-7 w-16 rounded-md border bg-transparent px-1.5 text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50", busy && "opacity-60")}
      />
      <span className="text-xs text-muted-foreground">/{max}</span>
      {!returned && value !== "" && <span className="text-[10px] text-muted-foreground">draft</span>}
    </span>
  );
}
