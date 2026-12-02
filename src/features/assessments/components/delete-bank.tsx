"use client";

import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteBankAction } from "../actions";

export function DeleteBankButton({ bankId, count }: { bankId: string; count: number }) {
  const { run } = useServerAction(deleteBankAction, { refresh: false });
  return (
    <Confirm
      title="Delete this question bank?"
      description={`Its ${count} question${count === 1 ? "" : "s"} will be deleted. Quizzes that imported questions keep their copies.`}
      confirmLabel="Delete bank"
      onConfirm={() => run({ bankId })}
      trigger={(open) => (
        <Button variant="destructive" onClick={open}>
          Delete bank
        </Button>
      )}
    />
  );
}
