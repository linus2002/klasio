"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { Pill } from "@/components/app/status-badge";
import { useServerAction } from "@/components/app/use-action";
import { cn } from "@/lib/utils";
import { deletePathAction, deleteStepAction, publishPathAction, reorderStepsAction, saveStepAction, updatePathAction, createPathAction } from "../actions";
import { KIND_LABELS } from "./labels";

export type EditorStep = {
  id: string;
  title: string;
  objective: string | null;
  kind: string;
  masteryThreshold: number;
  prerequisiteIds: string[];
  link: string;
  linkLabel: string | null;
};

type Options = { classwork: { id: string; title: string; type: string }[]; resources: { id: string; title: string; scope: string }[] };

export function CreatePathDialog({ classes }: { classes: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  if (!classes.length) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New path
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New learning path</DialogTitle>
            <DialogDescription>A sequence of activities with prerequisites, mastery targets and support steps.</DialogDescription>
          </DialogHeader>
          <ActionForm action={createPathAction} className="grid gap-4" refresh={false}>
            <Field label="Class" name="classroomId">
              <NativeSelect id="classroomId" name="classroomId">
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Title" name="title">
              <Input id="title" name="title" required autoFocus placeholder="e.g. Mastering cellular respiration" />
            </Field>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" rows={3} />
            </Field>
            <DialogFooter>
              <SubmitButton>Create path</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PathSettings({ id, title, description, published }: { id: string; title: string; description: string | null; published: boolean }) {
  const [open, setOpen] = useState(false);
  const publish = useServerAction(publishPathAction);
  const del = useServerAction(deletePathAction, { refresh: false });
  return (
    <>
      <Button variant={published ? "outline" : "default"} disabled={publish.pending} onClick={() => publish.run({ id, published: !published })}>
        {published ? "Unpublish" : "Publish to students"}
      </Button>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Pencil /> Edit
      </Button>
      <Confirm
        title="Delete this learning path?"
        description="Students lose access and their progress on it. Linked classwork and resources are not affected."
        confirmLabel="Delete path"
        onConfirm={() => del.run({ id })}
        trigger={(o) => (
          <Button variant="destructive" onClick={o}>
            <Trash2 /> Delete
          </Button>
        )}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit path</DialogTitle>
          </DialogHeader>
          <ActionForm action={updatePathAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="id" value={id} />
            <Field label="Title" name="title">
              <Input id="title" name="title" defaultValue={title} required />
            </Field>
            <Field label="Description" name="description" optional>
              <Textarea id="description" name="description" defaultValue={description ?? ""} rows={3} />
            </Field>
            <DialogFooter>
              <SubmitButton>Save</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StepEditor({ pathId, steps: initial, options }: { pathId: string; steps: EditorStep[]; options: Options }) {
  const [steps, setSteps] = useState(initial);
  const [editing, setEditing] = useState<EditorStep | "new" | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const reorder = useServerAction(reorderStepsAction, { refresh: false });
  const del = useServerAction(deleteStepAction, { success: "Step removed." });
  useEffect(() => setSteps(initial), [initial]);

  async function commit(next: EditorStep[]) {
    const prev = steps;
    setSteps(next);
    const res = await reorder.run({ pathId, stepIds: next.map((s) => s.id) });
    if (!res.ok) setSteps(prev);
  }
  function move(index: number, delta: number) {
    const to = index + delta;
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    const [s] = next.splice(index, 1);
    next.splice(to, 0, s!);
    void commit(next);
    toast.success(`Moved "${s!.title}" to position ${to + 1}.`);
  }
  const titleOf = (id: string) => steps.find((s) => s.id === id)?.title ?? "Removed step";

  return (
    <div className="grid gap-3">
      {steps.length === 0 && <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">No steps yet. Add the first activity of this path.</p>}
      <ol className="grid gap-2" aria-label="Path steps">
        {steps.map((s, i) => (
          <li
            key={s.id}
            draggable
            onDragStart={() => setDragId(s.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (!dragId || dragId === s.id) return;
              const next = steps.filter((x) => x.id !== dragId);
              next.splice(i, 0, steps.find((x) => x.id === dragId)!);
              setDragId(null);
              void commit(next);
            }}
            className={cn("flex items-start gap-2 rounded-xl border bg-card p-3", dragId === s.id && "opacity-50")}
          >
            <GripVertical className="mt-1 size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
            <span className="mt-0.5 w-6 shrink-0 text-sm tabular-nums text-muted-foreground">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium">{s.title}</p>
                <Pill tone={s.kind === "remedial" ? "warning" : s.kind === "advanced" ? "info" : s.kind === "milestone" ? "success" : "muted"}>{KIND_LABELS[s.kind]}</Pill>
              </div>
              {s.objective && <p className="mt-0.5 text-xs text-muted-foreground">{s.objective}</p>}
              <p className="mt-1 text-xs text-muted-foreground">
                {s.linkLabel ? `Linked: ${s.linkLabel}` : s.kind === "milestone" ? "Completes when its prerequisites are done" : "Students mark it done"}
                {s.link.startsWith("cw:") && ` · mastery at ${s.masteryThreshold}%`}
                {s.prerequisiteIds.length > 0 && ` · after ${s.prerequisiteIds.map(titleOf).join(", ")}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center">
              <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.title} up`} disabled={i === 0 || reorder.pending} onClick={() => move(i, -1)}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.title} down`} disabled={i === steps.length - 1 || reorder.pending} onClick={() => move(i, 1)}>
                <ArrowDown />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${s.title}`} onClick={() => setEditing(s)}>
                <Pencil />
              </Button>
              <Confirm
                title={`Remove "${s.title}"?`}
                description="Other steps that required it will no longer wait for it."
                confirmLabel="Remove"
                onConfirm={() => del.run({ id: s.id })}
                trigger={(o) => (
                  <Button variant="ghost" size="icon-sm" aria-label={`Remove ${s.title}`} onClick={o}>
                    <Trash2 />
                  </Button>
                )}
              />
            </div>
          </li>
        ))}
      </ol>
      <div>
        <Button variant="outline" onClick={() => setEditing("new")}>
          <Plus /> Add step
        </Button>
      </div>
      <StepDialog pathId={pathId} step={editing} steps={steps} options={options} onClose={() => setEditing(null)} />
    </div>
  );
}

function StepDialog({ pathId, step, steps, options, onClose }: { pathId: string; step: EditorStep | "new" | null; steps: EditorStep[]; options: Options; onClose: () => void }) {
  const current = step && step !== "new" ? step : null;
  const [kind, setKind] = useState(current?.kind ?? "core");
  const [link, setLink] = useState(current?.link ?? "");
  useEffect(() => {
    setKind(current?.kind ?? "core");
    setLink(current?.link ?? "");
  }, [current]);
  return (
    <Dialog open={step !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{current ? "Edit step" : "Add step"}</DialogTitle>
          <DialogDescription>Link classwork to measure mastery automatically, or a resource students mark as done.</DialogDescription>
        </DialogHeader>
        <ActionForm action={saveStepAction} className="grid gap-4" onSuccess={onClose} key={current?.id ?? "new"}>
          <input type="hidden" name="pathId" value={pathId} />
          {current && <input type="hidden" name="stepId" value={current.id} />}
          <Field label="Title" name="title">
            <Input id="title" name="title" defaultValue={current?.title} required autoFocus />
          </Field>
          <Field label="Learning objective" name="objective" optional>
            <Textarea id="objective" name="objective" defaultValue={current?.objective ?? ""} rows={2} placeholder="Students will be able to…" />
          </Field>
          <Field label="Kind" name="kind" hint="Remedial steps are suggested after a low score; advanced steps after mastery.">
            <NativeSelect id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(KIND_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {kind !== "milestone" && (
            <Field label="Activity" name="link" optional>
              <NativeSelect id="link" name="link" value={link} onChange={(e) => setLink(e.target.value)}>
                <option value="">None — students mark it done</option>
                {options.classwork.length > 0 && (
                  <optgroup label="Classwork">
                    {options.classwork.map((c) => (
                      <option key={c.id} value={`cw:${c.id}`}>
                        {c.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                {options.resources.length > 0 && (
                  <optgroup label="Resources">
                    {options.resources.map((r) => (
                      <option key={r.id} value={`res:${r.id}`}>
                        {r.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </NativeSelect>
            </Field>
          )}
          {kind !== "milestone" && link.startsWith("cw:") && (
            <Field label="Mastery threshold (%)" name="masteryThreshold" hint="Score on the linked classwork that counts as mastered.">
              <Input id="masteryThreshold" name="masteryThreshold" type="number" min={0} max={100} defaultValue={current?.masteryThreshold ?? 75} />
            </Field>
          )}
          {steps.filter((s) => s.id !== current?.id).length > 0 && (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-sm font-medium">Prerequisites</legend>
              {steps
                .filter((s) => s.id !== current?.id)
                .map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="prerequisiteIds[]" value={s.id} defaultChecked={current?.prerequisiteIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                    {s.title}
                  </label>
                ))}
            </fieldset>
          )}
          <DialogFooter>
            <SubmitButton>{current ? "Save step" : "Add step"}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
