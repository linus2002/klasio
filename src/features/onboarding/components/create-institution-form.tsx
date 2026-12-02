"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { createInstitutionAction } from "../actions";

export function CreateInstitutionForm({ zones }: { zones: string[] }) {
  const [tz, setTz] = useState("UTC");
  useEffect(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zones.includes(local)) setTz(local);
  }, [zones]);
  return (
    <ActionForm action={createInstitutionAction} className="grid gap-4" refresh={false}>
      <Field label="Institution name" name="name">
        <Input id="name" name="name" required placeholder="e.g. Riverside High School" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Type" name="type">
          <NativeSelect id="type" name="type" defaultValue="K12">
            <option value="K12">School (K–12)</option>
            <option value="HIGHER_ED">College or university</option>
            <option value="TRAINING">Training organisation</option>
          </NativeSelect>
        </Field>
        <Field label="Country" name="country" optional>
          <Input id="country" name="country" placeholder="e.g. Philippines" />
        </Field>
      </div>
      <Field label="Time zone" name="timezone">
        <NativeSelect id="timezone" name="timezone" value={tz} onChange={(e) => setTz(e.target.value)}>
          {["UTC", ...zones.filter((z) => z !== "UTC")].map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <CheckboxField name="alsoTeach" label="I also teach" description="Adds a teacher role so you can create classes yourself." defaultChecked />
      <div>
        <SubmitButton pendingLabel="Creating…">Create institution</SubmitButton>
      </div>
    </ActionForm>
  );
}
