import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { features } from "@/server/env";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat, StatGrid } from "@/components/app/stat";
import { Pill } from "@/components/app/status-badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SubNav } from "@/features/admin/components/sub-nav";
import { AuditTable } from "@/features/admin/components/audit-table";
import { AuditFilterForm } from "@/features/admin/components/audit-filters";
import { auditHref, queryAudit, type AuditFilters } from "@/features/admin/audit-queries";
import { CreateInstitutionDialog, InstitutionStatusButton, PlatformRoleButton } from "@/features/admin/components/system";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "System console" };

const TABS = ["institutions", "users", "audit", "integrations"] as const;

export default async function SystemPage({ searchParams }: { searchParams: Promise<AuditFilters & { tab?: string; uq?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isSystemAdmin) redirect("/dashboard?denied=1");
  const sp = await searchParams;
  const tab = TABS.find((t) => t === sp.tab) ?? "institutions";
  return (
    <>
      <PageHeader title="System console" description="Platform-wide administration. Actions here are recorded in the audit log." />
      <SubNav
        label="System sections"
        items={[
          { href: "/system", label: "Institutions", active: tab === "institutions" },
          { href: "/system?tab=users", label: "Users", active: tab === "users" },
          { href: "/system?tab=audit", label: "Audit log", active: tab === "audit" },
          { href: "/system?tab=integrations", label: "Integrations", active: tab === "integrations" },
        ]}
      />
      <div className="pt-5">
        {tab === "institutions" && <Institutions />}
        {tab === "users" && <Users q={sp.uq} viewerId={viewer.user.id} />}
        {tab === "audit" && <Audit f={sp} />}
        {tab === "integrations" && <Integrations />}
      </div>
    </>
  );
}

async function Institutions() {
  const [institutions, users, classrooms, sessions] = await Promise.all([
    db.institution.findMany({
      where: { deletedAt: null },
      include: { _count: { select: { memberships: { where: { status: "ACTIVE" } }, classrooms: { where: { deletedAt: null, archivedAt: null } } } } },
      orderBy: { createdAt: "desc" },
    }),
    db.user.count({ where: { deletedAt: null } }),
    db.classroom.count({ where: { deletedAt: null, archivedAt: null } }),
    db.session.findMany({ where: { lastSeenAt: { gte: new Date(Date.now() - 7 * 86400_000) } }, distinct: ["userId"], select: { userId: true } }),
  ]);
  return (
    <div className="grid gap-5">
      <StatGrid>
        <Stat label="Institutions" value={institutions.length} />
        <Stat label="Users" value={users} />
        <Stat label="Active classes" value={classrooms} />
        <Stat label="Signed in (7 days)" value={sessions.length} />
      </StatGrid>
      <div className="flex justify-end">
        <CreateInstitutionDialog zones={Intl.supportedValuesOf("timeZone")} />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Institution</th>
              <th className="px-4 py-2 text-right font-medium">Memberships</th>
              <th className="px-4 py-2 text-right font-medium">Active classes</th>
              <th className="px-4 py-2 font-medium">Created</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="w-28" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {institutions.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-2">
                  <p className="font-medium">
                    {i.name} {i.isDemo && <Pill>Demo</Pill>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {i.slug} · {i.timezone}
                  </p>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{i._count.memberships}</td>
                <td className="px-4 py-2 text-right tabular-nums">{i._count.classrooms}</td>
                <td className="px-4 py-2 text-muted-foreground">{formatDate(i.createdAt)}</td>
                <td className="px-4 py-2">{i.status === "active" ? <Pill tone="success">Active</Pill> : <Pill tone="danger">Suspended</Pill>}</td>
                <td className="px-2 py-2 text-right">
                  <InstitutionStatusButton id={i.id} name={i.name} status={i.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function Users({ q, viewerId }: { q?: string; viewerId: string }) {
  const users = await db.user.findMany({
    where: { deletedAt: null, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {}) },
    select: {
      id: true,
      name: true,
      email: true,
      platformRole: true,
      lastLoginAt: true,
      twoFactorEnabled: true,
      memberships: { select: { role: true, institution: { select: { name: true } } }, take: 3 },
    },
    orderBy: [{ platformRole: "desc" }, { name: "asc" }],
    take: 100,
  });
  return (
    <div className="grid gap-4">
      <form className="flex gap-2" role="search">
        <input type="hidden" name="tab" value="users" />
        <label htmlFor="uq" className="sr-only">
          Search users
        </label>
        <Input id="uq" name="uq" defaultValue={q} placeholder="Search by name or email" className="max-w-sm" />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">User</th>
              <th className="px-4 py-2 font-medium">Institutions</th>
              <th className="px-4 py-2 font-medium">Last sign-in</th>
              <th className="px-4 py-2 font-medium">Platform role</th>
              <th className="w-32" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-2">
                  <p className="font-medium">{u.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {u.email}
                    {u.twoFactorEnabled ? " · 2-step on" : ""}
                  </p>
                </td>
                <td className="px-4 py-2 text-muted-foreground">{u.memberships.map((m) => m.institution.name).filter((v, i, a) => a.indexOf(v) === i).join(", ") || "—"}</td>
                <td className="px-4 py-2 text-muted-foreground">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "Never"}</td>
                <td className="px-4 py-2">{u.platformRole === "SYSTEM_ADMIN" ? <Pill tone="info">System admin</Pill> : <span className="text-muted-foreground">User</span>}</td>
                <td className="px-2 py-2 text-right">
                  <PlatformRoleButton id={u.id} name={u.name} isAdmin={u.platformRole === "SYSTEM_ADMIN"} isSelf={u.id === viewerId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {users.length === 100 && <p className="text-xs text-muted-foreground">Showing the first 100 matches. Refine your search to see others.</p>}
    </div>
  );
}

async function Audit({ f }: { f: AuditFilters }) {
  const data = await queryAudit({}, f);
  return (
    <>
      <AuditFilterForm f={f} hidden={{ tab: "audit" }} />
      <AuditTable rows={data.rows} page={data.page} pages={data.pages} hrefFor={auditHref("/system", { ...f, tab: "audit" } as AuditFilters)} showInstitution />
    </>
  );
}

const INTEGRATIONS: { key: keyof typeof features; name: string; env: string; purpose: string }[] = [
  { key: "ai", name: "Anthropic Claude (AI assistants)", env: "ANTHROPIC_API_KEY", purpose: "Learning assistant and teacher assistant" },
  { key: "smtp", name: "Email delivery (SMTP)", env: "SMTP_HOST, SMTP_USER, SMTP_PASSWORD", purpose: "Verification, password reset and notification emails" },
  { key: "redis", name: "Redis", env: "REDIS_URL", purpose: "Shared rate limits and real-time fan-out across instances" },
  { key: "s3", name: "S3-compatible file storage", env: "STORAGE_DRIVER=s3, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY", purpose: "Durable storage for uploads in production" },
  { key: "google", name: "Google (Calendar, Drive)", env: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET", purpose: "OAuth for calendar sync and Drive integrations" },
  { key: "microsoft", name: "Microsoft (Outlook, OneDrive)", env: "MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET", purpose: "OAuth for Outlook calendar and OneDrive integrations" },
];

function Integrations() {
  return (
    <Panel title="Integration configuration">
      <p className="mb-4 text-sm text-muted-foreground">
        Status reflects whether the required environment variables are present on this server. It does not test the connection — verify each service after configuring it.
        See <code>.env.example</code> for details.
      </p>
      <ul className="divide-y">
        {INTEGRATIONS.map((i) => (
          <li key={i.key} className="flex flex-wrap items-start gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{i.name}</p>
              <p className="text-sm text-muted-foreground">{i.purpose}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Variables: <code>{i.env}</code>
              </p>
            </div>
            {features[i.key] ? <Pill tone="info">Configured (credentials present)</Pill> : <Pill>Not configured</Pill>}
          </li>
        ))}
        <li className="flex flex-wrap items-start gap-3 py-3 last:pb-0">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Scheduled jobs</p>
            <p className="text-sm text-muted-foreground">Automations, scheduled publishing and account deletions run from /api/cron/tick.</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Variables: <code>CRON_SECRET</code>
            </p>
          </div>
          {process.env.CRON_SECRET ? <Pill tone="info">Configured (secret present)</Pill> : <Pill>Not configured</Pill>}
        </li>
      </ul>
    </Panel>
  );
}
