# TRX WhatsApp Durable Outbound Outbox — Design Decision

**Status:** SQL/RPC source implemented on branch; not applied or validated  
**Repository:** `trxapps/trxapps.github.io`  
**Branch:** `audit/phase-2-backend-auth`  
**Scope:** WhatsApp authentication and order-confirmation notifications

## 1. Decision

Implement a dedicated Postgres-backed table, `public.trx_whatsapp_outbox`, as the durable source of truth for outbound WhatsApp messages.

Do **not** use `trx_whatsapp_messages` as the queue. That table remains the conversation/message history and inbound webhook deduplication record. Do not overload inbound `wamid` with synthetic outbound identifiers.

For the current TRX scale and preference for a simple architecture, use:
- One dedicated outbox table.
- Small SQL RPCs for atomic enqueue and claim/lease operations.
- One `trx-whatsapp-outbox-worker` Edge Function that sends due messages.
- Supabase Cron to invoke the worker on a short interval (recommended: every minute).
- No external broker and no separate project required.

Supabase Queues/pgmq is a valid future alternative if volume or concurrency grows, but is not required for this first implementation. Edge Function `waitUntil` is not the durable queue: an invocation can terminate, so it must not be the persistence mechanism.

## 2. Required delivery contract

The design guarantees **durable intent and at-least-once processing attempts**, not exactly-once delivery to WhatsApp.

- A committed business/auth state transition and its outbound intent must be written in the same Postgres transaction.
- A worker claims an item with a lease; concurrent workers cannot own the same live lease.
- Expired leases return to the eligible queue.
- Transient failures retry with backoff.
- Permanent failures and exhausted attempts move to `dead` and remain inspectable.
- Successful Graph API acceptance is recorded as `sent`, with the provider's WhatsApp message ID.
- A timeout after Meta accepted a message but before the worker recorded success can still cause a duplicate on retry. This ambiguity cannot be eliminated by a local database transaction because Meta's send endpoint is an external side effect.

## 3. Table contract

Proposed columns:

| Column | Type | Purpose |
|---|---|---|
| `id` | uuid PK | Stable outbox ID |
| `idempotency_key` | text UNIQUE | Prevent duplicate logical enqueue |
| `event_type` | text | e.g. `auth.login_link`, `auth.registration_confirmed`, `auth.challenge_prompt`, `order.flow_prompt` |
| `to_phone` | text | E.164 recipient |
| `payload` | jsonb | WhatsApp message payload, excluding plaintext secrets |
| `secret_payload_ciphertext` | text NULL | Encrypted sensitive payload, only for login link token |
| `status` | text | `pending`, `processing`, `sent`, `dead`, `cancelled` |
| `attempt_count` | int | Number of claimed attempts |
| `max_attempts` | int | Default 12 |
| `next_attempt_at` | timestamptz | Retry eligibility |
| `locked_until` | timestamptz NULL | Lease expiry |
| `locked_by` | uuid NULL | Worker invocation identity |
| `last_error` | jsonb NULL | Sanitized provider/network error |
| `provider_message_id` | text NULL | Meta `wamid` after acceptance |
| `created_at`, `updated_at`, `sent_at` | timestamptz | Lifecycle timestamps |

Constraints and indexes:
- Unique `idempotency_key`.
- Check `status` against the supported values.
- Check `attempt_count >= 0` and `max_attempts > 0`.
- Partial index on `(next_attempt_at, created_at)` for `pending`.
- Partial index on `locked_until` for `processing`.
- Unique partial index on `provider_message_id` when not null, if Meta IDs are unique in the existing account.
- Enable RLS; revoke access from `PUBLIC`, `anon`, and `authenticated`; grant table/RPC access only to `service_role`. Do not expose this table through the customer Data API.

Keep payloads minimal: never store access tokens, app secrets, service-role keys, or full customer records.

## 4. Atomic enqueue boundaries

The following changes must enqueue in the **same database transaction** as their state transition:

