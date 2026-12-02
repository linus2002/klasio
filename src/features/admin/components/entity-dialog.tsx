"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, DateTimeField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import type { ActionResult } from "@/lib/action-result";
import { deleteAcademicEntityAction } from "../academics-actions";

export type FieldDef =
  | { type: "text" | "textarea"; name: string; label: string; optional?: boolean; placeholder?: string }
  | { type: "number"; name: string; label: string; optional?: boolean; step?: number }
  | { type: "date"; name: string; label: string }
  | { type: "select"; name: string; label: string; optional?: boolean; options: { value: string; label: string }[] }
  | { type: "checkbox"; name: string; label: string; description?: string };

type Values = Record<string, string | number | boolean | Date | null | undefined>;

/** Create/edit dialog generated from a field list, bound to a server action. */
export function EntityDialog({
  title,
  action,
  fields,
  values,
  hidden,
  triggerLabel,
}: {
  title: string;
  action: (state: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;
  fields: FieldDef[];
  values?: Values;
  hidden?: Record<string, string>;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const editing = Boolean(values?.id);
  return (
    <>
      {editing ? (
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit ${String(values?.name ?? "")}`}>
          <Pencil />
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus /> {triggerLabel ?? "Add"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <ActionForm action={action} className="grid gap-4" onSuccess={() => setOpen(false)}>
            {values?.id ? <input type="hidden" name="id" value={String(values.id)} /> : null}
            {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            {fields.map((f) => {
              const v = values?.[f.name];
              const id = `ent-${f.name}`;
              switch (f.type) {
                case "checkbox":
                  return <CheckboxField key={f.name} name={f.name} label={f.label} description={f.description} defaultChecked={Boolean(v)} />;
                case "date":
                  return (
                    <Field key={f.name} label={f.label} name={f.name}>
                      <DateTimeField name={f.name} id={id} dateOnly defaultValue={(v as Date | string | null) ?? null} />
                    </Field>
                  );
                case "select":
                  return (
                    <Field key={f.name} label={f.label} name={f.name} optional={f.optional}>
                      <NativeSelect id={id} name={f.name} defaultValue={(v as string) ?? ""}>
                        {f.optional && <option value="">None</option>}
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </NativeSelect>
                    </Field>
                  );
                case "textarea":
                  return (
                    <Field key={f.name} label={f.label} name={f.name} optional={f.optional}>
                      <Textarea id={id} name={f.name} rows={3} defaultValue={(v as string) ?? ""} />
                    </Field>
                  );
                case "number":
                  return (
                    <Field key={f.name} label={f.label} name={f.name} optional={f.optional}>
                      <Input id={id} name={f.name} type="number" step={f.step ?? 1} defaultValue={v === null || v === undefined ? "" : String(v)} />
                    </Field>
                  );
                default:
                  return (
                    <Field key={f.name} label={f.label} name={f.name} optional={f.optional}>
                      <Input id={id} name={f.name} defaultValue={(v as string) ?? ""} placeholder={f.placeholder} />
                    </Field>
                  );
              }
            })}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DeleteEntityButton({ kind, id, name }: { kind: "year" | "term" | "department" | "program" | "subject" | "section" | "scale"; id: string; name: string }) {
  const { run } = useServerAction(deleteAcademicEntityAction);
  return (
    <Confirm
      title={`Delete ${name}?`}
      description="Linked records keep existing but lose this reference. This can't be undone."
      confirmLabel="Delete"
      onConfirm={() => run({ kind, id })}
      trigger={(open) => (
        <Button variant="ghost" size="icon-sm" onClick={open} aria-label={`Delete ${name}`}>
          <Trash2 />
        </Button>
      )}
    />
  );
}
