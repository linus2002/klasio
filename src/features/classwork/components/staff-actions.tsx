"use client";

import { useRouter } from "next/navigation";
import { MoreVertical, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { deleteClassworkAction, duplicateClassworkAction, publishClassworkAction, saveTemplateAction } from "../actions";
import { assignPeerReviewsAction, runSimilarityAction } from "@/features/grading/actions";

export function StaffActions({
  classworkId,
  classroomId,
  published,
  canTeach,
  canGrade,
  isAssignment,
  peerEnabled,
}: {
  classworkId: string;
  classroomId: string;
  published: boolean;
  canTeach: boolean;
  canGrade: boolean;
  isAssignment: boolean;
  peerEnabled: boolean;
}) {
  const router = useRouter();
  const publish = useServerAction(publishClassworkAction);
  const dup = useServerAction(duplicateClassworkAction);
  const tpl = useServerAction(saveTemplateAction);
  const del = useServerAction(deleteClassworkAction);
  const sim = useServerAction(runSimilarityAction);
  const peer = useServerAction(assignPeerReviewsAction);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canTeach && !published && (
        <Button onClick={() => publish.run({ classworkId })} disabled={publish.pending}>
          Publish now
        </Button>
      )}
      {canTeach && (
        <Button variant="outline" onClick={() => router.push(`/classes/${classroomId}/classwork/${classworkId}/edit`)}>
          <Pencil /> Edit
        </Button>
      )}
      {(canTeach || canGrade) && (
        <Confirm
          title="Delete this classwork?"
          description="Student work and grades for this item will no longer be shown. This can't be undone from the class."
          confirmLabel="Delete"
          onConfirm={() => del.run({ classworkId })}
          trigger={(open) => (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More options" />}>
                <MoreVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {canGrade && isAssignment && (
                  <DropdownMenuItem onClick={() => sim.run({ classworkId })} disabled={sim.pending}>
                    Check similarity
                  </DropdownMenuItem>
                )}
                {canTeach && isAssignment && peerEnabled && (
                  <DropdownMenuItem onClick={() => peer.run({ classworkId })} disabled={peer.pending}>
                    Assign peer reviews
                  </DropdownMenuItem>
                )}
                {canTeach && (
                  <>
                    <DropdownMenuItem onClick={() => dup.run({ classworkId })}>Duplicate</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => tpl.run({ classworkId, shared: false })}>Save as template</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => tpl.run({ classworkId, shared: true })}>Save as shared template</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={open}>
                      Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        />
      )}
    </div>
  );
}
