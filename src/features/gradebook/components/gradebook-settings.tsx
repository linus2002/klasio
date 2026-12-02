"use client";

import { useState } from "react";
import { Pencil, Plus, Settings2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { createCategoryAction, deleteCategoryAction, setGradingOptionsAction, updateCategoryAction } from "../actions";

type Props = {
  classroomId: string;
  method: "total_points" | "weighted" | "ungraded";
  scaleId: string | null;
  scales: { id: string; name: string; isDefault: boolean }[];
  missingAsZero: boolean;
  attendanceWeight: number;
  attendanceAllowed: boolean;
  canManage: boolean;
  categories: { id: string; name: string; weight: number }[];
};

export function GradebookSettings(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Settings2 /> Grading setup
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Grading setup</DialogTitle>
            <DialogDescription>How overall grades are calculated in this class. Changes apply immediately to every student.</DialogDescription>
          </DialogHeader>
          {p.canManage && (
            <ActionForm action={setGradingOptionsAction} className="grid gap-4" successMessage="Grading options saved.">
              <input type="hidden" name="classroomId" value={p.classroomId} />
              <Field label="Overall grade calculation" name="gradingMethod">
                <NativeSelect id="gradingMethod" name="gradingMethod" defaultValue={p.method}>
                  <option value="total_points">Total points — points earned ÷ points possible</option>
                  <option value="weighted">Weighted by category</option>
                  <option value="ungraded">No overall grade</option>
                </NativeSelect>
              </Field>
              <Field label="Grading scale" name="gradingScaleId" hint="Descriptors shown next to percentages. Scales are managed by your institution.">
                <NativeSelect id="gradingScaleId" name="gradingScaleId" defaultValue={p.scaleId ?? ""}>
                  <option value="">Institution default</option>
                  {p.scales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.isDefault ? " (default)" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <CheckboxField
                name="missingAsZero"
                label="Count missing work as zero"
                description="Past-due work that was never turned in counts as 0 in the overall grade. When off, only returned grades count."
                defaultChecked={p.missingAsZero}
              />
              {p.attendanceAllowed && (
                <Field label="Attendance weight (%)" name="attendanceWeight" hint="Your institution allows attendance to count toward grades. Set 0 to turn it off.">
                  <Input id="attendanceWeight" name="attendanceWeight" type="number" min={0} max={50} defaultValue={p.attendanceWeight} className="w-28" />
                </Field>
              )}
              <div className="flex justify-end">
                <SubmitButton>Save options</SubmitButton>
              </div>
            </ActionForm>
          )}
          <CategoryManager classroomId={p.classroomId} categories={p.categories} weighted={p.method === "weighted"} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function CategoryManager({ classroomId, categories, weighted }: { classroomId: string; categories: Props["categories"]; weighted: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const del = useServerAction(deleteCategoryAction);
  const total = categories.reduce((s, c) => s + c.weight, 0);
  return (
    <section className="grid gap-3 border-t pt-4">
      <div>
        <h3 className="text-sm font-semibold">Grade categories</h3>
        <p className="text-xs text-muted-foreground">Assign classwork to a category when you create it. {weighted ? "Weights should add up to 100%." : "Weights are only used in weighted mode."}</p>
      </div>
      {weighted && categories.length > 0 && total !== 100 && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs" role="status">
          Weights add up to {total}%. Overall grades are normalised over categories that have graded work
          {total < 100 ? `, and uncategorised work counts for the remaining ${100 - total}%.` : ", and uncategorised work is left out."}
        </p>
      )}
      <ul className="grid gap-2">
        {categories.map((c) =>
          editing === c.id ? (
            <li key={c.id}>
              <ActionForm action={updateCategoryAction} className="flex flex-wrap items-end gap-2" onSuccess={() => setEditing(null)} successMessage="Category saved.">
                <input type="hidden" name="categoryId" value={c.id} />
                <Field label="Name" name="name" className="flex-1">
                  <Input id={`n-${c.id}`} aria-label="Category name" name="name" defaultValue={c.name} />
                </Field>
                <Field label="Weight %" name="weight">
                  <Input id={`w-${c.id}`} aria-label="Weight percent" name="weight" type="number" min={0} max={100} defaultValue={c.weight} className="w-24" />
                </Field>
                <SubmitButton size="sm">Save</SubmitButton>
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </ActionForm>
            </li>
          ) : (
            <li key={c.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="flex-1">{c.name}</span>
              <span className="tabular-nums text-muted-foreground">{c.weight}%</span>
              <Button size="icon-sm" variant="ghost" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c.id)}>
                <Pencil />
              </Button>
              <Confirm
                title={`Delete "${c.name}"?`}
                description="Classwork in this category stays in the gradebook as uncategorised."
                confirmLabel="Delete"
                onConfirm={() => del.run({ categoryId: c.id })}
                trigger={(open) => (
                  <Button size="icon-sm" variant="ghost" aria-label={`Delete ${c.name}`} onClick={open}>
                    <Trash2 />
                  </Button>
                )}
              />
            </li>
          ),
        )}
        {categories.length === 0 && <li className="text-sm text-muted-foreground">No categories yet.</li>}
      </ul>
      <ActionForm key={key} action={createCategoryAction} className="flex flex-wrap items-end gap-2" onSuccess={() => setKey((k) => k + 1)} successMessage="Category added.">
        <input type="hidden" name="classroomId" value={classroomId} />
        <Field label="New category" name="name" className="flex-1">
          <Input id="new-cat-name" aria-label="New category name" name="name" placeholder="e.g. Projects" />
        </Field>
        <Field label="Weight %" name="weight">
          <Input id="new-cat-weight" aria-label="New category weight percent" name="weight" type="number" min={0} max={100} defaultValue={0} className="w-24" />
        </Field>
        <SubmitButton size="sm">
          <Plus /> Add
        </SubmitButton>
      </ActionForm>
    </section>
  );
}
