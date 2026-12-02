"use client";

import { useState } from "react";
import { Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { Panel } from "@/components/app/stat";
import { useServerAction } from "@/components/app/use-action";
import type { ClassroomSettings } from "@/config/policies";
import { ColorPicker } from "./class-dialogs";
import {
  archiveClassroomAction,
  deleteClassroomAction,
  duplicateClassroomAction,
  regenerateJoinCodeAction,
  restoreClassroomAction,
  updateClassroomAction,
} from "../actions";
import { setJoinCodeEnabledAction } from "../people-actions";

type Props = {
  classroom: {
    id: string;
    name: string;
    section: string | null;
    description: string | null;
    room: string | null;
    subjectId: string | null;
    termId: string | null;
    coverColor: string;
    joinCodeEnabled: boolean;
  };
  settings: ClassroomSettings;
  options: { subjects: { id: string; name: string; code: string }[]; terms: { id: string; label: string }[] };
  policy: { gamification: boolean; leaderboards: boolean; ai: boolean };
  disabled: boolean;
};

function Toggle({ name, label, description, defaultChecked, disabled }: { name: string; label: string; description?: string; defaultChecked: boolean; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-2 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && <span className="text-xs text-muted-foreground">{description}</span>}
      </span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked && !disabled} disabled={disabled} className="mt-1 size-4 shrink-0 accent-[var(--primary)]" />
    </label>
  );
}

