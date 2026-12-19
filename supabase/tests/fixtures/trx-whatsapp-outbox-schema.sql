-- Disposable PostgreSQL 17 baseline aligned to the read-only Supabase schema audit.
-- This is a test-only structural fixture; it contains no production rows or secrets.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end
$roles$;
alter role service_role bypassrls;

create table public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  customer_phone text not null
);

create table public.trx_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trx_customers_contact_required check (email is not null or phone is not null),
  constraint trx_customers_email_nonempty check (email is null or length(trim(email)) > 0),
  constraint trx_customers_name_nonempty check (length(trim(name)) > 0),
  constraint trx_customers_password_hash_nonempty check (length(trim(password_hash)) > 0),
  constraint trx_customers_phone_e164_check check (phone is null or phone ~ '^\\+[1-9][0-9]{7,14}$'),
  constraint trx_customers_phone_nonempty check (phone is null or length(trim(phone)) > 0)
);
create unique index trx_customers_email_lower_uidx on public.trx_customers (lower(email)) where email is not null;
create unique index trx_customers_phone_unique on public.trx_customers (phone) where phone is not null;
create index trx_customers_phone_idx on public.trx_customers (phone);

create table public.trx_whatsapp_login_sessions (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  wa_id text,
  status text not null default 'pending',
  session_token_hash text,
  customer_id uuid references public.trx_customers(id),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  confirmed_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trx_whatsapp_login_sessions_status_check
    check (status in ('pending','confirmed','expired','cancelled','consumed'))
);
create index trx_whatsapp_login_sessions_phone_status_idx
  on public.trx_whatsapp_login_sessions (phone,status,expires_at);
create index trx_whatsapp_login_sessions_wa_id_status_idx
  on public.trx_whatsapp_login_sessions (wa_id,status,expires_at);

create table public.trx_whatsapp_registration_sessions (
  id uuid primary key default gen_random_uuid(),
  wa_id text,
  phone text not null,
  name text not null,
  email text,
  password_hash text not null,
  status text not null default 'pending',
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trx_whatsapp_registration_sessions_name_check check (length(trim(name)) > 0),
  constraint trx_whatsapp_registration_sessions_password_hash_check check (length(trim(password_hash)) > 0),
  constraint trx_whatsapp_registration_sessions_status_check
    check (status in ('pending','confirmed','cancelled','expired'))
);
create unique index trx_whatsapp_registration_sessions_pending_phone_uidx
  on public.trx_whatsapp_registration_sessions (phone) where status = 'pending';
create index trx_whatsapp_registration_sessions_phone_status_idx
  on public.trx_whatsapp_registration_sessions (phone,status,expires_at);

create table public.trx_whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.trx_orders(id) on delete set null,
  wamid text,
  direction text not null,
  message_type text not null,
  to_phone text,
  from_phone text,
  status text not null default 'queued',
  payload jsonb not null default '{}'::jsonb,
  error_details jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trx_whatsapp_messages_direction_check check (direction in ('outbound','inbound')),
  constraint trx_whatsapp_messages_wamid_key unique (wamid)
);
create index trx_whatsapp_messages_order_id_idx on public.trx_whatsapp_messages (order_id);

alter table public.trx_customers enable row level security;
alter table public.trx_whatsapp_login_sessions enable row level security;
alter table public.trx_whatsapp_registration_sessions enable row level security;
alter table public.trx_whatsapp_messages enable row level security;
create policy trx_customers_backend_only on public.trx_customers
  to service_role using (true) with check (true);

grant select, insert, update, delete on public.trx_customers,
  public.trx_whatsapp_login_sessions, public.trx_whatsapp_registration_sessions,
  public.trx_whatsapp_messages, public.trx_orders to service_role;
