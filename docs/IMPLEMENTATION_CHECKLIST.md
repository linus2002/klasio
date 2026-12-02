# Implementation checklist

Status as of 1 December 2026. ✅ done and verified · 🟡 done with noted limits · ⚙️ needs external configuration · ⬜ not implemented.

"Verified" means the feature passed typecheck, rendered for the relevant roles in smoke tests, and its server actions were exercised against the database (form posts or scripts). Several dialog-driven flows were only typechecked — they are marked 🟡.

## Verification summary

* `npx tsc --noEmit` — clean
* `npx eslint src` — clean
* `npx vitest run` — 48 tests in 4 files passing (core, gradebook calc, quiz grading, admin utilities)
* `next build` — succeeds (≈85 routes)
* Smoke test of all main routes as teacher, student, parent, admin, system admin and anonymous — all 200, no error pages
* Not done: manual clicking in a real browser across all screens, automated browser (E2E) tests, load testing, a formal accessibility audit

## Phase 1 — Foundation

| Item | Status |
|---|---|
| Next.js 15, TypeScript strict, Tailwind v4, shadcn/ui (Base UI), Poppins, lucide, motion | ✅ |
| Design tokens; default / light / dark themes (cookie-backed, no flash); high contrast; font scaling; reduced motion | ✅ |
| Classroom-style shell: top app bar, collapsible drawer, class tabs, class cards; brand logo + favicon | ✅ |
| PostgreSQL + Prisma schema (~70 models), migration, seed and purge-demo scripts | ✅ |
| Local PostgreSQL without Docker (`npm run db:start`) | ✅ |
| Registration, sign-in, sign-out, email verification, password reset | ✅ |
| Two-factor authentication (TOTP) setup / verify / disable | 🟡 verify-at-sign-in exercised; setup dialog typechecked only |
| Session management (list, revoke, sliding expiry), lockout, rate limiting | ✅ |
| RBAC: institution permission matrix + per-institution overrides; classroom abilities | ✅ |
| Multi-tenant isolation; suspended institutions lose access | ✅ |
| Security headers, upload validation, audit log | ✅ |

## Phase 2 — Core classroom

| Item | Status |
|---|---|
| Role dashboards (student, teacher, parent, admin) from live data | ✅ |
| Create / join by code / invite link / email invitations / accept-decline | ✅ |
| Archive, restore, duplicate, delete, ownership transfer, co-teachers, TAs, student transfer | ✅ |
| Stream: announcements, discussions, questions (optional anonymous), comments, replies, reactions, mentions, pinning, scheduled posts, audience targeting, moderation, live updates | ✅ |
| Classwork topics, drag-and-drop + keyboard reordering | 🟡 reorder typechecked, not driven end to end |
| People page, class settings | ✅ |

## Phase 3 — Academic operations

| Item | Status |
|---|---|
| Assignments, questions, materials, graded offline items; drafts, scheduling, selected students, templates, duplicate | ✅ |
| Submissions: files/links/text, autosaved drafts with conflict handling, turn in / unsubmit / resubmit, late rules, version history, private comments | ✅ |
| Grading: draft grades, rubrics, feedback files, return (notifies student + guardians), version compare, history | ✅ |
| Request revision, bulk return, similarity indicator, peer review assignment | 🟡 typechecked; similarity and peer allocation unit-checked |
| Quizzes/exams: 10 question types, banks, versions, shuffling, timers, auto-submit, attempts, accommodations, negative marking, partial credit, manual grading, results release, analytics, CSV | ✅ |
| Gradebook: total-points and weighted methods, categories, scales, inline editing, return, CSV, printable report | ✅ |
| Report cards (student, guardian, registrar) | ✅ |
| Attendance: sessions, register, corrections with reasons, rotating codes, QR, optional location, close-out, analytics, CSV, guardian alerts | ✅ (location check unit-tested only; demo institution has it off) |

