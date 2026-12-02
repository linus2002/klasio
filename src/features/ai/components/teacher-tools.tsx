"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/app/form";
import { classSummaryAction, draftFeedbackAction, saveAiDraftAction, teacherToolAction } from "../actions";

type ClassOption = { id: string; name: string };
type Task = "assignment" | "quiz" | "rubric" | "lesson";
type Assignment = { title: string; instructions: string; suggestedPoints: number; successCriteria: string[] };
type QuizQ = { type: "MULTIPLE_CHOICE" | "TRUE_FALSE" | "SHORT_ANSWER"; prompt: string; choices: string[]; correctChoiceIndex: number; trueFalseAnswer: boolean; acceptedAnswers: string[]; explanation: string; difficulty: "easy" | "medium" | "hard" };
type Quiz = { title: string; questions: QuizQ[] };
type Rubric = { title: string; criteria: { title: string; description: string; levels: { label: string; description: string; points: number }[] }[] };
type Lesson = { title: string; objectives: string[]; sections: { title: string; minutes: number; activities: string[] }[]; materials: string[]; assessment: string; differentiation: string[] };

const DRAFT_NOTE = "AI draft — review and edit everything before using it with students.";

export function ContentGenerator({ classes }: { classes: ClassOption[] }) {
  const router = useRouter();
  const [task, setTask] = useState<Task>("quiz");
  const [topic, setTopic] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [classroomId, setClassroomId] = useState(classes[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<{ task: Task; value: Assignment | Quiz | Rubric | Lesson } | null>(null);

  async function generate() {
    setBusy(true);
    setData(null);
    const res = await teacherToolAction({ task, topic, gradeLevel: gradeLevel || undefined, classroomId: classroomId || undefined, count: 6 });
    setBusy(false);
    if (res.ok) setData({ task, value: (res.data as { data: Assignment | Quiz | Rubric | Lesson }).data });
    else toast.error(res.error);
  }

  async function save() {
    if (!data || data.task === "lesson" || !classroomId) return;
    setSaving(true);
    const res = await saveAiDraftAction({ classroomId, kind: data.task, payload: JSON.stringify(data.value) });
    setSaving(false);
    if (res.ok) {
      toast.success(res.message ?? "Saved.");
      router.push((res.data as { href: string }).href);
    } else toast.error(res.error);
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 rounded-xl border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <label htmlFor="tt-task" className="text-sm font-medium">
              Create
            </label>
            <NativeSelect id="tt-task" value={task} onChange={(e) => setTask(e.target.value as Task)}>
              <option value="quiz">Quiz questions</option>
              <option value="assignment">Assignment draft</option>
              <option value="rubric">Rubric</option>
              <option value="lesson">Lesson outline</option>
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="tt-class" className="text-sm font-medium">
              Class
            </label>
            <NativeSelect id="tt-class" value={classroomId} onChange={(e) => setClassroomId(e.target.value)}>
              <option value="">No class</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="tt-level" className="text-sm font-medium">
              Learners (optional)
            </label>
            <Input id="tt-level" value={gradeLevel} onChange={(e) => setGradeLevel(e.target.value)} placeholder="e.g. Grade 11 STEM" />
          </div>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="tt-topic" className="text-sm font-medium">
            Topic and requirements
          </label>
          <Textarea id="tt-topic" value={topic} onChange={(e) => setTopic(e.target.value)} rows={3} maxLength={4000} placeholder="e.g. Cellular respiration: glycolysis, Krebs cycle and the electron transport chain" />
        </div>
        <div className="flex justify-end">
          <Button onClick={generate} disabled={busy || topic.trim().length < 2}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? "Drafting…" : "Draft"}
          </Button>
        </div>
      </div>

      {data && (
        <section className="grid gap-4 rounded-xl border bg-card p-4" aria-live="polite">
          <p className="text-xs text-muted-foreground">{DRAFT_NOTE}</p>
          {data.task === "assignment" && <AssignmentEditor value={data.value as Assignment} onChange={(v) => setData({ task: "assignment", value: v })} />}
          {data.task === "quiz" && <QuizEditor value={data.value as Quiz} onChange={(v) => setData({ task: "quiz", value: v })} />}
          {data.task === "rubric" && <RubricView value={data.value as Rubric} onChange={(v) => setData({ task: "rubric", value: v })} />}
          {data.task === "lesson" && <LessonView value={data.value as Lesson} />}
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            {data.task === "lesson" ? (
              <Button variant="outline" onClick={() => copyText(lessonText(data.value as Lesson))}>
                <Copy /> Copy outline
              </Button>
            ) : (
              <Button onClick={save} disabled={saving || !classroomId}>
                {saving && <Loader2 className="animate-spin" />}
                {data.task === "rubric" ? "Save rubric" : `Save as draft in class`}
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function AssignmentEditor({ value, onChange }: { value: Assignment; onChange: (v: Assignment) => void }) {
  return (
    <div className="grid gap-3">
      <Input aria-label="Title" value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      <Textarea aria-label="Instructions" value={value.instructions} onChange={(e) => onChange({ ...value, instructions: e.target.value })} rows={8} />
      <div className="grid gap-1.5 sm:max-w-40">
        <label htmlFor="ae-points" className="text-sm font-medium">
          Points
        </label>
        <Input id="ae-points" type="number" min={0} value={value.suggestedPoints} onChange={(e) => onChange({ ...value, suggestedPoints: Number(e.target.value) })} />
      </div>
      <div>
        <p className="text-sm font-medium">Success criteria</p>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {value.successCriteria.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function QuizEditor({ value, onChange }: { value: Quiz; onChange: (v: Quiz) => void }) {
  const update = (i: number, q: Partial<QuizQ>) => onChange({ ...value, questions: value.questions.map((x, j) => (j === i ? { ...x, ...q } : x)) });
  return (
    <div className="grid gap-3">
      <Input aria-label="Quiz title" value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      <ol className="grid gap-3">
        {value.questions.map((q, i) => (
          <li key={i} className="grid gap-2 rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {i + 1}. {q.type === "MULTIPLE_CHOICE" ? "Multiple choice" : q.type === "TRUE_FALSE" ? "True or false" : "Short answer"} · {q.difficulty}
              </span>
              <Button variant="ghost" size="icon-xs" aria-label="Remove question" onClick={() => onChange({ ...value, questions: value.questions.filter((_, j) => j !== i) })}>
                <X />
              </Button>
            </div>
            <Textarea aria-label={`Question ${i + 1}`} value={q.prompt} onChange={(e) => update(i, { prompt: e.target.value })} rows={2} />
            {q.type === "MULTIPLE_CHOICE" && (
              <ul className="grid gap-1">
                {q.choices.map((c, ci) => (
                  <li key={ci} className="flex items-center gap-2">
                    <input type="radio" name={`q${i}`} checked={q.correctChoiceIndex === ci} onChange={() => update(i, { correctChoiceIndex: ci })} aria-label={`Mark choice ${ci + 1} correct`} className="accent-[var(--primary)]" />
                    <Input value={c} aria-label={`Choice ${ci + 1}`} onChange={(e) => update(i, { choices: q.choices.map((x, k) => (k === ci ? e.target.value : x)) })} className="h-8" />
                  </li>
                ))}
              </ul>
            )}
            {q.type === "TRUE_FALSE" && (
              <label className="flex items-center gap-2">
                Correct answer:
                <NativeSelect value={String(q.trueFalseAnswer)} onChange={(e) => update(i, { trueFalseAnswer: e.target.value === "true" })} className="h-8 w-auto">
                  <option value="true">True</option>
                  <option value="false">False</option>
                </NativeSelect>
              </label>
            )}
            {q.type === "SHORT_ANSWER" && (
              <Input aria-label="Accepted answers, comma separated" value={q.acceptedAnswers.join(", ")} onChange={(e) => update(i, { acceptedAnswers: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} className="h-8" />
            )}
            <p className="text-xs text-muted-foreground">Explanation: {q.explanation}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function RubricView({ value, onChange }: { value: Rubric; onChange: (v: Rubric) => void }) {
  return (
    <div className="grid gap-3 overflow-x-auto">
      <Input aria-label="Rubric title" value={value.title} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      <table className="w-full min-w-[640px] text-left text-sm">
        <tbody>
          {value.criteria.map((c) => (
            <tr key={c.title} className="border-t align-top">
              <th className="w-40 py-2 pr-3 font-medium">{c.title}</th>
              {c.levels.map((l) => (
                <td key={l.label} className="py-2 pr-3">
                  <p className="font-medium">
                    {l.label} · {l.points} pts
                  </p>
                  <p className="text-muted-foreground">{l.description}</p>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function lessonText(l: Lesson) {
  return [
    l.title,
    "",
    "Objectives:",
    ...l.objectives.map((o) => `- ${o}`),
    "",
    ...l.sections.flatMap((s) => [`${s.title} (${s.minutes} min)`, ...s.activities.map((a) => `- ${a}`), ""]),
    "Materials:",
    ...l.materials.map((m) => `- ${m}`),
    "",
    `Assessment: ${l.assessment}`,
    "",
    "Differentiation:",
    ...l.differentiation.map((d) => `- ${d}`),
  ].join("\n");
}

function LessonView({ value }: { value: Lesson }) {
  return <pre className="font-sans text-sm whitespace-pre-wrap">{lessonText(value)}</pre>;
}

async function copyText(text: string) {
  await navigator.clipboard.writeText(text);
  toast.success("Copied.");
}

type SubmissionOption = { id: string; label: string; href: string };

export function FeedbackDrafter({ submissions }: { submissions: SubmissionOption[] }) {
  const [id, setId] = useState(submissions[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ feedback: string; strengths: string[]; nextSteps: string[] } | null>(null);
  if (submissions.length === 0) return <p className="text-sm text-muted-foreground">No turned-in work with written responses is waiting for review.</p>;
  const selected = submissions.find((s) => s.id === id);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-64 flex-1 gap-1.5">
          <label htmlFor="fd-sub" className="text-sm font-medium">
            Submission
          </label>
          <NativeSelect id="fd-sub" value={id} onChange={(e) => (setId(e.target.value), setResult(null))}>
            {submissions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await draftFeedbackAction({ submissionId: id });
            setBusy(false);
            if (res.ok) setResult(res.data);
            else toast.error(res.error);
          }}
        >
          {busy && <Loader2 className="animate-spin" />}
          Draft feedback
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Only the written response and assignment instructions are sent to the AI provider — not the student&apos;s name.</p>
      {result && (
        <div className="grid gap-2 rounded-lg border p-3 text-sm">
          <p className="text-xs text-muted-foreground">{DRAFT_NOTE}</p>
          <p className="whitespace-pre-wrap">{result.feedback}</p>
          <p>
            <span className="font-medium">Strengths: </span>
            {result.strengths.join("; ")}
          </p>
          <p>
            <span className="font-medium">Next steps: </span>
            {result.nextSteps.join("; ")}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => copyText(result.feedback)}>
              <Copy /> Copy feedback
            </Button>
            {selected && (
              <Link href={selected.href} className="inline-flex h-7 items-center rounded-lg px-2.5 text-sm text-primary hover:bg-accent">
                Open grading view
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

type Summary = {
  overview: string;
  patterns: string[];
  studentsToCheckIn: { ref: string; reason: string; supportiveAction: string; student: { id: string; name: string } | null }[];
  remediationActivities: { title: string; description: string }[];
};

export function ClassSummary({ classes }: { classes: ClassOption[] }) {
  const [id, setId] = useState(classes[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Summary | null>(null);
  if (classes.length === 0) return <p className="text-sm text-muted-foreground">You don&apos;t teach any active classes yet.</p>;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-56 flex-1 gap-1.5">
          <label htmlFor="cs-class" className="text-sm font-medium">
            Class
          </label>
          <NativeSelect id="cs-class" value={id} onChange={(e) => (setId(e.target.value), setResult(null))}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await classSummaryAction({ classroomId: id });
            setBusy(false);
            if (res.ok) setResult(res.data as Summary);
            else toast.error(res.error);
          }}
        >
          {busy && <Loader2 className="animate-spin" />}
          Summarise class
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Student names are replaced with pseudonyms before data is sent to the AI provider. Suggestions are prompts for your judgement — never labels or decisions.</p>
      {result && (
        <div className="grid gap-4 rounded-lg border p-4 text-sm">
          <p>{result.overview}</p>
          {result.patterns.length > 0 && (
            <div>
              <h3 className="font-medium">Patterns</h3>
              <ul className="mt-1 list-disc pl-5">
                {result.patterns.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {result.studentsToCheckIn.length > 0 && (
            <div>
              <h3 className="font-medium">You may want to check in with</h3>
              <ul className="mt-1 grid gap-2">
                {result.studentsToCheckIn.map((s) => (
                  <li key={s.ref} className="rounded-md bg-muted p-2">
                    <p className="font-medium">{s.student?.name ?? s.ref}</p>
                    <p className="text-muted-foreground">{s.reason}</p>
                    <p>{s.supportiveAction}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.remediationActivities.length > 0 && (
            <div>
              <h3 className="font-medium">Suggested remediation</h3>
              <ul className="mt-1 grid gap-1">
                {result.remediationActivities.map((r) => (
                  <li key={r.title}>
                    <span className="font-medium">{r.title}: </span>
                    {r.description}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
