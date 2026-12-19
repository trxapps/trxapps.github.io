-- Disposable PostgreSQL 17 baseline mirrored from read-only Supabase catalog inspection.
-- No production rows, tokens, credentials, or secrets are copied into this fixture.
-- Keep this fixture aligned with public.trx_customers, trx_orders,
-- trx_whatsapp_messages, trx_whatsapp_login_sessions and
-- trx_whatsapp_registration_sessions.

do $roles$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end
$roles$;
alter role service_role bypassrls;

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
  constraint trx_customers_phone_e164_check check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint trx_customers_phone_nonempty check (phone is null or length(trim(phone)) > 0)
);
create unique index trx_customers_email_lower_uidx on public.trx_customers (lower(email)) where email is not null;
create index trx_customers_phone_idx on public.trx_customers (phone);
create unique index trx_customers_phone_unique on public.trx_customers (phone) where phone is not null;

create table public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  customer_id uuid references public.trx_customers(id) on update cascade on delete set null,
  status text not null default 'pending',
  payment_status text not null default 'unpaid',
  payment_method text,
  shipping_method text not null,
  subtotal numeric not null,
  shipping_cost numeric not null default 0,
  discount_amount numeric not null default 0,
  total_amount numeric not null,
  customer_name text not null,
  customer_phone text not null,
  shipping_name text not null,
  shipping_phone text not null,
  shipping_address text not null,
  notes text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  request_hash text,
  whatsapp_confirmation_status text not null default 'pending',
  whatsapp_confirmation_wamid text,
  whatsapp_flow_status text not null default 'not_started',
  whatsapp_last_error text,
  whatsapp_confirmed_at timestamptz,
  constraint trx_orders_customer_name_nonempty check (length(trim(customer_name)) > 0),
  constraint trx_orders_customer_phone_nonempty check (length(trim(customer_phone)) > 0),
  constraint trx_orders_discount_nonnegative check (discount_amount >= 0 and discount_amount <= subtotal),
  constraint trx_orders_idempotency_key_key unique (idempotency_key),
  constraint trx_orders_order_number_key unique (order_number),
  constraint trx_orders_payment_status_check check (payment_status in ('unpaid','pending','paid','failed','partially_refunded','refunded')),
  constraint trx_orders_request_hash_format_check check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$'),
  constraint trx_orders_shipping_address_nonempty check (length(trim(shipping_address)) > 0),
  constraint trx_orders_shipping_cost_nonnegative check (shipping_cost >= 0),
  constraint trx_orders_shipping_method_nonempty check (length(trim(shipping_method)) > 0),
  constraint trx_orders_shipping_name_nonempty check (length(trim(shipping_name)) > 0),
  constraint trx_orders_shipping_phone_nonempty check (length(trim(shipping_phone)) > 0),
  constraint trx_orders_status_check check (status in ('pending','confirmed','processing','shipped','delivered','cancelled','completed')),
  constraint trx_orders_subtotal_nonnegative check (subtotal >= 0),
  constraint trx_orders_total_consistent check (total_amount = ((subtotal + shipping_cost) - discount_amount)),
  constraint trx_orders_total_nonnegative check (total_amount >= 0),
  constraint trx_orders_whatsapp_confirmation_status_check check (whatsapp_confirmation_status in ('pending','queued','sent','delivered','read','failed','confirmed','rejected')),
  constraint trx_orders_whatsapp_flow_status_check check (whatsapp_flow_status in ('not_started','sent','opened','submitted','confirmed','rejected','failed'))
);
create index trx_orders_created_at_idx on public.trx_orders (created_at);
create index trx_orders_customer_id_idx on public.trx_orders (customer_id);
create index trx_orders_payment_status_idx on public.trx_orders (payment_status);
create index trx_orders_status_created_at_idx on public.trx_orders (status, created_at);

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

create or replace function public.trx_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;
create trigger trg_trx_customers_updated_at before update on public.trx_customers
  for each row execute function public.trx_set_updated_at();
create trigger trg_trx_orders_updated_at before update on public.trx_orders
  for each row execute function public.trx_set_updated_at();

alter table public.trx_customers enable row level security;
alter table public.trx_orders enable row level security;
alter table public.trx_whatsapp_messages enable row level security;
alter table public.trx_whatsapp_login_sessions enable row level security;
alter table public.trx_whatsapp_registration_sessions enable row level security;
create policy trx_customers_backend_only on public.trx_customers
  to service_role using (true) with check (true);
