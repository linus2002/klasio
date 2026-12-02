import type { Metadata } from "next";
import { requireViewer } from "@/server/authz/viewer";
import { PageHeader } from "@/components/app/page-header";
import { CheckInForm } from "@/features/attendance/components/check-in-form";

export const metadata: Metadata = { title: "Check in" };

export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ s?: string; c?: string }> }) {
  await requireViewer();
  const { s, c } = await searchParams;
  const code = typeof c === "string" && /^[a-z0-9]{4,12}$/i.test(c) ? c.toLowerCase() : undefined;
  const sessionId = typeof s === "string" && /^[a-z0-9]{10,40}$/i.test(s) ? s : undefined;
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Check in to class" description="Enter the code on your teacher's screen, or scan the QR code." />
      <CheckInForm sessionId={sessionId} initialCode={code} />
      <p className="mt-4 text-xs text-muted-foreground">
        Codes change every minute and a half. Some classes also ask for your location — it is only compared with the classroom location and isn&apos;t stored beyond whether it matched.
      </p>
    </div>
  );
}
