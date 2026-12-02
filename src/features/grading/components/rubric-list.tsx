"use client";

import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteRubricAction, duplicateRubricAction } from "../actions";
import { RubricEditorDialog, type RubricDraft } from "./rubric-editor";

type Rubric = {
  id: string;
  title: string;
  mine: boolean;
  owner: string;
  used: boolean;
  criteria: { title: string; description: string | null; levels: { label: string; description: string | null; points: number }[] }[];
};

export function NewRubricButton() {
  return (
    <RubricEditorDialog
      trigger={(open) => (
        <Button onClick={open}>
          <Plus /> New rubric
        </Button>
      )}
    />
  );
}

export function RubricList({ rubrics }: { rubrics: Rubric[] }) {
  const del = useServerAction(deleteRubricAction);
  const dup = useServerAction(duplicateRubricAction);
  return (
    <div className="grid gap-4">
      {rubrics.map((r) => {
        const max = r.criteria.reduce((s, c) => s + Math.max(0, ...c.levels.map((l) => l.points)), 0);
        const draft: RubricDraft = {
          id: r.id,
          title: r.title,
          criteria: r.criteria.map((c) => ({ title: c.title, description: c.description ?? "", levels: c.levels.map((l) => ({ label: l.label, description: l.description ?? "", points: l.points })) })),
        };
        return (
          <article key={r.id} className="rounded-xl border bg-card">
            <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-medium">{r.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {r.criteria.length} criteria · {max} points{!r.mine ? ` · by ${r.owner}` : ""}
                  {r.used ? " · used in grading" : ""}
                </p>
              </div>
              {r.mine && !r.used && (
                <RubricEditorDialog
                  initial={draft}
                  trigger={(open) => (
                    <Button variant="ghost" size="sm" onClick={open}>
                      <Pencil /> Edit
                    </Button>
                  )}
                />
              )}
              <Button variant="ghost" size="sm" onClick={() => dup.run({ rubricId: r.id })} disabled={dup.pending}>
                <Copy /> Duplicate
              </Button>
              {r.mine && !r.used && (
                <Confirm
                  title={`Delete "${r.title}"?`}
                  description="Classwork using this rubric will no longer have one."
                  confirmLabel="Delete"
                  onConfirm={() => del.run({ rubricId: r.id })}
                  trigger={(open) => (
                    <Button variant="ghost" size="sm" onClick={open}>
                      <Trash2 /> Delete
                    </Button>
                  )}
                />
              )}
            </header>
            <div className="overflow-x-auto p-4">
              <table className="w-full text-sm">
                <tbody>
                  {r.criteria.map((c, i) => (
                    <tr key={i} className="border-b align-top last:border-0">
                      <th scope="row" className="w-48 py-2 pr-3 text-left font-medium">
                        {c.title}
                        {c.description && <span className="block text-xs font-normal text-muted-foreground">{c.description}</span>}
                      </th>
                      {c.levels.map((l, j) => (
                        <td key={j} className="min-w-28 py-2 pr-3">
                          <span className="font-medium">{l.label}</span> <span className="text-muted-foreground">· {l.points}</span>
                          {l.description && <span className="block text-xs text-muted-foreground">{l.description}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        );
      })}
    </div>
  );
}
