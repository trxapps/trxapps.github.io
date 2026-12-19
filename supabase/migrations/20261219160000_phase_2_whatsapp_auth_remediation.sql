-- Phase 2 authentication remediation. Source-control only; not applied to Supabase.
-- Fail safely when duplicate pending challenges exist; review/resolve them before applying.
do $$
begin
  if exists (
    select 1 from public.trx_whatsapp_login_sessions
    where status = 'pending'
    group by phone having count(*) > 1
  ) then
    raise exception 'DUPLICATE_PENDING_WHATSAPP_LOGIN_SESSIONS: review rows before applying this migration';
  end if;
end;
$$;

create unique index if not exists trx_whatsapp_login_sessions_pending_phone_uidx
  on public.trx_whatsapp_login_sessions (phone)
  where status = 'pending';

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
begin
  if p_session_id is null
     or p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$'
     or p_wa_id is null or p_wa_id !~ '^[0-9]{7,20}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_session
  from public.trx_whatsapp_registration_sessions
  where id = p_session_id
  for update;

  if not found
     or v_session.status <> 'pending'
     or v_session.expires_at <= now()
     or v_session.phone <> p_phone
     or regexp_replace(v_session.phone, '[^0-9]', '', 'g') <> p_wa_id then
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

  return jsonb_build_object('status', 'confirmed', 'customer_id', v_customer_id);
end;
$function$;

revoke all on function public.trx_confirm_whatsapp_registration(uuid, text, text) from public, anon, authenticated;
grant execute on function public.trx_confirm_whatsapp_registration(uuid, text, text) to service_role;
