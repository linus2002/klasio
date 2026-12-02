"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, MapPin, MessageSquareText, QrCode } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/app/user-avatar";
import { formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveRegisterAction } from "../actions";

type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
type Saved = { status: Status; note: string | null; method: string; checkedInAt: Date | null; locationVerified: boolean | null };

const OPTIONS: { value: Status; label: string; short: string; active: string }[] = [
  { value: "PRESENT", label: "Present", short: "P", active: "bg-success text-white border-success" },
  { value: "LATE", label: "Late", short: "L", active: "bg-warning text-white border-warning" },
  { value: "ABSENT", label: "Absent", short: "A", active: "bg-destructive text-white border-destructive" },
  { value: "EXCUSED", label: "Excused", short: "E", active: "bg-info text-white border-info" },
];

/**
 * Attendance register. Saved marks come from the server (and refresh live as
 * students check in); local edits are kept separately until saved, so live
 * updates never overwrite unsaved changes.
 */
export function Register({ sessionId, students, saved, readOnly }: { sessionId: string; students: { id: string; name: string }[]; saved: Record<string, Saved>; readOnly: boolean }) {
  const router = useRouter();
  const [edits, setEdits] = useState<Record<string, { status?: Status; note?: string }>>({});
  const [notesOpen, setNotesOpen] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const statusOf = (id: string): Status | null => edits[id]?.status ?? saved[id]?.status ?? null;
  const noteOf = (id: string) => edits[id]?.note ?? saved[id]?.note ?? "";
  const dirty = useMemo(
    () =>
      students.filter((s) => {
        const e = edits[s.id];
        if (!e) return false;
        const prev = saved[s.id];
        return (e.status && e.status !== prev?.status) || (e.note !== undefined && e.note !== (prev?.note ?? ""));
      }),
    [edits, saved, students],
  );
  const corrections = dirty.filter((s) => saved[s.id] && edits[s.id]?.status && edits[s.id]!.status !== saved[s.id]!.status);
  const unmarked = students.filter((s) => !statusOf(s.id));
  const counts = OPTIONS.map((o) => ({ ...o, n: students.filter((s) => statusOf(s.id) === o.value).length }));

  function set(id: string, patch: { status?: Status; note?: string }) {
    setEdits((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }

  function save() {
    const records = dirty.flatMap((s) => {
      const st = statusOf(s.id);
      return st ? [{ studentId: s.id, status: st, note: noteOf(s.id) || undefined }] : [];
    });
    if (!records.length) {
      toast.error("Choose a status for the students you changed.");
      return;
    }
    start(async () => {
      const res = await saveRegisterAction({ sessionId, records, reason: corrections.length ? reason : undefined });
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        setEdits({});
        setReason("");
        router.refresh();
      } else toast.error(res.error);
    });
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {counts.map((c) => (
          <span key={c.value} className="rounded-full border px-2.5 py-0.5 text-xs">
            {c.label} <span className="tabular-nums font-medium">{c.n}</span>
          </span>
        ))}
        <span className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground">
          Not marked <span className="tabular-nums font-medium">{unmarked.length}</span>
        </span>
        {!readOnly && unmarked.length > 0 && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => unmarked.forEach((s) => set(s.id, { status: "PRESENT" }))}>
            <CheckCheck /> Mark {unmarked.length} unmarked present
          </Button>
        )}
      </div>

      <ul className="divide-y rounded-xl border bg-card">
        {students.map((s) => {
          const current = statusOf(s.id);
          const prev = saved[s.id];
          const changed = Boolean(edits[s.id]?.status && edits[s.id]!.status !== prev?.status);
          return (
            <li key={s.id} className={cn("grid gap-2 px-3 py-2.5 sm:px-4", changed && "bg-primary-soft/40")}>
              <div className="flex flex-wrap items-center gap-3">
                <UserAvatar name={s.name} id={s.id} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    {prev?.checkedInAt && (
                      <span className="inline-flex items-center gap-1">
                        <QrCode className="size-3" aria-hidden /> Checked in {formatTime(prev.checkedInAt)}
                      </span>
                    )}
                    {prev?.locationVerified && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden /> Location matched
                      </span>
                    )}
                    {changed && prev && <span className="text-primary">Changed from {prev.status.toLowerCase()} — needs a reason</span>}
                    {changed && !prev && <span className="text-primary">Not saved yet</span>}
                  </p>
                </div>
                <div role="radiogroup" aria-label={`Attendance for ${s.name}`} className="flex gap-1">
                  {OPTIONS.map((o) => {
                    const on = current === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={o.label}
                        title={o.label}
                        disabled={readOnly}
                        tabIndex={on || (!current && o.value === "PRESENT") ? 0 : -1}
                        onClick={() => set(s.id, { status: o.value })}
                        onKeyDown={(e) => {
                          const i = OPTIONS.findIndex((x) => x.value === o.value);
                          const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                          if (!next) return;
                          e.preventDefault();
                          const target = OPTIONS[(i + next + OPTIONS.length) % OPTIONS.length]!;
                          set(s.id, { status: target.value });
                          (e.currentTarget.parentElement?.children[OPTIONS.indexOf(target)] as HTMLElement | undefined)?.focus();
                        }}
                        className={cn(
                          "flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-xs font-medium transition-colors disabled:opacity-60",
                          on ? o.active : "hover:bg-accent",
                        )}
                      >
                        <span className="sm:hidden">{o.short}</span>
                        <span className="hidden sm:inline">{o.label}</span>
                      </button>
                    );
                  })}
                  {!readOnly && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Note for ${s.name}`}
                      aria-expanded={Boolean(notesOpen[s.id])}
                      onClick={() => setNotesOpen((n) => ({ ...n, [s.id]: !n[s.id] }))}
                      className={cn(noteOf(s.id) && "text-primary")}
                    >
                      <MessageSquareText />
                    </Button>
                  )}
                </div>
              </div>
              {(notesOpen[s.id] || (readOnly && noteOf(s.id))) && (
                <Input
                  aria-label={`Note for ${s.name}`}
                  value={noteOf(s.id)}
                  readOnly={readOnly}
                  maxLength={300}
                  placeholder="Optional note, e.g. medical appointment"
                  onChange={(e) => set(s.id, { note: e.target.value })}
                  className="sm:ml-11"
                />
              )}
            </li>
          );
        })}
      </ul>

      {!readOnly && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-end gap-3 rounded-xl border bg-card/95 p-3 shadow-sm backdrop-blur">
          {corrections.length > 0 && (
            <div className="grid min-w-60 flex-1 gap-1">
              <label htmlFor="correction-reason" className="text-sm font-medium">
                Reason for {corrections.length} correction{corrections.length === 1 ? "" : "s"}
              </label>
              <Input id="correction-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Student arrived with a pass from the clinic" />
            </div>
          )}
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {dirty.length ? `${dirty.length} unsaved change${dirty.length === 1 ? "" : "s"}` : "All changes saved"}
          </p>
          <div className="ml-auto flex gap-2">
            {dirty.length > 0 && (
              <Button variant="ghost" onClick={() => setEdits({})} disabled={pending}>
                Discard
              </Button>
            )}
            <Button onClick={save} disabled={pending || dirty.length === 0 || (corrections.length > 0 && !reason.trim())}>
              {pending ? "Saving…" : "Save attendance"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
