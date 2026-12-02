"use client";

import { useState } from "react";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/app/form";
import { cn } from "@/lib/utils";
import { studentToolAction } from "../actions";

type Task = "flashcards" | "practice" | "study_guide" | "summarize" | "mistakes";
type Result = { task: Task; data: Record<string, unknown> };

const TASKS: { value: Task; label: string; hint: string }[] = [
  { value: "flashcards", label: "Flashcards", hint: "Enter a topic or paste your notes." },
  { value: "practice", label: "Practice questions", hint: "Enter a topic to practise." },
  { value: "study_guide", label: "Study guide", hint: "Enter a topic or paste your notes." },
  { value: "summarize", label: "Summarise material", hint: "Paste the text you want summarised." },
  { value: "mistakes", label: "Understand my mistakes", hint: "Paste your answer and your teacher's feedback." },
];

export function StudentTools({ classes }: { classes: { id: string; name: string }[] }) {
  const [task, setTask] = useState<Task>("flashcards");
  const [topic, setTopic] = useState("");
  const [classroomId, setClassroomId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    const res = await studentToolAction({ task, topic, classroomId: classroomId || undefined, count: 8 });
    setBusy(false);
    if (res.ok) setResult(res.data as Result);
    else toast.error(res.error);
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 rounded-xl border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor="st-task" className="text-sm font-medium">
              Tool
            </label>
            <NativeSelect id="st-task" value={task} onChange={(e) => setTask(e.target.value as Task)}>
              {TASKS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="st-class" className="text-sm font-medium">
              Class (optional)
            </label>
            <NativeSelect id="st-class" value={classroomId} onChange={(e) => setClassroomId(e.target.value)}>
              <option value="">None</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="st-topic" className="text-sm font-medium">
            {task === "summarize" || task === "mistakes" ? "Text" : "Topic or notes"}
          </label>
          <Textarea id="st-topic" value={topic} onChange={(e) => setTopic(e.target.value)} rows={4} maxLength={4000} />
          <p className="text-xs text-muted-foreground">{TASKS.find((t) => t.value === task)?.hint}</p>
        </div>
        <div className="flex justify-end">
          <Button onClick={run} disabled={busy || topic.trim().length < 2}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? "Working…" : "Generate"}
          </Button>
        </div>
      </div>
      {result && (
        <section className="rounded-xl border bg-card p-4" aria-live="polite">
          <p className="mb-3 text-xs text-muted-foreground">AI-generated — check important facts with your notes or teacher.</p>
          <ResultView result={result} />
        </section>
      )}
    </div>
  );
}

