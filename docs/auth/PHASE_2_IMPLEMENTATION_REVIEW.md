# Phase 2 — Backend Authentication Implementation Review

**Status:** Prepared on branch for review only  
**Date:** 2026-12-19  
**Branch:** `audit/phase-2-backend-auth`  
**Supabase project:** `axednjikcambzbkxyqpp`

This document records source changes prepared for review. It is not approval to apply SQL or deploy Edge Functions.

## Implemented in source control

1. **Database migration**
   - Adds a unique partial index allowing at most one pending WhatsApp login challenge per E.164 phone.
   - Migration intentionally raises an exception if duplicate pending phone challenges exist; it does not silently delete or mutate existing sessions.
   - Adds `trx_confirm_whatsapp_registration(uuid,text,text)` as a `SECURITY INVOKER` RPC.
   - The RPC locks the registration session, checks pending state and expiry, verifies the stored WhatsApp sender ID, creates the customer using the session's stored password hash, and returns only status/customer UUID.
   - Execute permission is revoked from PUBLIC/anon/authenticated and granted to service_role.
   - No table, column, or broad RLS policy is added.

2. **`trx-custom-auth`**
   - Direct public `POST /register` is closed with `REGISTRATION_REQUIRES_WHATSAPP`.
   - Password login, `GET /me`, and `GET /orders` remain.
   - JWT issuer/audience/HS256/7-day expiry contract remains aligned with the previous implementation.
   - Password hashes are excluded from responses.

3. **`trx-whatsapp-login-start`**
   - Creates a five-minute login challenge without checking whether the customer exists.
   - Returns a generic successful challenge response and a WhatsApp deep link prefilled with `LOGIN`.
   - Expires an older pending challenge before inserting the new one.

4. **`trx-whatsapp-register-start`**
   - Validates name, E.164 phone, optional email, and password length (12–128).
   - Uses the same PBKDF2-SHA256 format and 310,000 iterations as password login.
   - Persists the registration payload in `trx_whatsapp_registration_sessions` for 15 minutes.
   - Returns a WhatsApp deep link prefilled with `DAFTAR`; it does not pre-check or disclose account existence.

5. **`trx-whatsapp-webhook`**
   - Processes all entries, changes, and messages in the webhook payload.
   - Persists inbound `wamid` before processing; duplicate IDs are ignored.
   - Separates LOGIN and DAFTAR challenge paths.
   - Uses the approved reply IDs:
     `TRX_AUTH_REGISTER_CONFIRM`, `TRX_AUTH_REGISTER_CANCEL`,
     `TRX_AUTH_LOGIN_CONFIRM`, `TRX_AUTH_LOGIN_CANCEL`.
   - Supports interactive button reply IDs and template quick-reply payloads.
   - Associates the registration session with the Meta sender ID in `wa_id`; it does not overwrite the customer's E.164 `phone`.
   - LOGIN confirmation only proceeds for an existing customer.
   - Generates a 256-bit one-time token, stores only its SHA-256 hash, and places the token in the URL fragment (`#token=`).
   - Calls the atomic registration RPC for customer creation.
   - Preserves the existing order UUID -> WhatsApp Flow launch path.

6. **`trx-whatsapp-login-exchange`**
   - Accepts POST JSON `{ "token": "..." }` only.
   - Requires a confirmed, unexpired, unconsumed session with a customer ID.
   - Uses one conditional UPDATE to atomically consume the token hash and clear it.
   - Never creates a customer.
   - Returns a generic `TOKEN_INVALID_OR_EXPIRED` for invalid/replayed tokens and issues the same 7-day JWT contract.

## Read-only production checks performed

- Pending login challenges with duplicate phone values: **0** at check time.
- `service_role` has the required customer SELECT/INSERT, registration-session SELECT/UPDATE, login-session UPDATE, and inbound-message INSERT privileges.
- `trx_whatsapp_messages.direction` accepts `inbound` and `outbound`; inbound message required columns have defaults or are populated by the webhook.
- Registration session status constraint supports `pending`, `confirmed`, `cancelled`, and `expired`.
- The registration RPC did not exist before this migration.

These checks were read-only. They do not apply the migration or prove runtime behavior after deployment.

## Review and test checklist

- [ ] Run Deno format/lint/type-check against all five changed Edge Functions.
- [ ] Run migration against a disposable database seeded from the relevant schema.
- [ ] Verify migration fails safely when duplicate pending login challenges are seeded.
- [ ] Verify registration RPC success, expired session, wrong sender ID, repeated confirmation, duplicate phone, and duplicate email.
- [ ] Verify password login and direct registration rejection.
- [ ] Verify LOGIN for existing and non-existing customers without account enumeration.
- [ ] Verify DAFTAR registration, cancellation, expiry, and duplicate account handling.
- [ ] Verify repeated inbound `wamid` does not repeat side effects.
- [ ] Verify token exchange success, expired token, invalid token, and concurrent replay (only one success).
- [ ] Regression-test order UUID and WhatsApp Flow launch.
- [ ] Review the final diff and all required environment variables before deployment.

