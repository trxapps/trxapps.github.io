-- TRX durable WhatsApp outbound outbox.
-- Source-control only. Do not apply to production without separate approval.
-- Uses a dedicated table rather than pgmq so lease ownership and fencing are explicit.

create table if not exists public.trx_whatsapp_outbox (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null,
  event_type text not null,
  to_phone text not null,
  payload jsonb not null default '{}'::jsonb,
  secret_payload_ciphertext text,
  status text not null default 'pending',
  attempt_count integer not null default 0,
  max_attempts integer not null default 12,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  locked_by uuid,
  last_error jsonb,
  provider_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint trx_whatsapp_outbox_idempotency_key_check
    check (length(idempotency_key) between 8 and 200
      and idempotency_key ~ '^[A-Za-z0-9._:-]+$'),
  constraint trx_whatsapp_outbox_event_type_check
    check (event_type in (
      'auth.login_link',
      'auth.registration_confirmed',
      'auth.challenge_prompt',
      'auth.challenge_cancelled',
      'order.flow_prompt'
    )),
  constraint trx_whatsapp_outbox_phone_check
    check (to_phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint trx_whatsapp_outbox_payload_object_check
    check (jsonb_typeof(payload) = 'object'),
  constraint trx_whatsapp_outbox_payload_size_check
    check (octet_length(payload::text) <= 16384),
  constraint trx_whatsapp_outbox_status_check
    check (status in ('pending', 'processing', 'sent', 'dead', 'cancelled', 'uncertain')),
  constraint trx_whatsapp_outbox_attempts_check
    check (attempt_count >= 0 and max_attempts between 1 and 25),
  constraint trx_whatsapp_outbox_lease_check
    check (
      (status = 'processing' and locked_by is not null and locked_until is not null)
      or
      (status <> 'processing' and locked_by is null and locked_until is null)
    )
);

create unique index if not exists trx_whatsapp_outbox_idempotency_uidx
  on public.trx_whatsapp_outbox (idempotency_key);

create unique index if not exists trx_whatsapp_outbox_provider_message_uidx
  on public.trx_whatsapp_outbox (provider_message_id)
  where provider_message_id is not null;

create index if not exists trx_whatsapp_outbox_pending_due_idx
  on public.trx_whatsapp_outbox (next_attempt_at, created_at)
  where status = 'pending';

create index if not exists trx_whatsapp_outbox_processing_lease_idx
  on public.trx_whatsapp_outbox (locked_until)
  where status = 'processing';

alter table public.trx_whatsapp_messages add column if not exists processing_token uuid;

alter table public.trx_whatsapp_outbox enable row level security;
revoke all on table public.trx_whatsapp_outbox from public, anon, authenticated;
grant select, insert, update, delete on table public.trx_whatsapp_outbox to service_role;

-- Generic enqueue. Reusing a key with different logical content is an error,
-- not a silent success. Secret payload is ciphertext only.
create or replace function public.trx_whatsapp_outbox_enqueue(
  p_idempotency_key text,
  p_event_type text,
  p_to_phone text,
  p_payload jsonb,
  p_secret_payload_ciphertext text default null,
  p_max_attempts integer default 12
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_id uuid;
  v_existing public.trx_whatsapp_outbox%rowtype;
begin
  if p_idempotency_key is null
     or length(p_idempotency_key) not between 8 and 200
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$'
     or p_event_type not in (
       'auth.login_link', 'auth.registration_confirmed',
       'auth.challenge_prompt', 'auth.challenge_cancelled',
       'order.flow_prompt'
     )
     or p_to_phone is null or p_to_phone !~ '^\+[1-9][0-9]{7,14}$'
     or p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or octet_length(p_payload::text) > 16384
     or p_max_attempts not between 1 and 25
     or (p_secret_payload_ciphertext is not null
         and length(p_secret_payload_ciphertext) > 12000) then
    raise exception using errcode = '22023', message = 'INVALID_OUTBOX_REQUEST';
  end if;

  insert into public.trx_whatsapp_outbox (
    idempotency_key, event_type, to_phone, payload,
    secret_payload_ciphertext, max_attempts
  ) values (
    p_idempotency_key, p_event_type, p_to_phone, p_payload,
    p_secret_payload_ciphertext, p_max_attempts
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is not null then
    return v_id;
  end if;

  select * into v_existing
  from public.trx_whatsapp_outbox
  where idempotency_key = p_idempotency_key;

  if not found
     or v_existing.event_type is distinct from p_event_type
     or v_existing.to_phone is distinct from p_to_phone
     or v_existing.payload is distinct from p_payload
     or v_existing.secret_payload_ciphertext is distinct from p_secret_payload_ciphertext then
    raise exception using errcode = '23505', message = 'OUTBOX_IDEMPOTENCY_CONFLICT';
  end if;

  return v_existing.id;
end;
$function$;

-- Atomically confirm a login challenge and persist its outbound login link.
-- The caller must AES-GCM encrypt the raw token/link before calling this RPC.
create or replace function public.trx_confirm_whatsapp_login(
  p_session_id uuid,
  p_customer_id uuid,
  p_wa_id text,
  p_token_hash text,
  p_to_phone text,
  p_payload jsonb,
  p_secret_payload_ciphertext text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_session public.trx_whatsapp_login_sessions%rowtype;
  v_outbox_id uuid;
  v_key text;
begin
  if p_session_id is null or p_customer_id is null
     or p_wa_id is null or p_wa_id !~ '^[0-9]{7,20}$'
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_to_phone is null or p_to_phone !~ '^\+[1-9][0-9]{7,14}$'
     or p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or p_secret_payload_ciphertext is null
     or length(p_secret_payload_ciphertext) > 12000 then
    raise exception using errcode = '22023', message = 'INVALID_LOGIN_OUTBOX_REQUEST';
  end if;

  v_key := 'auth.login_link:' || p_session_id::text;

  select * into v_session
  from public.trx_whatsapp_login_sessions
  where id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_session.status = 'confirmed' then
    select id into v_outbox_id from public.trx_whatsapp_outbox
    where idempotency_key = v_key;
    if v_outbox_id is not null then
      return jsonb_build_object('status', 'confirmed', 'outbox_id', v_outbox_id, 'replayed', true);
    end if;
    raise exception using errcode = '23514', message = 'LOGIN_CONFIRMED_WITHOUT_OUTBOX';
  end if;

  if v_session.status <> 'pending'
     or v_session.expires_at <= now()
     or v_session.phone <> p_to_phone
     or not exists (
       select 1 from public.trx_customers c
       where c.id = p_customer_id and c.phone = p_to_phone
     ) then
    return jsonb_build_object('status', 'invalid');
  end if;

  update public.trx_whatsapp_login_sessions
  set status = 'confirmed',
      customer_id = p_customer_id,
      wa_id = p_wa_id,
      session_token_hash = p_token_hash,
      confirmed_at = now(),
      updated_at = now()
  where id = p_session_id and status = 'pending';

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_outbox_id := public.trx_whatsapp_outbox_enqueue(
    v_key, 'auth.login_link', p_to_phone, p_payload,
    p_secret_payload_ciphertext, 12
  );

  return jsonb_build_object('status', 'confirmed', 'outbox_id', v_outbox_id, 'replayed', false);
end;
$function$;

-- Registration confirmation, customer creation, and success notification
-- are one transaction. Existing RPC signature is preserved for the webhook.
create or replace function public.trx_confirm_whatsapp_registration(
  p_session_id uuid,
  p_phone text,
  p_wa_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
declare
  v_session public.trx_whatsapp_registration_sessions%rowtype;
  v_customer_id uuid;
  v_outbox_id uuid;
  v_key text;
  v_payload jsonb := jsonb_build_object(
    'type', 'text',
    'text', jsonb_build_object(
      'preview_url', false,
      'body', 'Pendaftaran TRX berhasil dikonfirmasi. Akun Anda telah dibuat. Silakan login menggunakan nomor WhatsApp dan password yang didaftarkan.'
    )
  );
begin
  if p_session_id is null
     or p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$'
     or p_wa_id is null or p_wa_id !~ '^[0-9]{7,20}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  v_key := 'auth.registration_confirmed:' || p_session_id::text;

  select * into v_session
  from public.trx_whatsapp_registration_sessions
  where id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_session.status = 'confirmed' then
    select id into v_outbox_id from public.trx_whatsapp_outbox
    where idempotency_key = v_key;
    if v_outbox_id is not null then
      return jsonb_build_object('status', 'confirmed', 'outbox_id', v_outbox_id, 'replayed', true);
    end if;
    raise exception using errcode = '23514', message = 'REGISTRATION_CONFIRMED_WITHOUT_OUTBOX';
  end if;

  if v_session.status <> 'pending'
     or v_session.expires_at <= now()
     or v_session.phone <> p_phone
     or v_session.wa_id is distinct from p_wa_id then
    return jsonb_build_object('status', 'invalid');
  end if;

  insert into public.trx_customers (name, phone, email, password_hash)
  values (v_session.name, v_session.phone, v_session.email, v_session.password_hash)
  on conflict do nothing
  returning id into v_customer_id;

  if v_customer_id is null then
    update public.trx_whatsapp_registration_sessions
      set status = 'cancelled', wa_id = p_wa_id, updated_at = now()
    where id = v_session.id;
    return jsonb_build_object('status', 'duplicate');
  end if;

  update public.trx_whatsapp_registration_sessions
    set status = 'confirmed', wa_id = p_wa_id, confirmed_at = now(), updated_at = now()
  where id = v_session.id;

  v_outbox_id := public.trx_whatsapp_outbox_enqueue(
    v_key, 'auth.registration_confirmed', p_phone, v_payload, null, 12
  );

  return jsonb_build_object(
    'status', 'confirmed',
    'customer_id', v_customer_id,
    'outbox_id', v_outbox_id,
    'replayed', false
  );
end;
$function$;

-- Claim a bounded batch. Expired leases are made eligible again; the worker
-- UUID is the fencing identity required by complete/fail RPCs.
create or replace function public.trx_whatsapp_outbox_claim(
  p_worker_id uuid,
  p_limit integer default 10,
  p_lease_seconds integer default 120
)
returns setof public.trx_whatsapp_outbox
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if p_worker_id is null
     or p_limit not between 1 and 25
     or p_lease_seconds not between 30 and 600 then
    raise exception using errcode = '22023', message = 'INVALID_OUTBOX_CLAIM';
  end if;

  update public.trx_whatsapp_outbox
  -- An expired lease has an unknown delivery outcome. Never automatically resend:
  -- a provider may have accepted the request before the worker disappeared.
  update public.trx_whatsapp_outbox
  set status = 'uncertain',
      secret_payload_ciphertext = null,
      locked_by = null,
      locked_until = null,
      last_error = jsonb_build_object('code', 'LEASE_EXPIRED_DELIVERY_UNKNOWN'),
      updated_at = now()
  where status = 'processing'
    and locked_until <= now();

  return query
  with candidates as (
    select id
    from public.trx_whatsapp_outbox
    where status = 'pending'
      and next_attempt_at <= now()
      and attempt_count < max_attempts
    order by next_attempt_at, created_at
    for update skip locked
    limit p_limit
  )
  update public.trx_whatsapp_outbox as o
  set status = 'processing',
      locked_by = p_worker_id,
      locked_until = now() + make_interval(secs => p_lease_seconds),
      attempt_count = o.attempt_count + 1,
      updated_at = now()
  from candidates
  where o.id = candidates.id
  returning o.*;
end;
$function$;

create or replace function public.trx_whatsapp_outbox_complete(
  p_outbox_id uuid,
  p_worker_id uuid,
  p_provider_message_id text
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if p_outbox_id is null or p_worker_id is null
     or p_provider_message_id is null
     or length(p_provider_message_id) not between 1 and 255 then
    raise exception using errcode = '22023', message = 'INVALID_OUTBOX_COMPLETION';
  end if;

  update public.trx_whatsapp_outbox
  set status = 'sent',
      provider_message_id = p_provider_message_id,
      sent_at = now(),
      secret_payload_ciphertext = null,
      locked_by = null,
      locked_until = null,
      last_error = null,
      updated_at = now()
  where id = p_outbox_id
    and status = 'processing'
    and locked_by = p_worker_id;

  return found;
end;
$function$;

create or replace function public.trx_whatsapp_outbox_fail(
  p_outbox_id uuid,
  p_worker_id uuid,
  p_retryable boolean,
  p_next_attempt_at timestamptz,
  p_error jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if p_outbox_id is null or p_worker_id is null
     or p_retryable is null
     or p_error is null or jsonb_typeof(p_error) <> 'object'
     or octet_length(p_error::text) > 2048
     or (p_retryable and (p_next_attempt_at is null or p_next_attempt_at <= now()
                          or p_next_attempt_at > now() + interval '24 hours')) then
    raise exception using errcode = '22023', message = 'INVALID_OUTBOX_FAILURE';
  end if;

  update public.trx_whatsapp_outbox
  set status = case
        when p_error->>'outcome_unknown' = 'true' then 'uncertain'
        when p_retryable and attempt_count < max_attempts then 'pending'
        else 'dead'
      end,
      next_attempt_at = case
        when p_retryable and attempt_count < max_attempts
             and p_error->>'outcome_unknown' is distinct from 'true' then p_next_attempt_at
        else next_attempt_at
      end,
      secret_payload_ciphertext = case
        when p_error->>'outcome_unknown' = 'true'
             or not (p_retryable and attempt_count < max_attempts) then null
        else secret_payload_ciphertext
      end,
      locked_by = null,
      locked_until = null,
      last_error = p_error,
      updated_at = now()
  where id = p_outbox_id
    and status = 'processing'
    and locked_by = p_worker_id;

  return found;
end;
$function$;

-- Reconcile provider delivery callbacks using biz_opaque_callback_data.
-- A callback proves Meta accepted the message even if worker finalization was lost.
create or replace function public.trx_whatsapp_outbox_reconcile(
  p_outbox_id uuid,
  p_provider_message_id text,
  p_delivery_status text
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if p_outbox_id is null
     or p_provider_message_id is null
     or length(p_provider_message_id) not between 1 and 255
     or p_delivery_status is null
     or p_delivery_status not in ('sent', 'delivered', 'read') then
    raise exception using errcode = '22023', message = 'INVALID_OUTBOX_RECONCILIATION';
  end if;

  update public.trx_whatsapp_outbox
  set status = 'sent',
      provider_message_id = p_provider_message_id,
      sent_at = coalesce(sent_at, now()),
      secret_payload_ciphertext = null,
      locked_by = null,
      locked_until = null,
      last_error = null,
      updated_at = now()
  where id = p_outbox_id
    and status in ('processing', 'uncertain', 'sent')
    and (provider_message_id is null or provider_message_id = p_provider_message_id);

  return found;
end;
$function$;

-- All queue mutation/claim RPCs are private to the server-side service role.
revoke all on function public.trx_whatsapp_outbox_enqueue(text, text, text, jsonb, text, integer) from public, anon, authenticated;
revoke all on function public.trx_confirm_whatsapp_login(uuid, uuid, text, text, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.trx_confirm_whatsapp_registration(uuid, text, text) from public, anon, authenticated;
revoke all on function public.trx_whatsapp_outbox_claim(uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.trx_whatsapp_outbox_complete(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.trx_whatsapp_outbox_fail(uuid, uuid, boolean, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.trx_whatsapp_outbox_reconcile(uuid, text, text) from public, anon, authenticated;

grant execute on function public.trx_whatsapp_outbox_enqueue(text, text, text, jsonb, text, integer) to service_role;
grant execute on function public.trx_confirm_whatsapp_login(uuid, uuid, text, text, text, jsonb, text) to service_role;
grant execute on function public.trx_confirm_whatsapp_registration(uuid, text, text) to service_role;
grant execute on function public.trx_whatsapp_outbox_claim(uuid, integer, integer) to service_role;
grant execute on function public.trx_whatsapp_outbox_complete(uuid, uuid, text) to service_role;
grant execute on function public.trx_whatsapp_outbox_fail(uuid, uuid, boolean, timestamptz, jsonb) to service_role;
grant execute on function public.trx_whatsapp_outbox_reconcile(uuid, text, text) to service_role;
