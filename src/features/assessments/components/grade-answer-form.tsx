"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useServerAction } from "@/components/app/use-action";
import { gradeAnswerAction } from "../actions";

export function GradeAnswerForm({ answerId, max, points, feedback, needsManual }: { answerId: string; max: number; points: number | null; feedback: string | null; needsManual: boolean }) {
  const [value, setValue] = useState(points === null ? "" : String(Math.max(0, points)));
  const [note, setNote] = useState(feedback ?? "");
  const { run, pending } = useServerAction(gradeAnswerAction, { success: "Grade saved." });
  const num = Number(value);
  const invalid = value === "" || Number.isNaN(num) || num < 0 || num > max;
  return (
    <form
      className="mt-3 flex flex-wrap items-end gap-2 border-t pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) void run({ answerId, points: num, feedback: note });
      }}
    >
      <div className="grid gap-1">
        <label htmlFor={`pts-${answerId}`} className="text-xs text-muted-foreground">
          {needsManual ? "Points" : "Override points"} (max {max})
        </label>
        <Input id={`pts-${answerId}`} type="number" min={0} max={max} step={0.25} value={value} onChange={(e) => setValue(e.target.value)} className="w-24" aria-invalid={value !== "" && invalid} />
      </div>
      <div className="grid min-w-48 flex-1 gap-1">
        <label htmlFor={`fb-${answerId}`} className="text-xs text-muted-foreground">
          Feedback for the student (optional)
        </label>
        <Input id={`fb-${answerId}`} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" size="sm" disabled={invalid || pending}>
        Save
      </Button>
    </form>
  );
}
