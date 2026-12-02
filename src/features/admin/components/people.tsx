"use client";

import { useState } from "react";
import { MoreHorizontal, Upload, UserPlus } from "lucide-react";
import type { InstitutionRole } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { ROLE_LABELS } from "@/server/authz/permissions";
import {
  addPersonAction,
  importPeopleAction,
  linkGuardianAction,
  resendSetupAction,
  setMembershipStatusAction,
  setRolesAction,
  unlinkGuardianAction,
  updateMemberDetailsAction,
} from "../people-actions";

const ROLES = Object.keys(ROLE_LABELS) as InstitutionRole[];
type Dept = { id: string; name: string };

function RoleCheckboxes({ defaults = [], privileged }: { defaults?: InstitutionRole[]; privileged: boolean }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-sm font-medium">Roles</legend>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {ROLES.filter((r) => privileged || (r !== "INSTITUTION_ADMIN" && r !== "REGISTRAR")).map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="roles[]" value={r} defaultChecked={defaults.includes(r)} className="size-4 accent-[var(--primary)]" />
            {ROLE_LABELS[r]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AddPersonDialog({ departments, privileged }: { departments: Dept[]; privileged: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus /> Add person
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add a person</DialogTitle>
            <DialogDescription>New people get an email to set their password. Existing Klasio users are added with the selected roles.</DialogDescription>
          </DialogHeader>
          <ActionForm action={addPersonAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" name="name">
                <Input id="name" name="name" required />
              </Field>
              <Field label="Email" name="email">
                <Input id="email" name="email" type="email" required />
              </Field>
            </div>
            <RoleCheckboxes defaults={["STUDENT"]} privileged={privileged} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Student or employee ID" name="externalId" optional>
                <Input id="externalId" name="externalId" />
              </Field>
              <Field label="Job title" name="title" optional>
                <Input id="title" name="title" />
              </Field>
              <Field label="Department" name="departmentId" optional>
                <NativeSelect id="departmentId" name="departmentId" defaultValue="">
                  <option value="">None</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Adding…">Add person</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

type ImportResult = { line: number; email: string; status: "added" | "updated" | "error"; message: string };

export function ImportDialog() {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Upload /> Import CSV
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setResults(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import people</DialogTitle>
            <DialogDescription>
              Paste CSV with the columns <code>name,email,role,externalId</code>. Roles: student, teacher, ta, parent{" "}
              {"(registrar and admin require an administrator)"}. Up to 500 rows.
            </DialogDescription>
          </DialogHeader>
          {results ? (
            <div className="grid gap-3">
              <div className="max-h-80 overflow-y-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-left">
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Row</th>
                      <th className="px-3 py-1.5 font-medium">Email</th>
                      <th className="px-3 py-1.5 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {results.map((r) => (
                      <tr key={r.line}>
                        <td className="px-3 py-1.5 tabular-nums">{r.line}</td>
                        <td className="px-3 py-1.5">{r.email || "—"}</td>
                        <td className={r.status === "error" ? "px-3 py-1.5 text-destructive" : "px-3 py-1.5"}>{r.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setResults(null)}>
                  Import more
                </Button>
                <Button onClick={() => setOpen(false)}>Done</Button>
              </DialogFooter>
            </div>
          ) : (
            <ActionForm action={importPeopleAction} className="grid gap-3" onSuccess={(d) => setResults(d as ImportResult[])}>
              <Field label="CSV" name="csv">
                <Textarea id="csv" name="csv" rows={10} className="font-mono text-xs" placeholder={"name,email,role,externalId\nJuan Dela Cruz,juan@example.com,student,S-2026-100"} required />
              </Field>
              <DialogFooter>
                <SubmitButton pendingLabel="Importing…">Import</SubmitButton>
              </DialogFooter>
            </ActionForm>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export type PersonView = {
  id: string;
  name: string;
  email: string;
  roles: InstitutionRole[];
  status: "ACTIVE" | "SUSPENDED";
  invited: boolean;
  externalId: string | null;
  title: string | null;
  departmentId: string | null;
};

export function PersonActions({ person, departments, privileged, isSelf }: { person: PersonView; departments: Dept[]; privileged: boolean; isSelf: boolean }) {
  const [dialog, setDialog] = useState<"roles" | "details" | null>(null);
  const status = useServerAction(setMembershipStatusAction);
  const resend = useServerAction(resendSetupAction);
  const canTouch = privileged || !person.roles.some((r) => r === "INSTITUTION_ADMIN" || r === "REGISTRAR");
  return (
    <>
      <Confirm
        title={person.status === "ACTIVE" ? `Suspend ${person.name}?` : `Restore access for ${person.name}?`}
        description={person.status === "ACTIVE" ? "They won't be able to access this institution until restored. Their records are kept." : undefined}
        destructive={person.status === "ACTIVE"}
        confirmLabel={person.status === "ACTIVE" ? "Suspend" : "Restore"}
        onConfirm={() => status.run({ userId: person.id, status: person.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" })}
        trigger={(open) => (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${person.name}`} disabled={!canTouch} />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => setDialog("roles")}>Edit roles</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("details")}>Edit details</DropdownMenuItem>
              {person.invited && <DropdownMenuItem onClick={() => resend.run({ userId: person.id })}>Resend setup email</DropdownMenuItem>}
              {!isSelf && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant={person.status === "ACTIVE" ? "destructive" : "default"} onClick={open}>
                    {person.status === "ACTIVE" ? "Suspend access" : "Restore access"}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />
      <Dialog open={dialog === "roles"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Roles for {person.name}</DialogTitle>
          </DialogHeader>
          <ActionForm
            action={async (prev, fd) => {
              const roles = fd.getAll("roles[]") as InstitutionRole[];
              return setRolesAction({ userId: person.id, roles });
            }}
            className="grid gap-4"
            onSuccess={() => setDialog(null)}
          >
            <RoleCheckboxes defaults={person.roles} privileged={privileged} />
            <DialogFooter>
              <SubmitButton>Save roles</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "details"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Details for {person.name}</DialogTitle>
          </DialogHeader>
          <ActionForm action={updateMemberDetailsAction} className="grid gap-4" onSuccess={() => setDialog(null)}>
            <input type="hidden" name="userId" value={person.id} />
            <Field label="Student or employee ID" name="externalId" optional>
              <Input id="d-externalId" name="externalId" defaultValue={person.externalId ?? ""} />
            </Field>
            <Field label="Job title" name="title" optional>
              <Input id="d-title" name="title" defaultValue={person.title ?? ""} />
            </Field>
            <Field label="Department" name="departmentId" optional>
              <NativeSelect id="d-departmentId" name="departmentId" defaultValue={person.departmentId ?? ""}>
                <option value="">None</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function GuardianLinkForm({ students }: { students: { id: string; name: string; externalId: string | null }[] }) {
  return (
    <ActionForm action={linkGuardianAction} className="grid gap-3 sm:grid-cols-[1fr_1fr_160px_auto] sm:items-end" resetOnSuccess>
      <Field label="Guardian email" name="guardianEmail" hint="New guardians receive a setup email.">
        <Input id="guardianEmail" name="guardianEmail" type="email" required />
      </Field>
      <Field label="Student" name="studentId">
        <NativeSelect id="studentId" name="studentId" required defaultValue="">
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
      <Field label="Relationship" name="relationship">
        <Input id="relationship" name="relationship" defaultValue="Guardian" required />
      </Field>
      <SubmitButton>Connect</SubmitButton>
    </ActionForm>
  );
}

export function UnlinkGuardianButton({ linkId, label }: { linkId: string; label: string }) {
  const { run } = useServerAction(unlinkGuardianAction);
  return (
    <Confirm
      title={`Disconnect ${label}?`}
      description="The guardian will no longer see this student's progress."
      confirmLabel="Disconnect"
      onConfirm={() => run({ linkId })}
      trigger={(open) => (
        <Button size="xs" variant="ghost" onClick={open}>
          Disconnect
        </Button>
      )}
    />
  );
}
