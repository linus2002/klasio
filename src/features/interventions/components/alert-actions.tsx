"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useServerAction } from "@/components/app/use-action";
import { updateAlertAction } from "../actions";

type Status = "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | "DISMISSED";

export function AlertActions({ alertId, status }: { alertId: string; status: Status }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const { run, pending } = useServerAction(updateAlertAction, { onSuccess: () => setOpen(false) });
  const act = (s: Status) => run({ alertId, status: s, note: note.trim() || undefined });
  if (!open) {
    return (
      <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
        {status === "RESOLVED" || status === "DISMISSED" ? "Reopen" : "Record follow-up"}
      </Button>
    );
  }
  return (
    <div className="grid w-full gap-2 rounded-lg border bg-surface p-2">
      <label htmlFor={`note-${alertId}`} className="text-xs font-medium">
        Note (optional)
      </label>
      <Textarea id={`note-${alertId}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Spoke with the student and guardian on Monday" />
      <div className="flex flex-wrap gap-1.5">
        {status === "RESOLVED" || status === "DISMISSED" ? (
          <Button size="xs" disabled={pending} onClick={() => act("OPEN")}>
            Reopen
          </Button>
        ) : (
          <>
            {status === "OPEN" && (
              <Button size="xs" disabled={pending} onClick={() => act("ACKNOWLEDGED")}>
                Following up
              </Button>
            )}
            <Button size="xs" variant="outline" disabled={pending} onClick={() => act("RESOLVED")}>
              Resolved
            </Button>
            <Button size="xs" variant="ghost" disabled={pending} onClick={() => act("DISMISSED")}>
              Dismiss
            </Button>
          </>
        )}
        <Button size="xs" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
