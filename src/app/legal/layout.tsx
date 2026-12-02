import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
        <Link href="/">
          <Logo />
        </Link>
        <nav className="flex gap-4 text-sm text-muted-foreground">
          <Link href="/legal/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/legal/terms" className="hover:text-foreground">
            Terms
          </Link>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 pt-6 pb-16">
        <article className="grid gap-4 text-sm leading-relaxed [&_h1]:text-2xl [&_h2]:mt-4 [&_h2]:text-lg [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted-foreground [&_li]:text-muted-foreground">
          {children}
        </article>
      </main>
    </div>
  );
}
