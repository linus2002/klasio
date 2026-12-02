"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saveRubricAction } from "../actions";

type Level = { label: string; description: string; points: number };
type Criterion = { title: string; description: string; levels: Level[] };
export type RubricDraft = { id?: string; title: string; criteria: Criterion[] };

const DEFAULT_LEVELS: Level[] = [
  { label: "Excellent", description: "", points: 4 },
  { label: "Proficient", description: "", points: 3 },
  { label: "Developing", description: "", points: 2 },
  { label: "Beginning", description: "", points: 1 },
];

export function RubricEditorDialog({ initial, trigger }: { initial?: RubricDraft; trigger: (open: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{initial?.id ? "Edit rubric" : "New rubric"}</DialogTitle>
            <DialogDescription>Each criterion has performance levels with points. The total of the highest levels is the rubric&apos;s maximum.</DialogDescription>
          </DialogHeader>
          {open && <RubricEditor initial={initial} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RubricEditor({ initial, onDone }: { initial?: RubricDraft; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(initial?.title ?? "");
  const [criteria, setCriteria] = useState<Criterion[]>(initial?.criteria ?? [{ title: "", description: "", levels: DEFAULT_LEVELS.map((l) => ({ ...l })) }]);
  const [busy, setBusy] = useState(false);
  const max = criteria.reduce((s, c) => s + Math.max(0, ...c.levels.map((l) => l.points || 0)), 0);

  const update = (ci: number, patch: Partial<Criterion>) => setCriteria((cs) => cs.map((c, i) => (i === ci ? { ...c, ...patch } : c)));
  const updateLevel = (ci: number, li: number, patch: Partial<Level>) =>
    setCriteria((cs) => cs.map((c, i) => (i === ci ? { ...c, levels: c.levels.map((l, j) => (j === li ? { ...l, ...patch } : l)) } : c)));

  async function save() {
    setBusy(true);
    const res = await saveRubricAction({
      rubricId: initial?.id,
      title,
      criteria: criteria.map((c) => ({ title: c.title, description: c.description || undefined, levels: c.levels.map((l) => ({ label: l.label, description: l.description || undefined, points: Number(l.points) || 0 })) })),
    });
    setBusy(false);
    if (res.ok) {
      toast.success(res.message ?? "Rubric saved.");
      router.refresh();
      onDone();
    } else {
      const fieldMsg = res.fieldErrors ? Object.values(res.fieldErrors).flat().filter(Boolean)[0] : undefined;
      toast.error(fieldMsg ?? res.error);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor="rubric-title" className="text-sm font-medium">
          Rubric title
        </label>
        <Input id="rubric-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
      </div>
      {criteria.map((c, ci) => (
        <fieldset key={ci} className="grid gap-3 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">Criterion {ci + 1}</legend>
          <div className="flex gap-2">
            <Input aria-label={`Criterion ${ci + 1} title`} placeholder="e.g. Use of evidence" value={c.title} onChange={(e) => update(ci, { title: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove criterion ${ci + 1}`} disabled={criteria.length === 1} onClick={() => setCriteria((cs) => cs.filter((_, i) => i !== ci))}>
              <Trash2 />
            </Button>
          </div>
          <Input aria-label={`Criterion ${ci + 1} description`} placeholder="Description (optional)" value={c.description} onChange={(e) => update(ci, { description: e.target.value })} />
          <div className="grid gap-2 sm:grid-cols-2">
            {c.levels.map((l, li) => (
              <div key={li} className="grid grid-cols-[1fr_72px_auto] gap-1.5 rounded-md bg-muted/40 p-2">
                <Input aria-label={`Level ${li + 1} label`} value={l.label} onChange={(e) => updateLevel(ci, li, { label: e.target.value })} />
                <Input aria-label={`Level ${li + 1} points`} type="number" min={0} step="0.5" value={l.points} onChange={(e) => updateLevel(ci, li, { points: Number(e.target.value) })} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove level ${li + 1}`}
                  disabled={c.levels.length === 1}
                  onClick={() => update(ci, { levels: c.levels.filter((_, j) => j !== li) })}
                >
                  <Trash2 />
                </Button>
                <Input
                  aria-label={`Level ${li + 1} description`}
                  className="col-span-3"
                  placeholder="What this level looks like (optional)"
                  value={l.description}
                  onChange={(e) => updateLevel(ci, li, { description: e.target.value })}
                />
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={c.levels.length >= 10} onClick={() => update(ci, { levels: [...c.levels, { label: "", description: "", points: 0 }] })}>
            <Plus /> Add level
          </Button>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={criteria.length >= 30}
          onClick={() => setCriteria((cs) => [...cs, { title: "", description: "", levels: DEFAULT_LEVELS.map((l) => ({ ...l })) }])}
        >
          <Plus /> Add criterion
        </Button>
        <span className="text-sm text-muted-foreground">Maximum {max} points</span>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save rubric"}
        </Button>
      </div>
    </div>
  );
}
