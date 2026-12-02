"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { logoutAction } from "@/features/auth/actions";
import { acceptInvitationAction, declineInvitationAction, joinByInviteLinkAction } from "../actions";

export function InvitationActions({ id }: { id: string }) {
  const accept = useServerAction(acceptInvitationAction, { refresh: false });
  const decline = useServerAction(declineInvitationAction, { refresh: false });
  return (
    <div className="mt-5 flex gap-2">
      <Button className="flex-1" disabled={accept.pending || decline.pending} onClick={() => accept.run({ id })}>
        {accept.pending ? "Joining…" : "Accept and join"}
      </Button>
      <Button variant="outline" disabled={accept.pending || decline.pending} onClick={() => decline.run({ id })}>
        Decline
      </Button>
    </div>
  );
}

export function JoinByLinkButton({ token }: { token: string }) {
  const join = useServerAction(joinByInviteLinkAction, { refresh: false });
  return (
    <Button className="mt-5 w-full" disabled={join.pending} onClick={() => join.run({ id: token })}>
      {join.pending ? "Joining…" : "Join class"}
    </Button>
  );
}

/** Sign out so the user can sign back in with the invited account and reopen the invitation link. */
export function SignOutAndSwitch({ next }: { next: string }) {
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="outline" disabled={pending} onClick={() => start(async () => void (await logoutAction()))}>
        Sign out and switch account
      </Button>
      <p className="text-xs text-muted-foreground">After signing in with the invited address, open this page again: {next}</p>
    </>
  );
}
