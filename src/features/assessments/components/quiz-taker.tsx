"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, Clock, Expand, Loader2, Paperclip, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Confirm } from "@/components/app/confirm";
import { NativeSelect } from "@/components/app/form";
import { ACCEPT, uploadFile } from "@/components/app/attachments";
import { cn } from "@/lib/utils";
import type { TakeQuestion } from "../queries";
import type { QuizExtras } from "../question-types";
import { logIntegrityEventAction, saveAnswerAction, submitAttemptAction } from "../actions";

type Resp = Record<string, unknown> | null;
type SaveState = "idle" | "saving" | "saved" | "error";

export function QuizTaker({
  attemptId,
  title,
  questions,
  initial,
  hardDeadline,
  softDeadline,
  serverNow,
  extras,
  startIndex,
}: {
  attemptId: string;
  title: string;
  questions: TakeQuestion[];
  initial: Record<string, Resp>;
  hardDeadline: string | null;
  softDeadline: string | null;
  serverNow: string;
  extras: QuizExtras;
  startIndex: number;
}) {
  const [responses, setResponses] = useState<Record<string, Resp>>(initial);
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});
  const [index, setIndex] = useState(Math.min(startIndex, questions.length - 1));
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(responses);
  latest.current = responses;
  const skew = useRef(new Date(serverNow).getTime() - Date.now());
  const active = useRef<{ id: string; since: number }>({ id: questions[index]?.id ?? "", since: Date.now() });
  const spent = useRef(new Map<string, number>());
  const oneAtATime = extras.oneQuestionAtATime || extras.preventBacktracking;
  const submittedRef = useRef(false);

  /** Move time-on-question accounting to another question. */
  const activate = useCallback((id: string) => {
    const now = Date.now();
    const cur = active.current;
    if (cur.id && cur.id !== id) spent.current.set(cur.id, (spent.current.get(cur.id) ?? 0) + (now - cur.since));
    if (cur.id !== id) active.current = { id, since: now };
  }, []);

  const takeSpent = (id: string) => {
    if (active.current.id === id) {
      const now = Date.now();
      spent.current.set(id, (spent.current.get(id) ?? 0) + (now - active.current.since));
      active.current.since = now;
    }
    const ms = spent.current.get(id) ?? 0;
    spent.current.set(id, 0);
    return Math.round(ms);
  };

  const save = useCallback(
    async (questionId: string, idx: number) => {
      setSaveState((s) => ({ ...s, [questionId]: "saving" }));
      const res = await saveAnswerAction({ attemptId, questionId, response: latest.current[questionId], timeSpentMs: takeSpent(questionId), index: idx });
      if (res.ok) setSaveState((s) => ({ ...s, [questionId]: "saved" }));
      else {
        setSaveState((s) => ({ ...s, [questionId]: "error" }));
        toast.error(res.error);
        if (/submitted/i.test(res.error)) window.location.reload();
      }
    },
     
    [attemptId],
  );

  const update = (q: TakeQuestion, idx: number, value: Resp) => {
    activate(q.id);
    setResponses((r) => ({ ...r, [q.id]: value }));
    latest.current = { ...latest.current, [q.id]: value };
    setSaveState((s) => ({ ...s, [q.id]: "idle" }));
    const t = pending.current.get(q.id);
    if (t) clearTimeout(t);
    pending.current.set(
      q.id,
      setTimeout(() => {
        pending.current.delete(q.id);
        void save(q.id, idx);
      }, 800),
    );
  };

  const flush = useCallback(async () => {
    const ids = Array.from(pending.current.keys());
    for (const id of ids) {
      clearTimeout(pending.current.get(id)!);
      pending.current.delete(id);
    }
    await Promise.all(ids.map((id) => save(id, questions.findIndex((q) => q.id === id))));
  }, [save, questions]);

  const submit = useCallback(
    async (auto = false) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      await flush();
      if (auto) toast.info("Time is up — submitting your answers.");
      const res = await submitAttemptAction({ attemptId });
      // On success the action redirects; reaching here means it failed.
      if (res && !res.ok) {
        submittedRef.current = false;
        setSubmitting(false);
        toast.error(res.error);
      }
    },
    [attemptId, flush],
  );

  // Timer
  const [remaining, setRemaining] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const deadline = hardDeadline ?? softDeadline;
  useEffect(() => {
    if (!deadline) return;
    const end = new Date(deadline).getTime();
    const warned = new Set<number>();
    const tick = () => {
      const left = Math.max(0, Math.round((end - (Date.now() + skew.current)) / 1000));
      setRemaining(left);
      for (const mark of [300, 60]) {
        if (left <= mark && left > mark - 2 && !warned.has(mark)) {
          warned.add(mark);
          setAnnounce(`${mark / 60} minute${mark === 60 ? "" : "s"} remaining`);
        }
      }
      if (left === 0 && hardDeadline) void submit(true);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, hardDeadline, submit]);

  // Integrity logging (informational only)
  useEffect(() => {
    if (!extras.logVisibilityChanges) return;
    const onVis = () => void logIntegrityEventAction({ attemptId, type: document.hidden ? "visibility_hidden" : "visibility_visible" });
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [attemptId, extras.logVisibilityChanges]);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    if (!extras.requestFullscreen) return;
    const onFs = () => {
      const fs = Boolean(document.fullscreenElement);
      setFullscreen(fs);
      if (!fs && !submittedRef.current) void logIntegrityEventAction({ attemptId, type: "fullscreen_exit" });
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [attemptId, extras.requestFullscreen]);

  // Warn before leaving with unsaved answers
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size && !submittedRef.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, []);

  const answered = useMemo(() => questions.filter((q) => isAnswered(q, responses[q.id] ?? null)).length, [questions, responses]);
  const visible = oneAtATime ? [questions[index]!] : questions;
  const go = (i: number) => {
    const from = questions[index];
    if (from && pending.current.has(from.id)) {
      clearTimeout(pending.current.get(from.id)!);
      pending.current.delete(from.id);
      void save(from.id, i);
    } else if (from && extras.preventBacktracking && i > index) {
      // Record progress so earlier questions lock server-side.
      void saveAnswerAction({ attemptId, questionId: from.id, response: latest.current[from.id], timeSpentMs: takeSpent(from.id), index: i });
    }
    setIndex(i);
    activate(questions[i]!.id);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div className="sticky top-14 z-20 -mx-1 flex flex-wrap items-center gap-3 rounded-b-xl border-b bg-background/95 px-1 py-2.5 backdrop-blur">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{title}</p>
        <span className="text-xs text-muted-foreground tabular-nums">
          {answered}/{questions.length} answered
        </span>
        {remaining !== null && (
          <span
            className={cn("inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium tabular-nums", remaining <= 60 ? "bg-destructive/10 text-destructive" : remaining <= 300 ? "bg-warning/15 text-warning" : "bg-muted")}
            aria-label={`Time remaining ${formatClock(remaining)}`}
          >
            <Clock className="size-4" aria-hidden /> {formatClock(remaining)}
          </span>
        )}
        <span className="sr-only" aria-live="polite">
          {announce}
        </span>
      </div>

      {!hardDeadline && softDeadline && remaining === 0 && (
        <p className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" role="status">
          <TriangleAlert className="size-4" aria-hidden /> The time limit has passed. You can still submit, and your teacher will see the extra time used.
        </p>
      )}
      {extras.requestFullscreen && !fullscreen && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-sm">
          <span className="flex-1">Your teacher asked you to take this quiz in full screen.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              document.documentElement.requestFullscreen().catch(() => {
                void logIntegrityEventAction({ attemptId, type: "fullscreen_denied" });
                toast.error("Full screen isn't available in this browser.");
              })
            }
          >
            <Expand /> Enter full screen
          </Button>
        </div>
      )}

      {oneAtATime && (
        <nav aria-label="Questions" className="flex flex-wrap gap-1.5">
          {questions.map((q, i) => (
            <button
              key={q.id}
              type="button"
              onClick={() => go(i)}
              disabled={extras.preventBacktracking && i < index}
              aria-current={i === index ? "step" : undefined}
              aria-label={`Question ${i + 1}${isAnswered(q, responses[q.id] ?? null) ? ", answered" : ""}`}
              className={cn(
                "size-8 rounded-md border text-xs tabular-nums disabled:opacity-40",
                i === index ? "border-primary bg-primary text-primary-foreground" : isAnswered(q, responses[q.id] ?? null) ? "bg-primary-soft" : "hover:bg-accent",
              )}
            >
              {i + 1}
            </button>
          ))}
        </nav>
      )}

      {visible.map((q) => {
        const i = questions.indexOf(q);
        return (
          <section key={q.id} className="rounded-xl border bg-card p-4 sm:p-5" aria-labelledby={`q-${q.id}-title`} onFocusCapture={() => activate(q.id)} onPointerDown={() => activate(q.id)}>
            <header className="mb-3 flex items-start justify-between gap-3">
              <h2 id={`q-${q.id}-title`} className="text-sm font-semibold">
                Question {i + 1} <span className="font-normal text-muted-foreground">· {q.points} {q.points === 1 ? "point" : "points"}</span>
              </h2>
              <SaveIndicator state={saveState[q.id] ?? "idle"} />
            </header>
            {q.type !== "FILL_BLANK" && <p className="mb-3 text-sm leading-relaxed whitespace-pre-wrap">{q.prompt}</p>}
            {q.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={q.imageUrl} alt={`Image for question ${i + 1}`} className="mb-3 max-h-80 rounded-lg border object-contain" />
            )}
            <AnswerInput q={q} value={responses[q.id] ?? null} onChange={(v) => update(q, i, v)} />
          </section>
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {oneAtATime && !extras.preventBacktracking && index > 0 && (
            <Button variant="outline" onClick={() => go(index - 1)}>
              Previous
            </Button>
          )}
          {oneAtATime && index < questions.length - 1 && <Button onClick={() => go(index + 1)}>Next question</Button>}
        </div>
        {(!oneAtATime || index === questions.length - 1) && (
          <Confirm
            title="Submit your answers?"
            description={answered < questions.length ? `You've answered ${answered} of ${questions.length} questions. Unanswered questions score zero.` : "You won't be able to change your answers after submitting."}
            confirmLabel="Submit"
            destructive={false}
            onConfirm={() => submit(false)}
            trigger={(open) => (
              <Button onClick={open} disabled={submitting}>
                {submitting && <Loader2 className="animate-spin" />}
                Submit answers
              </Button>
            )}
          />
        )}
      </div>
    </div>
  );
}

function formatClock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status">
      {state === "saving" && (
        <>
          <Loader2 className="size-3 animate-spin" aria-hidden /> Saving
        </>
      )}
      {state === "saved" && (
        <>
          <Check className="size-3 text-success" aria-hidden /> Saved
        </>
      )}
      {state === "error" && <span className="text-destructive">Not saved</span>}
    </span>
  );
}

