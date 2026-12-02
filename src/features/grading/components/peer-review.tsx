"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { AttachmentList } from "@/components/app/attachments";
import { Pill } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { useServerAction } from "@/components/app/use-action";
import { formatDateTime } from "@/lib/format";
import type { AttachmentView } from "@/lib/attachments";
import { hidePeerReviewAction, submitPeerReviewAction } from "../actions";

type Criterion = { id: string; title: string; levels: { id: string; label: string; points: number }[] };

type ToDo = {
  id: string;
  status: string;
  feedback: string | null;
  score: number | null;
  submission: { versions: { textResponse: string | null; attachments: AttachmentView[] }[] };
};

export function PeerReviewsToDo({ reviews, maxPoints, criteria, dueAt }: { reviews: ToDo[]; maxPoints: number | null; criteria: Criterion[]; dueAt: string | null }) {
  if (!reviews.length) return null;
  const done = reviews.filter((r) => r.status === "completed").length;
  return (
    <section aria-label="Peer reviews to complete" className="rounded-xl border bg-card p-4">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Peer reviews to complete</h2>
        <span className="text-xs text-muted-foreground">
          {done}/{reviews.length} done{dueAt ? ` · due ${formatDateTime(dueAt)}` : ""}
        </span>
      </header>
      <ol className="grid gap-4">
        {reviews.map((r, i) => (
          <li key={r.id} className="rounded-lg border p-3">
            <p className="mb-2 text-sm font-medium">Classmate {i + 1}</p>
            {r.submission.versions[0]?.textResponse ? (
              <RichText text={r.submission.versions[0].textResponse} className="max-h-72 overflow-y-auto rounded-md bg-muted/50 p-3" />
            ) : (
              <p className="text-sm text-muted-foreground">No written response.</p>
            )}
            <AttachmentList items={r.submission.versions[0]?.attachments ?? []} className="mt-2" />
            {r.status === "completed" ? (
              <div className="mt-3 rounded-md bg-surface p-3 text-sm">
                <Pill tone="success">Submitted</Pill>
                <RichText text={r.feedback ?? ""} className="mt-2" />
              </div>
            ) : (
              <PeerForm reviewId={r.id} maxPoints={maxPoints} criteria={criteria} />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function PeerForm({ reviewId, maxPoints, criteria }: { reviewId: string; maxPoints: number | null; criteria: Criterion[] }) {
  const [picked, setPicked] = useState<Record<string, number>>({});
  return (
    <ActionForm action={submitPeerReviewAction} className="mt-3 grid gap-3">
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="rubric" value={JSON.stringify(Object.entries(picked).map(([criterionId, points]) => ({ criterionId, points })))} />
      {criteria.map((c) => (
        <div key={c.id} className="grid gap-1">
          <p className="text-sm font-medium">{c.title}</p>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={c.title}>
            {c.levels.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={picked[c.id] === l.points}
                onClick={() => setPicked((p) => ({ ...p, [c.id]: l.points }))}
                className={`rounded-md border px-2 py-1 text-xs ${picked[c.id] === l.points ? "border-primary bg-primary-soft text-primary" : "hover:bg-accent"}`}
              >
                {l.label} · {l.points}
              </button>
            ))}
          </div>
        </div>
      ))}
      <Field label="Feedback for your classmate" name="feedback" hint="Be specific and kind: what works well, and one thing to improve.">
        <Textarea id={`fb-${reviewId}`} name="feedback" rows={4} required />
      </Field>
      {maxPoints !== null && (
        <Field label={`Suggested score (out of ${maxPoints})`} name="score" optional>
          <Input id={`score-${reviewId}`} name="score" type="number" min={0} max={maxPoints} step="0.5" className="w-32" />
        </Field>
      )}
      <SubmitButton className="justify-self-start">Submit review</SubmitButton>
    </ActionForm>
  );
}

export function PeerReviewsReceived({ reviews, anonymous }: { reviews: { id: string; feedback: string | null; score: number | null; reviewer: { name: string } }[]; anonymous: boolean }) {
  if (!reviews.length) return null;
  return (
    <section aria-label="Feedback from classmates" className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 text-base font-semibold">Feedback from classmates</h2>
      <ul className="grid gap-3">
        {reviews.map((r, i) => (
          <li key={r.id} className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">
              {anonymous ? `Reviewer ${i + 1}` : r.reviewer.name}
              {r.score !== null ? ` · suggested ${r.score}` : ""}
            </p>
            <RichText text={r.feedback ?? ""} className="mt-1" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PeerTracking({
  reviews,
}: {
  reviews: { id: string; status: string; feedback: string | null; score: number | null; hiddenByTeacher: boolean; reviewer: { name: string }; submission: { student: { name: string } } }[];
}) {
  const hide = useServerAction(hidePeerReviewAction);
  if (!reviews.length) return null;
  const done = reviews.filter((r) => r.status === "completed").length;
  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer text-sm font-semibold">
        Peer reviews · {done}/{reviews.length} completed
      </summary>
      <ul className="mt-3 grid gap-2">
        {reviews.map((r) => (
          <li key={r.id} className="rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                <span className="font-medium">{r.reviewer.name}</span> → {r.submission.student.name}
              </span>
              <Pill tone={r.status === "completed" ? "success" : "muted"}>{r.status === "completed" ? "Completed" : "Pending"}</Pill>
              {r.hiddenByTeacher && <Pill tone="warning">Hidden</Pill>}
              {r.status === "completed" && (
                <Button size="xs" variant="ghost" className="ml-auto" disabled={hide.pending} onClick={() => hide.run({ reviewId: r.id, hidden: !r.hiddenByTeacher })}>
                  {r.hiddenByTeacher ? "Show to student" : "Hide from student"}
                </Button>
              )}
            </div>
            {r.feedback && <RichText text={r.feedback} className="mt-1 text-muted-foreground" />}
          </li>
        ))}
      </ul>
    </details>
  );
}
