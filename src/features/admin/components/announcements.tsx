"use client";

import { useState } from "react";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteAnnouncementAction, publishAnnouncementAction } from "../announcement-actions";

export function NewAnnouncementDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Megaphone /> New announcement
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Institution announcement</DialogTitle>
            <DialogDescription>Recipients get an in-app notification, and email if they opted in for administrative updates.</DialogDescription>
          </DialogHeader>
          <ActionForm action={publishAnnouncementAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <Field label="Title" name="title">
              <Input id="a-title" name="title" required />
            </Field>
            <Field label="Message" name="body">
              <Textarea id="a-body" name="body" rows={5} required />
            </Field>
            <Field label="Audience" name="audience">
              <NativeSelect id="a-audience" name="audience" defaultValue="ALL">
                <option value="ALL">Everyone</option>
                <option value="STAFF">Staff only</option>
                <option value="STUDENTS">Students</option>
                <option value="PARENTS">Parents and guardians</option>
              </NativeSelect>
            </Field>
            <DialogFooter>
              <SubmitButton pendingLabel="Sending…">Publish</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeleteAnnouncementButton({ id }: { id: string }) {
  const { run } = useServerAction(deleteAnnouncementAction);
  return (
    <Confirm
      title="Remove this announcement?"
      description="Notifications already delivered stay in people's inboxes."
      confirmLabel="Remove"
      onConfirm={() => run({ id })}
      trigger={(open) => (
        <Button size="xs" variant="ghost" onClick={open}>
          Remove
        </Button>
      )}
    />
  );
}
