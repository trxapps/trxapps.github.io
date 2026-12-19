-- Disposable PostgreSQL fixture for the WhatsApp outbox migration tests.
-- This is intentionally minimal: it models only pre-existing tables/columns
-- consumed by the migration, never connects to Supabase or production.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end
$roles$;

create table public.trx_whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  wamid text unique,
  status text,
  updated_at timestamptz default now()
);

create table public.trx_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null unique,
  email text,
  password_hash text not null
);

create table public.trx_whatsapp_login_sessions (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  status text not null default 'pending',
  expires_at timestamptz not null,
  customer_id uuid,
  wa_id text,
  session_token_hash text,
  confirmed_at timestamptz,
  updated_at timestamptz default now()
);

create table public.trx_whatsapp_registration_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  password_hash text not null,
  status text not null default 'pending',
  expires_at timestamptz not null,
  wa_id text,
  confirmed_at timestamptz,
  updated_at timestamptz default now()
);
