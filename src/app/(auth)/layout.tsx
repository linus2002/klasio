import Link from "next/link";
import { Logo } from "@/components/app/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(420px,520px)]">
      <aside className="relative hidden flex-col justify-between bg-[#1c1e23] p-10 text-white/85 lg:flex">
        <Link href="/" className="self-start rounded-xl bg-white px-3 py-2">
          <Logo />
        </Link>
        <div className="max-w-md">
          <p className="text-3xl leading-snug font-semibold text-white">Classrooms, records and learning insights in one calm place.</p>
          <ul className="mt-8 space-y-3 text-sm text-white/60">
            <li>Assignments, quizzes, grading and attendance that work the way teachers do.</li>
            <li>Early signals when a student may need support — always reviewed by a person.</li>
            <li>Families stay informed with progress and attendance updates.</li>
          </ul>
        </div>
        <p className="text-xs text-white/60">Student data is protected under institution-level isolation and role-based access.</p>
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
