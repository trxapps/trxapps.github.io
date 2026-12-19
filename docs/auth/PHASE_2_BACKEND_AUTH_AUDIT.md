# Phase 2 — Database & Backend Authentication Audit

**Status:** Baseline and remediation design in progress  
**Date:** 2026-12-19  
**Supabase project:** `axednjikcambzbkxyqpp` (`appletheexchangetrx`)  
**GitHub base:** `audit/phase-1-source-alignment`

This is a read-only audit report. It does not execute SQL, alter data, deploy Edge Functions, or change production configuration.

## 1. Target decisions already established

- Authentication: custom HS256 JWT, 7-day lifetime.
- Login: password **and** WhatsApp.
- Registration: WhatsApp verification required.
- One-time login token: URL fragment in browser, then POST body to exchange endpoint.
- Customer source of truth: `trx_customers`.
- Existing session tables only: `trx_whatsapp_login_sessions` and `trx_whatsapp_registration_sessions`.
- Existing WhatsApp deduplication table: `trx_whatsapp_messages`.
- No new customer-session table.
- No direct public registration.
- Keep existing JWT claim contract unchanged until all issuers/validators are confirmed.
- Keep `phone` (E.164) distinct from Meta `wa_id`.
- Preserve existing WhatsApp order-confirmation Flow in the webhook.

## 2. Database baseline verified

### Existing tables and relevant columns

- `trx_customers`: `id`, `name`, `email`, `phone`, `password_hash`, timestamps.
- `trx_whatsapp_login_sessions`: `id`, `phone`, `wa_id`, `status`, `session_token_hash`, `customer_id`, `expires_at`, `confirmed_at`, `consumed_at`, timestamps.
- `trx_whatsapp_registration_sessions`: `id`, `wa_id`, `phone`, `name`, `email`, `password_hash`, `status`, `expires_at`, `confirmed_at`, timestamps.
- `trx_whatsapp_messages`: `id`, `order_id`, `wamid`, `direction`, `message_type`, `to_phone`, `from_phone`, `status`, `payload`, `error_details`, timestamps.

### Indexes verified

- Customer phone unique partial index exists.
- Customer email case-insensitive unique index exists.
- Registration pending-phone unique partial index exists.
- Login sessions have ordinary phone/status/expiry and wa_id/status/expiry indexes, but **no unique partial index for pending phone**.
- WhatsApp message `wamid` unique index exists.

### Functions verified

- `trx_get_jwt_secret()` exists and reads the Vault secret `trx_custom_jwt_signing_key` under a fixed search path.
- `trx_confirm_whatsapp_registration(uuid,text,text)` does **not** exist.

## 3. Critical backend mismatches

### A. `trx-custom-auth`

- Password login is implemented.
- Public `POST /register` still inserts customers and returns a JWT. This conflicts with the approved WhatsApp-only registration requirement.
- Registration must instead return `REGISTRATION_REQUIRES_WHATSAPP` without creating a customer.
- Keep `GET /me` and `GET /orders` bearer-token behavior.
- Ensure password hashes are never returned.
- Confirm JWT claims remain aligned with the existing validator and signing secret.

### B. `trx-whatsapp-login-start`

- Current WhatsApp prefilled text is `REGISTER`; it must be `LOGIN`.
- It checks customer existence before creating a challenge, which can reveal account existence. Return a generic accepted response for valid phone numbers.
- Expired pending challenges should be expired before insertion.
- Add a unique partial index for one pending login challenge per phone, after checking/handling existing duplicates.
- Challenge lifetime remains five minutes.

### C. `trx-whatsapp-register-start`

- Current implementation writes to `trx_whatsapp_login_sessions`, not `trx_whatsapp_registration_sessions`.
- It currently omits required registration payload persistence (`name`, `email`, `password_hash`) in the intended registration table.
- It must validate name, E.164 phone, optional email, and password length 12–128.
- It must hash the password using the exact PBKDF2 format already used by `trx-custom-auth`.
- It should return a `DAFTAR` WhatsApp URL and a 15-minute registration session.
- Do not reveal account existence before WhatsApp confirmation.

### D. `trx-whatsapp-webhook`

- Current handler reads only the first entry/change/message in the Meta payload.
- It has no durable inbound `wamid` deduplication workflow despite the existing unique index.
- It does not correctly separate LOGIN and DAFTAR challenge handling.
- Current reply IDs differ from the agreed IDs.
- Current session lookup is against the login table even for registration, and the selected columns do not contain registration name/email/password fields.
- Current code contains an unsafe/inconsistent registration path that must be replaced with the atomic registration RPC.
- LOGIN confirmation must only proceed for an existing customer.
- Generate a 256-bit one-time token, persist only its SHA-256 hash, and send the token in the URL fragment.
- Support interactive button replies and template quick-reply payloads if templates are enabled.
- Preserve and regression-test the existing order UUID and WhatsApp Flow confirmation handler.

Agreed button IDs:

- `TRX_AUTH_REGISTER_CONFIRM`
- `TRX_AUTH_REGISTER_CANCEL`
- `TRX_AUTH_LOGIN_CONFIRM`
- `TRX_AUTH_LOGIN_CANCEL`

### E. `trx-whatsapp-login-exchange`

- Current endpoint reads token from a query parameter and does not enforce POST.
- It currently accepts pending sessions rather than requiring an explicit confirmed state.
- Session consumption is not atomic; concurrent exchange requests could both pass the read before either update.
- It may create a customer when none exists. This must be removed; login exchange must never register a customer.
- Target contract: POST `{token}`; hash token; atomically consume one confirmed, unexpired challenge; clear token hash; issue the same 7-day JWT as password login; return generic `TOKEN_INVALID_OR_EXPIRED` for invalid/replayed tokens.

## 4. Database remediation proposal (not applied)

One additive migration is expected to contain:

1. A unique partial index on `trx_whatsapp_login_sessions(phone)` for `status = 'pending'`.
2. An atomic RPC:
   `public.trx_confirm_whatsapp_registration(p_session_id uuid, p_phone text, p_wa_id text) RETURNS jsonb`.
3. RPC behavior: lock the registration session row; verify pending status, expiry, phone and sender identity; create the customer using the persisted registration payload; mark the session confirmed; return only the customer UUID; handle unique conflicts without exposing account details.
4. Prefer `SECURITY INVOKER` and grant execute only to `service_role`, after verifying table grants. Do not introduce a new table or broaden RLS policies.

Before applying this migration, verify no duplicate pending login sessions exist and inspect exact role/table grants. If duplicates exist, prepare a deterministic cleanup plan for review rather than silently deleting sessions.

## 5. Recommended implementation order

1. Prepare and test the additive database migration in source control only.
2. Remediate `trx-custom-auth` to close direct registration while retaining password login.
3. Remediate login-start and registration-start against their correct session tables.
4. Remediate webhook with sender/session validation, button IDs, one-time token fragment, deduplication, and preserved order Flow.
5. Remediate login-exchange with POST-only atomic one-time token consumption.
6. Run static checks and focused test cases; inspect the final diff.
7. Request separate approval before applying SQL to Supabase or deploying any Edge Function.

## 6. Explicit non-actions

- No SQL has been applied.
- No database records, tables, indexes, policies, or functions have been changed.
- No Edge Function has been deployed.
- No frontend files have been changed.
- No production branch has been modified.
