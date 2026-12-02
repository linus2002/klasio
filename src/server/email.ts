import "server-only";
import { db } from "./db";
import { env, features } from "./env";

type Mail = { to: string; subject: string; text: string; html?: string };

/**
 * Send an email. With SMTP configured, mail is delivered through nodemailer.
 * Without it, mail is recorded in EmailOutbox (readable at /dev/mailbox in
 * development) so verification and password reset flows still work end to end.
 */
export async function sendEmail(mail: Mail) {
  const record = await db.emailOutbox.create({ data: { ...mail, status: "queued" } });
  if (!features.smtp) {
    await db.emailOutbox.update({ where: { id: record.id }, data: { status: "logged" } });
    if (env.NODE_ENV === "development") console.info(`[email] ${mail.to} — ${mail.subject} (view at /dev/mailbox)`);
    return;
  }
  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    });
    await transport.sendMail({ from: env.EMAIL_FROM, ...mail });
    await db.emailOutbox.update({ where: { id: record.id }, data: { status: "sent", sentAt: new Date() } });
  } catch (e) {
    console.error("[email] send failed", e);
    await db.emailOutbox.update({ where: { id: record.id }, data: { status: "failed", error: String(e).slice(0, 500) } });
  }
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

export function emailLayout(title: string, body: string, cta?: { label: string; url: string }) {
  const text = `${title}\n\n${body}${cta ? `\n\n${cta.label}: ${cta.url}` : ""}\n\n— Klasio`;
  const button = cta
    ? `<p style="margin:24px 0"><a href="${cta.url}" style="background:#2563eb;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:500">${escapeHtml(cta.label)}</a></p>`
    : "";
  const html = `<div style="font-family:Poppins,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1f2937">
<h2 style="font-weight:600;font-size:18px;margin:0 0 12px">${escapeHtml(title)}</h2>
<p style="line-height:1.6;white-space:pre-line">${escapeHtml(body)}</p>${button}
<p style="color:#6b7280;font-size:12px">Sent by Klasio. If you didn't expect this email, you can ignore it.</p></div>`;
  return { text, html };
}
