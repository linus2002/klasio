import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { ROLE_LABELS } from "@/server/authz/permissions";
import { Panel } from "@/components/app/stat";
import { AvatarForm, ProfileForm } from "@/features/settings/components/profile-forms";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Profile settings" };

export default async function ProfileSettingsPage() {
  const viewer = await requireViewer();
  const user = await db.user.findUniqueOrThrow({ where: { id: viewer.user.id }, include: { profile: true } });
  const memberships = await db.institutionMembership.findMany({
    where: { userId: user.id, status: "ACTIVE" },
    include: { institution: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return (
    <div className="grid gap-6">
      <Panel title="Profile photo">
        <AvatarForm user={{ id: user.id, name: user.name, avatarKey: user.avatarKey }} />
      </Panel>
      <Panel title="Personal details">
        <ProfileForm user={{ name: user.name, bio: user.profile?.bio ?? "", phone: user.profile?.phone ?? "", pronouns: user.profile?.pronouns ?? "" }} />
      </Panel>
      <Panel title="Account">
        <dl className="grid gap-3 text-sm sm:grid-cols-[160px_1fr]">
          <dt className="text-muted-foreground">Email</dt>
          <dd>
            {user.email}{" "}
            <span className="text-muted-foreground">{user.emailVerifiedAt ? `· verified ${formatDate(user.emailVerifiedAt)}` : "· not verified yet"}</span>
          </dd>
          <dt className="text-muted-foreground">Member since</dt>
          <dd>{formatDate(user.createdAt)}</dd>
          <dt className="text-muted-foreground">Institutions</dt>
          <dd>
            {memberships.length === 0 ? (
              <span className="text-muted-foreground">None yet</span>
            ) : (
              <ul className="grid gap-1">
                {memberships.map((m) => (
                  <li key={m.id}>
                    {m.institution.name} <span className="text-muted-foreground">· {ROLE_LABELS[m.role]}</span>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">To change your email address, contact your institution administrator so school records stay consistent.</p>
      </Panel>
    </div>
  );
}
