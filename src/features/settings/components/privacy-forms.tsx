"use client";

import { Download } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { useServerAction } from "@/components/app/use-action";
import { cancelDeletionAction, requestDeletionAction } from "../actions";

export function ExportButton() {
  return (
    <a href="/api/privacy/export" className={buttonVariants({ variant: "outline" })} download>
      <Download /> Download my data (JSON)
    </a>
  );
}

export function DeletionForm() {
  return (
    <ActionForm action={requestDeletionAction} className="grid max-w-sm gap-3">
      <Field label="Password" name="password">
        <Input id="del-password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Field label='Type "DELETE" to confirm' name="confirm">
        <Input id="del-confirm" name="confirm" autoComplete="off" required />
      </Field>
      <div>
        <SubmitButton variant="destructive">Schedule account deletion</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CancelDeletionButton() {
  const { run, pending } = useServerAction(cancelDeletionAction);
  return (
    <Button onClick={() => run({})} disabled={pending}>
      Cancel deletion
    </Button>
  );
}
