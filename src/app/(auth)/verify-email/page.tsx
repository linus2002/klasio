import Link from "next/link";
import type { Metadata } from "next";
import { consumeEmailVerification } from "@/server/auth/tokens";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const result = token ? await consumeEmailVerification(token) : "invalid";
  return (
    <>
      <h1 className="text-2xl font-semibold">{result === "ok" ? "Email verified" : "This link can't be used"}</h1>
      <p className="mt-2 mb-6 text-sm text-muted-foreground">
        {result === "ok"
          ? "Thanks for confirming your email address. You're all set."
          : "The verification link is invalid, already used, or expired. Sign in and request a new one from the banner at the top of the page."}
      </p>
      <Link href="/dashboard" className={buttonVariants({ className: "h-10 w-full" })}>
        Continue to Klasio
      </Link>
    </>
  );
}
