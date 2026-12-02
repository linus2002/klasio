import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getViewer } from "@/server/authz/viewer";
import { LoginForm } from "@/features/auth/components/auth-forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next, reset } = await searchParams;
  if (await getViewer()) redirect(next?.startsWith("/") ? next : "/dashboard");
  return (
    <>
      <h1 className="text-2xl font-semibold">Welcome back</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Sign in to continue to your classes.</p>
      {reset && (
        <p className="mb-4 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm" role="status">
          Your password was updated. Sign in with your new password.
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to Klasio?{" "}
        <Link href={next ? `/register?next=${encodeURIComponent(next)}` : "/register"} className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
      {process.env.NODE_ENV === "development" && (
        <p className="mt-6 rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          Development: seeded demo accounts use the password <code>Demo12345!</code> — see README for the list.
        </p>
      )}
    </>
  );
}
