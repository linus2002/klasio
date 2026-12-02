"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, DateTimeField, Field, SubmitButton } from "@/components/app/form";
import { createSessionAction } from "../actions";

export function NewSessionButton({ classroomId }: { classroomId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Take attendance
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New attendance session</DialogTitle>
            <DialogDescription>Create a register for a class meeting. You can mark students yourself or open self check-in.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createSessionAction} className="grid gap-4" refresh={false}>
            <input type="hidden" name="classroomId" value={classroomId} />
            <Field label="Date and time" name="date">
              <DateTimeField name="date" defaultValue={new Date()} required />
            </Field>
            <Field label="Title" name="title" optional>
              <Input id="title" name="title" placeholder="e.g. Lab session" maxLength={120} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Creating…">Create</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
