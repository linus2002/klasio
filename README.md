# Klasio

A learning management system for schools and universities: classrooms, classwork, quizzes and exams, gradebook, attendance, messaging, calendar, a resource library, learning analytics, AI-assisted teaching and learning, a parent portal, and institution administration.

* Architecture and conventions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
* What's done, in progress, or needs configuration: [docs/IMPLEMENTATION_CHECKLIST.md](docs/IMPLEMENTATION_CHECKLIST.md)
* Deployment: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · Integrations: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) · Security and privacy: [docs/SECURITY.md](docs/SECURITY.md)

## Quick start (local development)

Requirements: Node.js 20+ (tested on 24) and npm. Docker is **not** required — a real PostgreSQL server runs from npm via `embedded-postgres`.

```bash
npm install
cp .env.example .env          # then fill AUTH_SECRET and APP_ENCRYPTION_KEY (see below)
npm run db:start              # terminal 1: PostgreSQL 18 on localhost:54367 (data in .data/)
npx prisma migrate dev        # terminal 2: create tables
npm run db:seed               # optional demonstration data
npm run dev                   # http://localhost:3456 (development mode: slower, recompiles on edits)
npm run local                 # http://localhost:3456 (optimised production build: fast)
```

Generate secrets:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Without SMTP settings, outgoing emails (verification, password reset, invitations) are stored and readable at **/dev/mailbox** in development.

### Demo accounts

`npm run db:seed` creates *Northfield Academy (demo)*. All accounts use the password **`Demo12345!`** and the reserved `@demo.klasio.test` domain:

| Account | Role |
|---|---|
| sysadmin@demo.klasio.test | Platform system administrator |
| admin@demo.klasio.test | Institution administrator |
| registrar@demo.klasio.test | Registrar |
| teacher@demo.klasio.test | Teacher (General Biology 1) |
| teacher2@demo.klasio.test | Teacher (Pre-calculus) |
| ta@demo.klasio.test | Teaching assistant |
| student@demo.klasio.test … student10@ | Students (student4 is a struggling-student scenario) |
| parent@demo.klasio.test | Guardian of student@ |

Demo rows are flagged `isDemo` and shown with a banner. Remove them with `npm run db:purge-demo`.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server on port 3456 (hot reload, slower page loads) |
| `npm run local` | Build and run the fast production server on port 3456 |
| `npm run build` / `npm start` | Production build / server |
| `npm run typecheck` · `npm run lint` · `npm test` | Static checks and unit tests (Vitest) |
| `npm run db:start` | Local PostgreSQL (development only) |
| `npm run db:migrate` / `db:deploy` | Create / apply migrations |
| `npm run db:seed` / `db:purge-demo` | Add / remove demonstration data |
| `scripts/smoke.sh <email> <paths…>` | Request pages as a demo user and report status codes |

## Optional services

| Feature | Configure | Without it |
|---|---|---|
| AI assistants | `ANTHROPIC_API_KEY` (model `AI_MODEL`, default `claude-opus-5-5`) | AI features show a "not configured" notice |
| Email delivery | `SMTP_*`, `EMAIL_FROM` | Emails are logged to `/dev/mailbox` |
| File storage | `STORAGE_DRIVER=s3` + `S3_*` | Files stored in `./storage` (not suitable for serverless) |
| Redis | `REDIS_URL` | In-memory rate limiting and real-time fan-out (single instance) |
| Scheduled jobs | `CRON_SECRET` + a scheduler hitting `/api/cron/tick` | Scheduled posts still publish when a class is opened |
| Malware scanning | `MALWARE_SCAN_URL` | Uploads are type- and signature-checked but not virus-scanned |
