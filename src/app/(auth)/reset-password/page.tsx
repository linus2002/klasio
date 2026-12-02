import Link from "next/link";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Link missing</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This page needs the link from your email.{" "}
          <Link href="/forgot-password" className="text-primary hover:underline">
            Request a new link
          </Link>
          .
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">You&apos;ll be signed out of other devices after saving.</p>
      <ResetPasswordForm token={token} />
    </>
  );
}
