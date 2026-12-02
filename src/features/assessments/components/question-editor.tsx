"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { QuestionType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/app/form";
import { uploadFile } from "@/components/app/attachments";
import { useServerAction } from "@/components/app/use-action";
import { cn } from "@/lib/utils";
import { QUESTION_TYPES, countBlanks, readBlanks, readChoices, readPairs, typeLabel, type Choice } from "../question-types";
import { saveQuestionAction } from "../actions";

const uid = () => Math.random().toString(36).slice(2, 8);

export type EditorQuestion = {
  id?: string;
  type: QuestionType;
  prompt: string;
  imageUrl: string | null;
  points: number;
  explanation: string | null;
  difficulty: string | null;
  versionLabel?: string | null;
  categoryId?: string | null;
  options: Record<string, unknown>;
  answer: Record<string, unknown>;
};

export function blankQuestion(type: QuestionType): EditorQuestion {
  const base = { type, prompt: "", imageUrl: null, points: 1, explanation: null, difficulty: null, versionLabel: null, categoryId: null };
  switch (type) {
    case "MULTIPLE_CHOICE":
    case "MULTIPLE_SELECT":
      return { ...base, options: { choices: [{ id: uid(), text: "" }, { id: uid(), text: "" }, { id: uid(), text: "" }] }, answer: {} };
    case "MATCHING": {
      const ids = [uid(), uid(), uid()];
      return { ...base, points: 3, options: { left: ids.map((id) => ({ id, text: "" })), right: ids.map((id) => ({ id: `r${id}`, text: "" })), partialCredit: true }, answer: { pairs: Object.fromEntries(ids.map((id) => [id, `r${id}`])) } };
    }
    case "ORDERING":
      return { ...base, options: { items: [{ id: uid(), text: "" }, { id: uid(), text: "" }, { id: uid(), text: "" }] }, answer: {} };
    case "ESSAY":
      return { ...base, points: 10, options: {}, answer: {} };
    case "LONG_ANSWER":
      return { ...base, points: 5, options: {}, answer: {} };
    default:
      return { ...base, options: {}, answer: {} };
  }
}

/**
 * Edits one question for a quiz (quizId) or a bank (bankId). The server
 * re-validates everything through normalizeQuestion().
 */
