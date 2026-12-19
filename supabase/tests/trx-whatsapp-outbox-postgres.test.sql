-- Execute after fixture and migration in a disposable PostgreSQL database.
\set ON_ERROR_STOP on

do $test$
declare
  v_id uuid;
  v_again uuid;
  v_worker uuid := gen_random_uuid();
  v_other_worker uuid := gen_random_uuid();
  v_login_id uuid := gen_random_uuid();
  v_customer_id uuid := gen_random_uuid();
  v_register_id uuid := gen_random_uuid();
  v_result jsonb;
  v_claim public.trx_whatsapp_outbox%rowtype;
  v_message_id uuid;
  v_processing_token uuid := gen_random_uuid();
begin
  -- The migration's additive inbox column must fit the audited production baseline.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'trx_whatsapp_messages'
      and column_name = 'processing_token' and data_type = 'uuid'
  ) then raise exception 'processing_token migration column missing'; end if;

  insert into public.trx_whatsapp_messages (
    direction, message_type, from_phone, status, payload, processing_token
  ) values (
    'inbound', 'text', '+60123456789', 'processing', '{}'::jsonb, v_processing_token
  ) returning id into v_message_id;
  update public.trx_whatsapp_messages
    set status = 'processed', processing_token = null
    where id = v_message_id and processing_token = v_processing_token;
  if not found then raise exception 'inbound processing-token fencing fixture failed'; end if;

  -- Enqueue is idempotent for identical content and rejects key reuse.
  v_id := public.trx_whatsapp_outbox_enqueue(
    'test:enqueue:001', 'auth.challenge_prompt', '+60123456789',
    '{"type":"text","text":{"body":"hello"}}'::jsonb, null, 3
  );
  v_again := public.trx_whatsapp_outbox_enqueue(
    'test:enqueue:001', 'auth.challenge_prompt', '+60123456789',
    '{"type":"text","text":{"body":"hello"}}'::jsonb, null, 3
  );
  if v_id <> v_again then raise exception 'enqueue idempotency failed'; end if;

  begin
    perform public.trx_whatsapp_outbox_enqueue(
      'test:enqueue:001', 'auth.challenge_prompt', '+60123456789',
      '{"type":"text","text":{"body":"different"}}'::jsonb, null, 3
    );
    raise exception 'expected idempotency conflict';
  exception when unique_violation then null;
  end;

  -- Claim + worker fencing + retryable failure.
  select * into v_claim
  from public.trx_whatsapp_outbox_claim(v_worker, 5, 60)
  where id = v_id;
  if v_claim.id is null or v_claim.status <> 'processing' then
    raise exception 'claim failed';
  end if;
  if public.trx_whatsapp_outbox_complete(v_id, v_other_worker, 'wamid-wrong') then
    raise exception 'worker fencing failed';
  end if;
  if not public.trx_whatsapp_outbox_fail(
    v_id, v_worker, true, now() + interval '1 second',
    '{"code":"TEMPORARY"}'::jsonb
  ) then raise exception 'retryable fail transition failed'; end if;
  if (select status from public.trx_whatsapp_outbox where id = v_id) <> 'pending' then
    raise exception 'retryable failure did not return to pending';
  end if;
  update public.trx_whatsapp_outbox
    set next_attempt_at = now() - interval '1 second'
    where id = v_id;

  -- Claim again and complete successfully.
  select * into v_claim
  from public.trx_whatsapp_outbox_claim(v_worker, 5, 60)
  where id = v_id;
  if v_claim.id is null then raise exception 'second claim failed'; end if;
  if not public.trx_whatsapp_outbox_complete(v_id, v_worker, 'wamid-success') then
    raise exception 'complete failed';
  end if;
  if (select status from public.trx_whatsapp_outbox where id = v_id) <> 'sent' then
    raise exception 'complete did not mark sent';
  end if;

  -- Unknown send outcome must not be automatically retried.
  v_id := public.trx_whatsapp_outbox_enqueue(
    'test:uncertain:001', 'auth.challenge_prompt', '+60123456789',
    '{"type":"text","text":{"body":"uncertain"}}'::jsonb, 'ciphertext', 3
  );
  select * into v_claim
  from public.trx_whatsapp_outbox_claim(v_worker, 5, 60)
  where id = v_id;
  if not public.trx_whatsapp_outbox_fail(
    v_id, v_worker, true, now() + interval '5 seconds',
    '{"outcome_unknown":true,"code":"NETWORK_TIMEOUT"}'::jsonb
  ) then raise exception 'uncertain transition failed'; end if;
  if (select status from public.trx_whatsapp_outbox where id = v_id) <> 'uncertain'
     or (select secret_payload_ciphertext from public.trx_whatsapp_outbox where id = v_id) is not null then
    raise exception 'unknown outcome retained retry/ciphertext';
  end if;

  -- Expired lease is moved to uncertain, not pending.
  v_id := public.trx_whatsapp_outbox_enqueue(
    'test:lease-expired:001', 'auth.challenge_prompt', '+60123456789',
    '{"type":"text","text":{"body":"lease"}}'::jsonb, 'ciphertext', 3
  );
  select * into v_claim
  from public.trx_whatsapp_outbox_claim(v_worker, 5, 60)
  where id = v_id;
  update public.trx_whatsapp_outbox set locked_until = now() - interval '1 second' where id = v_id;
  perform * from public.trx_whatsapp_outbox_claim(v_other_worker, 5, 60);
  if (select status from public.trx_whatsapp_outbox where id = v_id) <> 'uncertain'
     or (select secret_payload_ciphertext from public.trx_whatsapp_outbox where id = v_id) is not null then
    raise exception 'expired lease was not quarantined';
  end if;

  -- Provider callback can reconcile an uncertain item.
  if not public.trx_whatsapp_outbox_reconcile(v_id, 'wamid-callback', 'delivered') then
    raise exception 'provider reconciliation failed';
  end if;
  if (select status from public.trx_whatsapp_outbox where id = v_id) <> 'sent' then
    raise exception 'reconciliation did not mark sent';
  end if;

  -- Login confirmation updates the session and enqueues in one transaction.
  insert into public.trx_customers(id,name,phone,password_hash)
  values (v_customer_id,'Login Test','+60111111111','hash');
  insert into public.trx_whatsapp_login_sessions(id,phone,status,expires_at)
  values (v_login_id,'+60111111111','pending',now() + interval '10 minutes');
  v_result := public.trx_confirm_whatsapp_login(
    v_login_id, v_customer_id, '60111111111', repeat('a',64),
    '+60111111111', '{"type":"text"}'::jsonb, 'encrypted-login-link'
  );
  if v_result->>'status' <> 'confirmed' then raise exception 'login confirmation failed: %', v_result; end if;
  v_result := public.trx_confirm_whatsapp_login(
    v_login_id, v_customer_id, '60111111111', repeat('a',64),
    '+60111111111', '{"type":"text"}'::jsonb, 'encrypted-login-link'
  );
  if v_result->>'replayed' <> 'true' then raise exception 'login replay failed'; end if;

  -- Registration confirmation creates the customer and outbox row atomically.
  insert into public.trx_whatsapp_registration_sessions(
    id,name,phone,email,password_hash,status,expires_at,wa_id
  ) values (
    v_register_id,'Registration Test','+60222222222','register@example.test',
    'password-hash','pending',now() + interval '10 minutes','60222222222'
  );
  v_result := public.trx_confirm_whatsapp_registration(
    v_register_id, '+60222222222', '60222222222'
  );
  if v_result->>'status' <> 'confirmed' then raise exception 'registration failed: %', v_result; end if;
  v_result := public.trx_confirm_whatsapp_registration(
    v_register_id, '+60222222222', '60222222222'
  );
  if v_result->>'replayed' <> 'true' then raise exception 'registration replay failed'; end if;

  -- Outbox table access is restricted to service_role.
  if has_table_privilege('anon', 'public.trx_whatsapp_outbox', 'SELECT') then
    raise exception 'anon unexpectedly has outbox SELECT privilege';
  end if;
  if not has_table_privilege('service_role', 'public.trx_whatsapp_outbox', 'SELECT') then
    raise exception 'service_role is missing outbox SELECT privilege';
  end if;

  -- Only service_role may execute the server-side RPC surface.
  if has_function_privilege('anon',
       'public.trx_whatsapp_outbox_claim(uuid,integer,integer)', 'EXECUTE') then
    raise exception 'anon unexpectedly has claim execute privilege';
  end if;
  if not has_function_privilege('service_role',
       'public.trx_whatsapp_outbox_claim(uuid,integer,integer)', 'EXECUTE') then
    raise exception 'service_role is missing claim execute privilege';
  end if;
end
$test$;

select 'PostgreSQL migration and RPC integration tests passed' as result;
