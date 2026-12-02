import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { Panel } from "@/components/app/stat";
import { ChangePasswordForm, SessionsList, TwoFactorSetup } from "@/features/settings/components/security-forms";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const viewer = await requireViewer();
  const [user, sessions] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: viewer.user.id }, select: { twoFactorEnabled: true, passwordHash: true } }),
    db.session.findMany({
      where: { userId: viewer.user.id, expiresAt: { gt: new Date() }, twoFactorPending: false },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, userAgent: true, ipAddress: true, lastSeenAt: true, createdAt: true },
    }),
  ]);
  return (
    <div className="grid gap-6">
      <Panel title="Password">
        {user.passwordHash ? (
          <ChangePasswordForm />
        ) : (
          <p className="text-sm text-muted-foreground">Your account doesn&apos;t have a password yet. Use the setup link from your email or the forgot-password page to create one.</p>
        )}
      </Panel>
      <Panel title="Two-step verification">
        <TwoFactorSetup enabled={user.twoFactorEnabled} />
      </Panel>
      <Panel title="Where you're signed in">
        <SessionsList
          sessions={sessions.map((s) => ({
            ...s,
            lastSeenAt: s.lastSeenAt.toISOString(),
            createdAt: s.createdAt.toISOString(),
            current: s.id === viewer.sessionId,
          }))}
        />
      </Panel>
    </div>
  );
}
