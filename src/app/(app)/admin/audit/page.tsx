import type { Metadata } from "next";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { AuditTable } from "@/features/admin/components/audit-table";
import { AuditFilterForm } from "@/features/admin/components/audit-filters";
import { auditHref, queryAudit, type AuditFilters } from "@/features/admin/audit-queries";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<AuditFilters> }) {
  const viewer = await requirePermissionPage("audit.view");
  const f = await searchParams;
  const data = await queryAudit({ institutionId: viewer.institution.id }, f);
  return (
    <>
      <PageHeader title="Audit log" description={`Administrative and security events recorded at ${viewer.institution.name} (${data.total} entries).`} />
      <AuditFilterForm f={f} />
      <AuditTable rows={data.rows} page={data.page} pages={data.pages} hrefFor={auditHref("/admin/audit", f)} />
    </>
  );
}
