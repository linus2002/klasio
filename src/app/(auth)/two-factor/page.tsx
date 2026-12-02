import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession } from "@/server/auth/session";
import { TwoFactorForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Two-step verification" };

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.twoFactorPending) redirect("/dashboard");
  return (
    <>
      <h1 className="text-2xl font-semibold">Two-step verification</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
      <TwoFactorForm next={next} />
    </>
  );
}