## Known review gates / non-actions

- The migration has **not** been applied to Supabase.
- No Edge Function has been deployed.
- No frontend code has been changed. The frontend must read the fragment token and POST it to the exchange endpoint in a separate frontend implementation step.
- No PR has been opened and no merge has been made.
- No changes have been made to `main`.
- Runtime tests and Deno type-check have not been run in this environment; source is prepared for review, not certified production-ready.


## Validation follow-up — 2026-12-19

### Deno CI

- Added `.github/workflows/phase-2-auth-validation.yml`.
- Workflow run: [#1 — Phase 2 Authentication Validation](https://github.com/trxapps/trxapps.github.io/actions/runs/50464301740).
- At the time of this report, GitHub Actions reported the run as **queued**; no Deno check result is available yet.
- Local environment did not have Deno installed, so no local `deno check` result is claimed.

### Read-only schema and state checks

- Login status constraint supports `pending`, `confirmed`, `expired`, `cancelled`, and `consumed`.
- Registration status constraint supports `pending`, `confirmed`, `cancelled`, and `expired`.
- `trx_whatsapp_messages.wamid` has a unique index.
- Order table contains `id` and `customer_phone`, which are used by the existing order Flow launch.
- There were **2 pending login sessions** and **2 pending registration sessions** at the time of inspection. These records were not modified.

### Source-level regression review

- Compared the Phase 2 webhook with the Phase 1 baseline. The order UUID lookup, customer-phone match, Flow ID environment variable, Flow token, Flow ID, CTA, and `WELCOME` navigation payload remain present.
- The original webhook also only launched the Flow; it did not contain a Flow response-submission handler. No claim is made that Flow submission/confirmation processing has been tested here.
- The Phase 2 webhook inserts the inbound `wamid` before performing side effects. This prevents duplicate processing, but a transient downstream failure after the insert can make a Meta retry get ignored. This is an at-most-once delivery tradeoff and should be addressed with a durable processing/retry state machine before production release.

### Runtime test status

The following scenarios are specified but **not executed**:

- Login token exchange: valid token, expired token, malformed token, replayed token, and concurrent replay.
- Registration confirmation: first confirmation, duplicate confirmation, expired challenge, mismatched sender ID, duplicate phone, and duplicate email.
- WhatsApp order Flow: valid UUID and matching phone, wrong phone, unknown order, missing Flow configuration, Graph API success/failure, and Meta retry behavior.

These tests require an isolated staging/test Supabase project and WhatsApp test number (or a fully mocked integration harness). Production currently has pending sessions, and this review did not mutate production data or send WhatsApp messages. No migration or Edge Function deployment was performed.


## Source remediation follow-up — 2026-12-19

### Changes made on `audit/phase-2-backend-auth`

- Inbound webhook duplicate deliveries now return without touching a message currently owned by another invocation. Previously, a duplicate delivery could observe a row in `processing` and the outer handler could incorrectly mark that other invocation's work as `processed`.
- A message left in `processing` for more than five minutes can now be reclaimed using a conditional update that checks both status and stale `updated_at`. This is a recovery mechanism, not a guarantee of exactly-once side effects.
- Webhook finalization now checks database errors rather than silently reporting success when the status update fails.
- Login confirmation now checks that the conditional `pending` → `confirmed` update actually changed a row before sending a token link.
- Supabase JS imports in the five authentication Edge Functions are pinned to `2.57.4` for consistent dependency resolution.

### Explicitly unresolved risks

- A crash after an external WhatsApp send succeeds but before the inbox row is finalized can cause a retry to send the same notification again. WhatsApp Graph API send is not transactionally coupled to Postgres; exactly-once delivery is not claimed.
- Login token delivery can still fail after the login session is confirmed. A durable outbound outbox with carefully scoped token handling is required to guarantee recovery of that notification.
- Registration confirmation can commit before its success notification is delivered. A durable outbound outbox is required to retry that notification independently of the inbound Meta webhook.
- Stale-message reclaim after five minutes may repeat side effects from an invocation that was merely slow rather than dead. This is an at-least-once recovery tradeoff; the current schema does not provide a lease owner/fencing token or durable per-action idempotency keys.
- No tests, Deno checks, migrations, deployments, WhatsApp sends, or production database writes were performed as part of this source remediation.


## Durable outbox source implementation — 2026-12-19

### Added on `audit/phase-2-backend-auth`

- Added `supabase/migrations/20261219170000_create_trx_whatsapp_outbox.sql`.
- Added `public.trx_whatsapp_outbox` with idempotency, bounded attempts, retry timestamps, lease ownership, dead-letter state, provider message ID, and encrypted secret-payload storage.
- Added service-role-only RPCs:
  - `trx_whatsapp_outbox_enqueue`
  - `trx_whatsapp_outbox_claim`
  - `trx_whatsapp_outbox_complete`
  - `trx_whatsapp_outbox_fail`
  - `trx_confirm_whatsapp_login` (atomically confirms the login session and enqueues the encrypted login-link payload)
- Replaced the source definition of `trx_confirm_whatsapp_registration` so customer creation, session confirmation, and success-notification enqueue share one transaction.
- Enabled RLS and revoked direct access from `PUBLIC`, `anon`, and `authenticated`; table and RPC privileges are granted to `service_role` only.

### Integration status (supersedes the earlier hold below)

The webhook has now been refactored on this branch to enqueue outbound messages, and the outbox worker source has been added. The migration is still **not ready to apply** until the complete source set is reviewed and validated, required secrets are provisioned through an approved process, and a worker schedule is prepared. Do not deploy the webhook ahead of the migration and required secrets.

### Validation and production status

- SQL migration and RPC source were committed only to this branch.
- No SQL was executed against Supabase; no production schema, data, secrets, or Cron jobs were changed.
- No Edge Function was deployed and no WhatsApp message was sent.
- No tests or Deno checks were run manually. This source is not validated and is not production-ready.


## Outbox worker and webhook refactor — 2026-12-19

### Source changes on `audit/phase-2-backend-auth`

- Added `supabase/functions/trx-whatsapp-outbox-worker/index.ts`.
- Refactored `trx-whatsapp-webhook` so LOGIN/DAFTAR prompts, cancellation replies, login links, registration notifications, and order Flow prompts are enqueued instead of sent directly to Meta.
- Login confirmation now encrypts the complete CTA login-link payload with AES-256-GCM and calls `trx_confirm_whatsapp_login`, which atomically confirms the challenge and inserts the outbox row. The plaintext token is not written to ordinary outbox JSON or logs.
- Registration confirmation uses the existing atomic registration RPC; its success notification is enqueued in the same transaction and is not sent directly by the webhook.
- Worker claims a bounded batch, decrypts sensitive payloads only immediately before send, sends to Meta with a timeout, records the provider message ID, clears ciphertext on success, and records sanitized retry/dead-letter failures.
- Worker invocation is protected by `TRX_WHATSAPP_OUTBOX_WORKER_SECRET`; the worker also requires the existing Supabase service-role secret and WhatsApp Graph API credentials.
- `supabase/config.toml` now declares the worker endpoint with platform JWT verification disabled because it authenticates using its dedicated shared secret. The secret must be provisioned before any endpoint deployment.
- The worker best-effort inserts outbound conversation history after Meta acceptance. A history insert failure does not resend a message already accepted by Meta.

### Required secrets before any deployment

- `WHATSAPP_OUTBOX_ENCRYPTION_KEY`: 32 random bytes encoded as base64/base64url.
- `TRX_WHATSAPP_OUTBOX_WORKER_SECRET`: high-entropy random shared secret.
- Existing `WHATSAPP_ACCESS_TOKEN` (or `META_WHATSAPP_ACCESS_TOKEN`) and `WHATSAPP_PHONE_NUMBER_ID` (or `META_WHATSAPP_PHONE_NUMBER_ID`).
- Existing `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or the currently supported secret alias).

No secret values are stored in Git.

### Remaining risks and validation status

- No tests, Deno checks, SQL execution, production database writes, secret provisioning, Cron schedule, or Edge Function deployment were performed.
- The source worker requires the outbox migration to be applied before it can run. The webhook refactor also requires the migration and required secrets before it can process messages successfully; do not deploy the webhook ahead of the migration.
- Meta acceptance followed by a lost worker response or failed outbox completion can still cause a duplicate on lease retry. Exactly-once delivery is not guaranteed.
- Outbound history persistence is best-effort; delivery state of record is the outbox row and provider message ID.
- The worker has no Cron schedule yet. A separately approved scheduling step is required after validation.
- Backend remains **not validated and not production-ready**.


### Automatic GitHub Actions result

- Push of the webhook source triggered the existing workflow automatically; no manual test run was initiated.
- Run [#14](https://github.com/trxapps/trxapps.github.io/actions/runs/50466062937) failed at the first `deno check` target, `trx-custom-auth/index.ts`, with TS2322: `Uint8Array<ArrayBufferLike>` is not assignable to `BufferSource` (line 14 in that file).
- The workflow stopped at this first error. It did not reach the webhook check.
- The current workflow does not include `trx-whatsapp-outbox-worker`, so the new worker has not been type-checked by this workflow.
- This is an observed CI failure, not a passing validation result. No fix or rerun was performed as part of this source task.
