# Integrations

This page states honestly what is implemented. "Implemented" means code exists and was exercised in development; "structure only" means configuration points and data models exist but the provider flow is not built or tested.

| Integration | Status | Details |
|---|---|---|
| Anthropic (Claude) | Implemented | Learning assistant, teacher assistant, feedback drafts, class summaries, resource summaries. Requires `ANTHROPIC_API_KEY`. Uses server-side refusal fallbacks. Calls are logged in `AiInteraction`. Not exercised against the live API in development (no key was configured). |
| SMTP email | Implemented | Any SMTP provider via nodemailer. Without SMTP, mail is logged to `EmailOutbox` and `/dev/mailbox`. |
| S3-compatible storage | Implemented | AWS S3, Cloudflare R2, Backblaze B2, MinIO via `@aws-sdk/client-s3`. Development used the local driver. |
| Redis | Implemented | Rate limiting and real-time pub/sub via `ioredis`. Development ran without Redis. |
| Calendar export (ICS) | Implemented | Per-user private ICS feed and `.ics` download — subscribe from Google Calendar, Outlook or Apple Calendar. This is one-way (Klasio → calendar). |
| Google Calendar / Outlook two-way sync | Structure only | `IntegrationConnection` model (encrypted token storage) and `GOOGLE_*` / `MICROSOFT_*` env keys exist. OAuth consent, token refresh and event sync are **not implemented**. |
| Google Drive / OneDrive pickers | Not implemented | Users can attach links to Drive/OneDrive files today. |
| Zoom / Google Meet / Microsoft Teams | Not implemented | Meeting links can be added as attachments or calendar event locations. |
| Malware scanning | Hook implemented | Set `MALWARE_SCAN_URL` to a service that accepts a file POST and returns `{ "clean": boolean }` (e.g. a ClamAV REST wrapper). |
| Browser push notifications | Structure only | `PushSubscription` model exists; VAPID keys and web-push delivery are not implemented. In-app and email notifications work. |
| Similarity / plagiarism providers | Internal only | An internal word-overlap indicator compares submissions within the same assignment. Commercial similarity services (e.g. Turnitin) require a licensed integration that is not implemented. Results are never presented as proof of misconduct. |

## Adding an OAuth integration

1. Register the app with the provider and set the client id/secret env vars.
2. Add a route handler under `src/app/api/integrations/<provider>/` for the authorization redirect and callback; validate `state`.
3. Store tokens with `encrypt()` from `src/server/crypto.ts` in `IntegrationConnection.credentials`; never send tokens to the client.
4. Respect provider scopes, rate limits and licensing; request the minimum scopes.
5. Update this table only after the flow has been tested end to end.
