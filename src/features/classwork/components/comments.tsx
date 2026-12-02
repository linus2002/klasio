"use client";

import { useState } from "react";
import { MessageSquare, Lock } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, SubmitButton } from "@/components/app/form";
import { RichText } from "@/components/app/rich-text";
import { UserAvatar } from "@/components/app/user-avatar";
import { relativeTime } from "@/lib/format";
import { addClassCommentAction, addOwnPrivateCommentAction, addPrivateCommentAction } from "../actions";

type C = { id: string; body: string; createdAt: Date; author: { id: string; name: string } };

function CommentList({ comments }: { comments: C[] }) {
  return (
    <ul className="grid gap-3">
      {comments.map((c) => (
        <li key={c.id} className="flex gap-2.5">
          <UserAvatar name={c.author.name} id={c.author.id} size="sm" />
          <div className="min-w-0">
            <p className="text-sm">
              <span className="font-medium">{c.author.name}</span> <span className="text-xs text-muted-foreground">{relativeTime(c.createdAt)}</span>
            </p>
            <RichText text={c.body} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ClassComments({ classworkId, comments, canComment }: { classworkId: string; comments: C[]; canComment: boolean }) {
  const [key, setKey] = useState(0);
  return (
    <section aria-label="Class comments" className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <MessageSquare className="size-4 text-muted-foreground" aria-hidden /> Class comments
      </h2>
      {comments.length === 0 && <p className="mb-2 text-sm text-muted-foreground">No class comments yet.</p>}
      <CommentList comments={comments} />
      {canComment && (
        <ActionForm key={key} action={addClassCommentAction} className="mt-3 flex items-end gap-2" onSuccess={() => setKey((k) => k + 1)}>
          <input type="hidden" name="classworkId" value={classworkId} />
          <label htmlFor="class-comment" className="sr-only">
            Add a class comment
          </label>
          <Textarea id="class-comment" name="body" rows={1} placeholder="Add a class comment…" className="min-h-9 resize-none" required />
          <SubmitButton size="sm">Post</SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}

/**
 * Private comments between a student and class staff. Pass `submissionId`
 * when the submission exists; students without one pass `classworkId`.
 */
export function PrivateComments({ submissionId, classworkId, comments, canComment = true }: { submissionId?: string | null; classworkId: string; comments: C[]; canComment?: boolean }) {
  const [key, setKey] = useState(0);
  return (
    <section aria-label="Private comments" className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Lock className="size-4 text-muted-foreground" aria-hidden /> Private comments
      </h2>
      {comments.length === 0 && <p className="mb-2 text-sm text-muted-foreground">Only you and your teachers can see these.</p>}
      <CommentList comments={comments} />
      {canComment && (
        <ActionForm key={key} action={submissionId ? addPrivateCommentAction : addOwnPrivateCommentAction} className="mt-3 flex items-end gap-2" onSuccess={() => setKey((k) => k + 1)}>
          {submissionId ? <input type="hidden" name="submissionId" value={submissionId} /> : <input type="hidden" name="classworkId" value={classworkId} />}
          <label htmlFor={`private-${submissionId ?? classworkId}`} className="sr-only">
            Add a private comment
          </label>
          <Textarea id={`private-${submissionId ?? classworkId}`} name="body" rows={1} placeholder="Add a private comment…" className="min-h-9 resize-none" required />
          <SubmitButton size="sm">Send</SubmitButton>
        </ActionForm>
      )}
    </section>
  );
}
