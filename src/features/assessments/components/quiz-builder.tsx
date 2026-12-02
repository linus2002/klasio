"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, GripVertical, Library, Pencil, Plus, Save, Trash2 } from "lucide-react";
import type { QuestionType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Confirm } from "@/components/app/confirm";
import { EmptyState } from "@/components/app/empty-state";
import { NativeSelect } from "@/components/app/form";
import { Pill } from "@/components/app/status-badge";
import { useServerAction } from "@/components/app/use-action";
import { cn } from "@/lib/utils";
import { QUESTION_TYPES, describeCorrect, typeLabel } from "../question-types";
import type { BuilderData, BuilderQuestion } from "../queries";
import { QuestionEditor, blankQuestion, type EditorQuestion } from "./question-editor";
import {
  applyQuizTemplateAction,
  deleteQuestionAction,
  deleteQuizTemplateAction,
  duplicateQuestionAction,
  importFromBankAction,
  reorderQuestionsAction,
  saveQuizTemplateAction,
  saveToBankAction,
} from "../actions";

export function QuizBuilder({
  quizId,
  classworkId,
  classroomId,
  data,
}: {
  quizId: string;
  classworkId: string;
  classroomId: string;
  data: Pick<BuilderData, "questions" | "banks" | "editableBanks" | "templates" | "attemptCount">;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<QuestionType | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const reorder = useServerAction(reorderQuestionsAction, { onSuccess: () => setOrder(null) });
  const del = useServerAction(deleteQuestionAction);
  const dup = useServerAction(duplicateQuestionAction);

  const questions = useMemo(() => {
    if (!order) return data.questions;
    return order.map((id) => data.questions.find((q) => q.id === id)).filter((q): q is BuilderQuestion => Boolean(q));
  }, [order, data.questions]);
  const total = data.questions.reduce((s, q) => s + (q.versionLabel ? 0 : q.points), 0);

  const commit = (ids: string[]) => {
    setOrder(ids);
    void reorder.run({ quizId, questionIds: ids });
  };
  const move = (i: number, d: number) => {
    const ids = questions.map((q) => q.id);
    const [x] = ids.splice(i, 1);
    ids.splice(i + d, 0, x!);
    commit(ids);
  };
  const imageSrcFor = (q: BuilderQuestion) => (url: string) => (url === q.imageUrl && url.startsWith("/api/files/") ? `/classes/${classroomId}/quiz/${classworkId}/image/${q.id}` : url);

  return (
    <div className="grid gap-4">
      {data.attemptCount > 0 && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" role="status">
          Students have already made {data.attemptCount} attempt{data.attemptCount === 1 ? "" : "s"}. Answer key changes don&apos;t re-grade automatically — use <span className="font-medium">Re-grade attempts</span> on the results page afterwards.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {data.questions.length} question{data.questions.length === 1 ? "" : "s"} · {total} points
          {data.questions.some((q) => q.versionLabel) ? " (plus version forms)" : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <ImportFromBank quizId={quizId} banks={data.banks} />
          {data.questions.length > 0 && <SaveToBank quizId={quizId} banks={data.editableBanks} questions={data.questions} />}
          <Templates classworkId={classworkId} templates={data.templates} hasQuestions={data.questions.length > 0} />
        </div>
      </div>

      {questions.length === 0 && !adding && <EmptyState title="No questions yet" description="Add questions below, import them from a question bank, or start from a template." compact />}

      <ol className="grid gap-3">
        {questions.map((q, i) => (
          <li
            key={q.id}
            draggable={editing === null}
            onDragStart={() => setDragId(q.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (!dragId || dragId === q.id) return;
              const ids = questions.map((x) => x.id).filter((id) => id !== dragId);
              ids.splice(i, 0, dragId);
              setDragId(null);
              commit(ids);
            }}
            className={cn(dragId === q.id && "opacity-50")}
          >
            {editing === q.id ? (
              <QuestionEditor target={{ quizId }} initial={q as EditorQuestion} allowVersions imageSrc={imageSrcFor(q)} onDone={() => setEditing(null)} />
            ) : (
              <div className="flex gap-3 rounded-xl border bg-card p-4">
                <GripVertical className="mt-0.5 hidden size-4 shrink-0 cursor-grab text-muted-foreground sm:block" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Question {i + 1}</span>
                    <span>{typeLabel(q.type)}</span>
                    <span>
                      · {q.points} {q.points === 1 ? "point" : "points"}
                    </span>
                    {q.versionLabel && <Pill tone="info">Form {q.versionLabel}</Pill>}
                    {q.difficulty && <Pill>{q.difficulty}</Pill>}
                    {q.sourceId && <Pill>From bank</Pill>}
                  </p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{q.prompt}</p>
                  {q.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageSrcFor(q)(q.imageUrl)} alt="" className="mt-2 max-h-32 rounded-md border object-contain" />
                  )}
                  {describeCorrect(q) && <p className="mt-2 text-xs text-success">Answer: {describeCorrect(q)}</p>}
                  {["LONG_ANSWER", "ESSAY", "FILE_UPLOAD"].includes(q.type) && <p className="mt-2 text-xs text-muted-foreground">Graded by hand</p>}
                  {q.type === "SHORT_ANSWER" && !describeCorrect(q) && <p className="mt-2 text-xs text-muted-foreground">Graded by hand (no accepted answers)</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start">
                  <Button variant="ghost" size="icon-sm" aria-label={`Move question ${i + 1} up`} disabled={i === 0 || reorder.pending} onClick={() => move(i, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Move question ${i + 1} down`} disabled={i === questions.length - 1 || reorder.pending} onClick={() => move(i, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit question ${i + 1}`} onClick={() => setEditing(q.id)}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={`Duplicate question ${i + 1}`} disabled={dup.pending} onClick={() => dup.run({ questionId: q.id })}>
                    <Copy />
                  </Button>
                  <Confirm
                    title="Delete this question?"
                    description="This can't be undone."
                    confirmLabel="Delete"
                    onConfirm={() => del.run({ questionId: q.id })}
                    trigger={(open) => (
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete question ${i + 1}`} onClick={open}>
                        <Trash2 />
                      </Button>
                    )}
                  />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>

      {adding ? (
        <QuestionEditor key={adding} target={{ quizId }} initial={blankQuestion(adding)} allowVersions onDone={() => setAdding(null)} />
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" className="justify-self-start" />}>
            <Plus /> Add question
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            {QUESTION_TYPES.map((t) => (
              <DropdownMenuItem key={t.value} onClick={() => setAdding(t.value)}>
                {t.label}
                <span className="ml-auto text-xs text-muted-foreground">{t.auto === "yes" ? "Auto" : t.auto === "partial" ? "Auto or manual" : "Manual"}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

function ImportFromBank({ quizId, banks }: { quizId: string; banks: BuilderData["banks"] }) {
  const [open, setOpen] = useState(false);
  const [bankId, setBankId] = useState(banks[0]?.id ?? "");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const imp = useServerAction(importFromBankAction, {
    onSuccess: () => {
      setOpen(false);
      setSelected([]);
    },
  });
  const bank = banks.find((b) => b.id === bankId);
  const list = (bank?.questions ?? []).filter((q) => (!category || q.categoryId === category) && (!search || q.prompt.toLowerCase().includes(search.toLowerCase())));
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Library /> Import from bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Import questions</DialogTitle>
            <DialogDescription>Questions are copied into this quiz, so later bank edits won&apos;t change it.</DialogDescription>
          </DialogHeader>
          {banks.length === 0 ? (
            <p className="text-sm text-muted-foreground">No question banks are available to you yet. Create one from Question banks in the sidebar.</p>
          ) : (
            <div className="grid gap-3">
              <div className="flex flex-wrap gap-2">
                <NativeSelect aria-label="Question bank" value={bankId} onChange={(e) => { setBankId(e.target.value); setCategory(""); setSelected([]); }} className="w-auto">
                  {banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.questions.length})
                    </option>
                  ))}
                </NativeSelect>
                {bank && bank.categories.length > 0 && (
                  <NativeSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
                    <option value="">All categories</option>
                    {bank.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <Input aria-label="Search questions" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="w-48" />
              </div>
              <ul className="grid max-h-80 gap-1 overflow-y-auto">
                {list.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No matching questions.</li>}
                {list.map((q) => (
                  <li key={q.id}>
                    <label className="flex cursor-pointer gap-3 rounded-lg border p-2.5 hover:bg-accent">
                      <input
                        type="checkbox"
                        className="mt-1 size-4 accent-[var(--primary)]"
                        checked={selected.includes(q.id)}
                        onChange={(e) => setSelected((s) => (e.target.checked ? [...s, q.id] : s.filter((x) => x !== q.id)))}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs text-muted-foreground">
                          {typeLabel(q.type)} · {q.points} pt{q.difficulty ? ` · ${q.difficulty}` : ""}
                        </span>
                        <span className="line-clamp-2 block text-sm">{q.prompt}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!selected.length || imp.pending} onClick={() => imp.run({ quizId, questionIds: selected })}>
              Import {selected.length || ""} question{selected.length === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function SaveToBank({ quizId, banks, questions }: { quizId: string; banks: { id: string; name: string }[]; questions: BuilderQuestion[] }) {
  const [open, setOpen] = useState(false);
  const [bankId, setBankId] = useState(banks[0]?.id ?? "");
  const [selected, setSelected] = useState<string[]>(questions.map((q) => q.id));
  const save = useServerAction(saveToBankAction, { onSuccess: () => setOpen(false), refresh: false });
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Save /> Save to bank
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Save questions to a bank</DialogTitle>
            <DialogDescription>Reuse these questions in other quizzes or share them with colleagues.</DialogDescription>
          </DialogHeader>
          {banks.length === 0 ? (
            <p className="text-sm text-muted-foreground">You don&apos;t own any question banks yet. Create one from Question banks in the sidebar.</p>
          ) : (
            <div className="grid gap-3">
              <NativeSelect aria-label="Destination bank" value={bankId} onChange={(e) => setBankId(e.target.value)}>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </NativeSelect>
              <ul className="grid max-h-72 gap-1 overflow-y-auto">
                {questions.map((q, i) => (
                  <li key={q.id}>
                    <label className="flex gap-3 rounded-lg p-2 text-sm hover:bg-accent">
                      <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={selected.includes(q.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, q.id] : s.filter((x) => x !== q.id)))} />
                      <span className="line-clamp-1">
                        {i + 1}. {q.prompt}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!bankId || !selected.length || save.pending} onClick={() => save.run({ quizId, bankId, questionIds: selected })}>
              Save {selected.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Templates({ classworkId, templates, hasQuestions }: { classworkId: string; templates: BuilderData["templates"]; hasQuestions: boolean }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [shared, setShared] = useState(false);
  const [includeSettings, setIncludeSettings] = useState(true);
  const save = useServerAction(saveQuizTemplateAction, { onSuccess: () => setTitle("") });
  const apply = useServerAction(applyQuizTemplateAction, { onSuccess: () => setOpen(false) });
  const del = useServerAction(deleteQuizTemplateAction);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Templates
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Quiz and exam templates</DialogTitle>
            <DialogDescription>Save this quiz for reuse, or add questions from a saved template.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            {hasQuestions && (
              <div className="grid gap-2 rounded-lg border p-3">
                <p className="text-sm font-medium">Save this quiz as a template</p>
                <Input aria-label="Template name" placeholder="Template name" value={title} onChange={(e) => setTitle(e.target.value)} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={shared} onChange={(e) => setShared(e.target.checked)} />
                  Share with teachers in my institution
                </label>
                <Button className="justify-self-start" disabled={!title.trim() || save.pending} onClick={() => save.run({ classworkId, title, shared })}>
                  Save template
                </Button>
              </div>
            )}
            <div className="grid gap-2">
              <p className="text-sm font-medium">Use a template</p>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={includeSettings} onChange={(e) => setIncludeSettings(e.target.checked)} />
                Also copy the template&apos;s quiz settings
              </label>
              {templates.length === 0 ? (
                <p className="text-sm text-muted-foreground">No templates yet.</p>
              ) : (
                <ul className="grid max-h-64 gap-1 overflow-y-auto">
                  {templates.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        {t.title} <span className="text-muted-foreground">· {t.questionCount} questions{t.shared ? " · shared" : ""}</span>
                      </span>
                      <Button size="xs" variant="outline" disabled={apply.pending} onClick={() => apply.run({ classworkId, templateId: t.id, includeSettings })}>
                        Add questions
                      </Button>
                      {t.mine && (
                        <Confirm
                          title="Delete this template?"
                          confirmLabel="Delete"
                          onConfirm={() => del.run({ templateId: t.id })}
                          trigger={(o) => (
                            <Button size="xs" variant="ghost" onClick={o}>
                              Delete
                            </Button>
                          )}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
