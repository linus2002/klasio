import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CheckCircle2, Circle, CircleDot, Flag, Lock, Sparkles, Star } from "lucide-react";
import { requireInstitutionViewer } from "@/server/authz/viewer";
import { getClassroomAccess } from "@/server/authz/classroom";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { ProgressBar } from "@/components/app/charts";
import { Pill } from "@/components/app/status-badge";
import { cn } from "@/lib/utils";
import { dueLabel } from "@/lib/format";
import { getPath, linkOptions, progressMatrix } from "@/features/paths/queries";
import { computePathStates, pathProgress, type ComputedStep } from "@/features/paths/server";
import { PathSettings, StepEditor } from "@/features/paths/components/path-editor";
import { MarkDoneButton } from "@/features/paths/components/mark-done";
import { KIND_LABELS, STATE_LABELS } from "@/features/paths/components/labels";

export const metadata: Metadata = { title: "Learning path" };

export default async function PathPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string }> }) {
  const { id } = await params;
  const { view } = await searchParams;
  const viewer = await requireInstitutionViewer();
  const path = await getPath(id);
  if (!path?.classroom) notFound();
  const access = await getClassroomAccess(viewer, path.classroom.id);
  if (!access || access.isGuardian) notFound();
  if (access.isStudent && !path.published) notFound();

  if (access.can.staff) {
    const canEdit = access.can.teach;
    const tab = view === "progress" || !canEdit ? "progress" : "steps";
    const [options, matrix] = await Promise.all([
      canEdit ? linkOptions(path.classroom.id, path.classroom.institutionId) : null,
      tab === "progress" ? progressMatrix(path) : null,
    ]);
    return (
      <>
        <PageHeader
          back={{ href: "/paths", label: "Learning paths" }}
          title={path.title}
          description={
            <>
              {path.classroom.name} · {path.published ? "Published to students" : "Draft — students can't see it yet"}
              {path.description ? ` · ${path.description}` : ""}
            </>
          }
          actions={canEdit ? <PathSettings id={path.id} title={path.title} description={path.description} published={path.published} /> : undefined}
        />
        {canEdit && (
          <nav className="mb-5 flex gap-1 border-b" aria-label="Path sections">
            {[
              { key: "steps", label: "Steps", href: `/paths/${path.id}` },
              { key: "progress", label: "Student progress", href: `/paths/${path.id}?view=progress` },
            ].map((t) => (
              <Link
                key={t.key}
                href={t.href}
                aria-current={tab === t.key ? "page" : undefined}
                className={cn("-mb-px border-b-2 px-3 py-2 text-sm", tab === t.key ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        )}
        {tab === "steps" && options && (
          <StepEditor
            pathId={path.id}
            options={options}
            steps={path.steps.map((s) => ({
              id: s.id,
              title: s.title,
              objective: s.objective,
              kind: s.kind,
              masteryThreshold: s.masteryThreshold,
              prerequisiteIds: s.prerequisiteIds,
              link: s.classworkId ? `cw:${s.classworkId}` : s.resourceId ? `res:${s.resourceId}` : "",
              linkLabel: s.classwork && !s.classwork.deletedAt ? s.classwork.title : s.resource && !s.resource.deletedAt ? s.resource.title : null,
            }))}
          />
        )}
        {tab === "progress" && matrix && (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-max text-sm">
              <caption className="sr-only">Student progress on each step</caption>
              <thead className="bg-surface">
                <tr>
                  <th scope="col" className="sticky left-0 bg-surface px-3 py-2 text-left font-medium">
                    Student
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    Progress
                  </th>
                  {path.steps.map((s, i) => (
                    <th key={s.id} scope="col" className="max-w-32 px-2 py-2 text-left text-xs font-medium" title={s.title}>
                      <span className="block truncate">
                        {i + 1}. {s.title}
                      </span>
                      <span className="font-normal text-muted-foreground">{KIND_LABELS[s.kind]}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.length === 0 && (
                  <tr>
                    <td colSpan={path.steps.length + 2} className="px-3 py-6 text-center text-muted-foreground">
                      No students in this class yet.
                    </td>
                  </tr>
                )}
                {matrix.map((row) => (
                  <tr key={row.student.id} className="border-t">
                    <th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left font-normal whitespace-nowrap">
                      {row.student.name}
                    </th>
                    <td className="px-3 py-2 tabular-nums">{row.progress}%</td>
                    {path.steps.map((s) => (
                      <td key={s.id} className="px-2 py-2">
                        <StateCell state={row.states[s.id]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "progress" && (
          <p className="mt-3 text-xs text-muted-foreground">
            States come from turned-in work and returned grades. They are suggestions to guide support, not grades or labels.
          </p>
        )}
      </>
    );
  }

  // Student view
  const states = await computePathStates(path.steps, viewer.user.id);
  const progress = pathProgress(states, path.steps);
  const recommended = path.steps.filter((s) => states.get(s.id)?.recommended);
  return (
    <>
      <PageHeader back={{ href: "/paths", label: "Learning paths" }} title={path.title} description={path.description ?? path.classroom.name} />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <ol className="relative grid gap-3" aria-label="Steps">
          {path.steps.map((s, i) => {
            const st = states.get(s.id)!;
            const locked = st.state === "locked";
            return (
              <li
                key={s.id}
                className={cn(
                  "rounded-xl border bg-card p-4",
                  locked && "opacity-60",
                  st.recommended && "border-primary/40 ring-1 ring-primary/20",
                  s.kind === "milestone" && "bg-surface",
                )}
              >
                <div className="flex items-start gap-3">
                  <StateIcon step={st} milestone={s.kind === "milestone"} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">
                        <span className="text-muted-foreground">{i + 1}.</span> {s.title}
                      </p>
                      {s.kind !== "core" && <Pill tone={s.kind === "remedial" ? "warning" : s.kind === "advanced" ? "info" : "success"}>{KIND_LABELS[s.kind]}</Pill>}
                      {st.recommended && <Pill tone="info">Suggested for you</Pill>}
                      {st.optional && <Pill>Optional</Pill>}
                    </div>
                    {s.objective && <p className="mt-1 text-sm text-muted-foreground">{s.objective}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {STATE_LABELS[st.state]}
                      {st.score !== null && ` · scored ${st.score}% (mastery at ${s.masteryThreshold}%)`}
                      {locked && s.prerequisiteIds.length > 0 && ` · finish ${s.prerequisiteIds.map((p) => path.steps.find((x) => x.id === p)?.title).filter(Boolean).join(", ")} first`}
                    </p>
                    {!locked && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {s.classwork && !s.classwork.deletedAt && s.classwork.status === "PUBLISHED" && (
                          <Link href={`/classes/${path.classroom!.id}/classwork/${s.classwork.id}`} className="text-sm text-primary hover:underline">
                            Open {s.classwork.title}
                            {s.classwork.dueAt ? ` · ${dueLabel(s.classwork.dueAt)}` : ""}
                          </Link>
                        )}
                        {s.resource && !s.resource.deletedAt && (
                          <Link href={`/resources/${s.resource.id}`} className="text-sm text-primary hover:underline">
                            Open {s.resource.title}
                          </Link>
                        )}
                        {!s.classworkId && s.kind !== "milestone" && <MarkDoneButton stepId={s.id} done={st.state === "completed" || st.state === "mastered"} />}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <aside className="grid content-start gap-4">
          <Panel title="Your progress">
            <p className="text-2xl font-semibold tabular-nums">{progress}%</p>
            <ProgressBar value={progress} className="mt-2" label="Path progress" />
            <p className="mt-2 text-xs text-muted-foreground">Core steps and milestones count toward completion. Support and challenge steps are extra.</p>
          </Panel>
          {recommended.length > 0 && (
            <Panel title="Suggested next">
              <ul className="grid gap-2 text-sm">
                {recommended.map((s) => (
                  <li key={s.id} className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      {s.title}
                      <span className="block text-xs text-muted-foreground">
                        {s.kind === "remedial" ? "Extra practice to strengthen an earlier step" : "A challenge because you mastered the previous step"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </div>
    </>
  );
}

function StateIcon({ step, milestone }: { step: ComputedStep; milestone: boolean }) {
  const cls = "mt-0.5 size-5 shrink-0";
  if (milestone) return <Flag className={cn(cls, step.state === "completed" ? "text-success" : "text-muted-foreground")} aria-label={STATE_LABELS[step.state]} />;
  if (step.state === "mastered") return <Star className={cn(cls, "fill-success text-success")} aria-label="Mastered" />;
  if (step.state === "completed") return <CheckCircle2 className={cn(cls, "text-success")} aria-label="Completed" />;
  if (step.state === "in_progress") return <CircleDot className={cn(cls, "text-info")} aria-label="In progress" />;
  if (step.state === "locked") return <Lock className={cn(cls, "text-muted-foreground")} aria-label="Locked" />;
  return <Circle className={cn(cls, "text-primary")} aria-label="Ready to start" />;
}

function StateCell({ state }: { state?: ComputedStep }) {
  if (!state) return <span className="text-muted-foreground">—</span>;
  const tone = state.state === "mastered" || state.state === "completed" ? "success" : state.state === "in_progress" ? "info" : state.state === "locked" ? "muted" : "muted";
  return (
    <Pill tone={tone} className={cn(state.recommended && "ring-1 ring-primary/40")}>
      {STATE_LABELS[state.state]}
      {state.score !== null ? ` ${state.score}%` : ""}
    </Pill>
  );
}