export function QuestionEditor({
  target,
  initial,
  categories,
  allowVersions,
  imageSrc,
  onDone,
}: {
  target: { quizId: string } | { bankId: string };
  initial: EditorQuestion;
  categories?: { id: string; name: string }[];
  allowVersions?: boolean;
  /** Resolves stored /api/files/... image URLs to a URL the editor can display */
  imageSrc?: (url: string) => string;
  onDone: () => void;
}) {
  const [q, setQ] = useState<EditorQuestion>(initial);
  const [uploading, setUploading] = useState(false);
  const save = useServerAction(saveQuestionAction, { onSuccess: onDone });
  const set = (patch: Partial<EditorQuestion>) => setQ((prev) => ({ ...prev, ...patch }));
  const setOptions = (patch: Record<string, unknown>) => setQ((prev) => ({ ...prev, options: { ...prev.options, ...patch } }));
  const setAnswer = (patch: Record<string, unknown>) => setQ((prev) => ({ ...prev, answer: { ...prev.answer, ...patch } }));

  async function onImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Choose an image file.");
    setUploading(true);
    try {
      const up = await uploadFile(file);
      set({ imageUrl: `/api/files/${up.id}` });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  const idBase = q.id ?? "new";
  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save.run({ ...target, questionId: q.id, type: q.type, prompt: q.prompt, imageUrl: q.imageUrl ?? undefined, points: q.points, explanation: q.explanation ?? undefined, difficulty: (q.difficulty as "easy" | "medium" | "hard" | null) ?? null, versionLabel: q.versionLabel ?? null, categoryId: q.categoryId ?? null, options: q.options, answer: q.answer });
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-type`}>Question type</Label>
          <NativeSelect
            id={`${idBase}-type`}
            value={q.type}
            onChange={(e) => {
              const t = e.target.value as QuestionType;
              const fresh = blankQuestion(t);
              setQ((prev) => ({ ...fresh, id: prev.id, prompt: prev.prompt, imageUrl: prev.imageUrl, explanation: prev.explanation, difficulty: prev.difficulty, versionLabel: prev.versionLabel, categoryId: prev.categoryId }));
            }}
            className="w-48"
          >
            {QUESTION_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-points`}>Points</Label>
          <Input id={`${idBase}-points`} type="number" min={0} step={0.5} value={q.points} onChange={(e) => set({ points: Number(e.target.value) })} className="w-24" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-difficulty`}>Difficulty</Label>
          <NativeSelect id={`${idBase}-difficulty`} value={q.difficulty ?? ""} onChange={(e) => set({ difficulty: e.target.value || null })} className="w-32">
            <option value="">Not set</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </NativeSelect>
        </div>
        {allowVersions && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-version`}>Version form</Label>
            <Input id={`${idBase}-version`} value={q.versionLabel ?? ""} onChange={(e) => set({ versionLabel: e.target.value.toUpperCase().slice(0, 8) || null })} placeholder="All" className="w-20" aria-describedby={`${idBase}-version-hint`} />
          </div>
        )}
        {categories && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${idBase}-category`}>Category</Label>
            <NativeSelect id={`${idBase}-category`} value={q.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })} className="w-44">
              <option value="">Uncategorised</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </div>
      {allowVersions && (
        <p id={`${idBase}-version-hint`} className="-mt-2 text-xs text-muted-foreground">
          Leave the version form empty to show the question to everyone. Questions labelled A, B… are split across students to create different forms.
        </p>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-prompt`}>Question</Label>
        <Textarea id={`${idBase}-prompt`} value={q.prompt} onChange={(e) => set({ prompt: e.target.value })} rows={3} required placeholder={q.type === "FILL_BLANK" ? "Use ____ for each blank, e.g. DNA is a ____ acid." : "Write the question"} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {q.imageUrl ? (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageSrc ? imageSrc(q.imageUrl) : q.imageUrl} alt="Question image" className="h-20 max-w-48 rounded-md border object-contain" />
            <Button type="button" variant="ghost" size="sm" onClick={() => set({ imageUrl: null })}>
              <X /> Remove image
            </Button>
          </div>
        ) : (
          <>
            <input id={`${idBase}-image`} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" onChange={(e) => onImage(e.target.files?.[0])} />
            <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => document.getElementById(`${idBase}-image`)?.click()}>
              {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />} Add image
            </Button>
          </>
        )}
      </div>

      <TypeFields q={q} setOptions={setOptions} setAnswer={setAnswer} idBase={idBase} />

      <div className="grid gap-1.5">
        <Label htmlFor={`${idBase}-explanation`}>
          Answer explanation <span className="font-normal text-muted-foreground">(optional, shown after results are released)</span>
        </Label>
        <Textarea id={`${idBase}-explanation`} value={q.explanation ?? ""} onChange={(e) => set({ explanation: e.target.value || null })} rows={2} />
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.pending}>
          {save.pending && <Loader2 className="animate-spin" />}
          {q.id ? "Save question" : `Add ${typeLabel(q.type).toLowerCase()} question`}
        </Button>
      </div>
    </form>
  );
}