1. **Login confirmation**
   - Generate the one-time token in the trusted webhook handler.
   - Store only SHA-256(token) in `trx_whatsapp_login_sessions`.
   - Encrypt the raw token/link payload using AES-256-GCM with a dedicated `WHATSAPP_OUTBOX_ENCRYPTION_KEY` secret (32 random bytes, base64 encoded).
   - A single SQL RPC/transaction conditionally changes the session from `pending` to `confirmed` and inserts the `auth.login_link` outbox row.
   - The worker decrypts only immediately before sending. After success, clear `secret_payload_ciphertext` so the raw token is not retained.
   - If the outbox row cannot be inserted, the session confirmation must roll back.

2. **Registration confirmation**
   - Extend `trx_confirm_whatsapp_registration` so customer creation, registration-session confirmation, and insertion of `auth.registration_confirmed` happen in one transaction.
   - Use a stable idempotency key derived from the registration session UUID.
   - Repeated confirmation returns the existing logical outcome and must not create another notification or customer.

3. **LOGIN/DAFTAR prompts, cancellations, and order Flow prompts**
   - Replace direct Graph API sends with outbox enqueue calls.
   - Derive idempotency keys from the inbound Meta `wamid` plus a fixed event suffix, e.g. `<wamid>:login-prompt`.
   - For order Flow prompts, include the order UUID and inbound `wamid` in the logical key so a distinct user retry can be represented intentionally.
   - If no inbound `wamid` exists, generate a UUID request key once and pass it through the enqueue call; do not generate a new key on every retry.

## 5. Worker lifecycle

Worker invocation:
1. Authenticate invocation using a dedicated server-side secret or an internal service-role-only invocation path. Never expose the worker endpoint to the browser.
2. Claim a bounded batch (worker implementation: 5 messages per invocation) with one SQL RPC using `FOR UPDATE SKIP LOCKED` with a 180-second lease.
3. Claim operation sets `status='processing'`, `locked_by`, `locked_until`, increments `attempt_count`, and returns the claimed payload.
4. Send each item to Meta Graph API with a bounded request timeout.
5. On accepted response, mark `sent`, store Meta message ID, set `sent_at`, clear lease/error, and erase encrypted secret payload.
6. On retryable failure (network timeout, HTTP 429, HTTP 5xx, transient provider error), return to `pending`, clear lease, set `next_attempt_at` using exponential backoff with jitter.
7. On permanent failure (invalid recipient/payload, unsupported message type, most non-retryable HTTP 4xx), mark `dead`; preserve a sanitized error for operator review.
8. When `attempt_count >= max_attempts`, mark `dead`.
9. A separate lease-recovery path makes expired `processing` rows eligible again. Reclaiming an expired lease can duplicate a send if the previous worker sent to Meta and died before recording success; this is an explicit at-least-once tradeoff.

Suggested retry schedule: exponential backoff starting at 30 seconds, capped at 6 hours, with 0–20% jitter. Honor Meta `Retry-After` when provided. Keep a maximum of 12 attempts, then dead-letter for manual inspection/replay.

## 6. Message history and delivery status

After Meta accepts a message, write/update the outbound conversation history in `trx_whatsapp_messages` with `direction='outbound'`, `wamid=provider_message_id`, `status='sent'`, `to_phone`, `message_type`, and a sanitized payload. The outbox remains the delivery-control record; the message table remains the conversation history.

Webhook status callbacks (if enabled for the Meta app) should update the history record to delivered/read/failed using provider `wamid`. They must not mark the outbox as sent again or trigger a resend.

Use Meta's `biz_opaque_callback_data` where supported to correlate provider status callbacks to the outbox UUID. This is correlation/observability, not a provider-side idempotency guarantee.

## 7. Operational visibility

Provide a restricted admin query/view or RPC for counts by status and oldest pending age. Alert/review when:
- `dead` count is non-zero;
- oldest pending item exceeds 5 minutes;
- processing leases repeatedly expire;
- provider failures/429 rates rise.

Manual replay must be an explicit operator action. Requeue only after inspecting the failure and duplicate-send risk. Never automatically replay a `dead` message indefinitely.

## 8. Migration and implementation sequence

