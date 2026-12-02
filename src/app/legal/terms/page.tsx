import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of use" };

export default function TermsPage() {
  return (
    <>
      <h1>Terms of use</h1>
      <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-foreground">
        Template terms. The institution operating this Klasio deployment must review and adapt them with legal counsel before use.
      </p>

      <h2>Using Klasio</h2>
      <ul>
        <li>Use your own account and keep your password private. Turn on two-step verification where possible.</li>
        <li>Use Klasio for learning, teaching and school administration, following your institution&apos;s policies.</li>
        <li>Don&apos;t upload content you don&apos;t have the right to share, or content that is harmful, harassing or unlawful.</li>
        <li>Don&apos;t try to access information you aren&apos;t authorised to see.</li>
      </ul>

      <h2>Academic integrity</h2>
      <p>
        Submit your own work and credit your sources. Similarity indicators and integrity logs in Klasio are prompts for a teacher to look closer — they are not proof of misconduct on
        their own, and decisions are made by people under your institution&apos;s procedures.
      </p>

      <h2>AI features</h2>
      <p>AI-generated content can be wrong. Teachers review AI drafts before sharing them, and students should treat AI explanations as study help, not as answers to graded work.</p>

      <h2>Your content</h2>
      <p>You keep ownership of what you create. You allow your institution and Klasio to store and display it to the people who are permitted to see it, to provide the service.</p>

      <h2>Availability and changes</h2>
      <p>The service is provided as configured by your institution. Terms may change; significant changes will be announced in the app.</p>
    </>
  );
}
