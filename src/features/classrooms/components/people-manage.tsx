"use client";

import Link from "next/link";
import { useState } from "react";
import { Copy, Mail, MoreVertical, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { ActionForm, Field, NativeSelect, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import {
  changeMemberRoleAction,
  inviteToClassroomAction,
  removeMemberAction,
  revokeInvitationAction,
  transferOwnershipAction,
  transferStudentAction,
} from "../actions";

type InviteRole = "STUDENT" | "CO_TEACHER" | "TEACHING_ASSISTANT";

export function InviteDialog({ classroomId, defaultRole, label }: { classroomId: string; defaultRole: InviteRole; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <UserPlus /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite people</DialogTitle>
            <DialogDescription>Invitations are emailed and stay valid for 14 days. People join after signing in with the invited address.</DialogDescription>
          </DialogHeader>
          <ActionForm action={inviteToClassroomAction} className="grid gap-4" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="classroomId" value={classroomId} />
            <Field label="Email addresses" name="emails" hint="Separate several addresses with commas, spaces or new lines.">
              <Textarea id="emails" name="emails" rows={4} required autoFocus placeholder="name@school.edu" />
            </Field>
            <Field label="Invite as" name="role">
              <NativeSelect id="role" name="role" defaultValue={defaultRole}>
                <option value="STUDENT">Student</option>
                <option value="CO_TEACHER">Co-teacher</option>
                <option value="TEACHING_ASSISTANT">Teaching assistant</option>
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Sending…">Send invitations</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function InviteLinkButton({ link }: { link: string }) {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(link);
          toast.success("Invite link copied. Anyone signed in with the link can join as a student.");
        } catch {
          toast.error("Couldn't copy. Link: " + link);
        }
      }}
    >
      <Copy /> Copy invite link
    </Button>
  );
}

export function MessageStudentsButton({ classroomId }: { classroomId: string }) {
  return (
    <Link href={`/messages?compose=class&classroomId=${classroomId}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
      <Mail /> Message students
    </Link>
  );
}

export function RevokeInvitationButton({ id, email }: { id: string; email: string }) {
  const { run } = useServerAction(revokeInvitationAction);
  return (
    <Confirm
      title={`Revoke the invitation for ${email}?`}
      description="The link in their email will stop working."
      confirmLabel="Revoke"
      onConfirm={() => run({ id })}
      trigger={(open) => (
        <Button size="xs" variant="ghost" onClick={open}>
          Revoke
        </Button>
      )}
    />
  );
}

type Member = { userId: string; name: string; role: "TEACHER" | "CO_TEACHER" | "TEACHING_ASSISTANT" | "STUDENT" };

export function MemberMenu({
  classroomId,
  member,
  canOwn,
  otherClasses,
}: {
  classroomId: string;
  member: Member;
  canOwn: boolean;
  otherClasses: { id: string; name: string; section: string | null }[];
}) {
  const remove = useServerAction(removeMemberAction);
  const changeRole = useServerAction(changeMemberRoleAction);
  const own = useServerAction(transferOwnershipAction);
  const [transferOpen, setTransferOpen] = useState(false);
  const isStaff = member.role !== "STUDENT";
  return (
    <>
      <Confirm
        title={`Remove ${member.name} from this class?`}
        description={isStaff ? "They will lose access to the class." : "Their submitted work and grades are kept, but they will no longer see the class."}
        confirmLabel="Remove"
        onConfirm={() => remove.run({ classroomId, userId: member.userId })}
        trigger={(openRemove) => (
          <Confirm
            title={`Make ${member.name} the class owner?`}
            description="You'll become a co-teacher. The new owner controls settings, teaching roles and deletion."
            confirmLabel="Transfer ownership"
            destructive={false}
            onConfirm={() => own.run({ classroomId, userId: member.userId })}
            trigger={(openOwn) => (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Options for ${member.name}`} />}>
                  <MoreVertical />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {!isStaff && (
                    <>
                      <DropdownMenuItem onClick={() => (window.location.href = `/classes/${classroomId}/people/${member.userId}`)}>View work</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => (window.location.href = `/messages?to=${member.userId}`)}>Send message</DropdownMenuItem>
                      {otherClasses.length > 0 && <DropdownMenuItem onClick={() => setTransferOpen(true)}>Move to another class</DropdownMenuItem>}
                    </>
                  )}
                  {isStaff && canOwn && member.role === "CO_TEACHER" && (
                    <>
                      <DropdownMenuItem onClick={() => changeRole.run({ classroomId, userId: member.userId, role: "TEACHING_ASSISTANT" })}>Change to teaching assistant</DropdownMenuItem>
                      <DropdownMenuItem onClick={openOwn}>Make class owner</DropdownMenuItem>
                    </>
                  )}
                  {isStaff && canOwn && member.role === "TEACHING_ASSISTANT" && (
                    <DropdownMenuItem onClick={() => changeRole.run({ classroomId, userId: member.userId, role: "CO_TEACHER" })}>Change to co-teacher</DropdownMenuItem>
                  )}
                  {(!isStaff || canOwn) && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={openRemove}>
                        Remove from class
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          />
        )}
      />
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Move {member.name}</DialogTitle>
            <DialogDescription>The student leaves this class and joins the class you choose. Work submitted here stays on record.</DialogDescription>
          </DialogHeader>
          <ActionForm action={transferStudentAction} className="grid gap-4" onSuccess={() => setTransferOpen(false)}>
            <input type="hidden" name="classroomId" value={classroomId} />
            <input type="hidden" name="userId" value={member.userId} />
            <Field label="Destination class" name="targetClassroomId">
              <NativeSelect id="targetClassroomId" name="targetClassroomId" required>
                {otherClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.section ? ` — ${c.section}` : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Cancel
              </Button>
              <SubmitButton pendingLabel="Moving…">Move student</SubmitButton>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
