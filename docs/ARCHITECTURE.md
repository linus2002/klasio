# Klasio architecture

## Stack

Next.js 15 (App Router, Server Components, Server Actions) · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui on Base UI · Prisma 6 + PostgreSQL · optional Redis · Poppins · lucide-react · motion.

## Directory layout

```
prisma/                  schema, migrations, seed (demo data), purge-demo
scripts/                 dev tooling (local Postgres, smoke tests, dev sessions)
src/app/(auth)/          sign-in, registration, password reset, 2FA
src/app/(app)/           authenticated app (sidebar shell)
src/app/api/             route handlers (uploads, files, realtime SSE, cron, exports)
src/components/ui/       shadcn/ui primitives (Base UI — triggers use `render`, not `asChild`)
src/components/app/      shared product components (forms, page header, charts, attachments…)
src/components/shell/    sidebar, top bar, banners
src/config/              navigation, policies, appearance, cover colours
src/features/<module>/   schemas.ts · actions.ts ("use server") · queries.ts · server.ts · components/
src/server/              server-only infrastructure (db, env, auth, authz, storage, email, realtime…)
src/hooks/               client hooks
src/lib/                 isomorphic helpers (formatting, action result type, attachment schema)
```

## Request flow and authorization

* **Never trust the client.** Every page, action and route handler re-derives the viewer from the session cookie.
* `getViewer()` (cached per request) → user, active institution, institution roles, resolved permissions, institution policy.
  * Pages: `requireViewer()`, `requireInstitutionViewer()`, `requirePermissionPage(p)`.
  * Actions: `actionViewer()`, `actionInstitutionViewer()`, `assertPermission(viewer, p)`.
* Institution permissions: `src/server/authz/permissions.ts` (role matrix + per-institution overrides).
* Classroom abilities: `getClassroomAccess(viewer, classroomId)` → `{ role, isTeacher, isTA, isStudent, isGuardian, isOverseer, guardianOf, can: { view, manage, teach, grade, moderate, manageMaterials, post, comment, submit, takeAttendance, seeRoster, staff } }`.
  * Pages: `requireClassroomPage(viewer, id)` (404s when no access). Actions: `requireClassroomAbility(viewer, id, ability)`.
  * Student-visible data must be filtered to the viewer (students) or `access.guardianOf` (guardians). Use `visibleStudentFilter()`.
* Multi-tenancy: always scope queries by `institutionId` or through a classroom the viewer can access. Never accept an `institutionId` from the client.
* Files: `/api/files/[id]` checks `canReadFile()` (attachment context). Attach files only through `buildAttachments(ownerId, items)` which verifies ownership.

## Server action conventions

* `"use server"` files export **only** actions. Any non-async function literal at module level (e.g. a zod `.refine` callback) breaks the build, so **schemas live in `schemas.ts`**, helpers in `server.ts` (`import "server-only"`).
* Define actions with `defineAction(schema, async (input) => …)`. It accepts objects or `FormData` (also works as a `useActionState` reducer) and returns `ActionResult<T>`.
* Throw `AppError` (user-safe message, optional `fieldErrors`) / `forbidden()` / `notFound()`. Unknown errors become a generic message and are logged.
* Return `ok(data, "Toast message")`. Use `redirect()` for navigation after create flows.
* Form helpers: `zf.text`, `zf.optionalText`, `zf.checkbox`, `zf.optionalNumber`, `zf.optionalDate`, `zf.id`, `zf.ids` (`name="x[]"` → array).
* Client: `<ActionForm action={…}>` + `<Field>` + `<SubmitButton>`; imperative calls via `useServerAction(action, { success })`; destructive operations wrapped in `<Confirm>`.
* Dates: use `<DateTimeField name="dueAt">` — it submits an ISO timestamp computed in the browser's time zone.
* Rate-limit write-heavy actions with `enforceRateLimit(key, limit, windowSeconds)`.
* Audit consequential administrative changes with `audit({...})`.

## Cross-module contracts

* **Official grades live in `Submission.grade`** for every gradeable classwork type (assignments, questions, quizzes, offline items). `draftGrade` is the teacher's working grade; `grade` is visible to students once `returnedAt` is set (status `RETURNED`). Quizzes write their final score into the student's `Submission` too, so the gradebook, analytics and interventions read one place.
* Submission statuses and the derived "missing" rule: `src/server/work-status.ts` (`effectiveStatus`, `STATUS_LABELS`, `TURNED_IN`). Badge: `<StatusBadge>`.
* Publishing classwork: set `status: "PUBLISHED"` + `publishedAt`, then call `announceClasswork(id)` (stream entry + notifications). Scheduled items use `status: "SCHEDULED"` + `publishAt`; `publishDue()` publishes them (lazily on class views and from the cron tick).
* Notifications: `notify({ userIds, category, title, body, link, groupKey })` — respects preferences, deduplicates by `groupKey`, pushes unread counts in real time.
* Real-time: `publish(channels.classroom(id) | channels.user(id), event)`; client pages use `<LiveRefresh types={[…]} />` or `useRealtime`.
* Activity analytics: insert `ActivityEvent` rows (`submit`, `quiz_submit`, `comment`, `post`, `resource_view`, `ai_session`, `view_classwork`).
* Institution policy (`viewer.policy`) and classroom settings (`access.settings`) gate optional features (AI, gamification, leaderboards, anonymous questions, location attendance).

## Design system

* Poppins 400/500/600 only. Headings 600, emphasis 500. Sentence case everywhere — no uppercase labels.
* Themes via `<html data-theme="default|light|dark">` (cookie-backed, no flash). Tokens in `globals.css`; use semantic classes (`bg-card`, `text-muted-foreground`, `border`, `bg-primary-soft`, `text-success|warning|destructive`).
* Layout: `PageHeader`, `Panel`, `Stat`/`StatGrid`, `EmptyState`. Rounded-xl cards with borders, minimal shadows, icons only where they aid scanning.
* Every list has loading (route `loading.tsx` where useful), empty, error and success states.
* Accessibility: labelled inputs, focus rings, `aria-current` on nav, text alternatives for charts, keyboard-operable controls (including reordering), reduced-motion and high-contrast preferences.

## Real-time

`/api/realtime` streams Server-Sent Events. Single instance: in-process emitter. Multiple instances: set `REDIS_URL` for pub/sub fan-out. Note that serverless platforms limit long-lived connections; on Vercel the stream reconnects automatically and the UI also refreshes on navigation.
