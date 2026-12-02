"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionForm, CheckboxField, DateTimeField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import type { QuizExtras } from "../question-types";
import { removeAccommodationAction, setAccommodationAction, updateQuizSettingsAction } from "../actions";

type QuizSettingsValue = {
  isExam: boolean;
  durationMinutes: number | null;
  startsAt: string | null;
  endsAt: string | null;
  attemptsAllowed: number;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  passingScore: number | null;
  negativeMarking: boolean;
  autoSubmit: boolean;
  releaseResults: string;
  showExplanations: boolean;
  extras: QuizExtras;
};

export function QuizSettingsForm({ classworkId, value }: { classworkId: string; value: QuizSettingsValue }) {
  const [negative, setNegative] = useState(value.negativeMarking);
  return (
    <ActionForm action={updateQuizSettingsAction} className="grid gap-5" successMessage="Quiz settings saved.">
      <input type="hidden" name="classworkId" value={classworkId} />
      <CheckboxField name="isExam" label="This is an examination" description="Labels the activity as an exam for students and in analytics." defaultChecked={value.isExam} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Time limit (minutes)" name="durationMinutes" optional hint="Leave empty for no time limit.">
          <Input id="durationMinutes" name="durationMinutes" type="number" min={1} max={600} defaultValue={value.durationMinutes ?? ""} />
        </Field>
        <Field label="Attempts allowed" name="attemptsAllowed">
          <Input id="attemptsAllowed" name="attemptsAllowed" type="number" min={1} max={20} defaultValue={value.attemptsAllowed} />
        </Field>
        <Field label="Opens" name="startsAt" optional>
          <DateTimeField name="startsAt" defaultValue={value.startsAt} />
        </Field>
        <Field label="Closes" name="endsAt" optional hint="Attempts in progress are submitted automatically at this time.">
          <DateTimeField name="endsAt" defaultValue={value.endsAt} />
        </Field>
        <Field label="Passing score (%)" name="passingScore" optional>
          <Input id="passingScore" name="passingScore" type="number" min={0} max={100} defaultValue={value.passingScore ?? ""} />
        </Field>
        <Field label="Grade that counts" name="scorePolicy" hint="Applies when more than one attempt is allowed.">
          <NativeSelect id="scorePolicy" name="scorePolicy" defaultValue={value.extras.scorePolicy}>
            <option value="best">Highest attempt</option>
            <option value="latest">Latest attempt</option>
          </NativeSelect>
        </Field>
        <Field label="Release results" name="releaseResults">
          <NativeSelect id="releaseResults" name="releaseResults" defaultValue={value.releaseResults}>
            <option value="IMMEDIATELY">Immediately after submitting</option>
            <option value="AFTER_DUE">After the due date</option>
            <option value="MANUAL">When I release them</option>
          </NativeSelect>
        </Field>
      </div>

      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-semibold">Questions and grading</legend>
        <CheckboxField name="shuffleQuestions" label="Shuffle question order" defaultChecked={value.shuffleQuestions} />
        <CheckboxField name="shuffleChoices" label="Shuffle answer choices" defaultChecked={value.shuffleChoices} />
        <CheckboxField name="autoSubmit" label="Submit automatically when time runs out" description="If off, students can keep working past the time limit; the overtime is recorded." defaultChecked={value.autoSubmit} />
        <CheckboxField name="showExplanations" label="Show correct answers and explanations when results are released" defaultChecked={value.showExplanations} />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg py-1">
          <input type="checkbox" name="negativeMarking" checked={negative} onChange={(e) => setNegative(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
          <span className="grid gap-0.5">
            <span className="text-sm font-medium">Negative marking</span>
            <span className="text-xs text-muted-foreground">Wrong answers on multiple choice, true or false and all-or-nothing multiple select lose points. Unanswered questions never do, and totals never go below zero.</span>
          </span>
        </label>
        {negative ? (
          <div className="ml-7 grid max-w-xs gap-1.5">
            <label htmlFor="negativeFraction" className="text-sm">
              Deduction (fraction of the question&apos;s points)
            </label>
            <NativeSelect id="negativeFraction" name="negativeFraction" defaultValue={String(value.extras.negativeFraction)}>
              <option value="0.25">One quarter</option>
              <option value="0.33">One third</option>
              <option value="0.5">One half</option>
              <option value="1">The full points</option>
            </NativeSelect>
          </div>
        ) : (
          <input type="hidden" name="negativeFraction" value={value.extras.negativeFraction} />
        )}
      </fieldset>

      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm font-semibold">Integrity controls</legend>
        <p className="mb-1 text-xs text-muted-foreground">
          These are deterrents and records for your review. Browser-based controls can&apos;t prevent or prove cheating, and students are told so before they start.
        </p>
        <CheckboxField name="logVisibilityChanges" label="Record when students leave the quiz tab" defaultChecked={value.extras.logVisibilityChanges} />
        <CheckboxField name="requestFullscreen" label="Ask students to use full screen" defaultChecked={value.extras.requestFullscreen} />
        <CheckboxField name="oneQuestionAtATime" label="Show one question at a time" defaultChecked={value.extras.oneQuestionAtATime} />
        <CheckboxField name="preventBacktracking" label="Don't allow going back to earlier questions" description="Also shows one question at a time." defaultChecked={value.extras.preventBacktracking} />
      </fieldset>

      <SubmitButton className="justify-self-start" pendingLabel="Saving…">
        Save settings
      </SubmitButton>
    </ActionForm>
  );
}

export function Accommodations({
  quizId,
  students,
  accommodations,
}: {
  quizId: string;
  students: { id: string; name: string }[];
  accommodations: { userId: string; name: string; extraMinutes: number; extraAttempts: number; note: string | null }[];
}) {
  const [userId, setUserId] = useState("");
  const [minutes, setMinutes] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [note, setNote] = useState("");
  const set = useServerAction(setAccommodationAction, {
    onSuccess: () => {
      setUserId("");
      setMinutes(0);
      setAttempts(0);
      setNote("");
    },
  });
  const remove = useServerAction(removeAccommodationAction);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Give individual students extra time or extra attempts, for example as part of a learning support plan. Extra time also extends the closing time for that student.</p>
      {accommodations.length > 0 && (
        <ul className="grid gap-2">
          {accommodations.map((a) => (
            <li key={a.userId} className="flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="font-medium">{a.name}</span>
              <span className="text-muted-foreground">
                +{a.extraMinutes} min · +{a.extraAttempts} attempt{a.extraAttempts === 1 ? "" : "s"}
                {a.note ? ` · ${a.note}` : ""}
              </span>
              <Confirm
                title={`Remove accommodation for ${a.name}?`}
                confirmLabel="Remove"
                onConfirm={() => remove.run({ quizId, userId: a.userId })}
                trigger={(open) => (
                  <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label={`Remove accommodation for ${a.name}`} onClick={open}>
                    <Trash2 />
                  </Button>
                )}
              />
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_7rem_7rem]">
        <div className="grid gap-1.5">
          <label htmlFor="acc-student" className="text-sm font-medium">
            Student
          </label>
          <NativeSelect id="acc-student" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Choose a student</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="acc-min" className="text-sm font-medium">
            Extra minutes
          </label>
          <Input id="acc-min" type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="acc-att" className="text-sm font-medium">
            Extra attempts
          </label>
          <Input id="acc-att" type="number" min={0} max={20} value={attempts} onChange={(e) => setAttempts(Number(e.target.value))} />
        </div>
        <div className="grid gap-1.5 sm:col-span-3">
          <label htmlFor="acc-note" className="text-sm font-medium">
            Note <span className="font-normal text-muted-foreground">(optional, staff only)</span>
          </label>
          <Input id="acc-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button className="justify-self-start sm:col-span-3" disabled={!userId || set.pending} onClick={() => set.run({ quizId, userId, extraMinutes: minutes, extraAttempts: attempts, note })}>
          Save accommodation
        </Button>
      </div>
    </div>
  );
}
