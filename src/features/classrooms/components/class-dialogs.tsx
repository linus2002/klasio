"use client";

import { useState } from "react";
import { Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { COVER_COLORS, coverClass } from "@/config/cover";
import { cn } from "@/lib/utils";
import { createClassroomAction, joinByCodeAction } from "../actions";

type Options = { subjects: { id: string; name: string; code: string }[]; terms: { id: string; label: string; current: boolean }[] };

export function ColorPicker({ defaultValue = "blue" }: { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Color</legend>
      <input type="hidden" name="coverColor" value={value} />
      <div className="flex flex-wrap gap-2">
        {COVER_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setValue(c)}
            aria-label={c}
            aria-pressed={value === c}
            className={cn("size-7 rounded-full ring-offset-2 ring-offset-background transition", coverClass(c), value === c && "ring-2 ring-foreground")}
          />
        ))}
      </div>
    </fieldset>
  );
}

export function CreateClassDialog({ options, defaultOpen = false }: { options: Options; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Create class
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create a class</DialogTitle>
            <DialogDescription>You can change any of these details later in class settings.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createClassroomAction} className="grid gap-4" refresh={false}>
            <Field label="Class name" name="name">
              <Input id="name" name="name" required autoFocus placeholder="e.g. General Biology 1" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Section" name="section" optional>
                <Input id="section" name="section" placeholder="e.g. Grade 11 — Rizal" />
              </Field>
              <Field label="Room" name="room" optional>
                <Input id="room" name="room" />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Subject" name="subjectId" optional>
                <NativeSelect id="subjectId" name="subjectId" defaultValue="">
                  <option value="">No subject</option>
                  {options.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Term" name="termId" optional>
                <NativeSelect id="termId" name="termId" defaultValue={options.terms.find((t) => t.current)?.id ?? ""}>
                  <option value="">No term</option>
                  {options.terms.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" rows={3} />
            </Field>
            <ColorPicker />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Creating…">Create class</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function JoinClassDialog({ variant = "outline", defaultOpen = false }: { variant?: "outline" | "default"; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <UserPlus /> Join class
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join a class</DialogTitle>
            <DialogDescription>Ask your teacher for the class code, then enter it here.</DialogDescription>
          </DialogHeader>
          <ActionForm action={joinByCodeAction} className="grid gap-4" refresh={false}>
            <Field label="Class code" name="code" hint="5–8 letters or numbers, no spaces.">
              <Input id="code" name="code" required autoFocus autoComplete="off" className="text-base tracking-widest" maxLength={10} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Joining…">Join</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
