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
