"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { Confirm } from "@/components/app/confirm";
import { useServerAction } from "@/components/app/use-action";
import { relativeTime } from "@/lib/format";
import {
  changePasswordAction,
  confirmTwoFactorAction,
  disableTwoFactorAction,
  revokeOtherSessionsAction,
  revokeSessionAction,
  startTwoFactorAction,
} from "../actions";

export function ChangePasswordForm() {
  return (
    <ActionForm action={changePasswordAction} className="grid max-w-sm gap-4" resetOnSuccess>
      <Field label="Current password" name="current">
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" name="password" hint="At least 10 characters with a letter and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm new password" name="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <div>
        <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
      </div>
    </ActionForm>
  );
}

type SessionRow = { id: string; userAgent: string | null; ipAddress: string | null; lastSeenAt: string; createdAt: string; current: boolean };

function describeAgent(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : ua.includes("dev-session") ? "Development script" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export function SessionsList({ sessions }: { sessions: SessionRow[] }) {
  const revoke = useServerAction(revokeSessionAction);
  const revokeOthers = useServerAction(revokeOtherSessionsAction);
  const others = sessions.filter((s) => !s.current).length;
  return (
    <div className="grid gap-3">
      <ul className="divide-y rounded-lg border">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {describeAgent(s.userAgent)} {s.current && <span className="ml-1 text-xs font-normal text-success">This device</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {s.ipAddress ?? "Unknown IP"} · signed in {relativeTime(s.createdAt)} · last active {relativeTime(s.lastSeenAt)}
              </p>
            </div>
            {!s.current && (
              <Button size="sm" variant="outline" disabled={revoke.pending} onClick={() => revoke.run({ sessionId: s.id })}>
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Confirm
          title="Sign out of all other devices?"
          description="Anyone signed in to your account elsewhere will need to sign in again."
          confirmLabel="Sign out others"
          onConfirm={() => revokeOthers.run({})}
          trigger={(open) => (
            <div>
              <Button variant="outline" onClick={open}>
                Sign out of {others} other {others === 1 ? "session" : "sessions"}
              </Button>
            </div>
          )}
        />
      )}
    </div>
  );
}

export function TwoFactorSetup({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const start = useServerAction(startTwoFactorAction, { refresh: false, onSuccess: (d) => setSetup(d) });

  if (enabled) {
    return (
      <div className="grid gap-4">
        <p className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4 text-success" aria-hidden /> Two-step verification is on. You&apos;ll enter a code from your authenticator app when signing in.
        </p>
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Turn off two-step verification</summary>
          <ActionForm action={disableTwoFactorAction} className="mt-3 grid max-w-sm gap-3">
            <Field label="Password" name="password">
              <Input id="tfa-password" name="password" type="password" autoComplete="current-password" required />
            </Field>
            <Field label="Authentication code" name="code">
              <Input id="tfa-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
            </Field>
            <div>
              <SubmitButton variant="destructive">Turn off</SubmitButton>
            </div>
          </ActionForm>
        </details>
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="grid gap-3">
        <p className="text-sm text-muted-foreground">Add a second step to sign-in using an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
        <div>
          <Button onClick={() => start.run({})} disabled={start.pending}>
            Set up two-step verification
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={setup.qr} alt="QR code for your authenticator app" className="size-44 rounded-lg border bg-white p-2" />
      <div className="grid content-start gap-3">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Scan the QR code with your authenticator app.</li>
          <li>
            Or enter this key manually: <code className="rounded bg-muted px-1.5 py-0.5 text-xs break-all">{setup.secret}</code>
          </li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        <ActionForm action={confirmTwoFactorAction} className="flex max-w-sm items-end gap-2" onSuccess={() => setSetup(null)}>
          <Field label="Code" name="code" className="flex-1">
            <Input id="setup-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
          </Field>
          <SubmitButton>Turn on</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
