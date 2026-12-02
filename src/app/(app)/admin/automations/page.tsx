import type { Metadata } from "next";
import { Workflow } from "lucide-react";
import { db } from "@/server/db";
import { requirePermissionPage } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { EmptyState } from "@/components/app/empty-state";
import { Pill } from "@/components/app/status-badge";
import { RuleControls, RuleDialog } from "@/features/automation/components/rules";
import { TRIGGER_INFO } from "@/features/automation/constants";
import { formatDateTime, relativeTime } from "@/lib/format";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage() {
  const viewer = await requirePermissionPage("automations.manage");
  const institutionId = viewer.institution.id;
  const [rules, runs, classes] = await Promise.all([
    db.automationRule.findMany({ where: { institutionId }, include: { classroom: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.automationRun.findMany({ where: { rule: { institutionId } }, include: { rule: { select: { name: true } } }, orderBy: { startedAt: "desc" }, take: 40 }),
    db.classroom.findMany({ where: { institutionId, deletedAt: null, archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <>
      <PageHeader
        title="Automations"
        description="Rules that run on a schedule (every 15 minutes) to send reminders, summaries and support signals. Every run is logged below."
        actions={<RuleDialog classes={classes} />}
      />
      <div className="grid gap-6">
        {rules.length === 0 ? (
          <EmptyState icon={Workflow} title="No automations yet" description="Start with a deadline reminder or a weekly class summary." />
        ) : (
          <ul className="grid gap-3">
            {rules.map((r) => {
              const config = (r.config ?? {}) as Record<string, number>;
              const info = TRIGGER_INFO[r.trigger];
              return (
                <li key={r.id} className="flex flex-wrap items-start gap-3 rounded-xl border bg-card p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {r.name} {!r.enabled && <Pill>Off</Pill>}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {info?.label ?? r.trigger}
                      {info?.fields.map((f) => ` · ${config[f.name] ?? f.default} ${f.suffix}`).join("")} · {r.classroom ? r.classroom.name : "All active classes"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{r.lastRunAt ? `Last run ${relativeTime(r.lastRunAt)}` : "Hasn't run yet"}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <RuleDialog rule={{ id: r.id, name: r.name, trigger: r.trigger, config, classroomId: r.classroomId, enabled: r.enabled }} classes={classes} />
                    <RuleControls rule={{ id: r.id, name: r.name, trigger: r.trigger, config, classroomId: r.classroomId, enabled: r.enabled }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <Panel title="Run log" bodyClassName="p-0 overflow-x-auto">
          {runs.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No runs yet. Rules run automatically from the scheduled job, or use the play button to run one now.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">Rule</th>
                  <th className="px-4 py-2 font-medium">Result</th>
                  <th className="px-4 py-2 text-right font-medium">Affected</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs.map((run) => (
                  <tr key={run.id}>
                    <td className="px-4 py-2 whitespace-nowrap text-muted-foreground">{formatDateTime(run.startedAt)}</td>
                    <td className="px-4 py-2">{run.rule.name}</td>
                    <td className="px-4 py-2">
                      <Pill tone={run.status === "success" ? "success" : run.status === "failed" ? "danger" : "muted"}>{run.status === "success" ? "Succeeded" : run.status === "failed" ? "Failed" : "Running"}</Pill>{" "}
                      <span className="text-muted-foreground">{run.error ?? run.summary}</span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{run.affected}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </>
  );
}