create policy trx_orders_backend_only on public.trx_orders
  to service_role using (true) with check (true);

grant select, insert, update, delete on public.trx_customers, public.trx_orders,
  public.trx_whatsapp_login_sessions, public.trx_whatsapp_registration_sessions
  to service_role;
grant select, insert, update, delete on public.trx_whatsapp_messages to anon, authenticated, service_role;
),
  constraint trx_customers_phone_nonempty check (phone is null or length(trim(phone)) > 0)
);
create unique index trx_customers_email_lower_uidx on public.trx_customers (lower(email)) where email is not null;
create index trx_customers_phone_idx on public.trx_customers (phone);
create unique index trx_customers_phone_unique on public.trx_customers (phone) where phone is not null;

create table public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  customer_id uuid references public.trx_customers(id) on update cascade on delete set null,
  status text not null default 'pending',
  payment_status text not null default 'unpaid',
  payment_method text,
  shipping_method text not null,
  subtotal numeric not null,
  shipping_cost numeric not null default 0,
  discount_amount numeric not null default 0,
  total_amount numeric not null,
  customer_name text not null,
  customer_phone text not null,
  shipping_name text not null,
  shipping_phone text not null,
  shipping_address text not null,
  notes text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  request_hash text,
  whatsapp_confirmation_status text not null default 'pending',
  whatsapp_confirmation_wamid text,
  whatsapp_flow_status text not null default 'not_started',
  whatsapp_last_error text,
  whatsapp_confirmed_at timestamptz,
  constraint trx_orders_customer_name_nonempty check (length(trim(customer_name)) > 0),
  constraint trx_orders_customer_phone_nonempty check (length(trim(customer_phone)) > 0),
  constraint trx_orders_discount_nonnegative check (discount_amount >= 0 and discount_amount <= subtotal),
  constraint trx_orders_idempotency_key_key unique (idempotency_key),
  constraint trx_orders_order_number_key unique (order_number),
  constraint trx_orders_payment_status_check check (payment_status in ('unpaid','pending','paid','failed','partially_refunded','refunded')),
  constraint trx_orders_request_hash_format_check check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$'),
  constraint trx_orders_shipping_address_nonempty check (length(trim(shipping_address)) > 0),
  constraint trx_orders_shipping_cost_nonnegative check (shipping_cost >= 0),
  constraint trx_orders_shipping_method_nonempty check (length(trim(shipping_method)) > 0),
  constraint trx_orders_shipping_name_nonempty check (length(trim(shipping_name)) > 0),
  constraint trx_orders_shipping_phone_nonempty check (length(trim(shipping_phone)) > 0),
  constraint trx_orders_status_check check (status in ('pending','confirmed','processing','shipped','delivered','cancelled','completed')),
  constraint trx_orders_subtotal_nonnegative check (subtotal >= 0),
  constraint trx_orders_total_consistent check (total_amount = ((subtotal + shipping_cost) - discount_amount)),
  constraint trx_orders_total_nonnegative check (total_amount >= 0),
  constraint trx_orders_whatsapp_confirmation_status_check check (whatsapp_confirmation_status in ('pending','queued','sent','delivered','read','failed','confirmed','rejected')),
  constraint trx_orders_whatsapp_flow_status_check check (whatsapp_flow_status in ('not_started','sent','opened','submitted','confirmed','rejected','failed'))
);
create index trx_orders_created_at_idx on public.trx_orders (created_at);
create index trx_orders_customer_id_idx on public.trx_orders (customer_id);
create index trx_orders_payment_status_idx on public.trx_orders (payment_status);
create index trx_orders_status_created_at_idx on public.trx_orders (status, created_at);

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

create or replace function public.trx_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;
create trigger trg_trx_customers_updated_at before update on public.trx_customers
  for each row execute function public.trx_set_updated_at();
create trigger trg_trx_orders_updated_at before update on public.trx_orders
  for each row execute function public.trx_set_updated_at();

alter table public.trx_customers enable row level security;
alter table public.trx_orders enable row level security;
alter table public.trx_whatsapp_messages enable row level security;
alter table public.trx_whatsapp_login_sessions enable row level security;
alter table public.trx_whatsapp_registration_sessions enable row level security;
create policy trx_customers_backend_only on public.trx_customers
  to service_role using (true) with check (true);
create policy trx_orders_backend_only on public.trx_orders
  to service_role using (true) with check (true);

