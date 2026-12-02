"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteSessionAction } from "../actions";

export function DeleteSessionButton({ sessionId }: { sessionId: string }) {
  const { run } = useServerAction(deleteSessionAction, { refresh: false });
  return (
    <Confirm
      title="Delete this attendance session?"
      description="All marks and corrections for this session will be permanently removed. This can't be undone."
      confirmLabel="Delete session"
      onConfirm={() => run({ sessionId })}
      trigger={(open) => (
        <Button variant="ghost" onClick={open}>
          <Trash2 /> Delete session
        </Button>
      )}
    />
  );
}