1. Inspect the live schema, existing constraints, privileges, installed extensions, and Cron availability read-only.
2. Add `trx_whatsapp_outbox`, indexes, RLS, grants, and narrowly scoped RPCs in a new migration. Do not edit or replay historical migrations.
3. Add the enqueue/claim/complete/fail RPCs with transaction boundaries described above.
4. Refactor webhook paths to enqueue instead of calling Graph API directly.
5. Extend registration confirmation RPC to enqueue success notification atomically.
6. Add `trx-whatsapp-outbox-worker` and required secrets:
   - `WHATSAPP_OUTBOX_ENCRYPTION_KEY` (random 32-byte key, base64)
   - existing Meta Graph API credentials
   - internal worker invocation secret if HTTP invocation is used
7. Schedule the worker with Supabase Cron every minute, with a bounded batch and no overlapping lease ownership.
8. Add status callback correlation and operational visibility.
9. Only after the owner explicitly authorizes it: validate on isolated staging, then prepare a separate production migration/deployment approval.

## 9. Security and failure rules

- Outbox table and all mutation RPCs are service-role-only.
- RPCs must use a fixed `search_path`, validate all arguments, and avoid dynamic SQL.
- Do not place plaintext one-time login tokens in ordinary JSON payloads, logs, error details, or message history.
- Encryption key must be separate from Supabase JWT secret and Meta access token; rotation procedure must be documented before production.
- Do not log full phone numbers, full message bodies, token, ciphertext, or provider authorization headers.
- Claim/complete/fail RPCs must require the matching `locked_by` value so an expired worker cannot complete a row reclaimed by another worker (fencing).
- The worker must only send the row it currently owns.
- Use bounded concurrency and request timeouts; never process an unbounded queue in one Edge Function invocation.

## 10. Explicit non-goals and guarantees

- No exactly-once delivery guarantee to WhatsApp.
- No guarantee that a recipient has read a message merely because Graph API accepted it.
- No silent deletion of dead-letter messages.
- No use of Edge Runtime background tasks as the durable queue.
- No modification of production database, secrets, Cron jobs, Edge Functions, or WhatsApp messages as part of this design document.

## 11. Current implementation and release gate

The SQL/RPC source is now present in `supabase/migrations/20261219170000_create_trx_whatsapp_outbox.sql` on `audit/phase-2-backend-auth`. It has not been applied to any database. The worker, webhook refactor, secret provisioning, Cron schedule, integration tests, and deployment are still outstanding. The existing webhook must be refactored before this migration can be applied, otherwise direct sends and queued sends can overlap or queued messages can remain undispatched.

Backend remains **not validated and not production-ready**. No production database, secret, Cron job, Edge Function, or WhatsApp message was changed.

## References

- Supabase Queues: https://supabase.com/docs/guides/queues
- Supabase Edge Function background tasks: https://supabase.com/docs/guides/functions/background-tasks
- Supabase changelog (breaking changes): https://supabase.com/changelog?types=breaking-change

## Implementation update — worker and webhook source added

The source now includes `trx-whatsapp-outbox-worker` and a webhook refactor that routes all outbound WhatsApp messages through `trx_whatsapp_outbox`. Login-link payloads are AES-256-GCM encrypted before enqueue; registration confirmation and its success notification share the registration RPC transaction. The worker uses a bounded claim batch, a 120-second lease, a request timeout, retry classification, and dead-letter handling.

Required runtime secrets (not created or stored in Git): `WHATSAPP_OUTBOX_ENCRYPTION_KEY` (32-byte base64/base64url key) and `TRX_WHATSAPP_OUTBOX_WORKER_SECRET` (high-entropy shared secret), in addition to the existing Meta and Supabase credentials.

The worker endpoint is configured with `verify_jwt = false` and performs its own shared-secret authentication. Do not deploy it or expose it before provisioning that secret and validating the endpoint. The webhook now depends on the outbox migration and encryption key; deploying it before applying the migration would cause inbound processing failures.

No tests, Deno checks, database execution, secret changes, Cron scheduling, or deployments were performed. Backend remains **not validated and not production-ready**.
