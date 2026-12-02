"use client";

import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { markStepAction } from "../actions";

export function MarkDoneButton({ stepId, done }: { stepId: string; done: boolean }) {
  const { run, pending } = useServerAction(markStepAction);
  return (
    <Button size="sm" variant={done ? "outline" : "default"} disabled={pending} onClick={() => run({ stepId, done: !done })}>
      {done ? "Mark as not done" : (
        <>
          <Check /> Mark as done
        </>
      )}
    </Button>
  );
}