function isAnswered(q: TakeQuestion, r: Resp) {
  if (!r) return false;
  switch (q.type) {
    case "MULTIPLE_CHOICE":
      return Boolean(r.choice);
    case "MULTIPLE_SELECT":
      return Array.isArray(r.choices) && r.choices.length > 0;
    case "TRUE_FALSE":
      return typeof r.value === "boolean";
    case "FILL_BLANK":
      return Array.isArray(r.values) && r.values.some((v) => String(v ?? "").trim());
    case "MATCHING":
      return Object.keys((r.matches as object) ?? {}).length > 0;
    case "ORDERING":
      return Array.isArray(r.order) && r.order.length > 0;
    case "FILE_UPLOAD":
      return Boolean(r.fileId);
    default:
      return String(r.text ?? "").trim().length > 0;
  }
}

function AnswerInput({ q, value, onChange }: { q: TakeQuestion; value: Resp; onChange: (v: Resp) => void }) {
  const name = `q-${q.id}`;
  switch (q.type) {
    case "MULTIPLE_CHOICE":
      return (
        <fieldset className="grid gap-2">
          <legend className="sr-only">Choose one answer</legend>
          {q.choices!.map((c) => (
            <label key={c.id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm", value?.choice === c.id && "border-primary bg-primary-soft")}>
              <input type="radio" name={name} checked={value?.choice === c.id} onChange={() => onChange({ choice: c.id })} className="size-4 accent-[var(--primary)]" />
              {c.text}
            </label>
          ))}
        </fieldset>
      );
    case "MULTIPLE_SELECT": {
      const chosen = Array.isArray(value?.choices) ? (value!.choices as string[]) : [];
      return (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-xs text-muted-foreground">Select all that apply</legend>
          {q.choices!.map((c) => (
            <label key={c.id} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm", chosen.includes(c.id) && "border-primary bg-primary-soft")}>
              <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => onChange({ choices: e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id) })} className="size-4 accent-[var(--primary)]" />
              {c.text}
            </label>
          ))}
        </fieldset>
      );
    }
    case "TRUE_FALSE":
      return (
        <fieldset className="flex gap-2">
          <legend className="sr-only">True or false</legend>
          {[true, false].map((v) => (
            <label key={String(v)} className={cn("flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm", value?.value === v && "border-primary bg-primary-soft")}>
              <input type="radio" name={name} checked={value?.value === v} onChange={() => onChange({ value: v })} className="size-4 accent-[var(--primary)]" />
              {v ? "True" : "False"}
            </label>
          ))}
        </fieldset>
      );
    case "SHORT_ANSWER":
      return (
        <>
          <label htmlFor={name} className="sr-only">
            Your answer
          </label>
          <Input id={name} value={String(value?.text ?? "")} maxLength={2000} onChange={(e) => onChange({ text: e.target.value })} placeholder="Your answer" />
        </>
      );
    case "LONG_ANSWER":
    case "ESSAY": {
      const text = String(value?.text ?? "");
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      return (
        <div className="grid gap-1">
          <label htmlFor={name} className="sr-only">
            Your answer
          </label>
          <Textarea id={name} value={text} rows={q.type === "ESSAY" ? 12 : 6} onChange={(e) => onChange({ text: e.target.value })} placeholder="Write your answer" />
          <p className="text-xs text-muted-foreground tabular-nums">
            {words} word{words === 1 ? "" : "s"}
            {q.minWords ? ` · suggested minimum ${q.minWords}` : ""}
          </p>
        </div>
      );
    }
    case "FILL_BLANK": {
      const values = Array.isArray(value?.values) ? (value!.values as string[]) : [];
      const parts = q.prompt.split(/_{3,}/);
      return (
        <p className="text-sm leading-loose">
          {parts.map((part, i) => (
            <span key={i}>
              <span className="whitespace-pre-wrap">{part}</span>
              {i < parts.length - 1 && (
                <input
                  aria-label={`Blank ${i + 1}`}
                  value={values[i] ?? ""}
                  onChange={(e) => {
                    const next = Array.from({ length: parts.length - 1 }, (_, j) => (j === i ? e.target.value : (values[j] ?? "")));
                    onChange({ values: next });
                  }}
                  className="mx-1 inline-block h-8 w-40 rounded-md border border-input bg-transparent px-2 align-baseline text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              )}
            </span>
          ))}
        </p>
      );
    }
    case "MATCHING": {
      const matches = (value?.matches as Record<string, string>) ?? {};
      return (
        <div className="grid gap-2">
          {q.left!.map((l, i) => (
            <div key={l.id} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr]">
              <label htmlFor={`${name}-${l.id}`} className="text-sm">
                {l.text}
              </label>
              <NativeSelect
                id={`${name}-${l.id}`}
                value={matches[l.id] ?? ""}
                onChange={(e) => {
                  const next = { ...matches };
                  if (e.target.value) next[l.id] = e.target.value;
                  else delete next[l.id];
                  onChange({ matches: next });
                }}
                aria-label={`Match for item ${i + 1}`}
              >
                <option value="">Choose a match</option>
                {q.right!.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.text}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ))}
        </div>
      );
    }
    case "ORDERING":
      return <OrderingInput q={q} value={value} onChange={onChange} />;
    case "FILE_UPLOAD":
      return <FileAnswer q={q} value={value} onChange={onChange} />;
  }
}

