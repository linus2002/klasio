import type { Metadata } from "next";
import type { AlertStatus } from "@prisma/client";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { NativeSelect } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { SubNav } from "@/features/admin/components/sub-nav";
import { AlertsPanel } from "@/features/interventions/components/alerts-panel";
import { ScanButton } from "@/features/interventions/components/scan-button";
import { SIGNAL_LABELS } from "@/features/interventions/constants";
import { listAlerts } from "@/features/interventions/queries";

export const metadata: Metadata = { title: "Interventions" };

const VIEWS = [
  { key: "ACTIVE", label: "Needs attention" },
  { key: "RESOLVED", label: "Resolved" },
  { key: "DISMISSED", label: "Dismissed" },
  { key: "ALL", label: "All" },
] as const;

export default async function InterventionsPage({ searchParams }: { searchParams: Promise<{ status?: string; signal?: string; class?: string }> }) {
  const viewer = await requirePermissionPage("interventions.view");
  const sp = await searchParams;
  const status = (VIEWS.find((v) => v.key === sp.status)?.key ?? "ACTIVE") as AlertStatus | "ACTIVE" | "ALL";
  const signal = sp.signal && sp.signal in SIGNAL_LABELS ? sp.signal : undefined;
  const institutionId = viewer.institution.id;
  const [alerts, classes] = await Promise.all([
    listAlerts(institutionId, { status, signal, classroomId: sp.class || undefined }, 300),
    db.classroom.findMany({ where: { institutionId, deletedAt: null, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const qs = (s: string) => {
    const p = new URLSearchParams({ status: s });
    if (signal) p.set("signal", signal);
    if (sp.class) p.set("class", sp.class);
    return `/admin/interventions?${p}`;
  };
  return (
    <>
      <PageHeader
        title="Early intervention"
        description="Signals that a student may benefit from a check-in. A person always decides what, if anything, to do."
        actions={<ScanButton />}
      />
      <SubNav label="Alert status" items={VIEWS.map((v) => ({ href: qs(v.key), label: v.label, active: v.key === status }))} />
      <form className="mt-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="status" value={status} />
        <div className="grid gap-1">
          <label htmlFor="signal" className="text-xs text-muted-foreground">
            Signal
          </label>
          <NativeSelect id="signal" name="signal" defaultValue={signal ?? ""} className="w-52">
            <option value="">All signals</option>
            {Object.entries(SIGNAL_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <label htmlFor="class" className="text-xs text-muted-foreground">
            Class
          </label>
          <NativeSelect id="class" name="class" defaultValue={sp.class ?? ""} className="w-60">
            <option value="">All classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <div className="pt-5">
        <AlertsPanel alerts={alerts} />
      </div>
    </>
  );
}
