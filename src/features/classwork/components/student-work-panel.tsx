"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CloudOff, History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, SubmitButton } from "@/components/app/form";
import { AttachmentList, AttachmentPicker } from "@/components/app/attachments";
import { StatusBadge } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { useServerAction } from "@/components/app/use-action";
import { effectiveStatus } from "@/server/work-status";
import { formatDateTime, formatScore, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { saveDraftAction, turnInAction, unsubmitAction } from "../actions";
import type { StudentSubmissionView } from "../queries";
import { CitationHelper } from "./citation-helper";

type Rubric = { id: string; title: string; criteria: { id: string; title: string; levels: { id: string; label: string; points: number }[] }[] } | null;
type SaveState = "idle" | "saving" | "saved" | "offline" | "conflict" | "error";
type LocalDraft = { text: string; baseRevision: number; dirty: boolean; updatedAt: number };

export function StudentWorkPanel({
  classworkId,
  userId,
  type,
  dueAt,
  allowLate,
  allowResubmission,
  maxPoints,
  question,
  rubric,
  submission,
}: {
  classworkId: string;
  userId: string;
  type: "ASSIGNMENT" | "QUESTION";
  dueAt: Date | null;
  allowLate: boolean;
  allowResubmission: boolean;
  maxPoints: number | null;
  question: { kind: "short" | "choice"; choices: string[] };
  rubric: Rubric;
  submission: StudentSubmissionView | null;
}) {
  const router = useRouter();
  const storageKey = `klasio:draft:${classworkId}:${userId}`;
  const serverText = submission?.draftText ?? "";
  const serverRevision = submission?.draftRevision ?? 0;
  const [text, setText] = useState(serverText);
  const [baseRevision, setBaseRevision] = useState(serverRevision);
  const [state, setState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<string | null>(submission?.draftUpdatedAt ? new Date(submission.draftUpdatedAt).toISOString() : null);
  const [conflict, setConflict] = useState<{ serverText: string; revision: number } | null>(null);
  const [answer, setAnswer] = useState(submission?.answer ?? "");
  const [showHistory, setShowHistory] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsubmit = useServerAction(unsubmitAction);

  const status = effectiveStatus(submission, { dueAt, type });
  const revisionRequested = status === "RESUBMISSION_REQUESTED";
  const turnedIn = status === "SUBMITTED" || status === "LATE" || status === "GRADED" || status === "RETURNED";
  const pastDue = Boolean(dueAt && new Date(dueAt) < new Date());
  const hasVersions = (submission?.versions.length ?? 0) > 0;
  const canTurnIn =
    !turnedIn &&
    (!pastDue || allowLate || revisionRequested) &&
    (!hasVersions || allowResubmission || revisionRequested);
  const canUnsubmit = (status === "SUBMITTED" || status === "LATE") && (!pastDue || allowLate);
  const editable = !turnedIn && type === "ASSIGNMENT";

  const writeLocal = useCallback(
    (draft: LocalDraft | null) => {
      try {
        if (draft) localStorage.setItem(storageKey, JSON.stringify(draft));
        else localStorage.removeItem(storageKey);
      } catch {
        /* storage unavailable */
      }
    },
    [storageKey],
  );

  const save = useCallback(
    async (value: string, base: number, force = false) => {
      if (!navigator.onLine) {
        setState("offline");
        return;
      }
      setState("saving");
      const res = await saveDraftAction({ classworkId, text: value, baseRevision: base, force });
      if (!res.ok) {
        setState("error");
        toast.error(res.error);
        return;
      }
      if (res.data.conflict) {
        setConflict({ serverText: res.data.serverText, revision: res.data.revision });
        setState("conflict");
        return;
      }
      setBaseRevision(res.data.revision);
      setSavedAt(res.data.savedAt);
      setState("saved");
      writeLocal({ text: value, baseRevision: res.data.revision, dirty: false, updatedAt: Date.now() });
    },
    [classworkId, writeLocal],
  );

  // Restore an unsynced local copy (offline edits) on first load.
  useEffect(() => {
    if (!editable) return;
    let local: LocalDraft | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      local = raw ? (JSON.parse(raw) as LocalDraft) : null;
    } catch {
      local = null;
    }
    if (!local || !local.dirty || local.text === serverText) return;
    if (local.baseRevision >= serverRevision) {
      setText(local.text);
      void save(local.text, serverRevision);
    } else {
      setText(local.text);
      setConflict({ serverText, revision: serverRevision });
      setState("conflict");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync pending edits when the connection returns.
  useEffect(() => {
    const onOnline = () => {
      try {
        const raw = localStorage.getItem(storageKey);
        const local = raw ? (JSON.parse(raw) as LocalDraft) : null;
        if (local?.dirty) void save(local.text, local.baseRevision);
      } catch {
        /* ignore */
      }
    };
    const onOffline = () => setState((s) => (s === "saving" || s === "idle" || s === "saved" ? "offline" : s));
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [save, storageKey]);

  function onChange(value: string) {
    setText(value);
    writeLocal({ text: value, baseRevision, dirty: true, updatedAt: Date.now() });
    if (timer.current) clearTimeout(timer.current);
    if (state === "conflict") return;
    timer.current = setTimeout(() => void save(value, baseRevision), 1500);
  }

  return (
    <section aria-label="Your work" className="rounded-xl border bg-card p-4">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Your work</h2>
        <StatusBadge status={status} />
      </header>

      {submission?.returnedAt && (
        <div className="mb-4 rounded-lg border bg-surface p-3">
          <p className="text-sm text-muted-foreground">Returned {relativeTime(submission.returnedAt)}</p>
          {maxPoints !== null && <p className="mt-1 text-2xl font-semibold tabular-nums">{formatScore(submission.grade, maxPoints)}</p>}
          {submission.feedback && <RichText text={submission.feedback} className="mt-2" />}
          {rubric && submission.rubricScores.length > 0 && (
            <ul className="mt-3 grid gap-1.5 border-t pt-3">
              {rubric.criteria.map((c) => {
                const s = submission.rubricScores.find((r) => r.criterionId === c.id);
                const level = c.levels.find((l) => l.id === s?.levelId);
                return (
                  <li key={c.id} className="flex justify-between gap-2 text-sm">
                    <span>
                      {c.title}
                      {level && <span className="text-muted-foreground"> — {level.label}</span>}
                    </span>
                    <span className="tabular-nums">{s ? s.points : "—"}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <AttachmentList items={submission.feedbackAttachments} className="mt-3 sm:grid-cols-1" />
        </div>
      )}

      {turnedIn && submission?.versions[0] && (
        <div className="mb-3 grid gap-2">
          <p className="text-xs text-muted-foreground">
            Turned in {formatDateTime(submission.versions[0].submittedAt)}
            {submission.versions[0].isLate ? " (late)" : ""}
          </p>
          {submission.versions[0].textResponse && <RichText text={submission.versions[0].textResponse} className="rounded-lg bg-muted/50 p-3" />}
          <AttachmentList items={submission.versions[0].attachments} className="sm:grid-cols-1" />
        </div>
      )}

      {!turnedIn && (
        <ActionForm
          action={turnInAction}
          className="grid gap-3"
          onSuccess={() => {
            writeLocal(null);
            router.refresh();
          }}
        >
          <input type="hidden" name="classworkId" value={classworkId} />
          {type === "QUESTION" ? (
            question.kind === "choice" ? (
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-sm font-medium">Your answer</legend>
                {question.choices.map((c) => (
                  <label key={c} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", answer === c && "border-primary bg-primary-soft/50")}>
                    <input type="radio" name="answer" value={c} checked={answer === c} onChange={() => setAnswer(c)} className="accent-[var(--primary)]" />
                    {c}
                  </label>
                ))}
              </fieldset>
            ) : (
              <div className="grid gap-1.5">
                <label htmlFor="answer" className="text-sm font-medium">
                  Your answer
                </label>
                <Textarea id="answer" name="answer" rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={5000} />
              </div>
            )
          ) : (
            <>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="response" className="text-sm font-medium">
                    Written response <span className="font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <SaveIndicator state={state} savedAt={savedAt} />
                </div>
                <Textarea id="response" rows={8} value={text} onChange={(e) => onChange(e.target.value)} placeholder="Write your response here. It saves automatically." />
                <input type="hidden" name="text" value={text} />
              </div>
              {conflict && (
                <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" role="alert">
                  <p className="font-medium">Your draft changed somewhere else</p>
                  <p className="mt-1 text-muted-foreground">A newer version was saved from another device or tab. Which one do you want to keep?</p>
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-primary">Show the saved version</summary>
                    <p className="mt-1 max-h-40 overflow-y-auto rounded bg-background p-2 text-xs whitespace-pre-wrap">{conflict.serverText || "(empty)"}</p>
                  </details>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        const c = conflict;
                        setConflict(null);
                        void save(text, c.revision, true);
                      }}
                    >
                      Keep mine
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setText(conflict.serverText);
                        setBaseRevision(conflict.revision);
                        writeLocal({ text: conflict.serverText, baseRevision: conflict.revision, dirty: false, updatedAt: Date.now() });
                        setConflict(null);
                        setState("saved");
                      }}
                    >
                      Use saved version
                    </Button>
                  </div>
                </div>
              )}
              <CitationHelper onInsert={(c) => onChange(text ? `${text}\n\n${c}` : c)} />
              <AttachmentPicker compact />
            </>
          )}
          {revisionRequested && <p className="text-sm text-warning">Your teacher asked for a revision. Update your work and turn it in again.</p>}
          {!canTurnIn && pastDue && !allowLate && <p className="text-sm text-destructive">The due date has passed and late work isn&apos;t accepted.</p>}
          {!canTurnIn && hasVersions && !allowResubmission && !revisionRequested && <p className="text-sm text-muted-foreground">Resubmission isn&apos;t allowed for this item.</p>}
          <SubmitButton disabled={!canTurnIn || state === "conflict"} pendingLabel="Turning in…">
            {hasVersions ? "Turn in again" : pastDue ? "Turn in late" : "Turn in"}
          </SubmitButton>
        </ActionForm>
      )}

      {canUnsubmit && (
        <Button variant="outline" className="w-full" disabled={unsubmit.pending} onClick={() => unsubmit.run({ classworkId })}>
          Unsubmit
        </Button>
      )}

      {hasVersions && (
        <div className="mt-3 border-t pt-3">
          <Button variant="ghost" size="sm" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
            <History /> Version history ({submission!.versions.length})
          </Button>
          {showHistory && (
            <ol className="mt-2 grid gap-3">
              {submission!.versions.map((v) => (
                <li key={v.id} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">
                    Version {v.version} · {formatDateTime(v.submittedAt)}
                    {v.isLate ? " · late" : ""}
                  </p>
                  {v.textResponse && <RichText text={v.textResponse} className="mt-1 line-clamp-6" />}
                  <AttachmentList items={v.attachments} className="mt-2 sm:grid-cols-1" />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}

function SaveIndicator({ state, savedAt }: { state: SaveState; savedAt: string | null }) {
  if (state === "saving")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status">
        <Loader2 className="size-3 animate-spin" aria-hidden /> Saving…
      </span>
    );
  if (state === "offline")
    return (
      <span className="inline-flex items-center gap-1 text-xs text-warning" role="status">
        <CloudOff className="size-3" aria-hidden /> Offline — will sync
      </span>
    );
  if (state === "error") return <span className="text-xs text-destructive" role="status">Not saved</span>;
  if (state === "conflict") return <span className="text-xs text-warning" role="status">Needs your decision</span>;
  if (savedAt)
    return (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status">
        <CheckCircle2 className="size-3" aria-hidden /> Saved {relativeTime(savedAt)}
      </span>
    );
  return null;
}
