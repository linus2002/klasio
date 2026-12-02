"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { ClassworkType } from "@prisma/client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, CheckboxField, DateTimeField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { AttachmentPicker } from "@/components/app/attachments";
import type { AttachmentView } from "@/lib/attachments";
import { saveClassworkAction } from "../actions";
import type { FormOptions } from "../queries";
import { TYPE_LABELS } from "./type-icon";

export type ClassworkInitial = {
  id: string;
  type: ClassworkType;
  title: string;
  instructions: string;
  topicId: string | null;
  maxPoints: number | null;
  gradeCategoryId: string | null;
  rubricId: string | null;
  dueAt: Date | null;
  allowLate: boolean;
  allowResubmission: boolean;
  assignToAll: boolean;
  assigneeIds: string[];
  status: "DRAFT" | "SCHEDULED" | "PUBLISHED";
  publishAt: Date | null;
  attachments: AttachmentView[];
  question: { kind: "short" | "choice"; choices: string[]; studentsCanReply: boolean };
  peer: { enabled: boolean; reviewersPerSubmission: number; anonymous: boolean; dueAt: string | null };
};

export function ClassworkForm({
  classroomId,
  type,
  options,
  initial,
  defaultTopicId,
}: {
  classroomId: string;
  type: ClassworkType;
  options: FormOptions;
  initial?: ClassworkInitial;
  defaultTopicId?: string;
}) {
  const gradedType = type !== "MATERIAL";
  const [graded, setGraded] = useState(initial ? initial.maxPoints !== null : gradedType);
  const [topic, setTopic] = useState(initial?.topicId ?? defaultTopicId ?? "");
  const [assign, setAssign] = useState(initial && !initial.assignToAll ? "selected" : "all");
  const [mode, setMode] = useState<"now" | "schedule" | "draft">(initial ? (initial.status === "SCHEDULED" ? "schedule" : initial.status === "DRAFT" ? "draft" : "now") : "now");
  const [rubricId, setRubricId] = useState(initial?.rubricId ?? "");
  const [points, setPoints] = useState(initial?.maxPoints?.toString() ?? (type === "QUESTION" ? "10" : "100"));
  const [qKind, setQKind] = useState(initial?.question.kind ?? "short");
  const [choices, setChoices] = useState<string[]>(initial?.question.choices.length ? initial.question.choices : ["", ""]);
  const [peerOn, setPeerOn] = useState(initial?.peer.enabled ?? false);
  const published = initial?.status === "PUBLISHED";
  const cancelHref = initial ? `/classes/${classroomId}/classwork/${initial.id}` : `/classes/${classroomId}/classwork`;

  const pickRubric = (id: string) => {
    setRubricId(id);
    const r = options.rubrics.find((x) => x.id === id);
    if (r && r.maxPoints > 0) setPoints(String(r.maxPoints));
  };

  return (
    <ActionForm action={saveClassworkAction} className="grid gap-6 lg:grid-cols-[1fr_320px]" refresh={false}>
      <input type="hidden" name="classroomId" value={classroomId} />
      <input type="hidden" name="type" value={type} />
      {initial && <input type="hidden" name="classworkId" value={initial.id} />}

      <div className="grid content-start gap-5 rounded-xl border bg-card p-5">
        <Field label="Title" name="title">
          <Input id="title" name="title" defaultValue={initial?.title} required autoFocus maxLength={200} />
        </Field>
        <Field label={type === "QUESTION" ? "Question details" : "Instructions"} name="instructions" optional>
          <Textarea id="instructions" name="instructions" rows={7} defaultValue={initial?.instructions} />
        </Field>

        {type === "QUESTION" && (
          <fieldset className="grid gap-3 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Answer format</legend>
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="questionKind" value="short" checked={qKind === "short"} onChange={() => setQKind("short")} className="accent-[var(--primary)]" />
                Short answer
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="questionKind" value="choice" checked={qKind === "choice"} onChange={() => setQKind("choice")} className="accent-[var(--primary)]" />
                Multiple choice
              </label>
            </div>
            {qKind === "choice" && (
              <Field label="Choices" name="choices">
                <div className="grid gap-2">
                  {choices.map((c, i) => (
                    <div key={i} className="flex gap-2">
                      <Input
                        name="choices[]"
                        value={c}
                        aria-label={`Choice ${i + 1}`}
                        onChange={(e) => setChoices((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
                        maxLength={300}
                      />
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove choice ${i + 1}`} disabled={choices.length <= 2} onClick={() => setChoices((p) => p.filter((_, j) => j !== i))}>
                        <X />
                      </Button>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setChoices((p) => [...p, ""])} disabled={choices.length >= 10}>
                    <Plus /> Add choice
                  </Button>
                </div>
              </Field>
            )}
            <CheckboxField name="studentsCanReply" label="Students can see classmates' answers" description="Answers are shown after a student submits their own." defaultChecked={initial?.question.studentsCanReply} />
          </fieldset>
        )}

        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Attachments</span>
          <AttachmentPicker
            initial={(initial?.attachments ?? []).map((a) =>
              a.file
                ? { kind: "FILE" as const, fileId: a.file.id, title: a.file.originalName, size: a.file.size, key: a.id }
                : { kind: a.kind === "VIDEO" ? ("VIDEO" as const) : ("LINK" as const), url: a.url ?? "", title: a.title, key: a.id },
            )}
          />
        </div>

        {type === "ASSIGNMENT" && (
          <fieldset className="grid gap-3 rounded-lg border p-4">
            <legend className="px-1 text-sm font-medium">Peer review</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="peerEnabled" checked={peerOn} onChange={(e) => setPeerOn(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Students review each other&apos;s work after turning in
            </label>
            {peerOn && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Reviewers per submission" name="peerReviewers">
                  <Input id="peerReviewers" name="peerReviewers" type="number" min={1} max={5} defaultValue={initial?.peer.reviewersPerSubmission ?? 2} />
                </Field>
                <Field label="Reviews due" name="peerDueAt" optional>
                  <DateTimeField name="peerDueAt" defaultValue={initial?.peer.dueAt} />
                </Field>
                <div className="sm:col-span-2">
                  <CheckboxField name="peerAnonymous" label="Anonymous reviews" description="Authors won't see who reviewed them. Teachers always can." defaultChecked={initial?.peer.anonymous ?? true} />
                </div>
              </div>
            )}
          </fieldset>
        )}
      </div>

      <aside className="grid content-start gap-4 rounded-xl border bg-card p-5">
        <p className="text-sm text-muted-foreground">{TYPE_LABELS[type]}</p>
        <Field label="Topic" name="topicId">
          <NativeSelect id="topicId" name="topicId" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">No topic</option>
            {options.topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value="__new">Create topic…</option>
          </NativeSelect>
        </Field>
        {topic === "__new" && (
          <Field label="New topic name" name="newTopic">
            <Input id="newTopic" name="newTopic" maxLength={80} required />
          </Field>
        )}

        {gradedType && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="graded" checked={graded} onChange={(e) => setGraded(e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Graded
            </label>
            {graded && (
              <>
                <Field label="Points" name="maxPoints" hint={type === "QUIZ" ? "Usually the total of the quiz question points." : undefined}>
                  <Input id="maxPoints" name="maxPoints" type="number" min={1} max={10000} step="0.5" value={points} onChange={(e) => setPoints(e.target.value)} />
                </Field>
                <Field label="Grade category" name="gradeCategoryId" optional>
                  <NativeSelect id="gradeCategoryId" name="gradeCategoryId" defaultValue={initial?.gradeCategoryId ?? ""}>
                    <option value="">No category</option>
                    {options.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.weight ? ` (${c.weight}%)` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                {type !== "QUIZ" && (
                  <Field label="Rubric" name="rubricId" optional hint={<Link href="/rubrics" className="text-primary hover:underline">Manage rubrics</Link>}>
                    <NativeSelect id="rubricId" name="rubricId" value={rubricId} onChange={(e) => pickRubric(e.target.value)}>
                      <option value="">No rubric</option>
                      {options.rubrics.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} ({r.maxPoints} pts)
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                )}
              </>
            )}
          </>
        )}
        {type !== "MATERIAL" && (
          <Field label="Due" name="dueAt" optional>
            <DateTimeField name="dueAt" defaultValue={initial?.dueAt} />
          </Field>
        )}
        {(type === "ASSIGNMENT" || type === "QUESTION") && (
          <div className="grid gap-1">
            <CheckboxField name="allowLate" label="Accept late work" defaultChecked={initial?.allowLate ?? true} />
            <CheckboxField name="allowResubmission" label="Allow resubmission" defaultChecked={initial?.allowResubmission ?? true} />
          </div>
        )}
        {type === "QUIZ" && (
          <>
            <input type="hidden" name="allowLate" value="on" />
            <input type="hidden" name="allowResubmission" value="on" />
          </>
        )}

        <Field label="Assign to" name="assigneeIds">
          <NativeSelect id="assignToAll" name="assignToAll" value={assign} onChange={(e) => setAssign(e.target.value)}>
            <option value="all">All students</option>
            <option value="selected">Selected students</option>
          </NativeSelect>
        </Field>
        {assign === "selected" && (
          <div className="grid max-h-56 gap-1 overflow-y-auto rounded-lg border p-2">
            {options.students.length === 0 && <p className="text-sm text-muted-foreground">No students in this class yet.</p>}
            {options.students.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="assigneeIds[]" value={s.id} defaultChecked={initial?.assigneeIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                {s.name}
              </label>
            ))}
          </div>
        )}

        {!published ? (
          <Field label="Publishing" name="publishAt">
            <NativeSelect id="publishMode" name="publishMode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="now">Publish now</option>
              <option value="schedule">Schedule</option>
              <option value="draft">Save as draft</option>
            </NativeSelect>
            {mode === "schedule" && <DateTimeField name="publishAt" defaultValue={initial?.publishAt} className="mt-2" />}
          </Field>
        ) : (
          <input type="hidden" name="publishMode" value="now" />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
          <SubmitButton pendingLabel="Saving…">
            {published ? "Save changes" : mode === "now" ? (type === "QUIZ" && !initial ? "Create and add questions" : "Publish") : mode === "schedule" ? "Schedule" : "Save draft"}
          </SubmitButton>
        </div>
      </aside>
    </ActionForm>
  );
}
