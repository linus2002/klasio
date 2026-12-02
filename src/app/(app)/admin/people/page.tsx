import Link from "next/link";
import type { Metadata } from "next";
import type { InstitutionRole, MembershipStatus } from "@prisma/client";
import { Users } from "lucide-react";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { ROLE_LABELS } from "@/server/authz/permissions";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { NativeSelect } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SubNav } from "@/features/admin/components/sub-nav";
import { guardianLinks, listPeople, staffDirectory, studentOptions } from "@/features/admin/people-queries";
import { AddPersonDialog, GuardianLinkForm, ImportDialog, PersonActions, UnlinkGuardianButton } from "@/features/admin/components/people";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "People" };

const ROLES = Object.keys(ROLE_LABELS) as InstitutionRole[];

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string; view?: string }> }) {
  const viewer = await requirePermissionPage("users.manage");
  const sp = await searchParams;
  const view = sp.view === "staff" ? "staff" : sp.view === "guardians" ? "guardians" : "members";
  const institutionId = viewer.institution.id;
  const privileged = viewer.hasRole("INSTITUTION_ADMIN") || viewer.isSystemAdmin;
  const departments = await db.department.findMany({ where: { institutionId }, select: { id: true, name: true }, orderBy: { name: "asc" } });

  return (
    <>
      <PageHeader
        title="People"
        description={`Everyone with access to ${viewer.institution.name}.`}
        actions={
          <>
            <ImportDialog />
            <AddPersonDialog departments={departments} privileged={privileged} />
          </>
        }
      />
      <SubNav
        label="People views"
        items={[
          { href: "/admin/people", label: "Members", active: view === "members" },
          { href: "/admin/people?view=staff", label: "Staff directory", active: view === "staff" },
          { href: "/admin/people?view=guardians", label: "Guardians", active: view === "guardians" },
        ]}
      />
      <div className="pt-5">
        {view === "members" && <Members viewerId={viewer.user.id} institutionId={institutionId} sp={sp} departments={departments} privileged={privileged} />}
        {view === "staff" && <Staff institutionId={institutionId} />}
        {view === "guardians" && <Guardians institutionId={institutionId} />}
      </div>
    </>
  );
}

async function Members({
  viewerId,
  institutionId,
  sp,
  departments,
  privileged,
}: {
  viewerId: string;
  institutionId: string;
  sp: { q?: string; role?: string; status?: string; page?: string };
  departments: { id: string; name: string }[];
  privileged: boolean;
}) {
  const role = ROLES.includes(sp.role as InstitutionRole) ? (sp.role as InstitutionRole) : undefined;
  const status = sp.status === "ACTIVE" || sp.status === "SUSPENDED" ? (sp.status as MembershipStatus) : undefined;
  const data = await listPeople(institutionId, { q: sp.q?.trim() || undefined, role, status, page: Number(sp.page) || 1 });
  const qs = (page: number) => {
    const p = new URLSearchParams();
    if (sp.q) p.set("q", sp.q);
    if (role) p.set("role", role);
    if (status) p.set("status", status);
    p.set("page", String(page));
    return `/admin/people?${p}`;
  };
  return (
    <div className="grid gap-4">
      <form className="flex flex-wrap items-end gap-2" role="search">
        <div className="grid gap-1">
          <label htmlFor="q" className="text-xs text-muted-foreground">
            Search
          </label>
          <Input id="q" name="q" defaultValue={sp.q} placeholder="Name or email" className="w-64" />
        </div>
        <div className="grid gap-1">
          <label htmlFor="role" className="text-xs text-muted-foreground">
            Role
          </label>
          <NativeSelect id="role" name="role" defaultValue={role ?? ""} className="w-44">
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <label htmlFor="status" className="text-xs text-muted-foreground">
            Status
          </label>
          <NativeSelect id="status" name="status" defaultValue={status ?? ""} className="w-36">
            <option value="">Any status</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </form>
      {data.people.length === 0 ? (
        <EmptyState icon={Users} title="No one matches" description="Try a different search or filter." compact />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Roles</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">ID</th>
                <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Last sign-in</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.people.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.email}
                      {p.department ? ` · ${p.department}` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {p.roles.map((r) => (
                        <Pill key={r}>{ROLE_LABELS[r]}</Pill>
                      ))}
                    </div>
                  </td>
                  <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{p.externalId ?? "—"}</td>
                  <td className="hidden px-4 py-2.5 text-muted-foreground lg:table-cell">{p.lastLoginAt ? formatDate(p.lastLoginAt) : p.invited ? "Invited" : "Never"}</td>
                  <td className="px-4 py-2.5">
                    {p.status === "ACTIVE" ? <Pill tone="success">Active</Pill> : <Pill tone="danger">Suspended</Pill>}
                  </td>
                  <td className="px-2 py-2.5">
                    <PersonActions person={p} departments={departments} privileged={privileged} isSelf={p.id === viewerId} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {data.total} {data.total === 1 ? "person" : "people"}
        </span>
        {data.pages > 1 && (
          <span className="flex items-center gap-3">
            {data.page > 1 && (
              <Link href={qs(data.page - 1)} className="text-primary hover:underline">
                Previous
              </Link>
            )}
            Page {data.page} of {data.pages}
            {data.page < data.pages && (
              <Link href={qs(data.page + 1)} className="text-primary hover:underline">
                Next
              </Link>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

async function Staff({ institutionId }: { institutionId: string }) {
  const staff = await staffDirectory(institutionId);
  if (!staff.length) return <EmptyState icon={Users} title="No staff yet" description="Add teachers and administrators from the Members tab." compact />;
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">Name</th>
            <th className="px-4 py-2.5 font-medium">Role</th>
            <th className="hidden px-4 py-2.5 font-medium md:table-cell">Department</th>
            <th className="px-4 py-2.5 text-right font-medium">Active classes</th>
            <th className="px-4 py-2.5 text-right font-medium">Students taught</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {staff.map((s) => (
            <tr key={s.id}>
              <td className="px-4 py-2.5">
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-muted-foreground">{s.title ? `${s.title} · ` : ""}{s.email}</p>
              </td>
              <td className="px-4 py-2.5">{s.roles.map((r) => ROLE_LABELS[r]).join(", ")}</td>
              <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{s.department ?? "—"}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{s.classes}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{s.students}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Guardians({ institutionId }: { institutionId: string }) {
  const [links, students] = await Promise.all([guardianLinks(institutionId), studentOptions(institutionId)]);
  return (
    <div className="grid gap-5">
      <Panel title="Connect a guardian to a student">
        <GuardianLinkForm students={students} />
      </Panel>
      {links.length === 0 ? (
        <EmptyState icon={Users} title="No guardians connected" description="Connected guardians can follow a student's grades, attendance and announcements." compact />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Guardian</th>
                <th className="px-4 py-2.5 font-medium">Student</th>
                <th className="px-4 py-2.5 font-medium">Relationship</th>
                <th className="w-24" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {links.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium">{l.guardian.name}</p>
                    <p className="text-xs text-muted-foreground">{l.guardian.email}</p>
                  </td>
                  <td className="px-4 py-2.5">{l.student.name}</td>
                  <td className="px-4 py-2.5">{l.relationship}</td>
                  <td className="px-2 py-2.5 text-right">
                    <UnlinkGuardianButton linkId={l.id} label={`${l.guardian.name} from ${l.student.name}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
