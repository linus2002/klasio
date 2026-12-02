"use client";

import { useState } from "react";
import { CalendarClock, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, DateTimeField, NativeSelect, SubmitButton } from "@/components/app/form";
import { AttachmentPicker } from "@/components/app/attachments";
import { UserAvatar } from "@/components/app/user-avatar";
import { createPostAction } from "../actions";

type Student = { id: string; name: string };

export function Composer({
  classroomId,
  user,
  staff,
  anonymousAllowed,
  students,
}: {
  classroomId: string;
  user: { id: string; name: string };
  staff: boolean;
  anonymousAllowed: boolean;
  students: Student[];
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showAudience, setShowAudience] = useState(false);
  const [type, setType] = useState(staff ? "ANNOUNCEMENT" : "DISCUSSION");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent"
      >
        <UserAvatar name={user.name} id={user.id} size="sm" />
        {staff ? "Announce something to your class" : "Share something or ask a question"}
      </button>
    );
  }

  return (
    <div className="rounded-xl border bg-card p-4">
      <ActionForm
        key={key}
        action={createPostAction}
        className="grid gap-3"
        onSuccess={() => {
          setKey((k) => k + 1);
          setOpen(false);
          setShowSchedule(false);
          setShowAudience(false);
        }}
      >
        <input type="hidden" name="classroomId" value={classroomId} />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="post-type" className="sr-only">
            Post type
          </label>
          <NativeSelect id="post-type" name="type" value={type} onChange={(e) => setType(e.target.value)} className="w-auto">
            {staff && <option value="ANNOUNCEMENT">Announcement</option>}
            <option value="DISCUSSION">Discussion</option>
            <option value="QUESTION">Question</option>
          </NativeSelect>
          {staff && (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAudience((v) => !v)} aria-expanded={showAudience}>
                <Users /> Audience
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowSchedule((v) => !v)} aria-expanded={showSchedule}>
                <CalendarClock /> Schedule
              </Button>
            </>
          )}
        </div>
        <label htmlFor="post-body" className="sr-only">
          Post text
        </label>
        <Textarea id="post-body" name="body" rows={4} autoFocus placeholder={staff ? "Share an update, reminder or resource…" : "Write your post…"} required />
        {showAudience && staff && (
          <fieldset className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">Only show to selected students</legend>
            <p className="mb-2 text-xs text-muted-foreground">Leave everything unchecked to post to the whole class.</p>
            <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
              {students.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="audienceIds[]" value={s.id} className="size-4 accent-[var(--primary)]" />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {showSchedule && staff && (
          <div className="grid gap-1.5 sm:max-w-xs">
            <label htmlFor="scheduledAt" className="text-sm font-medium">
              Publish at
            </label>
            <DateTimeField name="scheduledAt" />
          </div>
        )}
        {!staff && anonymousAllowed && type === "QUESTION" && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isAnonymous" className="size-4 accent-[var(--primary)]" />
            Ask anonymously <span className="text-muted-foreground">(classmates won&apos;t see your name; teachers can)</span>
          </label>
        )}
        <AttachmentPicker compact />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <SubmitButton pendingLabel="Posting…">Post</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