function ResultView({ result }: { result: Result }) {
  const d = result.data as never as Record<string, never>;
  switch (result.task) {
    case "flashcards":
      return <Flashcards title={d.title} cards={d.cards as { front: string; back: string }[]} />;
    case "practice":
      return <Practice title={d.title} questions={d.questions as { question: string; choices: string[]; answer: string; explanation: string }[]} />;
    case "study_guide": {
      const g = result.data as { title: string; overview: string; sections: { heading: string; points: string[] }[]; keyTerms: { term: string; definition: string }[]; selfCheck: string[] };
      return (
        <article className="grid gap-4 text-sm">
          <h3 className="text-base font-semibold">{g.title}</h3>
          <p>{g.overview}</p>
          {g.sections.map((s) => (
            <div key={s.heading}>
              <h4 className="font-medium">{s.heading}</h4>
              <ul className="mt-1 list-disc pl-5">
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h4 className="font-medium">Key terms</h4>
            <dl className="mt-1 grid gap-1">
              {g.keyTerms.map((k) => (
                <div key={k.term}>
                  <dt className="inline font-medium">{k.term}: </dt>
                  <dd className="inline text-muted-foreground">{k.definition}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h4 className="font-medium">Check yourself</h4>
            <ol className="mt-1 list-decimal pl-5">
              {g.selfCheck.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
          </div>
        </article>
      );
    }
    case "summarize": {
      const s = result.data as { summary: string; keyPoints: string[] };
      return (
        <div className="grid gap-3 text-sm">
          <p className="whitespace-pre-wrap">{s.summary}</p>
          <ul className="list-disc pl-5">
            {s.keyPoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      );
    }
    case "mistakes": {
      const m = result.data as { whatWentWell: string[]; misconceptions: { issue: string; whyItMatters: string; howToFix: string }[]; practiceSuggestion: string };
      return (
        <div className="grid gap-4 text-sm">
          <div>
            <h4 className="font-medium">What went well</h4>
            <ul className="mt-1 list-disc pl-5">
              {m.whatWentWell.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
          {m.misconceptions.map((x) => (
            <div key={x.issue} className="rounded-lg border p-3">
              <p className="font-medium">{x.issue}</p>
              <p className="mt-1 text-muted-foreground">{x.whyItMatters}</p>
              <p className="mt-1">{x.howToFix}</p>
            </div>
          ))}
          <p>
            <span className="font-medium">Try next: </span>
            {m.practiceSuggestion}
          </p>
        </div>
      );
    }
  }
}

function Flashcards({ title, cards }: { title: string; cards: { front: string; back: string }[] }) {
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = cards[i];
  if (!card) return null;
  return (
    <div className="grid gap-3">
      <h3 className="font-semibold">{title}</h3>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className={cn("flex min-h-40 items-center justify-center rounded-xl border p-6 text-center text-lg transition-colors", flipped ? "bg-primary-soft" : "bg-surface")}
        aria-label={flipped ? "Show question" : "Show answer"}
      >
        <span aria-live="polite">{flipped ? card.back : card.front}</span>
      </button>
      <div className="flex items-center justify-between text-sm">
        <Button variant="outline" size="sm" disabled={i === 0} onClick={() => (setI(i - 1), setFlipped(false))}>
          Previous
        </Button>
        <span className="text-muted-foreground">
          {i + 1} of {cards.length} · tap the card to flip
        </span>
        <Button variant="outline" size="sm" disabled={i === cards.length - 1} onClick={() => (setI(i + 1), setFlipped(false))}>
          Next
        </Button>
      </div>
    </div>
  );
}

function Practice({ title, questions }: { title: string; questions: { question: string; choices: string[]; answer: string; explanation: string }[] }) {
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [picked, setPicked] = useState<Record<number, string>>({});
  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{title}</h3>
        <Button variant="ghost" size="sm" onClick={() => (setRevealed({}), setPicked({}))}>
          <RotateCcw /> Reset
        </Button>
      </div>
      <ol className="grid gap-4">
        {questions.map((q, i) => (
          <li key={i} className="rounded-lg border p-3 text-sm">
            <p className="font-medium">
              {i + 1}. {q.question}
            </p>
            {q.choices.length > 0 && (
              <fieldset className="mt-2 grid gap-1">
                <legend className="sr-only">Choices</legend>
                {q.choices.map((c) => (
                  <label key={c} className="flex items-center gap-2">
                    <input type="radio" name={`p-${i}`} checked={picked[i] === c} onChange={() => setPicked({ ...picked, [i]: c })} className="accent-[var(--primary)]" />
                    {c}
                  </label>
                ))}
              </fieldset>
            )}
            {revealed[i] ? (
              <div className="mt-2 rounded-md bg-muted p-2">
                {picked[i] && q.choices.length > 0 && <p className={picked[i] === q.answer ? "text-success" : "text-destructive"}>{picked[i] === q.answer ? "Correct." : "Not quite."}</p>}
                <p>
                  <span className="font-medium">Answer: </span>
                  {q.answer}
                </p>
                <p className="mt-1 text-muted-foreground">{q.explanation}</p>
              </div>
            ) : (
              <Button variant="outline" size="xs" className="mt-2" onClick={() => setRevealed({ ...revealed, [i]: true })}>
                Show answer
              </Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
