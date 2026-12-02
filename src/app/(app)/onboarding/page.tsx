import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/server/db";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { Panel } from "@/components/app/stat";
import { JoinClassDialog } from "@/features/classrooms/components/class-dialogs";
import { CreateInstitutionForm } from "@/features/onboarding/components/create-institution-form";
import { relativeTime } from "@/lib/format";
import Link from "next/link";

export const metadata: Metadata = { title: "Get started" };

export default async function OnboardingPage() {
  const viewer = await requireViewer();
  if (viewer.institution) redirect("/dashboard");
  const invitations = await db.classroomInvitation.findMany({
    where: { email: viewer.user.email.toLowerCase(), status: "PENDING", expiresAt: { gt: new Date() } },
    include: { classroom: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Welcome, ${viewer.user.name.split(" ")[0]}`} description="Let's get you into the right place. Choose how you'd like to start." />
      {invitations.length > 0 && (
        <Panel title="Invitations waiting for you" className="mb-6">
          <ul className="grid gap-2">
            {invitations.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {i.classroom.name} <span className="text-muted-foreground">· sent {relativeTime(i.createdAt)}</span>
                </span>
                <Link href={`/classes/invitations/${i.id}`} className="font-medium text-primary hover:underline">
                  View
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="I'm a student">
          <p className="mb-4 text-sm text-muted-foreground">Join your class with the code your teacher shared. You&apos;ll be added to your school automatically.</p>
          <JoinClassDialog variant="default" />
        </Panel>
        <Panel title="My school already uses Klasio">
          <p className="text-sm text-muted-foreground">
            Ask your school administrator or registrar to add you using <span className="font-medium text-foreground">{viewer.user.email}</span>. Once they do, refresh this page.
            Parents and guardians are connected to their children by the school.
          </p>
        </Panel>
      </div>
      <Panel title="Set up a new institution" className="mt-6">
        <p className="mb-4 text-sm text-muted-foreground">For administrators and independent teachers. You&apos;ll become the institution administrator and can invite staff and students.</p>
        <CreateInstitutionForm zones={Intl.supportedValuesOf("timeZone")} />
      </Panel>
    </div>
  );
}