export function SettingsForm({ classroom: c, settings: s, options, policy, disabled }: Props) {
  return (
    <ActionForm action={updateClassroomAction} className="grid gap-6" successMessage="Class settings saved.">
      <input type="hidden" name="classroomId" value={c.id} />
      {/* Join code toggle is edited in the panel below; keep the current value when saving details. */}
      {c.joinCodeEnabled && <input type="hidden" name="joinCodeEnabled" value="on" />}
      <Panel title="Class details">
        <fieldset disabled={disabled} className="grid gap-4">
          <Field label="Class name" name="name">
            <Input id="name" name="name" defaultValue={c.name} required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Section" name="section" optional>
              <Input id="section" name="section" defaultValue={c.section ?? ""} />
            </Field>
            <Field label="Room" name="room" optional>
              <Input id="room" name="room" defaultValue={c.room ?? ""} />
            </Field>
            <Field label="Subject" name="subjectId" optional>
              <NativeSelect id="subjectId" name="subjectId" defaultValue={c.subjectId ?? ""}>
                <option value="">No subject</option>
                {options.subjects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} — {x.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Term" name="termId" optional>
              <NativeSelect id="termId" name="termId" defaultValue={c.termId ?? ""}>
                <option value="">No term</option>
                {options.terms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Description" name="description" optional>
            <Textarea id="description" name="description" rows={3} defaultValue={c.description ?? ""} />
          </Field>
          <ColorPicker defaultValue={c.coverColor} />
        </fieldset>
      </Panel>

      <Panel title="Stream and participation">
        <fieldset disabled={disabled} className="grid gap-3">
          <Field label="Who can post in the stream" name="studentPosting">
            <NativeSelect id="studentPosting" name="studentPosting" defaultValue={s.studentPosting}>
              <option value="all">Students can post and comment</option>
              <option value="comment_only">Students can only comment</option>
              <option value="teachers_only">Only teachers can post or comment</option>
            </NativeSelect>
          </Field>
          <div className="divide-y">
            <Toggle name="anonymousQuestions" label="Anonymous questions" description="Students can ask questions without classmates seeing their name. Teachers can still see who asked." defaultChecked={s.anonymousQuestions} />
            <Toggle
              name="aiAssistant"
              label="AI learning assistant"
              description={policy.ai ? "Students can use the guided learning assistant with this class's materials." : "Turned off by your institution."}
              defaultChecked={s.aiAssistant}
              disabled={!policy.ai}
            />
            <Toggle
              name="gamification"
              label="Badges and streaks"
              description={policy.gamification ? "Recognise milestones with badges." : "Turned off by your institution."}
              defaultChecked={s.gamification}
              disabled={!policy.gamification}
            />
            <Toggle
              name="leaderboard"
              label="Class leaderboard"
              description={policy.leaderboards ? "Optional and competitive — consider your students before enabling." : "Leaderboards are turned off by your institution."}
              defaultChecked={s.leaderboard}
              disabled={!policy.leaderboards}
            />
            <Toggle name="notifyGuardians" label="Guardian updates" description="Linked parents and guardians receive announcements and attendance alerts." defaultChecked={s.notifyGuardians} />
            <Toggle name="showClassCode" label="Show class code to students" defaultChecked={s.showClassCode} />
          </div>
        </fieldset>
      </Panel>

      <Panel title="Grading">
        <fieldset disabled={disabled} className="grid gap-3">
          <Field label="Overall grade calculation" name="gradingMethod" hint="Weighted grading uses the category weights configured in the gradebook.">
            <NativeSelect id="gradingMethod" name="gradingMethod" defaultValue={s.gradingMethod}>
              <option value="total_points">Total points</option>
              <option value="weighted">Weighted by category</option>
              <option value="ungraded">No overall grade</option>
            </NativeSelect>
          </Field>
        </fieldset>
      </Panel>

      {!disabled && (
        <div className="flex justify-end">
          <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

export function JoinCodePanel({ classroomId, code: initialCode, enabled, inviteLink }: { classroomId: string; code: string; enabled: boolean; inviteLink: string }) {
  const [code, setCode] = useState(initialCode);
  const regen = useServerAction(regenerateJoinCodeAction, { onSuccess: (c) => setCode(c as string) });
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied.`);
    } catch {
      toast.error("Couldn't copy to the clipboard.");
    }
  };
  return (
    <Panel title="Joining this class">
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Class code</p>
            <p className="font-mono text-2xl font-semibold tracking-widest">{enabled ? code : "Disabled"}</p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {enabled && (
              <Button variant="outline" size="sm" onClick={() => copy(code, "Class code")}>
                <Copy /> Copy code
              </Button>
            )}
            <Confirm
              title="Reset the class code and invite link?"
              description="The current code and link stop working immediately. Students already in the class are not affected."
              confirmLabel="Reset"
              destructive={false}
              onConfirm={() => regen.run({ classroomId })}
              trigger={(open) => (
                <Button variant="outline" size="sm" onClick={open} disabled={regen.pending}>
                  <RefreshCw /> Reset
                </Button>
              )}
            />
          </div>
        </div>
        {enabled && (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Invite link</p>
            <div className="flex gap-2">
              <Input readOnly value={inviteLink} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
              <Button variant="outline" onClick={() => copy(inviteLink, "Invite link")}>
                <Copy /> Copy
              </Button>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {enabled
            ? "Anyone with the code or link can join as a student after signing in. Turn this off once your roster is complete."
            : "Students can only join through email invitations."}
        </p>
        <JoinToggle classroomId={classroomId} enabled={enabled} />
      </div>
    </Panel>
  );
}

/** Toggles joinCodeEnabled through a dedicated small action (see people-actions.ts). */
function JoinToggle({ classroomId, enabled }: { classroomId: string; enabled: boolean }) {
  const { run, pending } = useServerAction(setJoinCodeEnabledAction);
  return (
    <div>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run({ classroomId, enabled: !enabled })}>
        {enabled ? "Turn off class code and link" : "Turn on class code and link"}
      </Button>
    </div>
  );
}

export function LifecyclePanel({ classroomId, archived, canDelete, name }: { classroomId: string; archived: boolean; canDelete: boolean; name: string }) {
  const archive = useServerAction(archiveClassroomAction);
  const restore = useServerAction(restoreClassroomAction);
  const duplicate = useServerAction(duplicateClassroomAction);
  const del = useServerAction(deleteClassroomAction);
  return (
    <Panel title="Manage class">
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">Duplicate class</p>
            <p className="text-xs text-muted-foreground">Copies topics, grade categories and classwork as drafts. People and submissions aren&apos;t copied.</p>
          </div>
          <Button variant="outline" disabled={duplicate.pending} onClick={() => duplicate.run({ classroomId })}>
            Duplicate
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-medium">{archived ? "Restore class" : "Archive class"}</p>
            <p className="text-xs text-muted-foreground">
              {archived ? "Make the class active again." : "Archived classes keep all work and grades but are read-only for everyone."}
            </p>
          </div>
          {archived ? (
            <Button variant="outline" disabled={restore.pending} onClick={() => restore.run({ classroomId })}>
              Restore
            </Button>
          ) : (
            <Confirm
              title={`Archive ${name}?`}
              description="Students and teachers will no longer be able to post, submit or edit. You can restore it later."
              confirmLabel="Archive"
              onConfirm={() => archive.run({ classroomId })}
              trigger={(open) => (
                <Button variant="outline" onClick={open}>
                  Archive
                </Button>
              )}
            />
          )}
        </div>
        {canDelete && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <div>
              <p className="font-medium text-destructive">Delete class</p>
              <p className="text-xs text-muted-foreground">{archived ? "Removes the class for everyone. Records are retained for audit purposes." : "Archive the class before deleting it."}</p>
            </div>
            <Confirm
              title={`Delete ${name}?`}
              description="The class will disappear for all teachers, students and guardians. This can't be undone from the app."
              confirmLabel="Delete class"
              onConfirm={() => del.run({ classroomId })}
              trigger={(open) => (
                <Button variant="destructive" onClick={open} disabled={!archived}>
                  Delete
                </Button>
              )}
            />
          </div>
        )}
      </div>
    </Panel>
  );
}