## Phase 4 — Collaboration

| Item | Status |
|---|---|
| Messaging with role-based rules, minor protections, groups, attachments, read receipts, search, live updates | ✅ |
| Notification centre, preferences, grouping/deduplication, email delivery | ✅ (email ⚙️ SMTP) |
| Resource library: folders, versions, favourites, recent, sharing, approvals, usage analytics, previews, download control | ✅ |
| Calendar: month/week/day/agenda, events, recurrence, deadlines, conflict warnings, free-slot finder, ICS feed | ✅ |
| Universal permission-aware search with history and suggestions | ✅ |
| Group workspaces / shared notes (`StudentGroup` model) | ⬜ model exists, no UI |

## Phase 5 — Advanced ecosystem

| Item | Status |
|---|---|
| AI learning assistant (streaming tutor, flashcards, practice, study guides, summaries, mistake explanations) with guided mode and quiz lockout | 🟡 ⚙️ built; not run against the live API (no key configured) |
| AI teacher assistant (quiz/assignment/rubric/lesson drafts saved as drafts, feedback drafts, pseudonymised class summaries, resource summaries) | 🟡 ⚙️ same as above |
| Learning analytics (student "My progress", class insights) | ✅ |
| Early intervention scan + alerts + follow-up | ✅ |
| Personalised learning paths | ✅ |
| Student portfolio with share links | ✅ |
| Parent portal | ✅ |
| Gamification: badges engine, streaks, optional leaderboards, manual recognition | ✅ |
| Automations: 6 triggers, logs, editable rules, cron | ✅ (rule editing dialog typechecked only) |
| Offline mode: service worker, saved files, offline page, offline drafts sync | ✅ |

## Phase 6 — Institutional management

| Item | Status |
|---|---|
| Onboarding / create institution | ✅ |
| People: add, CSV import, roles, suspend, guardian links, staff directory with workload | 🟡 list verified; dialogs typechecked only |
| Academic years, terms, departments, programs, subjects, sections, grading scales | 🟡 typechecked; forms not driven end to end |
| Enrollment workflow (approve/reject/transfer/withdraw with history) | 🟡 typechecked |
| Institutional reports (printable + CSV), audit log viewer, institution settings and policies | ✅ |
| System console (institutions, platform users, audit, integration status) | 🟡 pages verified; actions typechecked |

## Phase 7 — Production readiness

| Item | Status |
|---|---|
| Deployment, integrations and security documentation | ✅ |
| Error, loading, empty and not-found states | ✅ (pages that call `notFound()` inside the app shell return HTTP 200 with the 404 UI because the shell streams first — no data is exposed) |
| Unit tests | 🟡 48 tests on core logic; no E2E tests yet |
| Accessibility audit (WCAG 2.2 AA) | 🟡 built with labels, keyboard support, focus rings, chart text alternatives; no formal audit performed |
| Performance optimisation | 🟡 indexes on hot paths; no load testing; search uses ILIKE (full-text upgrade noted) |

## Requires external configuration

| Need | Variable(s) |
|---|---|
| AI features | `ANTHROPIC_API_KEY` |
| Real email delivery | `SMTP_*`, `EMAIL_FROM` |
| Production file storage | `STORAGE_DRIVER=s3`, `S3_*` |
| Multiple instances / shared rate limits | `REDIS_URL` |
| Scheduled jobs every 15 min | `CRON_SECRET` + Vercel Pro cron or external scheduler (Hobby allows daily only) |
| Malware scanning | `MALWARE_SCAN_URL` |

## Not implemented

* Google Calendar / Outlook two-way sync, Google Drive / OneDrive pickers, Zoom / Meet / Teams (see INTEGRATIONS.md)
* Browser and mobile push notifications (model only)
* OCR for scanned documents
* Licensed plagiarism provider integration
* Multilingual interface (English only; locale preference is stored)
* Group workspaces / shared notes UI