grant select, insert, update, delete on public.trx_customers, public.trx_orders,
  public.trx_whatsapp_login_sessions, public.trx_whatsapp_registration_sessions
  to service_role;
grant select, insert, update, delete on public.trx_whatsapp_messages to anon, authenticated, service_role;
),
  constraint trx_customers_phone_nonempty check (phone is null or length(trim(phone)) > 0)
);
create unique index trx_customers_email_lower_uidx on public.trx_customers (lower(email)) where email is not null;
create index trx_customers_phone_idx on public.trx_customers (phone);
create unique index trx_customers_phone_unique on public.trx_customers (phone) where phone is not null;

create table public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  customer_id uuid references public.trx_customers(id) on update cascade on delete set null,
  status text not null default 'pending',
  payment_status text not null default 'unpaid',
  payment_method text,
  shipping_method text not null,
  subtotal numeric not null,
  shipping_cost numeric not null default 0,
  discount_amount numeric not null default 0,
  total_amount numeric not null,
  customer_name text not null,
  customer_phone text not null,
  shipping_name text not null,
  shipping_phone text not null,
  shipping_address text not null,
  notes text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  request_hash text,
  whatsapp_confirmation_status text not null default 'pending',
  whatsapp_confirmation_wamid text,
  whatsapp_flow_status text not null default 'not_started',
  whatsapp_last_error text,
  whatsapp_confirmed_at timestamptz,
  constraint trx_orders_customer_name_nonempty check (length(trim(customer_name)) > 0),
  constraint trx_orders_customer_phone_nonempty check (length(trim(customer_phone)) > 0),
  constraint trx_orders_discount_nonnegative check (discount_amount >= 0 and discount_amount <= subtotal),
  constraint trx_orders_idempotency_key_key unique (idempotency_key),
  constraint trx_orders_order_number_key unique (order_number),
  constraint trx_orders_payment_status_check check (payment_status in ('unpaid','pending','paid','failed','partially_refunded','refunded')),
  constraint trx_orders_request_hash_format_check check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$'),
  constraint trx_orders_shipping_address_nonempty check (length(trim(shipping_address)) > 0),
  constraint trx_orders_shipping_cost_nonnegative check (shipping_cost >= 0),
  constraint trx_orders_shipping_method_nonempty check (length(trim(shipping_method)) > 0),
  constraint trx_orders_shipping_name_nonempty check (length(trim(shipping_name)) > 0),
  constraint trx_orders_shipping_phone_nonempty check (length(trim(shipping_phone)) > 0),
  constraint trx_orders_status_check check (status in ('pending','confirmed','processing','shipped','delivered','cancelled','completed')),
  constraint trx_orders_subtotal_nonnegative check (subtotal >= 0),
  constraint trx_orders_total_consistent check (total_amount = ((subtotal + shipping_cost) - discount_amount)),
  constraint trx_orders_total_nonnegative check (total_amount >= 0),
  constraint trx_orders_whatsapp_confirmation_status_check check (whatsapp_confirmation_status in ('pending','queued','sent','delivered','read','failed','confirmed','rejected')),
  constraint trx_orders_whatsapp_flow_status_check check (whatsapp_flow_status in ('not_started','sent','opened','submitted','confirmed','rejected','failed'))
);
create index trx_orders_created_at_idx on public.trx_orders (created_at);
create index trx_orders_customer_id_idx on public.trx_orders (customer_id);
create index trx_orders_payment_status_idx on public.trx_orders (payment_status);
create index trx_orders_status_created_at_idx on public.trx_orders (status, created_at);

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

create or replace function public.trx_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;
create trigger trg_trx_customers_updated_at before update on public.trx_customers
  for each row execute function public.trx_set_updated_at();
create trigger trg_trx_orders_updated_at before update on public.trx_orders
  for each row execute function public.trx_set_updated_at();

alter table public.trx_customers enable row level security;
alter table public.trx_orders enable row level security;
alter table public.trx_whatsapp_messages enable row level security;
alter table public.trx_whatsapp_login_sessions enable row level security;
alter table public.trx_whatsapp_registration_sessions enable row level security;
create policy trx_customers_backend_only on public.trx_customers
  to service_role using (true) with check (true);
create policy trx_orders_backend_only on public.trx_orders
  to service_role using (true) with check (true);

grant select, insert, update, delete on public.trx_customers, public.trx_orders,
  public.trx_whatsapp_login_sessions, public.trx_whatsapp_registration_sessions
  to service_role;
