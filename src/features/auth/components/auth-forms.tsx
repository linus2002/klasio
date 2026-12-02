"use client";

import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resetPasswordAction,
  verifyTwoFactorAction,
} from "../actions";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={loginAction} className="grid gap-4" refresh={false}>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email" name="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <Field label="Password" name="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <div className="-mt-1 text-right">
        <Link href="/forgot-password" className="text-sm text-primary hover:underline">
          Forgot password?
        </Link>
      </div>
      <SubmitButton className="h-10" pendingLabel="Signing in…">
        Sign in
      </SubmitButton>
    </ActionForm>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  return (
    <ActionForm action={registerAction} className="grid gap-4" refresh={false}>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Full name" name="name">
        <Input id="name" name="name" autoComplete="name" required autoFocus />
      </Field>
      <Field label="Email" name="email">
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" name="password" hint="At least 10 characters with a letter and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Terms" name="acceptTerms">
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input type="checkbox" name="acceptTerms" id="acceptTerms" className="mt-1 size-4 accent-[var(--primary)]" />
          <span>
            I agree to the{" "}
            <Link href="/legal/terms" className="text-primary hover:underline">
              terms of use
            </Link>{" "}
            and{" "}
            <Link href="/legal/privacy" className="text-primary hover:underline">
              privacy notice
            </Link>
            .
          </span>
        </label>
      </Field>
      <SubmitButton className="h-10" pendingLabel="Creating account…">
        Create account
      </SubmitButton>
    </ActionForm>
  );
}

export function ForgotPasswordForm() {
  return (
    <ActionForm action={forgotPasswordAction} className="grid gap-4" resetOnSuccess refresh={false}>
      <Field label="Email" name="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </Field>
      <SubmitButton className="h-10" pendingLabel="Sending…">
        Send reset link
      </SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetPasswordAction} className="grid gap-4" refresh={false}>
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" hint="At least 10 characters with a letter and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required autoFocus />
      </Field>
      <Field label="Confirm password" name="confirm">
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </Field>
      <SubmitButton className="h-10" pendingLabel="Saving…">
        Save password
      </SubmitButton>
    </ActionForm>
  );
}

export function TwoFactorForm({ next }: { next?: string }) {
  return (
    <ActionForm action={verifyTwoFactorAction} className="grid gap-4" refresh={false}>
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Authentication code" name="code">
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus className="text-center text-lg tracking-[0.3em]" />
      </Field>
      <SubmitButton className="h-10" pendingLabel="Verifying…">
        Verify
      </SubmitButton>
    </ActionForm>
  );
}
