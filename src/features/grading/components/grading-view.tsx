"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { AttachmentList, AttachmentPicker } from "@/components/app/attachments";
import { StatusBadge } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { UserAvatar } from "@/components/app/user-avatar";
import { humanize, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SubmissionStatus } from "@prisma/client";
import type { AttachmentView } from "@/lib/attachments";
import { requestRevisionAction, saveGradeAction } from "../actions";

type Version = { id: string; version: number; textResponse: string | null; submittedAt: Date; isLate: boolean; attachments: AttachmentView[] };
type Rubric = { id: string; title: string; criteria: { id: string; title: string; description: string | null; levels: { id: string; label: string; description: string | null; points: number }[] }[] } | null;

export function GradingView({
  classroom,
  classwork,
  student,
  status,
  submission,
  rubric,
  prevId,
  nextId,
  canReturn,
}: {
  classroom: { id: string };
  classwork: { id: string; title: string; maxPoints: number | null; type: string };
  student: { id: string; name: string };
  status: SubmissionStatus;
  submission: {
    id: string;
    answer: string | null;
    draftGrade: number | null;
    grade: number | null;
    feedback: string | null;
    returnedAt: Date | null;
    versions: Version[];
    feedbackAttachments: AttachmentView[];
    rubricScores: { criterionId: string; levelId: string | null; points: number; comment: string | null }[];
    events: { id: string; type: string; createdAt: Date; actor: { name: string } | null; data: unknown }[];
    similarity: { score: number; matches: unknown }[];
  } | null;
  rubric: Rubric;
  prevId: string | null;
  nextId: string | null;
  canReturn: boolean;
}) {
  const versions = submission?.versions ?? [];
  const [left, setLeft] = useState<string>(versions[1]?.id ?? "");
  const [compare, setCompare] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [scores, setScores] = useState(() =>
    Object.fromEntries((rubric?.criteria ?? []).map((c) => {
      const s = submission?.rubricScores.find((r) => r.criterionId === c.id);
      return [c.id, { levelId: s?.levelId ?? null, points: s?.points ?? null, comment: s?.comment ?? "" }];
    })) as Record<string, { levelId: string | null; points: number | null; comment: string }>,
  );
  const rubricTotal = useMemo(() => Object.values(scores).reduce((sum, s) => sum + (s.points ?? 0), 0), [scores]);
  const rubricComplete = rubric ? rubric.criteria.every((c) => scores[c.id]?.points !== null && scores[c.id]?.points !== undefined) : false;
  const [grade, setGrade] = useState<string>((submission?.draftGrade ?? submission?.grade)?.toString() ?? "");
  const rubricPayload = rubric
    ? JSON.stringify(
        rubric.criteria
          .filter((c) => scores[c.id]?.points !== null && scores[c.id]?.points !== undefined)
          .map((c) => ({ criterionId: c.id, levelId: scores[c.id]!.levelId, points: scores[c.id]!.points!, comment: scores[c.id]!.comment || undefined })),
      )
    : "";
  const latest = versions[0];
  const leftVersion = versions.find((v) => v.id === left);
  const similarity = submission?.similarity[0];
  const matches = (similarity?.matches as { studentName: string; overlap: number }[] | undefined) ?? [];
  const base = `/classes/${classroom.id}/classwork/${classwork.id}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="grid min-w-0 content-start gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <UserAvatar name={student.name} id={student.id} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">{student.name}</h2>
            <StatusBadge status={status} />
          </div>
          <nav className="flex gap-1" aria-label="Other students">
            {prevId ? (
              <Link href={`${base}/grade/${prevId}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Previous student">
                <ChevronLeft />
              </Link>
            ) : (
              <Button variant="outline" size="icon" disabled aria-label="Previous student">
                <ChevronLeft />
              </Button>
            )}
            {nextId ? (
              <Link href={`${base}/grade/${nextId}`} className={buttonVariants({ variant: "outline", size: "icon" })} aria-label="Next student">
                <ChevronRight />
              </Link>
            ) : (
              <Button variant="outline" size="icon" disabled aria-label="Next student">
                <ChevronRight />
              </Button>
            )}
          </nav>
        </div>

        <section className="rounded-xl border bg-card p-4" aria-label="Submitted work">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{latest ? `Version ${latest.version} · ${formatDateTime(latest.submittedAt)}${latest.isLate ? " · late" : ""}` : "Nothing turned in"}</h3>
            {versions.length > 1 && (
              <Button variant="outline" size="sm" onClick={() => setCompare((v) => !v)} aria-pressed={compare}>
                {compare ? "Hide comparison" : "Compare versions"}
              </Button>
            )}
          </div>
          {classwork.type === "QUESTION" && submission?.answer && <p className="mb-3 rounded-lg bg-muted/50 p-3 text-sm">{submission.answer}</p>}
          {!latest && classwork.type !== "OFFLINE" && <p className="text-sm text-muted-foreground">The student hasn&apos;t turned in anything yet. You can still grade and return.</p>}
          {classwork.type === "OFFLINE" && <p className="text-sm text-muted-foreground">Graded activity without online submission.</p>}
          {compare && versions.length > 1 ? (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="min-w-0">
                <NativeSelect value={left} onChange={(e) => setLeft(e.target.value)} aria-label="Version to compare" className="mb-2">
                  {versions.slice(1).map((v) => (
                    <option key={v.id} value={v.id}>
                      Version {v.version} · {formatDateTime(v.submittedAt)}
                    </option>
                  ))}
                </NativeSelect>
                <RichText text={leftVersion?.textResponse || "(no written response)"} className="rounded-lg bg-muted/50 p-3" />
                {leftVersion && <AttachmentList items={leftVersion.attachments} className="mt-2 sm:grid-cols-1" />}
              </div>
              <div className="min-w-0">
                <p className="mb-2 flex h-9 items-center text-sm font-medium">Version {latest!.version} (latest)</p>
                <RichText text={latest!.textResponse || "(no written response)"} className="rounded-lg bg-muted/50 p-3" />
                <AttachmentList items={latest!.attachments} className="mt-2 sm:grid-cols-1" />
              </div>
            </div>
          ) : (
            latest && (
              <>
                {latest.textResponse && classwork.type !== "QUESTION" && <RichText text={latest.textResponse} className="rounded-lg bg-muted/50 p-3" />}
                <AttachmentList items={latest.attachments} className="mt-3" />
              </>
            )
          )}
        </section>

        {similarity && (
          <section className="rounded-xl border bg-card p-4" aria-label="Similarity">
            <h3 className="text-sm font-semibold">Similarity indicator</h3>
            <p className="mt-1 text-xs text-muted-foreground">Word overlap with classmates&apos; responses. An indicator for careful reading — not evidence of misconduct on its own.</p>
            {matches.length === 0 ? (
              <p className="mt-2 text-sm">No overlapping passages found.</p>
            ) : (
              <ul className="mt-2 grid gap-1 text-sm">
                {matches.map((m, i) => (
                  <li key={i} className="flex justify-between">
                    <span>{m.studentName}</span>
                    <span className={cn("tabular-nums", m.overlap >= 0.4 && "font-medium text-warning")}>{Math.round(m.overlap * 100)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {submission && submission.events.length > 0 && (
          <details className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold">Submission history</summary>
            <ol className="mt-3 grid gap-1.5 text-sm">
              {submission.events.map((e) => (
                <li key={e.id} className="flex flex-wrap gap-x-2">
                  <span className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</span>
                  <span>{humanize(e.type)}</span>
                  {e.actor && <span className="text-muted-foreground">by {e.actor.name}</span>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>

      <aside className="grid content-start gap-4">
        <ActionForm action={saveGradeAction} className="grid gap-4 rounded-xl border bg-card p-4">
          <input type="hidden" name="classworkId" value={classwork.id} />
          <input type="hidden" name="studentId" value={student.id} />
          <input type="hidden" name="rubric" value={rubricPayload} />
          <h3 className="text-sm font-semibold">Grade</h3>
          {rubric && (
            <fieldset className="grid gap-3">
              <legend className="mb-1 text-xs text-muted-foreground">{rubric.title}</legend>
              {rubric.criteria.map((c) => (
                <div key={c.id} className="grid gap-1.5">
                  <p className="text-sm font-medium">{c.title}</p>
                  {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                  <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={c.title}>
                    {c.levels.map((l) => {
                      const active = scores[c.id]?.levelId === l.id;
                      return (
                        <button
                          key={l.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          title={l.description ?? undefined}
                          onClick={() => {
                            setScores((s) => ({ ...s, [c.id]: { ...s[c.id]!, levelId: l.id, points: l.points } }));
                            const next = Object.entries({ ...scores, [c.id]: { levelId: l.id, points: l.points, comment: "" } }).reduce((sum, [, v]) => sum + (v.points ?? 0), 0);
                            setGrade(String(next));
                          }}
                          className={cn("rounded-md border px-2 py-1 text-xs", active ? "border-primary bg-primary-soft text-primary" : "hover:bg-accent")}
                        >
                          {l.label} · {l.points}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                Rubric total {rubricTotal}
                {!rubricComplete && " (some criteria not scored)"}
              </p>
            </fieldset>
          )}
          {classwork.maxPoints !== null ? (
            <Field label={`Points (out of ${classwork.maxPoints})`} name="grade">
              <Input id="grade" name="grade" inputMode="decimal" value={grade} onChange={(e) => setGrade(e.target.value)} className="tabular-nums" />
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">Ungraded — you can still give feedback and return.</p>
          )}
          <Field label="Feedback" name="feedback" optional>
            <Textarea id="feedback" name="feedback" rows={5} defaultValue={submission?.feedback ?? ""} />
          </Field>
          {submission && submission.feedbackAttachments.length > 0 && <AttachmentList items={submission.feedbackAttachments} className="sm:grid-cols-1" />}
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Attach annotated files</span>
            <AttachmentPicker name="feedbackAttachments" compact />
          </div>
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="outline" pendingLabel="Saving…">
              Save draft
            </SubmitButton>
            {canReturn && <ReturnButton />}
          </div>
          {submission?.returnedAt && <p className="text-xs text-muted-foreground">Returned {formatDateTime(submission.returnedAt)}. Returning again updates the student&apos;s grade.</p>}
        </ActionForm>

        {canReturn && latest && (
          <>
            <Button variant="outline" onClick={() => setRevisionOpen(true)}>
              Request revision
            </Button>
            <Dialog open={revisionOpen} onOpenChange={setRevisionOpen}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Request a revision</DialogTitle>
                  <DialogDescription>{student.name} will be able to edit and turn in again. Your note is added as a private comment.</DialogDescription>
                </DialogHeader>
                <ActionForm action={requestRevisionAction} className="grid gap-4" onSuccess={() => setRevisionOpen(false)}>
                  <input type="hidden" name="classworkId" value={classwork.id} />
                  <input type="hidden" name="studentId" value={student.id} />
                  <Field label="Note to the student" name="note" optional>
                    <Textarea id="note" name="note" rows={4} />
                  </Field>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setRevisionOpen(false)}>
                      Cancel
                    </Button>
                    <SubmitButton>Request revision</SubmitButton>
                  </DialogFooter>
                </ActionForm>
              </DialogContent>
            </Dialog>
          </>
        )}
      </aside>
    </div>
  );
}

/** Submits the grade form with intent=return. */
function ReturnButton() {
  return (
    <Button type="submit" name="intent" value="return">
      Return
    </Button>
  );
}
