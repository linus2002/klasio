"use client";

import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { startAttemptAction } from "../actions";

export function StartAttemptButton({ classworkId, resume, timed, label }: { classworkId: string; resume: boolean; timed: boolean; label: string }) {
  const { run, pending } = useServerAction(startAttemptAction, { refresh: false });
  if (resume || !timed) {
    return (
      <Button size="lg" disabled={pending} onClick={() => run({ classworkId })}>
        {pending && <Loader2 className="animate-spin" />}
        {label}
      </Button>
    );
  }
  return (
    <Confirm
      title="Start the timed attempt?"
      description="The timer starts as soon as you begin and keeps running even if you close this page."
      confirmLabel="Start now"
      destructive={false}
      onConfirm={() => run({ classworkId })}
      trigger={(open) => (
        <Button size="lg" disabled={pending} onClick={open}>
          {label}
        </Button>
      )}
    />
  );
}
