"use client";

import { useMemo, useState } from "react";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { awardBadgeAction } from "../actions";

type ClassOption = { id: string; name: string; students: { id: string; name: string }[] };

export function AwardBadgeForm({ classes, badges }: { classes: ClassOption[]; badges: { id: string; name: string; manual: boolean }[] }) {
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const students = useMemo(() => classes.find((c) => c.id === classId)?.students ?? [], [classes, classId]);
  return (
    <ActionForm action={awardBadgeAction} className="grid gap-3" resetOnSuccess>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Class" name="classroomId">
          <NativeSelect id="classroomId" name="classroomId" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Student" name="studentId">
          <NativeSelect id="studentId" name="studentId" key={classId}>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Badge" name="achievementId">
          <NativeSelect id="achievementId" name="achievementId">
            {badges.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.manual ? "" : " (normally automatic)"}
              </option>
            ))}
          </NativeSelect>
        </Field>
      </div>
      <Field label="Note to the student" name="note" optional>
        <Input id="note" name="note" maxLength={300} placeholder="What did they do well?" />
      </Field>
      <div>
        <SubmitButton pendingLabel="Awarding…" disabled={!students.length}>
          Award badge
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
