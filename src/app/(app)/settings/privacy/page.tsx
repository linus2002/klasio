import Link from "next/link";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { Panel } from "@/components/app/stat";
import { CancelDeletionButton, DeletionForm, ExportButton } from "@/features/settings/components/privacy-forms";
import { DELETION_GRACE_DAYS } from "@/features/settings/server";
import { formatDate, formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const viewer = await requireViewer();
  const [pending, exports] = await Promise.all([
    db.privacyRequest.findFirst({ where: { userId: viewer.user.id, type: "deletion", status: "pending" } }),
    db.privacyRequest.findMany({ where: { userId: viewer.user.id, type: "export" }, orderBy: { createdAt: "desc" }, take: 3 }),
  ]);
  return (
    <div className="grid gap-6">
      <Panel title="Your data">
        <p className="mb-3 text-sm text-muted-foreground">
          Download a copy of the personal data Klasio holds about you: profile, memberships, submissions, grades, attendance, messages you sent and portfolio. This
          supports your right to access and data portability.
        </p>
        <ExportButton />
        {exports.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Last downloaded {formatDateTime(exports[0]!.createdAt)}.</p>}
        <p className="mt-4 text-sm text-muted-foreground">
          Something incorrect in your school records? Ask your institution&apos;s registrar to correct it. Read the{" "}
          <Link href="/legal/privacy" className="text-primary hover:underline">
            privacy notice
          </Link>{" "}
          for more on your rights.
        </p>
      </Panel>
      <Panel title="Delete your account">
        {pending ? (
          <div className="grid gap-3">
            <p className="text-sm">
              Your account is scheduled for deletion on <span className="font-medium">{formatDate(pending.scheduledFor)}</span>. Until then you can keep using Klasio and cancel at any time.
            </p>
            <div>
              <CancelDeletionButton />
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2 text-sm text-muted-foreground">
              <p>When you request deletion, we wait {DELETION_GRACE_DAYS} days so you can change your mind. After that:</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Your name, email, profile, sign-in methods, portfolio and guardian links are removed.</li>
                <li>Academic records your institution must keep (such as grades and attendance) remain, but are no longer linked to your identity.</li>
                <li>You are signed out everywhere and can&apos;t sign in again.</li>
              </ul>
              <p>If you are a student under 18, please talk with your parent or guardian and your school before deleting your account.</p>
            </div>
            <DeletionForm />
          </div>
        )}
      </Panel>
    </div>
  );
}
