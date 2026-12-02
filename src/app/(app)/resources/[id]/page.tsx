import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Download, ExternalLink, Sparkles } from "lucide-react";
import { db } from "@/server/db";
import { features } from "@/server/env";
import { SummarizeResourceButton } from "@/features/ai/components/summarize-button";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel, Stat } from "@/components/app/stat";
import { BarChart } from "@/components/app/charts";
import { Pill } from "@/components/app/status-badge";
import { RichText } from "@/components/app/rich-text";
import { buttonVariants } from "@/components/ui/button";
import { formatDate, fileSize } from "@/lib/format";
import { getResourceDetail, publishTargets, resourceUsage } from "@/features/resources/queries";
import { canManageResource, canViewResource, isStaff } from "@/features/resources/server";
import { ResourcePreview } from "@/features/resources/components/resource-preview";
import { ResourceManageBar, ReviewPanel, VersionHistory } from "@/features/resources/components/resource-manage";
import { FavoriteButton } from "@/features/resources/components/resource-dialogs";
import { APPROVAL_LABELS, RESOURCE_TYPE_LABELS, SCOPE_LABELS } from "@/features/resources/components/labels";

export const metadata: Metadata = { title: "Resource" };

export default async function ResourcePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ submitted?: string }> }) {
  const { id } = await params;
  const { submitted } = await searchParams;
  const viewer = await requireInstitutionViewer();
  const r = await getResourceDetail(id, viewer.user.id);
  if (!r || !(await canViewResource(viewer, r))) notFound();
  const canManage = await canManageResource(viewer, r);
  const isApprover = viewer.can("resources.approve") && (r.scope === "DEPARTMENT" || r.scope === "INSTITUTION");

  // Record a view (at most once per 10 minutes per person) for usage analytics and "recently opened".
  const recent = await db.resourceAccess.findFirst({ where: { userId: viewer.user.id, resourceId: r.id, action: "view", createdAt: { gte: new Date(Date.now() - 10 * 60_000) } } });
  if (!recent) {
    await db.resourceAccess.create({ data: { userId: viewer.user.id, resourceId: r.id, action: "view" } });
    await db.activityEvent.create({ data: { userId: viewer.user.id, institutionId: r.institutionId, classroomId: r.classroomId, type: "resource_view" } });
  }

  const current = r.versions[0];
  const file = current?.file ?? null;
  const url = current?.url ?? r.url;
  const canDownload = r.allowDownload || canManage;
  const [usage, targets, folders] = await Promise.all([
    canManage || isApprover ? resourceUsage(r.id) : null,
    canManage ? publishTargets(viewer) : null,
    canManage
      ? db.resourceFolder.findMany({
          where: { institutionId: r.institutionId, scope: r.scope, ...(r.scope === "PERSONAL" ? { ownerId: viewer.user.id } : {}) },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [],
  ]);
  const where =
    r.scope === "CLASSROOM" ? r.classroom?.name : r.scope === "DEPARTMENT" ? `${r.department?.name ?? "Department"} library` : SCOPE_LABELS[r.scope];

  return (
    <>
      <PageHeader
        back={{ href: "/resources", label: "Library" }}
        title={r.title}
        description={
          <>
            {RESOURCE_TYPE_LABELS[r.type]} · {where} · added by {r.owner.name} on {formatDate(r.createdAt)}
          </>
        }
        actions={
          <>
            <FavoriteButton id={r.id} favorite={r.favorites.length > 0} withLabel />
            {file && canDownload && (
              <a href={`/resources/${r.id}/download`} className={buttonVariants({ variant: "outline" })}>
                <Download /> Download
              </a>
            )}
            {!file && url && (
              <a href={url} target="_blank" rel="noreferrer noopener" className={buttonVariants({ variant: "outline" })}>
                <ExternalLink /> Open link
              </a>
            )}
          </>
        }
      />

      {submitted && r.approvalStatus === "PENDING" && (
        <p className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm" role="status">
          Submitted for approval. It will appear in the shared library once an administrator approves it.
        </p>
      )}
      {r.approvalStatus !== "APPROVED" && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <Pill tone={r.approvalStatus === "REJECTED" ? "danger" : "warning"}>{APPROVAL_LABELS[r.approvalStatus]}</Pill>
          {r.reviewNote && <span className="text-muted-foreground">Reviewer note: {r.reviewNote}</span>}
        </div>
      )}

      {canManage && targets && (
        <div className="mb-5">
          <ResourceManageBar
            r={{
              id: r.id,
              title: r.title,
              description: r.description,
              type: r.type,
              tags: r.tags,
              category: r.category,
              allowDownload: r.allowDownload,
              scope: r.scope,
              classroomId: r.classroomId,
              departmentId: r.departmentId,
              folderId: r.folderId,
              isLink: !file && Boolean(url),
            }}
            targets={{ ...targets, isStaff: isStaff(viewer) }}
            folders={folders}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid min-w-0 content-start gap-5">
          <ResourcePreview file={file} url={url} title={r.title} allowDownload={canDownload} />
          {!r.allowDownload && file && (
            <p className="text-xs text-muted-foreground">
              Downloads are turned off for this resource. This hides download options but can&apos;t stop someone from saving what their browser displays.
            </p>
          )}
          {r.description && (
            <Panel title="About this resource">
              <RichText text={r.description} />
            </Panel>
          )}
          {features.ai && viewer.policy.aiTeacherAssistant && (canManage || isApprover) && (
            <div className="flex justify-end">
              <SummarizeResourceButton resourceId={r.id} hasSummary={Boolean(r.summary)} />
            </div>
          )}
          {r.summary && (
            <Panel
              title={
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-4 text-primary" aria-hidden /> Summary
                </span>
              }
            >
              <p className="mb-2 text-xs text-muted-foreground">AI-generated summary — review before relying on it.</p>
              <RichText text={r.summary} />
            </Panel>
          )}
          <Panel title="Version history">
            <VersionHistory versions={r.versions} canManage={canManage} allowDownload={canDownload} />
          </Panel>
        </div>
        <aside className="grid content-start gap-4">
          {isApprover && r.approvalStatus === "PENDING" && (
            <Panel title="Review">
              <ReviewPanel id={r.id} />
            </Panel>
          )}
          <Panel title="Details">
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Type</dt>
                <dd>{RESOURCE_TYPE_LABELS[r.type]}</dd>
              </div>
              {r.category && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Category</dt>
                  <dd>{r.category}</dd>
                </div>
              )}
              {r.folder && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Folder</dt>
                  <dd>{r.folder.name}</dd>
                </div>
              )}
              {file && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">File</dt>
                  <dd className="truncate">{fileSize(file.size)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Downloads</dt>
                <dd>{r.allowDownload ? "Allowed" : "Off"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Updated</dt>
                <dd>{formatDate(r.updatedAt)}</dd>
              </div>
            </dl>
            {r.tags.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1">
                {r.tags.map((t) => (
                  <a key={t} href={`/resources?tab=institution&tag=${encodeURIComponent(t)}`}>
                    <Pill tone="info">{t}</Pill>
                  </a>
                ))}
              </div>
            )}
          </Panel>
          {usage && (
            <Panel title="Usage, last 90 days">
              <div className="mb-4 grid grid-cols-2 gap-2">
                <Stat label="Views" value={usage.views} />
                <Stat label="Downloads" value={usage.downloads} />
                <Stat label="People" value={usage.uniqueUsers} />
                <Stat label="Favorites" value={usage.favorites} />
              </div>
              <BarChart data={usage.weeks} label="Views per week" height={110} />
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}
