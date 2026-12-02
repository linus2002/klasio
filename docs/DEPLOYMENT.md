# Deployment

Klasio is a standard Next.js 15 application with a PostgreSQL database. It runs on Vercel or any Node.js host.

## 1. Provision services

| Service | Required | Notes |
|---|---|---|
| PostgreSQL 14+ | Yes | Neon, Supabase, RDS, Cloud SQL, or self-hosted. Use a pooled connection string for serverless hosts. |
| Object storage | Yes in production | Any S3-compatible bucket (S3, R2, B2, MinIO). Keep the bucket **private**; files are served through `/api/files/[id]` after permission checks. |
| SMTP | Recommended | Required for real verification, password-reset and invitation emails. |
| Redis | Recommended for multiple instances | Shared rate limits and real-time fan-out. |
| Anthropic API key | Optional | Enables the AI assistants. |

## 2. Environment variables

Copy every key from `.env.example` into your host's environment settings. Required in production:

* `APP_URL` — the public https origin
* `AUTH_SECRET`, `APP_ENCRYPTION_KEY` — 32 random bytes each (base64). **Back up `APP_ENCRYPTION_KEY`**: it decrypts stored two-factor secrets and integration tokens.
* `DATABASE_URL`
* `STORAGE_DRIVER=s3` and `S3_*`
* `CRON_SECRET`

Never commit `.env`. Secrets are only read on the server (`src/server/env.ts` is `server-only`).

## 3. Database

```bash
npx prisma migrate deploy     # apply migrations
```

Do **not** run `db:seed` in production unless you want the demonstration institution; it is clearly marked and removable with `npm run db:purge-demo`.

## 4. Build and run

```bash
npm ci
npm run build    # runs prisma generate + next build
npm start
```

On Vercel: import the repository, set the environment variables, and add `npx prisma migrate deploy` as a deploy step (or run it from CI before promoting).

## 5. Scheduled jobs

`/api/cron/tick` publishes scheduled posts and classwork, runs automation rules (deadline reminders, attendance thresholds, intervention scans, weekly summaries) and completes due account-deletion requests. Call it every 15 minutes with `Authorization: Bearer $CRON_SECRET`. `vercel.json` configures Vercel Cron; elsewhere use any scheduler (cron, GitHub Actions, Cloud Scheduler).

## 6. Real-time updates

Live notifications, messages and stream updates use Server-Sent Events (`/api/realtime`). On a long-running Node server this works out of the box; with more than one instance set `REDIS_URL`. Serverless platforms cap request duration, so connections are periodically re-established by the browser automatically — expect brief gaps, never data loss (pages also refresh on navigation).

## 7. Backups and recovery

* Enable automated daily PostgreSQL backups with point-in-time recovery (most managed providers offer this) and test a restore at least once per term.
* Enable versioning on the storage bucket.
* Keep `APP_ENCRYPTION_KEY` in a secrets manager; without it, 2FA secrets cannot be decrypted (users would need to re-enrol).
* Audit logs (`AuditLog`) are part of the database backup.

## 8. Post-deploy checklist

- [ ] `https://<APP_URL>/login` loads and security headers are present (`curl -I`)
- [ ] Registration sends a real verification email
- [ ] Upload and download a file (S3 configured)
- [ ] `/api/cron/tick` returns 200 with the bearer secret and 401 without
- [ ] Create a system administrator: register, then `UPDATE "User" SET "platformRole"='SYSTEM_ADMIN' WHERE email='…';`
