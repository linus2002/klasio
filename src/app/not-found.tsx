import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/app/logo";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
      <Logo />
      <h1 className="mt-8 text-2xl font-semibold">We couldn&apos;t find that page</h1>
      <p className="mt-2 text-sm text-muted-foreground">It may have been moved or deleted, or you may not have access to it.</p>
      <Link href="/dashboard" className={buttonVariants({ className: "mt-6" })}>
        Go to dashboard
      </Link>
    </main>
  );
}
