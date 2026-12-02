"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { QuestionType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Confirm } from "@/components/app/confirm";
import { EmptyState } from "@/components/app/empty-state";
import { NativeSelect } from "@/components/app/form";
import { Pill } from "@/components/app/status-badge";
import { useServerAction } from "@/components/app/use-action";
import { QUESTION_TYPES, describeCorrect, typeLabel } from "../question-types";
import { QuestionEditor, blankQuestion, type EditorQuestion } from "./question-editor";
import { createCategoryAction, deleteCategoryAction, deleteQuestionAction } from "../actions";

type BankQuestion = EditorQuestion & { id: string; categoryId: string | null };

export function BankQuestions({ bankId, questions, categories, editable }: { bankId: string; questions: BankQuestion[]; categories: { id: string; name: string; count: number }[]; editable: boolean }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [type, setType] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<QuestionType | null>(null);
  const [newCat, setNewCat] = useState("");
  const del = useServerAction(deleteQuestionAction);
  const addCat = useServerAction(createCategoryAction, { onSuccess: () => setNewCat("") });
  const delCat = useServerAction(deleteCategoryAction);

  const filtered = useMemo(
    () =>
      questions.filter(
        (q) =>
          (!search || q.prompt.toLowerCase().includes(search.toLowerCase())) &&
          (!category || (category === "none" ? !q.categoryId : q.categoryId === category)) &&
          (!difficulty || q.difficulty === difficulty) &&
          (!type || q.type === type),
      ),
    [questions, search, category, difficulty, type],
  );
  const imageSrc = (q: BankQuestion) => (url: string) => (url === q.imageUrl && url.startsWith("/api/files/") ? `/question-banks/${bankId}/image/${q.id}` : url);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
      <div className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap gap-2">
          <Input aria-label="Search questions" placeholder="Search questions" value={search} onChange={(e) => setSearch(e.target.value)} className="w-56" />
          <NativeSelect aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
            <option value="">All categories</option>
            <option value="none">Uncategorised</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="Filter by difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-auto">
            <option value="">Any difficulty</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </NativeSelect>
          <NativeSelect aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)} className="w-auto">
            <option value="">All types</option>
            {QUESTION_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <p className="text-sm text-muted-foreground">
          Showing {filtered.length} of {questions.length} question{questions.length === 1 ? "" : "s"}
        </p>
        {adding && <QuestionEditor key={adding} target={{ bankId }} initial={{ ...blankQuestion(adding), categoryId: category && category !== "none" ? category : null }} categories={categories} onDone={() => setAdding(null)} />}
        {filtered.length === 0 && !adding && <EmptyState title={questions.length ? "No questions match these filters" : "This bank is empty"} description={editable && !questions.length ? "Add your first question." : undefined} compact />}
        <ul className="grid gap-3">
          {filtered.map((q) =>
            editing === q.id ? (
              <li key={q.id}>
                <QuestionEditor target={{ bankId }} initial={q} categories={categories} imageSrc={imageSrc(q)} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={q.id} className="flex gap-3 rounded-xl border bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{typeLabel(q.type)}</span>
                    <span>· {q.points} pt</span>
                    {q.difficulty && <Pill>{q.difficulty}</Pill>}
                    {q.categoryId && <Pill tone="info">{categories.find((c) => c.id === q.categoryId)?.name}</Pill>}
                  </p>
                  <p className="mt-1 text-sm whitespace-pre-wrap">{q.prompt}</p>
                  {q.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageSrc(q)(q.imageUrl)} alt="" className="mt-2 max-h-28 rounded-md border object-contain" />
                  )}
                  {describeCorrect(q) && <p className="mt-2 text-xs text-success">Answer: {describeCorrect(q)}</p>}
                </div>
                {editable && (
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label="Edit question" onClick={() => setEditing(q.id)}>
                      <Pencil />
                    </Button>
                    <Confirm
                      title="Delete this question from the bank?"
                      description="Quizzes that already imported it keep their own copy."
                      confirmLabel="Delete"
                      onConfirm={() => del.run({ questionId: q.id })}
                      trigger={(open) => (
                        <Button variant="ghost" size="icon-sm" aria-label="Delete question" onClick={open}>
                          <Trash2 />
                        </Button>
                      )}
                    />
                  </div>
                )}
              </li>
            ),
          )}
        </ul>
        {editable && !adding && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="justify-self-start" />}>
              <Plus /> Add question
            </DropdownMenuTrigger>
            <DropdownMenuContent className="w-52">
              {QUESTION_TYPES.map((t) => (
                <DropdownMenuItem key={t.value} onClick={() => setAdding(t.value)}>
                  {t.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <aside className="grid content-start gap-3 rounded-xl border bg-card p-4">
        <h2 className="text-sm font-semibold">Categories</h2>
        {categories.length === 0 && <p className="text-sm text-muted-foreground">No categories yet.</p>}
        <ul className="grid gap-1">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center gap-2 text-sm">
              <button type="button" className="flex-1 truncate text-left hover:underline" onClick={() => setCategory(c.id)}>
                {c.name}
              </button>
              <span className="text-xs text-muted-foreground tabular-nums">{c.count}</span>
              {editable && (
                <Confirm
                  title={`Delete the "${c.name}" category?`}
                  description="Its questions stay in the bank, uncategorised."
                  confirmLabel="Delete"
                  onConfirm={() => delCat.run({ categoryId: c.id })}
                  trigger={(open) => (
                    <Button variant="ghost" size="icon-xs" aria-label={`Delete category ${c.name}`} onClick={open}>
                      <Trash2 />
                    </Button>
                  )}
                />
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (newCat.trim()) void addCat.run({ bankId, name: newCat });
            }}
          >
            <Input aria-label="New category name" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <Button type="submit" size="sm" variant="outline" disabled={!newCat.trim() || addCat.pending}>
              Add
            </Button>
          </form>
        )}
      </aside>
    </div>
  );
}
