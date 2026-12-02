import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { mailboxEnabled } from "@/server/dev-mailbox";
import { RichText } from "@/components/app/rich-text";
import { Pill } from "@/components/app/status-badge";
import { Logo } from "@/components/app/logo";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Development mailbox", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Development-only inbox for emails recorded in EmailOutbox when SMTP isn't
 * configured. Lets you complete verification, invitation and password-reset
 * flows locally. Returns 404 in production.
 */
export default async function MailboxPage({ searchParams }: { searchParams: Promise<{ to?: string; id?: string }> }) {
  if (!(await mailboxEnabled())) notFound();
  const { to, id } = await searchParams;
  const mails = await db.emailOutbox.findMany({
    where: to ? { to: { contains: to, mode: "insensitive" } } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const selected = mails.find((m) => m.id === id) ?? mails[0];
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <Logo />
        <h1 className="text-lg font-semibold">Development mailbox</h1>
        <Pill tone="warning">Local only — not available on real deployments</Pill>
        <form className="ml-auto flex gap-2">
          <label htmlFor="to" className="sr-only">
            Filter by recipient
          </label>
          <input id="to" name="to" defaultValue={to} placeholder="Filter by recipient" className="h-9 rounded-lg border bg-transparent px-2.5 text-sm" />
          <button className="h-9 rounded-lg border px-3 text-sm hover:bg-accent">Filter</button>
        </form>
      </header>
      {mails.length === 0 ? (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No emails yet. Register, reset a password or send an invitation to see them here.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-[320px_1fr]">
          <ul className="max-h-[75vh] divide-y overflow-y-auto rounded-xl border">
            {mails.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/dev/mailbox?${new URLSearchParams({ ...(to ? { to } : {}), id: m.id })}`}
                  className={`block px-3 py-2.5 text-sm hover:bg-accent ${selected?.id === m.id ? "bg-accent" : ""}`}
                >
                  <span className="block truncate font-medium">{m.subject}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {m.to} · {formatDateTime(m.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {selected && (
            <article className="grid content-start gap-3 rounded-xl border p-4">
              <div>
                <h2 className="font-semibold">{selected.subject}</h2>
                <p className="text-xs text-muted-foreground">
                  To {selected.to} · {formatDateTime(selected.createdAt)} · status {selected.status}
                  {selected.error ? ` · ${selected.error}` : ""}
                </p>
              </div>
              <section aria-label="Plain text with links" className="rounded-lg bg-muted/40 p-3">
                <RichText text={selected.text} />
              </section>
              {selected.html && (
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">HTML preview</summary>
                  <iframe
                    title="Email HTML preview"
                    sandbox="allow-popups allow-popups-to-escape-sandbox"
                    srcDoc={`<base target="_blank">${selected.html}`}
                    className="mt-2 h-[420px] w-full rounded-lg border bg-white"
                  />
                </details>
              )}
            </article>
          )}
        </div>
      )}
    </div>
  );
}