grant select, insert, update, delete on public.trx_whatsapp_messages to anon, authenticated, service_role;
),
  constraint trx_customers_phone_nonempty check (phone is null or length(trim(phone)) > 0)
);
create unique index trx_customers_email_lower_uidx on public.trx_customers (lower(email)) where email is not null;
create index trx_customers_phone_idx on public.trx_customers (phone);
create unique index trx_customers_phone_unique on public.trx_customers (phone) where phone is not null;

create table public.trx_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null,
  customer_id uuid references public.trx_customers(id) on update cascade on delete set null,
  status text not null default 'pending',
  payment_status text not null default 'unpaid',
  payment_method text,
  shipping_method text not null,
  subtotal numeric not null,
  shipping_cost numeric not null default 0,
  discount_amount numeric not null default 0,
  total_amount numeric not null,
  customer_name text not null,
  customer_phone text not null,
  shipping_name text not null,
  shipping_phone text not null,
  shipping_address text not null,
  notes text,
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  request_hash text,
  whatsapp_confirmation_status text not null default 'pending',
  whatsapp_confirmation_wamid text,
  whatsapp_flow_status text not null default 'not_started',
  whatsapp_last_error text,
  whatsapp_confirmed_at timestamptz,
  constraint trx_orders_customer_name_nonempty check (length(trim(customer_name)) > 0),
  constraint trx_orders_customer_phone_nonempty check (length(trim(customer_phone)) > 0),
  constraint trx_orders_discount_nonnegative check (discount_amount >= 0 and discount_amount <= subtotal),
  constraint trx_orders_idempotency_key_key unique (idempotency_key),
  constraint trx_orders_order_number_key unique (order_number),
  constraint trx_orders_payment_status_check check (payment_status in ('unpaid','pending','paid','failed','partially_refunded','refunded')),
  constraint trx_orders_request_hash_format_check check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$'),
  constraint trx_orders_shipping_address_nonempty check (length(trim(shipping_address)) > 0),
  constraint trx_orders_shipping_cost_nonnegative check (shipping_cost >= 0),
  constraint trx_orders_shipping_method_nonempty check (length(trim(shipping_method)) > 0),
  constraint trx_orders_shipping_name_nonempty check (length(trim(shipping_name)) > 0),
  constraint trx_orders_shipping_phone_nonempty check (length(trim(shipping_phone)) > 0),
  constraint trx_orders_status_check check (status in ('pending','confirmed','processing','shipped','delivered','cancelled','completed')),
  constraint trx_orders_subtotal_nonnegative check (subtotal >= 0),
  constraint trx_orders_total_consistent check (total_amount = ((subtotal + shipping_cost) - discount_amount)),
  constraint trx_orders_total_nonnegative check (total_amount >= 0),
  constraint trx_orders_whatsapp_confirmation_status_check check (whatsapp_confirmation_status in ('pending','queued','sent','delivered','read','failed','confirmed','rejected')),
  constraint trx_orders_whatsapp_flow_status_check check (whatsapp_flow_status in ('not_started','sent','opened','submitted','confirmed','rejected','failed'))
);
create index trx_orders_created_at_idx on public.trx_orders (created_at);
create index trx_orders_customer_id_idx on public.trx_orders (customer_id);
create index trx_orders_payment_status_idx on public.trx_orders (payment_status);
create index trx_orders_status_created_at_idx on public.trx_orders (status, created_at);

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

create or replace function public.trx_set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$function$;
create trigger trg_trx_customers_updated_at before update on public.trx_customers
  for each row execute function public.trx_set_updated_at();
create trigger trg_trx_orders_updated_at before update on public.trx_orders
  for each row execute function public.trx_set_updated_at();

alter table public.trx_customers enable row level security;
alter table public.trx_orders enable row level security;
alter table public.trx_whatsapp_messages enable row level security;
alter table public.trx_whatsapp_login_sessions enable row level security;
alter table public.trx_whatsapp_registration_sessions enable row level security;
create policy trx_customers_backend_only on public.trx_customers
  to service_role using (true) with check (true);
create policy trx_orders_backend_only on public.trx_orders
  to service_role using (true) with check (true);

grant select, insert, update, delete on public.trx_customers, public.trx_orders,
  public.trx_whatsapp_login_sessions, public.trx_whatsapp_registration_sessions
  to service_role;
grant select, insert, update, delete on public.trx_whatsapp_messages to anon, authenticated, service_role;
