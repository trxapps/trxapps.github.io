-- Production delta applied as 20261215013038.
-- Existing trx_customers/trx_products/trx_orders/trx_order_items remain in place.
-- trx_products is intentionally unchanged.

alter table public.trx_orders
  add column if not exists request_hash text;

alter table public.trx_orders
  drop constraint if exists trx_orders_request_hash_format_check;
alter table public.trx_orders
  add constraint trx_orders_request_hash_format_check
  check (request_hash is null or request_hash ~ '^[0-9a-f]{64}$');

alter table public.trx_customers
  drop constraint if exists trx_customers_phone_e164_check;
alter table public.trx_customers
  add constraint trx_customers_phone_e164_check
  check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');

create unique index if not exists trx_customers_phone_unique
  on public.trx_customers (phone)
  where phone is not null;

CREATE OR REPLACE FUNCTION public.trx_create_order(p_order jsonb, p_items jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_customer_name text;
  v_customer_phone text;
  v_shipping_name text;
  v_shipping_phone text;
  v_shipping_address text;
  v_shipping_method text;
  v_payment_method text;
  v_notes text;
  v_hash text;
  v_existing public.trx_orders%rowtype;
  v_order public.trx_orders%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.trx_products%rowtype;
  v_product_id text;
  v_qty integer;
  v_unit_price numeric;
  v_line_total numeric;
  v_subtotal numeric := 0;
  v_shipping_cost numeric := 52;
  v_seen text[] := array[]::text[];
begin
  if p_order is null or jsonb_typeof(p_order) <> 'object'
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception using errcode = '22023', message = 'INVALID_REQUEST';
  end if;

  if p_idempotency_key is null
     or length(btrim(p_idempotency_key)) < 8
     or length(p_idempotency_key) > 128
     or p_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception using errcode = '22023', message = 'INVALID_IDEMPOTENCY_KEY';
  end if;

  v_customer_name := nullif(btrim(p_order->>'customer_name'), '');
  v_customer_phone := nullif(btrim(p_order->>'customer_phone'), '');
  v_shipping_name := nullif(btrim(p_order->>'shipping_name'), '');
  v_shipping_phone := nullif(btrim(p_order->>'shipping_phone'), '');
  v_shipping_address := nullif(btrim(p_order->>'shipping_address'), '');
  v_shipping_method := lower(nullif(btrim(p_order->>'shipping_method'), ''));
  v_payment_method := lower(nullif(btrim(p_order->>'payment_method'), ''));
  v_notes := nullif(btrim(p_order->>'notes'), '');

  if v_customer_name is null or length(v_customer_name) > 120
     or v_shipping_name is null or length(v_shipping_name) > 120
     or v_shipping_address is null or length(v_shipping_address) > 800
     or v_customer_phone is null or v_customer_phone !~ '^\+[1-9][0-9]{7,14}$'
     or v_shipping_phone is null or v_shipping_phone !~ '^\+[1-9][0-9]{7,14}$'
     or v_shipping_method not in ('standard', 'express')
     or v_payment_method not in ('cash', 'online_banking', 'ewallet', 'qr')
     or (v_notes is not null and length(v_notes) > 500) then
    raise exception using errcode = '22023', message = 'INVALID_REQUEST';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) x
    where jsonb_typeof(x) <> 'object'
       or coalesce(x->>'product_id','') = ''
       or coalesce(x->>'quantity','') !~ '^[0-9]{1,2}$'
  ) then
    raise exception using errcode = '22023', message = 'INVALID_ITEMS';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) x
    where (x->>'quantity')::integer < 1 or (x->>'quantity')::integer > 99
  ) then
    raise exception using errcode = '22023', message = 'INVALID_ITEMS';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) x
    group by x->>'product_id' having count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'DUPLICATE_PRODUCT_ID';
  end if;

  select encode(extensions.digest(convert_to(
    jsonb_build_object(
      'order', jsonb_build_object(
        'customer_name', v_customer_name,
        'customer_phone', v_customer_phone,
        'shipping_name', v_shipping_name,
        'shipping_phone', v_shipping_phone,
        'shipping_address', v_shipping_address,
        'shipping_method', v_shipping_method,
        'payment_method', v_payment_method,
        'notes', v_notes
      ),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'product_id', x->>'product_id',
          'quantity', (x->>'quantity')::integer
        ) order by x->>'product_id')
        from jsonb_array_elements(p_items) x
      ), '[]'::jsonb)
    )::text, 'UTF8'), 'sha256'), 'hex')
  into v_hash;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));

  select * into v_existing
  from public.trx_orders
  where idempotency_key = p_idempotency_key;

  if found then
    if v_existing.request_hash is distinct from v_hash then
      raise exception using errcode = '23505', message = 'IDEMPOTENCY_CONFLICT';
    end if;
    select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at, i.id), '[]'::jsonb)
      into v_items
      from public.trx_order_items i where i.order_id = v_existing.id;
    return jsonb_build_object(
      'order', to_jsonb(v_existing),
      'items', v_items,
      'replayed', true
    );
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := v_item->>'product_id';
    v_qty := (v_item->>'quantity')::integer;

    select * into v_product
    from public.trx_products
    where id = v_product_id
    for share;

    if not found then
      raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
    end if;

    if lower(coalesce(v_product.availability, '')) <> 'in stock' then
      raise exception using errcode = '22023', message = 'PRODUCT_NOT_AVAILABLE';
    end if;

    v_unit_price := coalesce(v_product.sale_price, v_product.price);
    if v_unit_price is null or v_unit_price < 0 then
      raise exception using errcode = '22023', message = 'INVALID_PRODUCT_PRICE';
    end if;

    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_total;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.title,
      'product_color', v_product.color,
      'product_size', v_product.size,
      'product_image', v_product.image_link,
      'quantity', v_qty,
      'unit_price', v_unit_price,
      'line_total', v_line_total
    ));
  end loop;

  insert into public.trx_orders (
    order_number, customer_id, status, payment_status, payment_method,
    shipping_method, subtotal, shipping_cost, discount_amount, total_amount,
    customer_name, customer_phone, shipping_name, shipping_phone,
    shipping_address, notes, idempotency_key, request_hash
  ) values (
    'TRX-' || to_char(now() at time zone 'utc', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    null, 'pending', 'unpaid', v_payment_method,
    v_shipping_method, v_subtotal, v_shipping_cost, 0, v_subtotal + v_shipping_cost,
    v_customer_name, v_customer_phone, v_shipping_name, v_shipping_phone,
    v_shipping_address, v_notes, p_idempotency_key, v_hash
  )
  returning * into v_order;

  insert into public.trx_order_items (
    order_id, product_id, product_name, product_color, product_size,
    product_image, quantity, unit_price, line_total
  )
  select v_order.id,
         (x->>'product_id'),
         x->>'product_name',
         x->>'product_color',
         x->>'product_size',
         x->>'product_image',
         (x->>'quantity')::integer,
         (x->>'unit_price')::numeric,
         (x->>'line_total')::numeric
  from jsonb_array_elements(v_items) x;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', v_items,
    'replayed', false
  );
end;
$function$;

revoke all on function public.trx_create_order(jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.trx_create_order(jsonb, jsonb, text) to service_role;
