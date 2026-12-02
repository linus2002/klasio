import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy notice" };

export default function PrivacyNoticePage() {
  return (
    <>
      <h1>Privacy notice</h1>
      <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-foreground">
        Template notice. Each institution using Klasio is the personal information controller for its students&apos; and staff records and must review and adapt this text
        with its own data protection officer or legal counsel before relying on it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details: name, email address, password hash, optional profile information.</li>
        <li>Academic records created by your institution: enrollments, classes, submissions, grades, feedback, attendance.</li>
        <li>Communications: class posts, comments and messages.</li>
        <li>Usage records: sign-in sessions (device and IP address), activity used for learning analytics, and security audit logs.</li>
      </ul>

      <h2>Why we use it</h2>
      <p>
        To provide teaching and learning services on behalf of your institution: running classes, assessing work, keeping attendance, informing families, and keeping the service
        secure. Learning analytics and early-intervention signals help teachers decide when to offer support; they never make decisions about students automatically.
      </p>

      <h2>Philippine Data Privacy Act of 2012 (Republic Act No. 10173)</h2>
      <p>For institutions in the Philippines, the Act and its implementing rules give data subjects these rights, which Klasio is designed to support:</p>
      <ul>
        <li>
          Right to be informed and to access — see your data in Klasio, and download a copy from{" "}
          <Link href="/settings/privacy" className="text-primary hover:underline">
            Settings → Privacy
          </Link>
          .
        </li>
        <li>Right to rectification — ask your institution&apos;s registrar to correct academic records; update your own profile in Settings.</li>
        <li>Right to erasure or blocking — request account deletion in Settings → Privacy. Records the institution is legally required to keep are retained without your identity.</li>
        <li>Right to data portability — the data export is a structured JSON file.</li>
        <li>Right to object and to lodge a complaint — contact your institution&apos;s data protection officer, or the National Privacy Commission.</li>
      </ul>

      <h2>Children and minors</h2>
      <p>
        Many students are under 18. Institutions should obtain consent from parents or guardians where required, limit what they collect to what is necessary, and use Klasio&apos;s
        safeguards: guardians are linked by the school, conversations that include students must include staff when the safeguarding policy is on, and AI features can be limited
        or turned off by institution policy.
      </p>

      <h2>How data is protected</h2>
      <ul>
        <li>Each institution&apos;s data is isolated, and every request is authorised on the server according to role.</li>
        <li>Passwords are hashed; two-step verification is available; sensitive secrets are encrypted at rest.</li>
        <li>Administrative and security events are recorded in audit logs.</li>
        <li>Files are only served after a permission check.</li>
      </ul>

      <h2>Retention</h2>
      <p>Retention periods are set by each institution according to its legal obligations. Deleted accounts are anonymised after a 14-day grace period.</p>

      <h2>Other jurisdictions</h2>
      <p>Institutions operating elsewhere (for example under GDPR or FERPA) must apply the requirements of their own jurisdiction and adapt this notice accordingly.</p>
    </>
  );
}
