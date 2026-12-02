"use client";

import { Button } from "@/components/ui/button";
import { useServerAction } from "@/components/app/use-action";
import { resendVerificationAction } from "@/features/auth/actions";

export function VerifyEmailBanner({ email, mailbox = false }: { email: string; mailbox?: boolean }) {
  const { run, pending } = useServerAction(resendVerificationAction, { refresh: false });
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-warning/30 bg-warning/10 px-5 py-2 text-sm no-print" role="status">
      <span>
        Please verify <span className="font-medium">{email}</span> to receive email notifications and recover your account.
      </span>
      <Button size="xs" variant="outline" disabled={pending} onClick={() => run({})}>
        Resend email
      </Button>
      {mailbox && (
        <a href="/dev/mailbox" className="text-sm text-primary hover:underline">
          Open local mailbox
        </a>
      )}
    </div>
  );
}
