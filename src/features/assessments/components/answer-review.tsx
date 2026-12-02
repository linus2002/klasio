import { Check, Download, Minus, X } from "lucide-react";
import { Pill } from "@/components/app/status-badge";
import { typeLabel } from "../question-types";
import type { reviewAnswers } from "../queries";
import { GradeAnswerForm } from "./grade-answer-form";

type Item = ReturnType<typeof reviewAnswers>[number];

/**
 * Read-only review of an attempt. In grading mode, each answer gets a points
 * form (manual questions first need grading; auto-graded ones can be overridden).
 */
export function AnswerReview({ items, fileHref, grading, imageHref }: { items: Item[]; fileHref: (answerId: string) => string; grading?: boolean; imageHref: (questionId: string, url: string) => string }) {
  return (
    <ol className="grid gap-3">
      {items.map((it) => {
        const tone = it.needsManual ? "warning" : it.isCorrect ? "success" : it.pointsAwarded && it.pointsAwarded > 0 ? "info" : "danger";
        return (
          <li key={it.questionId} className="rounded-xl border bg-card p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Question {it.index}</span> · {typeLabel(it.type)} · {Math.round(it.timeSpentMs / 1000)}s spent
              </p>
              <Pill tone={tone}>
                {it.needsManual ? (
                  "Needs grading"
                ) : (
                  <span className="inline-flex items-center gap-1">
                    {it.isCorrect ? <Check className="size-3" aria-hidden /> : it.pointsAwarded && it.pointsAwarded > 0 ? <Minus className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
                    {it.pointsAwarded ?? 0}/{it.points}
                  </span>
                )}
              </Pill>
            </div>
            <p className="text-sm whitespace-pre-wrap">{it.prompt}</p>
            {it.imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageHref(it.questionId, it.imageUrl)} alt="" className="mt-2 max-h-48 rounded-md border object-contain" />
            )}
            <div className="mt-3 grid gap-1.5 text-sm">
              <p>
                <span className="text-muted-foreground">Answer: </span>
                {it.fileAnswer && it.answerId ? (
                  <a href={fileHref(it.answerId)} className="inline-flex items-center gap-1 text-primary hover:underline" target="_blank" rel="noreferrer">
                    <Download className="size-3.5" aria-hidden /> {it.fileAnswer.name}
                  </a>
                ) : it.responseText !== null && (it.type === "ESSAY" || it.type === "LONG_ANSWER") ? (
                  <span className="mt-1 block rounded-lg bg-muted/50 p-3 whitespace-pre-wrap">{it.responseText || "No answer"}</span>
                ) : (
                  <span>{it.response}</span>
                )}
              </p>
              {it.correct && (
                <p>
                  <span className="text-muted-foreground">Correct answer: </span>
                  <span className="text-success">{it.correct}</span>
                </p>
              )}
              {it.explanation && <p className="rounded-lg bg-primary-soft/60 p-2.5 text-sm">{it.explanation}</p>}
              {it.feedback && !grading && (
                <p>
                  <span className="text-muted-foreground">Teacher feedback: </span>
                  {it.feedback}
                </p>
              )}
            </div>
            {grading && it.answerId && <GradeAnswerForm answerId={it.answerId} max={it.points} points={it.pointsAwarded} feedback={it.feedback} needsManual={it.needsManual} />}
          </li>
        );
      })}
    </ol>
  );
}