function OrderingInput({ q, value, onChange }: { q: TakeQuestion; value: Resp; onChange: (v: Resp) => void }) {
  const ids = Array.isArray(value?.order) && (value!.order as string[]).length === q.items!.length ? (value!.order as string[]) : q.items!.map((i) => i.id);
  const [drag, setDrag] = useState<string | null>(null);
  const move = (from: number, to: number) => {
    const next = [...ids];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x!);
    onChange({ order: next });
  };
  return (
    <ol className="grid gap-2" aria-label="Drag items, or use the arrow buttons, to put them in order">
      {ids.map((id, i) => {
        const item = q.items!.find((x) => x.id === id)!;
        return (
          <li
            key={id}
            draggable
            onDragStart={() => setDrag(id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag && drag !== id) move(ids.indexOf(drag), i);
              setDrag(null);
            }}
            className={cn("flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm", drag === id && "opacity-50")}
          >
            <span className="w-5 text-muted-foreground tabular-nums">{i + 1}.</span>
            <span className="flex-1">{item.text}</span>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move "${item.text}" up`} disabled={i === 0} onClick={() => move(i, i - 1)}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move "${item.text}" down`} disabled={i === ids.length - 1} onClick={() => move(i, i + 1)}>
              <ArrowDown />
            </Button>
          </li>
        );
      })}
    </ol>
  );
}

function FileAnswer({ q, value, onChange }: { q: TakeQuestion; value: Resp; onChange: (v: Resp) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-2">
      {q.instructions && <p className="text-sm text-muted-foreground">{q.instructions}</p>}
      {value?.fileId ? (
        <p className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <Paperclip className="size-4 text-muted-foreground" aria-hidden /> <span className="flex-1 truncate">{String(value.name ?? "Uploaded file")}</span>
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange(null)}>
            Remove
          </Button>
        </p>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label="Upload your answer"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            const up = await uploadFile(f);
            onChange({ fileId: up.id, name: up.name });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Upload failed.");
          } finally {
            setBusy(false);
            if (input.current) input.current.value = "";
          }
        }}
      />
      <Button type="button" variant="outline" className="justify-self-start" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Paperclip />} {value?.fileId ? "Replace file" : "Upload file"}
      </Button>
    </div>
  );
}
