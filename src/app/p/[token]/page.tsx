import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FileText, ExternalLink } from "lucide-react";
import { db } from "@/server/db";
import { Logo } from "@/components/app/logo";
import { RichText } from "@/components/app/rich-text";
import { Pill } from "@/components/app/status-badge";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Shared portfolio item", robots: { index: false, follow: false } };

const KIND: Record<string, string> = {
  project: "Project",
  submission: "Classwork",
  achievement: "Achievement",
  certificate: "Certificate",
  reflection: "Reflection",
  milestone: "Milestone",
};

/**
 * Load a portfolio item shared by link. Returns only the fields the page
 * displays — never grades, feedback, other records or the student's full
 * name (minor-safe) — so nothing else can reach the browser.
 */
async function loadShared(token: string) {
  if (!/^[\w-]{10,64}$/.test(token)) return null;
  const item = await db.portfolioItem.findFirst({
    where: { shareToken: token, visibility: "LINK", student: { deletedAt: null }, institution: { deletedAt: null } },
    select: {
      kind: true,
      title: true,
      description: true,
      reflection: true,
      skills: true,
      url: true,
      occurredAt: true,
      student: { select: { name: true } },
      institution: { select: { name: true } },
      file: { select: { originalName: true, mimeType: true, deletedAt: true } },
      submission: { select: { classwork: { select: { title: true } } } },
    },
  });
  if (!item) return null;
  return {
    kind: item.kind,
    title: item.title,
    description: item.description,
    reflection: item.reflection,
    skills: item.skills,
    url: item.url,
    occurredAt: item.occurredAt,
    firstName: item.student.name.split(" ")[0] || "A student",
    institutionName: item.institution.name,
    file: item.file && !item.file.deletedAt ? { originalName: item.file.originalName, mimeType: item.file.mimeType } : null,
    classworkTitle: item.submission?.classwork.title ?? null,
  };
}

export default async function SharedPortfolioItem({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const item = await loadShared(token);
  if (!item) notFound();
  const fileUrl = `/p/${token}/file`;
  return (
    <div className="min-h-dvh bg-surface">
      <header className="mx-auto flex h-14 max-w-3xl items-center px-4">
        <Logo />
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 pb-16">
        <article className="rounded-xl border bg-card p-6">
          <p className="text-sm text-muted-foreground">{`Shared by ${item.firstName} · ${item.institutionName}`}</p>
          <h1 className="mt-2 text-2xl font-semibold">{item.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Pill>{KIND[item.kind] ?? item.kind}</Pill>
            <span>{formatDate(item.occurredAt)}</span>
            {item.classworkTitle && <span>· {item.classworkTitle}</span>}
          </div>
          {item.description && <RichText text={item.description} className="mt-4" />}
          {item.file?.mimeType.startsWith("image/") && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl} alt={item.title} className="mt-5 max-h-[60vh] w-full rounded-lg border object-contain" />
          )}
          {item.file && !item.file.mimeType.startsWith("image/") && (
            <a href={fileUrl} className="mt-5 flex items-center gap-2 rounded-lg border p-3 text-sm hover:bg-accent">
              <FileText className="size-4 text-muted-foreground" aria-hidden /> {item.file.originalName}
            </a>
          )}
          {item.url && (
            <a href={item.url} target="_blank" rel="noreferrer noopener" className="mt-3 flex items-center gap-2 text-sm text-primary hover:underline">
              <ExternalLink className="size-4" aria-hidden /> {item.url}
            </a>
          )}
          {item.reflection && (
            <section className="mt-6 border-l-2 pl-4">
              <h2 className="mb-1 text-sm font-semibold">Reflection</h2>
              <RichText text={item.reflection} />
            </section>
          )}
          {item.skills.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-1">
              {item.skills.map((s) => (
                <Pill key={s} tone="info">
                  {s}
                </Pill>
              ))}
            </div>
          )}
        </article>
        <p className="mt-4 text-center text-xs text-muted-foreground">The student can turn this link off at any time.</p>
      </main>
    </div>
  );
}
