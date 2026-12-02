# Security and privacy

## Authentication

* Passwords: bcrypt (cost 12), minimum 10 characters with a letter and a number. Constant-time behaviour for unknown accounts.
* Sessions: 32-byte random tokens in an `HttpOnly`, `SameSite=Lax`, `Secure` (production) cookie; only a SHA-256 hash is stored. Seven-day sliding expiry. Password reset revokes all sessions; users can revoke sessions individually.
* Brute-force protection: per-IP and per-account rate limits plus a temporary lock after repeated failures.
* Email verification and password reset use single-use, hashed, expiring tokens.
* Optional TOTP two-factor authentication; secrets are encrypted at rest with AES-256-GCM (`APP_ENCRYPTION_KEY`).

## Authorization

* Every page, server action and route handler resolves the viewer from the session on the server. The client never decides access.
* Institution permissions: role matrix with per-institution overrides (`src/server/authz/permissions.ts`).
* Classroom abilities are derived from classroom membership and are separate from administrative permissions (`src/server/authz/classroom.ts`).
* Multi-tenancy: queries are scoped to institutions the viewer belongs to; identifiers from the client are always re-checked against membership.
* Guardians only see data for students linked to them, and only what the institution allows.
* Files are private and served through `/api/files/[id]` after checking the attachment context. Uploaded files can only be attached by their uploader.

## Input and output handling

* All action input is validated with zod. User text is rendered as text (never as HTML); links are restricted to http(s).
* Uploads: extension + MIME allow-list, magic-byte checks, size limit, executable rejection, optional malware-scan hook. Files that are not images/PDF/media are served as downloads with `nosniff` and a sandboxing CSP.
* CSRF: Server Actions verify the request origin (Next.js); JSON/multipart route handlers reject cross-origin requests; cookies are `SameSite=Lax`.
* Security headers: CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, restricted permissions policy (`next.config.ts`).

## Auditing

Administrative changes, sign-ins, grade changes after return, moderation actions and AI drafts saved into classes are written to `AuditLog` with actor, entity, metadata and IP address.

## AI safeguards

* Institution-level and class-level switches for both assistants.
* "Guided" mode (default) coaches students with hints rather than producing answers to graded work. The student assistant is unavailable while the student has a quiz in progress.
* Age-appropriate system instructions; distress is redirected to trusted adults.
* Class summaries pseudonymise students before data leaves the server; feedback drafts send only the work and instructions, not names.
* Every interaction is logged (`AiInteraction`) for institutional oversight. All teacher-facing output is saved only as drafts for human review.
* Early-intervention signals and AI summaries are explicitly prompts for human judgement — never labels or automated decisions.

## Privacy (including the Philippine Data Privacy Act of 2012)

* Data minimisation: only data needed for teaching, learning and administration is stored.
* Data subject rights: users can download their data (JSON export) and request account deletion (14-day grace period, then anonymisation). Corrections are made through profile settings or by the institution.
* Minors: institutions can enable minor protections (messaging restrictions requiring staff participation, leaderboards off by default, guardian access).
* Institutions remain the personal information controllers; Klasio acts as processor. Institutions should register their DPO and complete a privacy impact assessment before go-live.
* Retention: institutions should define retention periods for academic records; demo data is isolated and removable.

## Integrity tools

Quiz integrity controls (fullscreen requests, visibility logging) and the similarity indicator are deterrents and review aids. The UI states clearly that they do not prove or prevent misconduct.

## Reporting a vulnerability

Contact the platform operator's security contact. Do not test against production institutions' data.
