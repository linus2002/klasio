"use client";

import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { publishQuizAction } from "../actions";

export function PublishQuizButton({ classworkId, disabled }: { classworkId: string; disabled?: boolean }) {
  const { run } = useServerAction(publishQuizAction);
  return (
    <Confirm
      title="Publish this quiz now?"
      description="Students will be notified and can start it as soon as it opens."
      confirmLabel="Publish"
      destructive={false}
      onConfirm={() => run({ classworkId })}
      trigger={(open) => (
        <Button onClick={open} disabled={disabled}>
          Publish now
        </Button>
      )}
    />
  );
}
