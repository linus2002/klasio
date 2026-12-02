import type { Metadata } from "next";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { readPolicy } from "@/config/policies";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { SubNav } from "@/features/admin/components/sub-nav";
import { InstitutionProfileForm, PermissionMatrix, PoliciesForm } from "@/features/admin/components/institution-settings";

export const metadata: Metadata = { title: "Institution settings" };

export default async function InstitutionSettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const viewer = await requirePermissionPage("institution.settings");
  const { tab: raw } = await searchParams;
  const tab = raw === "policies" || raw === "roles" ? raw : "profile";
  const inst = await db.institution.findUniqueOrThrow({ where: { id: viewer.institution.id } });
  const overrides = tab === "roles" ? await db.rolePermissionOverride.findMany({ where: { institutionId: inst.id }, select: { role: true, permission: true, allowed: true } }) : [];
  return (
    <>
      <PageHeader title="Institution settings" description="Profile, policies and what each role can do." />
      <SubNav
        label="Settings sections"
        items={[
          { href: "/admin/settings", label: "Profile", active: tab === "profile" },
          { href: "/admin/settings?tab=policies", label: "Policies", active: tab === "policies" },
          { href: "/admin/settings?tab=roles", label: "Roles and permissions", active: tab === "roles" },
        ]}
      />
      <div className="pt-5">
        {tab === "profile" && (
          <Panel title="Institution profile">
            <InstitutionProfileForm profile={inst} zones={Intl.supportedValuesOf("timeZone")} />
          </Panel>
        )}
        {tab === "policies" && (
          <Panel title="Policies">
            <PoliciesForm policy={readPolicy(inst.settings)} />
          </Panel>
        )}
        {tab === "roles" && (
          <Panel title="Role permissions">
            <p className="mb-3 text-sm text-muted-foreground">
              Each role starts with sensible defaults. Override them for your institution here. Classroom abilities (teaching, grading, moderating) come from each class&apos;s
              teaching team and aren&apos;t affected.
            </p>
            {viewer.can("roles.manage") ? (
              <PermissionMatrix overrides={overrides} />
            ) : (
              <p className="text-sm text-muted-foreground">You need the “Adjust role permissions” permission to change this.</p>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
