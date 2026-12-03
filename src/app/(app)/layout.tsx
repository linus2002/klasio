import { cookies } from "next/headers";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { ROLE_LABELS } from "@/server/authz/permissions";
import { buildNavigation } from "@/config/navigation";
import { THEME_COOKIE, parseTheme } from "@/config/appearance";
import { AppShell } from "@/components/shell/app-shell";
import { RealtimeProvider } from "@/hooks/use-realtime";
import { VerifyEmailBanner } from "@/components/shell/banners";
import { OfflineBanner, ServiceWorkerRegistrar } from "@/components/app/offline";
import { mailboxEnabled } from "@/server/dev-mailbox";

const SIDEBAR_LIMIT = 40;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const [unread, memberships] = await Promise.all([
    db.notification.count({ where: { userId: viewer.user.id, readAt: null } }),
    viewer.institution
      ? db.classroomMember.findMany({
          where: {
            userId: viewer.user.id,
            status: "ACTIVE",
            classroom: { institutionId: viewer.institution.id, deletedAt: null, archivedAt: null },
          },
          select: { role: true, classroom: { select: { id: true, name: true, section: true, coverColor: true } } },
          orderBy: { classroom: { name: "asc" } },
          take: SIDEBAR_LIMIT + 1,
        })
      : [],
  ]);
  const groups = buildNavigation({
    roles: viewer.roles,
    can: viewer.can,
    isSystemAdmin: viewer.isSystemAdmin,
    hasInstitution: Boolean(viewer.institution),
    aiStudent: viewer.policy.aiStudentAssistant,
    aiTeacher: viewer.policy.aiTeacherAssistant,
  });
  const moreClasses = memberships.length > SIDEBAR_LIMIT;
  const classes = memberships.slice(0, SIDEBAR_LIMIT).map((m) => ({
    id: m.classroom.id,
    name: m.classroom.name,
    section: m.classroom.section,
    color: m.classroom.coverColor,
    role: m.role === "STUDENT" ? ("enrolled" as const) : ("teaching" as const),
  }));
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <RealtimeProvider>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <ServiceWorkerRegistrar />
      <AppShell
        user={{ id: viewer.user.id, name: viewer.user.name, email: viewer.user.email }}
        roleLabel={viewer.primaryRole ? ROLE_LABELS[viewer.primaryRole] : viewer.isSystemAdmin ? "System administrator" : null}
        institutions={viewer.institutions.map((i) => ({ id: i.id, name: i.name }))}
        activeInstitutionId={viewer.institution?.id ?? null}
        unread={unread}
        groups={groups}
        classes={classes}
        theme={theme}
        canCreateClass={viewer.can("classrooms.create")}
        // Class codes enrol students only: offer "Join class" to students and to people with no role yet.
        canJoinClass={viewer.roles.length === 0 || viewer.roles.every((r) => r === "STUDENT")}
        moreClasses={moreClasses}
        banners={
          <>
            <OfflineBanner />
            {!viewer.user.emailVerifiedAt && <VerifyEmailBanner email={viewer.user.email} mailbox={await mailboxEnabled()} />}
            {viewer.institution?.isDemo && (
              <div className="border-b border-primary/15 bg-primary-soft px-5 py-1.5 text-xs text-primary no-print">
                Demonstration data — {viewer.institution.name} was created by the seed script and is not a real institution.
              </div>
            )}
          </>
        }
      >
        {children}
      </AppShell>
    </RealtimeProvider>
  );
}
