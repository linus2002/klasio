"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { saveBankAction } from "../actions";

type Bank = { id: string; name: string; description: string | null; subjectId: string | null; visibility: string };

export function BankFormFields({ bank, subjects, canShareInstitution }: { bank?: Bank; subjects: { id: string; name: string; code: string }[]; canShareInstitution: boolean }) {
  return (
    <>
      {bank && <input type="hidden" name="bankId" value={bank.id} />}
      <Field label="Name" name="name">
        <Input id="name" name="name" defaultValue={bank?.name} required />
      </Field>
      <Field label="Description" name="description" optional>
        <Textarea id="description" name="description" rows={2} defaultValue={bank?.description ?? ""} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Subject" name="subjectId" optional>
          <NativeSelect id="subjectId" name="subjectId" defaultValue={bank?.subjectId ?? ""}>
            <option value="">No subject</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Who can use it" name="visibility" hint="Department sharing uses the subject's department, or yours.">
          <NativeSelect id="visibility" name="visibility" defaultValue={bank?.visibility ?? "PRIVATE"}>
            <option value="PRIVATE">Only me</option>
            <option value="DEPARTMENT">My department</option>
            {(canShareInstitution || bank?.visibility === "INSTITUTION") && <option value="INSTITUTION">Everyone at my institution</option>}
          </NativeSelect>
        </Field>
      </div>
    </>
  );
}

export function CreateBankDialog({ subjects, canShareInstitution }: { subjects: { id: string; name: string; code: string }[]; canShareInstitution: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create a question bank</DialogTitle>
            <DialogDescription>Collect reusable questions and share them with colleagues.</DialogDescription>
          </DialogHeader>
          <ActionForm action={saveBankAction} className="grid gap-4" refresh={false}>
            <BankFormFields subjects={subjects} canShareInstitution={canShareInstitution} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Creating…">Create bank</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditBankForm({ bank, subjects, canShareInstitution }: { bank: Bank; subjects: { id: string; name: string; code: string }[]; canShareInstitution: boolean }) {
  return (
    <ActionForm action={saveBankAction} className="grid gap-4" successMessage="Bank updated.">
      <BankFormFields bank={bank} subjects={subjects} canShareInstitution={canShareInstitution} />
      <SubmitButton className="justify-self-start">Save changes</SubmitButton>
    </ActionForm>
  );
}
