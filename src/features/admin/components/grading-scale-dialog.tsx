"use client";

import { useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, CheckboxField, Field, SubmitButton } from "@/components/app/form";
import { saveGradingScaleAction } from "../academics-actions";

type Band = { label: string; min: number };

export function GradingScaleDialog({ scale }: { scale?: { id: string; name: string; isDefault: boolean; bands: Band[] } }) {
  const [open, setOpen] = useState(false);
  const [bands, setBands] = useState<Band[]>(scale?.bands ?? [
    { label: "A", min: 90 },
    { label: "B", min: 80 },
    { label: "C", min: 70 },
    { label: "D", min: 60 },
    { label: "F", min: 0 },
  ]);
  return (
    <>
      {scale ? (
        <Button variant="ghost" size="icon-sm" onClick={() => setOpen(true)} aria-label={`Edit ${scale.name}`}>
          <Pencil />
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Plus /> Add scale
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{scale ? "Edit grading scale" : "New grading scale"}</DialogTitle>
            <DialogDescription>Each band applies from its minimum percentage up to the next band.</DialogDescription>
          </DialogHeader>
          <ActionForm
            action={async (_prev, fd) =>
              saveGradingScaleAction({
                id: scale?.id,
                name: fd.get("name"),
                isDefault: fd.get("isDefault") === "on" ? "on" : "",
                bands,
              })
            }
            className="grid gap-4"
            onSuccess={() => setOpen(false)}
          >
            <Field label="Name" name="name">
              <Input id="scale-name" name="name" defaultValue={scale?.name ?? ""} required />
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">Bands</legend>
              {bands.map((b, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input aria-label={`Band ${i + 1} label`} value={b.label} onChange={(e) => setBands((bs) => bs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <span className="text-sm text-muted-foreground">from</span>
                  <Input
                    aria-label={`Band ${i + 1} minimum percentage`}
                    type="number"
                    min={0}
                    max={100}
                    className="w-24"
                    value={b.min}
                    onChange={(e) => setBands((bs) => bs.map((x, j) => (j === i ? { ...x, min: Number(e.target.value) } : x)))}
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove band" disabled={bands.length <= 2} onClick={() => setBands((bs) => bs.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                </div>
              ))}
              <div>
                <Button type="button" variant="outline" size="sm" onClick={() => setBands((bs) => [...bs, { label: "", min: 0 }])}>
                  <Plus /> Add band
                </Button>
              </div>
            </fieldset>
            <CheckboxField name="isDefault" label="Default scale for new classes" defaultChecked={scale?.isDefault} />
            <DialogFooter>
              <SubmitButton>Save scale</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
