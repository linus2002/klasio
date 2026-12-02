"use client";

import Link from "next/link";
import { useState } from "react";
import { ClipboardList, EyeOff, Lock, MessageSquare, MoreVertical, Pin, Reply } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionForm, SubmitButton } from "@/components/app/form";
import { AttachmentList } from "@/components/app/attachments";
import { Confirm } from "@/components/app/confirm";
import { RichText } from "@/components/app/rich-text";
import { UserAvatar } from "@/components/app/user-avatar";
import { useServerAction } from "@/components/app/use-action";
import { dueLabel, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { StreamPost } from "../queries";
import {
  addCommentAction,
  deleteCommentAction,
  deletePostAction,
  editPostAction,
  hideCommentAction,
  lockCommentsAction,
  pinPostAction,
  toggleReactionAction,
} from "../actions";

const EMOJIS = ["👍", "❤️", "🎉", "💡", "❓"] as const;
type Caps = { moderate: boolean; comment: boolean; react: boolean };

export function PostCard({ post, classroomId, caps }: { post: StreamPost; classroomId: string; caps: Caps }) {
  const [editing, setEditing] = useState(false);
  const del = useServerAction(deletePostAction, { success: "Post deleted." });
  const pin = useServerAction(pinPostAction);
  const lock = useServerAction(lockCommentsAction);

  if (post.type === "SYSTEM" && post.classwork) {
    return (
      <article id={`post-${post.id}`} className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
          <ClipboardList className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <Link href={`/classes/${classroomId}/classwork/${post.classwork.id}`} className="block truncate text-sm font-medium hover:underline">
            {post.author?.name ?? "Teacher"} posted: {post.classwork.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {relativeTime(post.publishedAt)}
            {post.classwork.dueAt ? ` · ${dueLabel(post.classwork.dueAt)}` : ""}
          </p>
        </div>
      </article>
    );
  }

  const topLevel = post.comments.filter((c) => !c.parentId);
  const authorName = post.author?.name ?? "Anonymous classmate";
  return (
    <article id={`post-${post.id}`} className="rounded-xl border bg-card">
      <header className="flex items-start gap-3 px-4 pt-4">
        {post.author ? <UserAvatar name={post.author.name} id={post.author.id} /> : <span className="size-9 shrink-0 rounded-full bg-muted" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {authorName}
            {post.isAnonymous && post.author && <span className="ml-2 text-xs font-normal text-muted-foreground">(posted anonymously — visible to teachers only)</span>}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{relativeTime(post.publishedAt)}</span>
            {post.editedAt && <span>· edited</span>}
            {post.type !== "ANNOUNCEMENT" && <span>· {post.type === "QUESTION" ? "Question" : "Discussion"}</span>}
            {post.audienceCount > 0 && <span>· {post.audienceCount} selected students</span>}
            {post.pinned && (
              <span className="inline-flex items-center gap-1 text-primary">
                <Pin className="size-3" aria-hidden /> Pinned
              </span>
            )}
          </p>
        </div>
        {(post.isMine || caps.moderate) && (
          <Confirm
            title="Delete this post?"
            description="The post and its comments will be removed from the stream."
            confirmLabel="Delete"
            onConfirm={() => del.run({ postId: post.id })}
            trigger={(open) => (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Post options" />}>
                  <MoreVertical />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  {post.isMine && <DropdownMenuItem onClick={() => setEditing(true)}>Edit</DropdownMenuItem>}
                  {caps.moderate && (
                    <>
                      <DropdownMenuItem onClick={() => pin.run({ postId: post.id, pinned: !post.pinned })}>{post.pinned ? "Unpin" : "Pin to top"}</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => lock.run({ postId: post.id, locked: !post.commentsLocked })}>
                        {post.commentsLocked ? "Turn on comments" : "Turn off comments"}
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={open}>
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          />
        )}
      </header>
      <div className="px-4 pt-3 pb-4">
        {editing ? (
          <ActionForm action={editPostAction} className="grid gap-2" onSuccess={() => setEditing(false)} successMessage="Post updated.">
            <input type="hidden" name="postId" value={post.id} />
            <Textarea name="body" defaultValue={post.body} rows={4} aria-label="Edit post" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <SubmitButton>Save</SubmitButton>
            </div>
          </ActionForm>
        ) : (
          <RichText text={post.body} />
        )}
        <AttachmentList items={post.attachments} className="mt-3" />
        {caps.react && <Reactions target={{ postId: post.id }} reactions={post.reactions} />}
      </div>
      {(topLevel.length > 0 || (caps.comment && !post.commentsLocked)) && (
        <section className="border-t px-4 py-3" aria-label="Comments">
          {topLevel.length > 0 && (
            <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <MessageSquare className="size-3.5" aria-hidden /> {topLevel.length + post.comments.filter((c) => c.parentId).length} class comments
            </p>
          )}
          <ul className="grid gap-3">
            {topLevel.map((c) => (
              <CommentItem
                key={c.id}
                comment={c}
                replies={post.comments.filter((r) => r.parentId === c.id)}
                postId={post.id}
                caps={{ ...caps, comment: caps.comment && !post.commentsLocked }}
              />
            ))}
          </ul>
          {post.commentsLocked && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden /> Comments are turned off
            </p>
          )}
          {caps.comment && !post.commentsLocked && <CommentForm postId={post.id} />}
        </section>
      )}
    </article>
  );
}

type CommentT = StreamPost["comments"][number];

function CommentItem({ comment, replies, postId, caps }: { comment: CommentT; replies: CommentT[]; postId: string; caps: Caps }) {
  const [replying, setReplying] = useState(false);
  return (
    <li>
      <CommentBody comment={comment} caps={caps} onReply={caps.comment ? () => setReplying((v) => !v) : undefined} />
      {(replies.length > 0 || replying) && (
        <ul className="mt-2 ml-11 grid gap-2 border-l pl-3">
          {replies.map((r) => (
            <li key={r.id}>
              <CommentBody comment={r} caps={caps} />
            </li>
          ))}
          {replying && <CommentForm postId={postId} parentId={comment.id} onDone={() => setReplying(false)} />}
        </ul>
      )}
    </li>
  );
}

function CommentBody({ comment, caps, onReply }: { comment: CommentT; caps: Caps; onReply?: () => void }) {
  const del = useServerAction(deleteCommentAction, { success: "Comment deleted." });
  const hide = useServerAction(hideCommentAction);
  return (
    <div className={cn("flex gap-2.5", comment.hidden && "opacity-60")}>
      <UserAvatar name={comment.author.name} id={comment.author.id} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium">{comment.author.name}</span> <span className="text-xs text-muted-foreground">{relativeTime(comment.createdAt)}</span>
          {comment.hidden && (
            <span className="ml-2 inline-flex items-center gap-1 text-xs text-warning">
              <EyeOff className="size-3" aria-hidden /> Hidden by a teacher
            </span>
          )}
        </p>
        <RichText text={comment.body} />
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {caps.react && <Reactions target={{ commentId: comment.id }} reactions={comment.reactions} small />}
          {onReply && (
            <Button variant="ghost" size="xs" onClick={onReply}>
              <Reply /> Reply
            </Button>
          )}
          {caps.moderate && (
            <Button variant="ghost" size="xs" onClick={() => hide.run({ commentId: comment.id, hidden: !comment.hidden })}>
              {comment.hidden ? "Unhide" : "Hide"}
            </Button>
          )}
          {(comment.isMine || caps.moderate) && (
            <Confirm
              title="Delete this comment?"
              confirmLabel="Delete"
              onConfirm={() => del.run({ commentId: comment.id })}
              trigger={(open) => (
                <Button variant="ghost" size="xs" onClick={open}>
                  Delete
                </Button>
              )}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function CommentForm({ postId, parentId, onDone }: { postId: string; parentId?: string; onDone?: () => void }) {
  const [key, setKey] = useState(0);
  return (
    <ActionForm
      key={key}
      action={addCommentAction}
      className="mt-3 flex items-end gap-2"
      onSuccess={() => {
        setKey((k) => k + 1);
        onDone?.();
      }}
    >
      <input type="hidden" name="postId" value={postId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <label htmlFor={`c-${postId}-${parentId ?? "root"}`} className="sr-only">
        {parentId ? "Write a reply" : "Add a class comment"}
      </label>
      <Textarea id={`c-${postId}-${parentId ?? "root"}`} name="body" rows={1} placeholder={parentId ? "Write a reply…" : "Add a class comment…"} className="min-h-9 resize-none" required />
      <SubmitButton size="sm" pendingLabel="…">
        {parentId ? "Reply" : "Post"}
      </SubmitButton>
    </ActionForm>
  );
}

function Reactions({ target, reactions, small }: { target: { postId?: string; commentId?: string }; reactions: { emoji: string; count: number; mine: boolean }[]; small?: boolean }) {
  const { run, pending } = useServerAction(toggleReactionAction);
  const [picker, setPicker] = useState(false);
  return (
    <div className={cn("flex flex-wrap items-center gap-1", !small && "mt-3")}>
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          disabled={pending}
          onClick={() => run({ ...target, emoji: r.emoji as (typeof EMOJIS)[number] })}
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count}`}
          className={cn("rounded-full border px-2 py-0.5 text-xs tabular-nums transition-colors", r.mine ? "border-primary/40 bg-primary-soft" : "hover:bg-accent")}
        >
          {r.emoji} {r.count}
        </button>
      ))}
      {picker ? (
        <span className="flex gap-0.5 rounded-full border px-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              className="rounded-full px-1 py-0.5 text-sm hover:bg-accent"
              aria-label={`React with ${e}`}
              onClick={() => {
                setPicker(false);
                run({ ...target, emoji: e });
              }}
            >
              {e}
            </button>
          ))}
        </span>
      ) : (
        <button type="button" onClick={() => setPicker(true)} className="rounded-full px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent" aria-label="Add reaction">
          + React
        </button>
      )}
    </div>
  );
}
