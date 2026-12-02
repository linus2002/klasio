"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { createEnrollmentAction, decideEnrollmentAction, placeEnrollmentAction } from "../enrollment-actions";

type Opt = { id: string; name: string };
export type PlacementOptions = { years: Opt[]; programs: Opt[]; sections: (Opt & { full: boolean })[] };

function PlacementFields({ options, defaults }: { options: PlacementOptions; defaults?: { academicYearId?: string | null; programId?: string | null; sectionId?: string | null } }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="School year" name="academicYearId" optional>
        <NativeSelect id="academicYearId" name="academicYearId" defaultValue={defaults?.academicYearId ?? ""}>
          <option value="">None</option>
          {options.years.map((y) => (
            <option key={y.id} value={y.id}>
              {y.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Program" name="programId" optional>
        <NativeSelect id="programId" name="programId" defaultValue={defaults?.programId ?? ""}>
          <option value="">None</option>
          {options.programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Section" name="sectionId" optional>
        <NativeSelect id="sectionId" name="sectionId" defaultValue={defaults?.sectionId ?? ""}>
          <option value="">None</option>
          {options.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.full ? " (full)" : ""}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </div>
  );
}

export function CreateEnrollmentDialog({ students, options }: { students: { id: string; name: string; externalId: string | null }[]; options: PlacementOptions }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New enrollment
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New enrollment</DialogTitle>
            <DialogDescription>The enrollment starts as pending until approved.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createEnrollmentAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <Field label="Student" name="studentId">
              <NativeSelect id="studentId" name="studentId" defaultValue="" required>
                <option value="" disabled>
                  Choose a student
                </option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.externalId ? ` (${s.externalId})` : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <PlacementFields options={options} />
            <Field label="Notes" name="notes" optional>
              <Textarea id="notes" name="notes" rows={2} />
            </Field>
            <DialogFooter>
              <SubmitButton>Create enrollment</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EnrollmentRowActions({
  enrollment,
  options,
}: {
  enrollment: { id: string; status: string; studentName: string; academicYearId: string | null; programId: string | null; sectionId: string | null };
  options: PlacementOptions;
}) {
  const [dialog, setDialog] = useState<"APPROVED" | "REJECTED" | "WITHDRAWN" | "place" | null>(null);
  const active = enrollment.status === "PENDING" || enrollment.status === "APPROVED";
  const labels = { APPROVED: "Approve", REJECTED: "Reject", WITHDRAWN: "Withdraw" } as const;
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {enrollment.status === "PENDING" && (
        <>
          <Button size="xs" onClick={() => setDialog("APPROVED")}>
            Approve
          </Button>
          <Button size="xs" variant="outline" onClick={() => setDialog("REJECTED")}>
            Reject
          </Button>
        </>
      )}
      {active && (
        <Button size="xs" variant="ghost" onClick={() => setDialog("place")}>
          {enrollment.status === "APPROVED" ? "Transfer or edit" : "Edit placement"}
        </Button>
      )}
      {enrollment.status === "APPROVED" && (
        <Button size="xs" variant="ghost" onClick={() => setDialog("WITHDRAWN")}>
          Withdraw
        </Button>
      )}
      <Dialog open={dialog !== null && dialog !== "place"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog && dialog !== "place" ? labels[dialog] : ""} enrollment for {enrollment.studentName}
            </DialogTitle>
            <DialogDescription>The student is notified. Your note is kept in the enrollment history.</DialogDescription>
          </DialogHeader>
          <ActionForm action={decideEnrollmentAction} className="grid gap-4" onSuccess={() => setDialog(null)}>
            <input type="hidden" name="enrollmentId" value={enrollment.id} />
            <input type="hidden" name="decision" value={dialog && dialog !== "place" ? dialog : ""} />
            <Field label="Note" name="note" optional>
              <Textarea id={`note-${enrollment.id}`} name="note" rows={3} />
            </Field>
            <DialogFooter>
              <SubmitButton variant={dialog === "APPROVED" ? "default" : "destructive"}>{dialog && dialog !== "place" ? labels[dialog] : "Save"}</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "place"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Placement for {enrollment.studentName}</DialogTitle>
            <DialogDescription>Changing the section of an approved enrollment is recorded as a transfer.</DialogDescription>
          </DialogHeader>
          <ActionForm action={placeEnrollmentAction} className="grid gap-4" onSuccess={() => setDialog(null)}>
            <input type="hidden" name="enrollmentId" value={enrollment.id} />
            <PlacementFields options={options} defaults={enrollment} />
            <Field label="Note" name="note" optional>
              <Textarea id={`pnote-${enrollment.id}`} name="note" rows={2} />
            </Field>
            <DialogFooter>
              <SubmitButton>Save placement</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </div>
  );
}
