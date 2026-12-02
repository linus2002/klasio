import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/server/authz/viewer";
import { Logo } from "@/components/app/logo";
import { buttonVariants } from "@/components/ui/button";

const FEATURES = [
  { title: "Classes that stay organised", body: "Streams, topics, assignments, quizzes and materials — with scheduling, templates and reusable question banks." },
  { title: "Grading without the busywork", body: "Rubrics, private feedback, version history and a weighted gradebook that follows your institution's policies." },
  { title: "Attendance you can trust", body: "Manual registers or time-limited check-in codes, with corrections logged and families kept informed." },
  { title: "Support before it's too late", body: "Early signals for missing work, absences and declining grades — surfaced to teachers, never used to label students." },
  { title: "AI that teaches, not tells", body: "A learning assistant that guides students to answers, and a teacher assistant whose drafts are always reviewed." },
  { title: "Built for institutions", body: "Departments, terms, enrollment, staff workloads, audit logs and data isolation between schools." },
];

export default async function Home() {
  if (await getViewer()) redirect("/dashboard");
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>
            Sign in
          </Link>
          <Link href="/register" className={buttonVariants()}>
            Get started
          </Link>
        </nav>
      </header>
      <main id="main">
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-20 sm:px-6 sm:pt-24">
          <p className="text-sm font-medium text-primary">Learning management for schools and universities</p>
          <h1 className="mt-3 max-w-3xl text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">The simplicity of a classroom app, with the depth an institution needs.</h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Klasio brings classwork, grading, attendance, messaging, analytics and administration together — so teachers spend their time teaching.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className={buttonVariants({ size: "lg", className: "h-11 px-5" })}>
              Create a free account
            </Link>
            <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline", className: "h-11 px-5" })}>
              Sign in
            </Link>
          </div>
        </section>
        <section className="border-t bg-surface">
          <div className="mx-auto grid max-w-6xl gap-px px-4 py-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="p-5">
                <h2 className="font-semibold">{f.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2 px-4 py-8 text-sm text-muted-foreground sm:px-6">
        <span>© {new Date().getFullYear()} Klasio</span>
        <span className="flex gap-4">
          <Link href="/legal/privacy" className="hover:text-foreground">
            Privacy
          </Link>
          <Link href="/legal/terms" className="hover:text-foreground">
            Terms
          </Link>
        </span>
      </footer>
    </div>
  );
}
