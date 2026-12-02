"use client";

import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { regradeQuizAction, releaseResultsAction, resyncGradesAction } from "../actions";

export function ResultsActions({ classworkId, unreleased, canRegrade, exportHref }: { classworkId: string; unreleased: number; canRegrade: boolean; exportHref: string }) {
  const release = useServerAction(releaseResultsAction);
  const regrade = useServerAction(regradeQuizAction);
  const resync = useServerAction(resyncGradesAction);
  return (
    <>
      <a href={exportHref} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm font-medium hover:bg-muted">
        Export CSV
      </a>
      {canRegrade && (
        <Confirm
          title="Re-grade all attempts?"
          description="Automatically graded answers are recalculated with the current answer key. Hand-graded answers keep their points."
          confirmLabel="Re-grade"
          destructive={false}
          onConfirm={() => regrade.run({ classworkId })}
          trigger={(open) => (
            <Button variant="outline" onClick={open} disabled={regrade.pending}>
              Re-grade attempts
            </Button>
          )}
        />
      )}
      <Button variant="outline" onClick={() => resync.run({ classworkId })} disabled={resync.pending}>
        Update gradebook
      </Button>
      <Confirm
        title="Release results?"
        description={`Students with fully graded attempts (${unreleased}) will see their scores and be notified.`}
        confirmLabel="Release"
        destructive={false}
        onConfirm={() => release.run({ classworkId })}
        trigger={(open) => (
          <Button onClick={open} disabled={release.pending || unreleased === 0}>
            Release results{unreleased ? ` (${unreleased})` : ""}
          </Button>
        )}
      />
    </>
  );
}