function TypeFields({ q, setOptions, setAnswer, idBase }: { q: EditorQuestion; setOptions: (p: Record<string, unknown>) => void; setAnswer: (p: Record<string, unknown>) => void; idBase: string }) {
  switch (q.type) {
    case "MULTIPLE_CHOICE":
    case "MULTIPLE_SELECT": {
      const choices = readChoices(q.options.choices);
      const single = q.type === "MULTIPLE_CHOICE";
      const correct = single ? [String(q.answer.correct ?? "")] : (Array.isArray(q.answer.correct) ? q.answer.correct.map(String) : []);
      const toggle = (id: string) => {
        if (single) setAnswer({ correct: id });
        else setAnswer({ correct: correct.includes(id) ? correct.filter((c) => c !== id) : [...correct, id] });
      };
      return (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Choices — mark {single ? "the correct answer" : "every correct answer"}</legend>
          {choices.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <input
                type={single ? "radio" : "checkbox"}
                name={`${idBase}-correct`}
                checked={correct.includes(c.id)}
                onChange={() => toggle(c.id)}
                aria-label={`Mark choice ${i + 1} as correct`}
                className="size-4 accent-[var(--primary)]"
              />
              <Input value={c.text} onChange={(e) => setOptions({ choices: choices.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) })} placeholder={`Choice ${i + 1}`} aria-label={`Choice ${i + 1}`} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove choice ${i + 1}`} disabled={choices.length <= 2} onClick={() => setOptions({ choices: choices.filter((x) => x.id !== c.id) })}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={() => setOptions({ choices: [...choices, { id: uid(), text: "" }] })} disabled={choices.length >= 12}>
              <Plus /> Add choice
            </Button>
            {!single && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={Boolean(q.options.partialCredit)} onChange={(e) => setOptions({ partialCredit: e.target.checked })} className="size-4 accent-[var(--primary)]" />
                Partial credit (correct picks minus wrong picks)
              </label>
            )}
          </div>
        </fieldset>
      );
    }
    case "TRUE_FALSE":
      return (
        <fieldset className="flex gap-4">
          <legend className="mb-1 text-sm font-medium">Correct answer</legend>
          {[true, false].map((v) => (
            <label key={String(v)} className="flex items-center gap-2 text-sm">
              <input type="radio" name={`${idBase}-tf`} checked={q.answer.correct === v} onChange={() => setAnswer({ correct: v })} className="size-4 accent-[var(--primary)]" />
              {v ? "True" : "False"}
            </label>
          ))}
        </fieldset>
      );
    case "SHORT_ANSWER": {
      const accepted = Array.isArray(q.answer.accepted) ? q.answer.accepted.map(String) : [];
      return (
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-accepted`}>Accepted answers (one per line)</Label>
          <Textarea id={`${idBase}-accepted`} rows={3} value={accepted.join("\n")} onChange={(e) => setAnswer({ accepted: e.target.value.split("\n") })} />
          <p className="text-xs text-muted-foreground">Matching ignores capitals, extra spaces and ending punctuation. Leave empty to grade every response by hand.</p>
        </div>
      );
    }
    case "LONG_ANSWER":
    case "ESSAY":
      return (
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-minwords`}>Suggested minimum words (optional)</Label>
          <Input id={`${idBase}-minwords`} type="number" min={0} className="w-32" value={typeof q.options.minWords === "number" ? q.options.minWords : ""} onChange={(e) => setOptions({ minWords: e.target.value ? Number(e.target.value) : undefined })} />
          <p className="text-xs text-muted-foreground">Graded by hand after students submit.</p>
        </div>
      );
    case "FILL_BLANK": {
      const n = countBlanks(q.prompt);
      const blanks = readBlanks(q.answer);
      return (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Accepted answers for each blank</legend>
          {n === 0 && <p className="text-sm text-muted-foreground">Type ____ in the question to add a blank.</p>}
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="grid gap-1">
              <Label htmlFor={`${idBase}-blank-${i}`} className="text-xs text-muted-foreground">
                Blank {i + 1} — separate alternatives with commas
              </Label>
              <Input
                id={`${idBase}-blank-${i}`}
                value={(blanks[i] ?? []).join(", ")}
                onChange={(e) => {
                  const next = Array.from({ length: n }, (_, j) => (j === i ? e.target.value.split(",").map((s) => s.trim()) : (blanks[j] ?? [])));
                  setAnswer({ blanks: next, accepted: undefined });
                }}
              />
            </div>
          ))}
        </fieldset>
      );
    }
    case "MATCHING": {
      const left = readChoices(q.options.left);
      const right = readChoices(q.options.right);
      const pairs = readPairs(q.answer);
      const rows = left.map((l) => ({ l, r: right.find((r) => r.id === pairs[l.id]) ?? { id: `r${l.id}`, text: "" } }));
      const write = (next: { l: Choice; r: Choice }[]) => {
        setOptions({ left: next.map((x) => x.l), right: next.map((x) => x.r) });
        setAnswer({ pairs: Object.fromEntries(next.map((x) => [x.l.id, x.r.id])) });
      };
      return (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Pairs — students match each item to its answer (answers are shuffled)</legend>
          {rows.map((row, i) => (
            <div key={row.l.id} className="flex items-center gap-2">
              <Input value={row.l.text} aria-label={`Item ${i + 1}`} placeholder={`Item ${i + 1}`} onChange={(e) => write(rows.map((x) => (x.l.id === row.l.id ? { ...x, l: { ...x.l, text: e.target.value } } : x)))} />
              <span className="text-muted-foreground" aria-hidden>
                →
              </span>
              <Input value={row.r.text} aria-label={`Match for item ${i + 1}`} placeholder="Matching answer" onChange={(e) => write(rows.map((x) => (x.l.id === row.l.id ? { ...x, r: { ...x.r, text: e.target.value } } : x)))} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove pair ${i + 1}`} disabled={rows.length <= 2} onClick={() => write(rows.filter((x) => x.l.id !== row.l.id))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length >= 12}
              onClick={() => {
                const id = uid();
                write([...rows, { l: { id, text: "" }, r: { id: `r${id}`, text: "" } }]);
              }}
            >
              <Plus /> Add pair
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={q.options.partialCredit !== false} onChange={(e) => setOptions({ partialCredit: e.target.checked })} className="size-4 accent-[var(--primary)]" />
              Partial credit per correct match
            </label>
          </div>
        </fieldset>
      );
    }
    case "ORDERING": {
      const items = readChoices(q.options.items);
      const write = (next: Choice[]) => {
        setOptions({ items: next });
        setAnswer({ order: next.map((x) => x.id) });
      };
      const move = (i: number, d: number) => {
        const next = [...items];
        const [x] = next.splice(i, 1);
        next.splice(i + d, 0, x!);
        write(next);
      };
      return (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Items in the correct order (students see them shuffled)</legend>
          {items.map((c, i) => (
            <div key={c.id} className="flex items-center gap-2">
              <span className="w-5 text-right text-sm text-muted-foreground tabular-nums">{i + 1}.</span>
              <Input value={c.text} aria-label={`Item ${i + 1}`} onChange={(e) => write(items.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} />
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move item ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move item ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown />
              </Button>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove item ${i + 1}`} disabled={items.length <= 2} onClick={() => write(items.filter((x) => x.id !== c.id))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" size="sm" disabled={items.length >= 12} onClick={() => write([...items, { id: uid(), text: "" }])}>
              <Plus /> Add item
            </Button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={Boolean(q.options.partialCredit)} onChange={(e) => setOptions({ partialCredit: e.target.checked })} className="size-4 accent-[var(--primary)]" />
              Partial credit per item in the right position
            </label>
          </div>
        </fieldset>
      );
    }
    case "FILE_UPLOAD":
      return (
        <div className="grid gap-1.5">
          <Label htmlFor={`${idBase}-fileinstr`}>Upload instructions (optional)</Label>
          <Input id={`${idBase}-fileinstr`} value={typeof q.options.instructions === "string" ? q.options.instructions : ""} onChange={(e) => setOptions({ instructions: e.target.value })} placeholder="e.g. Upload a photo of your worked solution" />
          <p className="text-xs text-muted-foreground">Graded by hand. Students can upload documents, images or PDFs.</p>
        </div>
      );
  }
}

export function QuestionSummary({ type, prompt, points, className }: { type: QuestionType; prompt: string; points: number; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="text-xs text-muted-foreground">
        {typeLabel(type)} · {points} {points === 1 ? "point" : "points"}
      </p>
      <p className="line-clamp-2 text-sm">{prompt}</p>
    </div>
  );
}
