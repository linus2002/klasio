import Link from "next/link";
import { ScrollText } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { formatDateTime } from "@/lib/format";

export type AuditRow = {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  metadata: unknown;
  actor: { name: string; email: string } | null;
  institution?: { name: string } | null;
};

/** Read-only audit log table with pagination links. */
export function AuditTable({ rows, page, pages, hrefFor, showInstitution }: { rows: AuditRow[]; page: number; pages: number; hrefFor: (p: number) => string; showInstitution?: boolean }) {
  if (!rows.length) return <EmptyState icon={ScrollText} title="No matching entries" description="Try widening the filters." compact />;
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">When</th>
              <th className="px-4 py-2 font-medium">Who</th>
              <th className="px-4 py-2 font-medium">Action</th>
              <th className="px-4 py-2 font-medium">Record</th>
              {showInstitution && <th className="px-4 py-2 font-medium">Institution</th>}
              <th className="hidden px-4 py-2 font-medium md:table-cell">IP</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(r.createdAt)}</td>
                <td className="px-4 py-2">{r.actor ? <span title={r.actor.email}>{r.actor.name}</span> : <span className="text-muted-foreground">System</span>}</td>
                <td className="px-4 py-2">
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.action}</code>
                  {r.metadata ? (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-muted-foreground">Details</summary>
                      <pre className="mt-1 max-w-md overflow-x-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify(r.metadata, null, 2)}</pre>
                    </details>
                  ) : null}
                </td>
                <td className="px-4 py-2 text-muted-foreground">
                  {r.entityType}
                  {r.entityId && <span className="block font-mono text-[11px]">{r.entityId}</span>}
                </td>
                {showInstitution && <td className="px-4 py-2 text-muted-foreground">{r.institution?.name ?? "—"}</td>}
                <td className="hidden px-4 py-2 text-muted-foreground md:table-cell">{r.ipAddress ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <p className="flex items-center justify-end gap-3 text-sm text-muted-foreground">
          {page > 1 && (
            <Link href={hrefFor(page - 1)} className="text-primary hover:underline">
              Newer
            </Link>
          )}
          Page {page} of {pages}
          {page < pages && (
            <Link href={hrefFor(page + 1)} className="text-primary hover:underline">
              Older
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
