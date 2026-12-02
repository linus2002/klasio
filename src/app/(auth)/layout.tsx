import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { ClassBannerArt } from "@/components/app/class-banner-art";

/** Sign-in pages: light, classroom-style brand panel beside the form. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[1fr_minmax(420px,520px)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-primary-soft p-10 lg:flex">
        <Link href="/" className="relative self-start">
          <Logo size="lg" />
        </Link>
        <div className="relative max-w-md">
          <div className="relative mb-8 h-36 overflow-hidden rounded-xl bg-primary">
            <ClassBannerArt seed="klasio-welcome" />
          </div>
          <p className="text-3xl leading-snug font-semibold text-foreground">Classrooms, records and learning insights in one calm place.</p>
          <ul className="mt-6 space-y-3 text-sm text-muted-foreground">
            <li>Assignments, quizzes, grading and attendance that work the way teachers do.</li>
            <li>Early signals when a student may need support — always reviewed by a person.</li>
            <li>Families stay informed with progress and attendance updates.</li>
          </ul>
        </div>
        <p className="relative text-xs text-muted-foreground">Student data is protected under institution-level isolation and role-based access.</p>
      </aside>
      <main id="main" className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-8 inline-block lg:hidden">
            <Logo />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
