"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, DateTimeField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { formatTime } from "@/lib/format";
import { checkConflictsAction, findFreeSlotAction, saveEventAction } from "../actions";

export type EventDraft = {
  eventId?: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  location?: string;
  description?: string;
  visibility: "PERSONAL" | "CLASSROOM" | "INSTITUTION";
  classroomId?: string;
  type: "CLASS" | "EXAM" | "EVENT" | "ACTIVITY" | "HOLIDAY" | "REMINDER";
  weekly?: boolean;
  seriesEdit?: boolean;
};

export function EventDialog({
  draft,
  onClose,
  classes,
  canInstitution,
}: {
  draft: EventDraft;
  onClose: () => void;
  classes: { id: string; name: string }[];
  canInstitution: boolean;
}) {
  const [startsAt, setStartsAt] = useState(draft.startsAt);
  const [endsAt, setEndsAt] = useState(draft.endsAt);
  const [allDay, setAllDay] = useState(draft.allDay);
  const [visibility, setVisibility] = useState(draft.visibility);
  const [weekly, setWeekly] = useState(Boolean(draft.weekly));
  const [conflicts, setConflicts] = useState<{ title: string; start: string; end: string }[]>([]);
  const [rev, setRev] = useState(0); // remounts date fields when a suggested slot is applied
  const [finding, setFinding] = useState(false);

  // Non-blocking conflict check whenever the timed range changes.
  useEffect(() => {
    if (allDay || !startsAt || !endsAt) {
      setConflicts([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await checkConflictsAction({ startsAt, endsAt, excludeEventId: draft.eventId });
      if (res.ok) setConflicts(res.data);
    }, 300);
    return () => clearTimeout(t);
  }, [startsAt, endsAt, allDay, draft.eventId]);

  async function findSlot() {
    if (!startsAt) return;
    setFinding(true);
    const s = new Date(startsAt);
    const minutes = Math.max(15, Math.round((new Date(endsAt).getTime() - s.getTime()) / 60_000) || 60);
    const dayStart = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 7, 0);
    const dayEnd = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 19, 0);
    const res = await findFreeSlotAction({ dayStart: dayStart.toISOString(), dayEnd: dayEnd.toISOString(), minutes });
    setFinding(false);
    if (!res.ok) return toast.error(res.error);
    if (!res.data) return toast.info(res.message ?? "No free slot found that day.");
    setStartsAt(res.data.start);
    setEndsAt(res.data.end);
    setRev((r) => r + 1);
    toast.success(`Free at ${formatTime(res.data.start)} – ${formatTime(res.data.end)}`);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{draft.eventId ? "Edit event" : "New event"}</DialogTitle>
          {draft.seriesEdit && <DialogDescription>Changes apply to every occurrence of this repeating event.</DialogDescription>}
        </DialogHeader>
        <ActionForm action={saveEventAction} className="grid gap-4" onSuccess={onClose}>
          {draft.eventId && <input type="hidden" name="eventId" value={draft.eventId} />}
          <Field label="Title" name="title">
            <Input id="title" name="title" defaultValue={draft.title} required autoFocus />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="allDay" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            All day
          </label>
          <div className="grid gap-4 sm:grid-cols-2" key={`${rev}-${allDay}`}>
            <Field label={allDay ? "First day" : "Starts"} name="startsAt">
              <DateTimeField name="startsAt" defaultValue={startsAt} dateOnly={allDay} required onChange={setStartsAt} />
            </Field>
            <Field label={allDay ? "Last day" : "Ends"} name="endsAt">
              <DateTimeField name="endsAt" defaultValue={endsAt} dateOnly={allDay} required onChange={setEndsAt} />
            </Field>
          </div>
          {!allDay && (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={findSlot} disabled={finding}>
                <Wand2 /> {finding ? "Looking…" : "Find a free slot that day"}
              </Button>
              <span className="text-xs text-muted-foreground">Searches 7:00–19:00 for a gap as long as this event.</span>
            </div>
          )}
          {conflicts.length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="status">
              <p className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="size-4 text-warning" aria-hidden /> Overlaps with {conflicts.length === 1 ? "another item" : `${conflicts.length} items`}
              </p>
              <ul className="mt-1 text-xs text-muted-foreground">
                {conflicts.slice(0, 4).map((c, i) => (
                  <li key={i}>
                    {c.title} · {formatTime(c.start)} – {formatTime(c.end)}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">You can still save the event.</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Type" name="type">
              <NativeSelect id="type" name="type" defaultValue={draft.type}>
                <option value="EVENT">Event</option>
                <option value="CLASS">Class session</option>
                <option value="EXAM">Examination</option>
                <option value="ACTIVITY">School activity</option>
                <option value="HOLIDAY">Holiday</option>
                <option value="REMINDER">Reminder</option>
              </NativeSelect>
            </Field>
            <Field label="Who can see it" name="visibility">
              <NativeSelect id="visibility" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as EventDraft["visibility"])}>
                <option value="PERSONAL">Only me</option>
                {classes.length > 0 && <option value="CLASSROOM">A class I teach</option>}
                {canInstitution && <option value="INSTITUTION">Everyone in the institution</option>}
              </NativeSelect>
            </Field>
          </div>
          {visibility === "CLASSROOM" && (
            <Field label="Class" name="classroomId">
              <NativeSelect id="classroomId" name="classroomId" defaultValue={draft.classroomId ?? classes[0]?.id}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label="Location" name="location" optional>
            <Input id="location" name="location" defaultValue={draft.location} />
          </Field>
          <Field label="Description" name="description" optional>
            <Textarea id="description" name="description" rows={3} defaultValue={draft.description} />
          </Field>
          <div className="grid gap-3 rounded-lg border p-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="weekly" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Repeat every week
            </label>
            {weekly && (
              <Field label="Repeat until" name="until" optional>
                <DateTimeField name="until" dateOnly />
              </Field>
            )}
          </div>
          <Field label="Reminder" name="remindMinutes" hint="Reminders are delivered as notifications when automations are enabled.">
            <NativeSelect id="remindMinutes" name="remindMinutes" defaultValue="">
              <option value="">No reminder</option>
              <option value="10">10 minutes before</option>
              <option value="30">30 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="1440">1 day before</option>
            </NativeSelect>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton pendingLabel="Saving…">{draft.eventId ? "Save changes" : "Add event"}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
