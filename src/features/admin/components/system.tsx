"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { createInstitutionSystemAction, setInstitutionStatusAction, setPlatformRoleAction } from "../system-actions";

export function CreateInstitutionDialog({ zones }: { zones: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New institution
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New institution</DialogTitle>
            <DialogDescription>The administrator receives an email to set their password (or simply gains access if they already have an account).</DialogDescription>
          </DialogHeader>
          <ActionForm action={createInstitutionSystemAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <Field label="Institution name" name="name">
              <Input id="s-name" name="name" required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" name="type">
                <NativeSelect id="s-type" name="type" defaultValue="K12">
                  <option value="K12">School (K–12)</option>
                  <option value="HIGHER_ED">College or university</option>
                  <option value="TRAINING">Training organisation</option>
                </NativeSelect>
              </Field>
              <Field label="Country" name="country" optional>
                <Input id="s-country" name="country" />
              </Field>
            </div>
            <Field label="Time zone" name="timezone">
              <NativeSelect id="s-timezone" name="timezone" defaultValue="Asia/Manila">
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, " ")}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Administrator name" name="adminName">
                <Input id="s-adminName" name="adminName" required />
              </Field>
              <Field label="Administrator email" name="adminEmail">
                <Input id="s-adminEmail" name="adminEmail" type="email" required />
              </Field>
            </div>
            <DialogFooter>
              <SubmitButton pendingLabel="Creating…">Create institution</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function InstitutionStatusButton({ id, name, status }: { id: string; name: string; status: string }) {
  const { run } = useServerAction(setInstitutionStatusAction);
  const suspend = status === "active";
  return (
    <Confirm
      title={suspend ? `Suspend ${name}?` : `Reactivate ${name}?`}
      description={suspend ? "Members lose access until it is reactivated. No data is deleted." : undefined}
      destructive={suspend}
      confirmLabel={suspend ? "Suspend" : "Reactivate"}
      onConfirm={() => run({ institutionId: id, status: suspend ? "suspended" : "active" })}
      trigger={(open) => (
        <Button size="xs" variant={suspend ? "ghost" : "outline"} onClick={open}>
          {suspend ? "Suspend" : "Reactivate"}
        </Button>
      )}
    />
  );
}

export function PlatformRoleButton({ id, name, isAdmin, isSelf }: { id: string; name: string; isAdmin: boolean; isSelf: boolean }) {
  const { run } = useServerAction(setPlatformRoleAction);
  if (isSelf) return <span className="text-xs text-muted-foreground">You</span>;
  return (
    <Confirm
      title={isAdmin ? `Remove system administrator role from ${name}?` : `Make ${name} a system administrator?`}
      description={isAdmin ? undefined : "System administrators can manage every institution on this platform."}
      destructive={isAdmin}
      confirmLabel={isAdmin ? "Remove role" : "Grant role"}
      onConfirm={() => run({ userId: id, platformRole: isAdmin ? "USER" : "SYSTEM_ADMIN" })}
      trigger={(open) => (
        <Button size="xs" variant="ghost" onClick={open}>
          {isAdmin ? "Remove admin" : "Make admin"}
        </Button>
      )}
    />
  );
}
