-- Existing listings and orders keep their pickup defaults.
alter table public.products add column storefront_delivery text not null default 'pickup'
  check (storefront_delivery in ('pickup', 'shipping', 'both'));

alter table public.businesses add column stripe_store_account_id text
  check (stripe_store_account_id ~ '^acct_[A-Za-z0-9]+$');
create unique index stripe_store_account_unique on public.businesses (stripe_store_account_id)
  where stripe_store_account_id is not null;

alter table public.shop_orders
  add column fulfillment text not null default 'pickup' check (fulfillment in ('pickup', 'shipping')),
  add column shipping_address jsonb,
  add column shipping_cents int not null default 0 check (shipping_cents >= 0),
  add column sales_tax_cents int not null default 0 check (sales_tax_cents >= 0),
  add column payment_status text not null default 'at_pickup' check (payment_status in ('at_pickup', 'awaiting', 'paid', 'refund_review')),
  add column paid_at timestamptz,
  add column shipped_at timestamptz,
  add column tracking text check (tracking is null or length(tracking) <= 120),
  add column stripe_account text,
  add column checkout_session_id text unique,
  add column payment_intent_id text unique,
  add column refunded_cents int not null default 0 check (refunded_cents >= 0),
  add column checkout_request_id uuid;
alter table public.shop_orders drop constraint shop_orders_status_check;
alter table public.shop_orders add constraint shop_orders_status_check
  check (status in ('reserved', 'ready', 'picked_up', 'shipped', 'cancelled'));
create unique index shop_orders_checkout_request on public.shop_orders (business_id, checkout_request_id)
  where checkout_request_id is not null;

-- Addresses, buyer contact details and provider references are served through authorized server routes.
revoke select on public.shop_orders from authenticated;
alter type payment_kind add value if not exists 'shipping';
alter type payment_kind add value if not exists 'sales_tax';

create or replace function public.reserved_qty(p_product uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.qty), 0)
  from shop_order_lines l join shop_orders o on o.id = l.order_id
  where l.product_id = p_product and o.status in ('reserved', 'ready')
    and ((o.payment_status = 'at_pickup' and o.expires_at > now())
      or (o.payment_status = 'awaiting' and (o.checkout_session_id is not null or o.expires_at > now())))
$$;
-- One batch for storefront stock, using the same hold rule as checkout.
create or replace function public.shop_reserved_stock(p_products uuid[])
returns table (product_id uuid, quantity numeric)
language sql stable security definer set search_path = public as $$
  select p, reserved_qty(p) from unnest(p_products) p
$$;
revoke all on function public.shop_reserved_stock(uuid[]) from public, anon, authenticated;
grant execute on function public.shop_reserved_stock(uuid[]) to service_role;

create or replace function public.place_pickup_order(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  biz uuid := (p->>'business_id')::uuid;
  oid uuid := gen_random_uuid();
  item jsonb;
  prod record;
  want int;
  total int := 0;
  unit_price int;
  discount_percent int;
  special_group text;
  request_id uuid := (p->>'request_id')::uuid;
  delivery text := coalesce(p->>'fulfillment', 'pickup');
  tender text := coalesce(p->>'payment_choice', 'at_pickup');
  address jsonb := p->'shipping_address';
  conf jsonb;
  pickup_payment text;
  connected text;
  hold int;
  shipping int := 0;
  units int := 0;
begin
  if request_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(biz::text || ':' || request_id::text, 0));
    select id into oid from shop_orders where business_id = biz and checkout_request_id = request_id;
    if found then return oid; end if;
    oid := gen_random_uuid();
  end if;

  select coalesce(store_settings->'checkout', '{}'::jsonb), stripe_store_account_id
    into conf, connected from businesses where id = biz for share;
  pickup_payment := coalesce(conf->>'pickupPayment', 'at_pickup');
  hold := least(greatest(coalesce((conf->>'holdDays')::int, 3), 1), 30);
  if delivery not in ('pickup', 'shipping') then
    raise exception 'Delivery options changed' using errcode = '23514';
  end if;
  if delivery = 'shipping' then
    if conf->>'shippingEnabled' is distinct from 'true' or address is null or jsonb_typeof(address) <> 'object'
       or address->>'country' is distinct from 'US' or nullif(address->>'line1', '') is null
       or nullif(address->>'city', '') is null or coalesce(address->>'state', '') !~ '^[A-Z]{2}$'
       or coalesce(address->>'postal_code', '') !~ '^[0-9]{5}(-[0-9]{4})?$' then
      raise exception 'Delivery options changed' using errcode = '23514';
    end if;
  else
    address := null;
  end if;
  if tender not in ('at_pickup', 'online')
     or (delivery = 'shipping' and tender <> 'online')
     or (delivery = 'pickup' and ((tender = 'at_pickup' and pickup_payment = 'online')
                             or (tender = 'online' and pickup_payment = 'at_pickup')))
     or (tender = 'online' and (connected is null or connected is distinct from p->>'stripe_account')) then
    raise exception 'Payment options changed' using errcode = '23514';
  end if;

  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 or jsonb_array_length(p->'items') > 20 then
    raise exception 'Add between 1 and 20 products' using errcode = '22023';
  end if;
  select special->>'group', (special->>'percent')::int into special_group, discount_percent
  from (
    select store_settings #> '{merchandising,retailOffer}' as special,
           to_char(now() at time zone timezone, 'YYYY-MM-DD') as today
    from businesses where id = biz
  ) settings
  where delivery = 'pickup' and today between special->>'startsOn' and special->>'endsOn'
    and special->>'percent' ~ '^([1-9]|[1-8][0-9]|90)$'
    and nullif(special->>'group', '') is not null;

  insert into shop_orders (id, business_id, code, customer_name, phone, email, source, total_cents, expires_at,
                           fulfillment, shipping_address, payment_status, stripe_account, checkout_request_id)
  values (oid, biz, p->>'code', p->>'customer_name', nullif(p->>'phone', ''), nullif(p->>'email', ''),
          nullif(p->>'source', ''), 0, case when tender = 'online' then now() + interval '40 minutes'
            else now() + make_interval(days => hold) end,
          delivery, address, case when tender = 'online' then 'awaiting' else 'at_pickup' end,
          case when tender = 'online' then connected end, request_id);
  -- Lock in a fixed order so two orders for the same products don't deadlock.
  for item in select value from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    want := (item->>'qty')::int;
    if want is null or want < 1 or want > 20 then
      raise exception 'Check the quantities' using errcode = '22023';
    end if;
    select id, name, brand, variant_label, price_cents, on_hand, catalog_group, storefront_delivery into prod
    from products
    where id = (item->>'product_id')::uuid and business_id = biz and not archived and storefront_listed
      and coalesce(catalog_type, 'retail') <> 'professional' and price_cents is not null
    for update;
    if not found then
      raise exception 'A product is no longer for sale' using errcode = 'P0002';
    end if;
    if prod.storefront_delivery not in (delivery, 'both') then
      raise exception 'Delivery options changed' using errcode = '23514';
    end if;
    if prod.on_hand - reserved_qty(prod.id) < want then
      raise exception 'Only % left of %', greatest(floor(prod.on_hand - reserved_qty(prod.id)), 0), prod.name using errcode = '23514';
    end if;
    unit_price := prod.price_cents;
    if discount_percent is not null and prod.catalog_group = special_group then
      unit_price := unit_price - round(unit_price::numeric * discount_percent / 100)::int;
    end if;
    insert into shop_order_lines (order_id, product_id, name, qty, price_cents)
    values (oid, prod.id, trim(concat_ws(' ', prod.brand, prod.name, prod.variant_label)), want, unit_price);
    total := total + want * unit_price;
    units := units + want;
  end loop;
  if delivery = 'shipping' then
    shipping := coalesce((conf->>'shippingBaseCents')::int, 0)
              + coalesce((conf->>'shippingExtraCents')::int, 0) * (units - 1);
  end if;
  if p->>'expected_total' is not null and (p->>'expected_total')::int <> total + shipping then
    raise exception 'Pickup price changed' using errcode = '23514';
  end if;
  update shop_orders set total_cents = total + shipping, shipping_cents = shipping where id = oid;
  return oid;
end;
$$;
revoke all on function public.place_pickup_order(jsonb) from public, anon, authenticated;
grant execute on function public.place_pickup_order(jsonb) to service_role;

create or replace function public.stock_move(p jsonb)
returns numeric
language plpgsql
security invoker
set search_path = public
as $$
declare
  prod products%rowtype;
  delta numeric;
  after numeric;
  held numeric;
begin
  select * into prod from products where id = (p->>'product_id')::uuid for update;
  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  if p->>'reason' = 'count' then
    if (p->>'count')::numeric < 0 then
      raise exception 'Count can''t be negative' using errcode = '22023';
    end if;
    delta := (p->>'count')::numeric - prod.on_hand;
  else
    delta := (p->>'change')::numeric;
  end if;
  if p->>'reason' = 'sold' and delta < 0 then
    held := reserved_qty(prod.id);
    if held > 0 and prod.on_hand + delta < held then
      raise exception 'Some of this product is reserved for online orders' using errcode = '23514';
    end if;
  end if;
  update products set on_hand = on_hand + delta where id = prod.id returning on_hand into after;
  insert into stock_moves (business_id, product_id, change, on_hand_after, reason, amount, unit, appointment_id, client_id, formula_id, note)
  values (prod.business_id, prod.id, delta, after, p->>'reason', (p->>'amount')::numeric, p->>'unit',
          (p->>'appointment_id')::uuid, (p->>'client_id')::uuid, (p->>'formula_id')::uuid, nullif(p->>'note', ''));
  return after;
end;
$$;

-- Finalize a paid order exactly once, even if the redirect and Stripe webhook arrive together.
create or replace function public.record_store_payment(
  p_order uuid, p_account text, p_session text, p_intent text, p_total int, p_tax int
) returns void language plpgsql security definer set search_path = public as $$
declare
  o shop_orders%rowtype;
  sale uuid := gen_random_uuid();
  merchandise int;
begin
  select * into o from shop_orders where id = p_order and stripe_account = p_account
    and checkout_session_id = p_session for update;
  if not found then raise exception 'Unknown store checkout' using errcode = 'P0002'; end if;
  if o.payment_status in ('paid', 'refund_review') then return; end if;
  if o.status <> 'reserved' or o.payment_status <> 'awaiting' or p_tax is null or p_tax < 0
     or p_total is distinct from o.total_cents + p_tax or (p_total > 0 and p_intent is null) then
    raise exception 'Shop payment does not match the order' using errcode = '23514';
  end if;
  perform id from products where id in (select product_id from shop_order_lines where order_id = o.id)
    order by id for update;
  update shop_orders set payment_status = 'paid', paid_at = now(), sale_id = sale,
    payment_intent_id = p_intent, sales_tax_cents = p_tax, total_cents = p_total where id = o.id;
  merchandise := record_sale_items(o.business_id, sale, null, null, (
    select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'price_cents', price_cents)
      order by product_id) from shop_order_lines where order_id = o.id
  ));
  insert into payments (business_id, kind, method, amount_cents, status, stripe_payment_intent_id, external_reference, note)
    select o.business_id, x.kind::payment_kind, 'card', x.cents, 'succeeded', p_intent, p_session, 'sale:' || sale::text
    from (values ('retail', merchandise), ('shipping', o.shipping_cents), ('sales_tax', p_tax)) x(kind, cents)
    where x.cents > 0;
end;
$$;
revoke all on function public.record_store_payment(uuid, text, text, text, int, int) from public, anon, authenticated;
grant execute on function public.record_store_payment(uuid, text, text, text, int, int) to service_role;

-- Full refunds reverse each ledger category. Partial refunds stop fulfillment for review.
create or replace function public.record_store_refund(p_account text, p_intent text, p_total int)
returns void language plpgsql security definer set search_path = public as $$
declare
  o shop_orders%rowtype;
begin
  select * into o from shop_orders where stripe_account = p_account and payment_intent_id = p_intent for update;
  if not found or p_total <= o.refunded_cents or p_total > o.total_cents then return; end if;
  update shop_orders set payment_status = 'refund_review', refunded_cents = p_total where id = o.id;
  if p_total = o.total_cents then
    insert into payments (business_id, kind, method, amount_cents, status, stripe_payment_intent_id, external_reference, note)
      select o.business_id, p.kind, 'card', -p.amount_cents, 'succeeded', p_intent, p.external_reference, 'Store refund ' || o.code
      from payments p where p.business_id = o.business_id and p.note = 'sale:' || o.sale_id::text;
  end if;
end;
$$;
revoke all on function public.record_store_refund(text, text, int) from public, anon, authenticated;
grant execute on function public.record_store_refund(text, text, int) to service_role;

-- A prepaid pickup only changes fulfillment. A pay-at-pickup sale records money once.
create or replace function public.complete_pickup(p_order uuid, p_business uuid, p_method text, p_reference text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o shop_orders%rowtype;
  sale uuid;
begin
  select * into o from shop_orders where id = p_order and business_id = p_business and fulfillment = 'pickup' for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('reserved', 'ready') then raise exception 'This order is already closed' using errcode = '23514'; end if;
  if o.payment_status not in ('paid', 'at_pickup') then raise exception 'Check the online payment before handing over the order' using errcode = '23514'; end if;
  if o.payment_status = 'at_pickup' and o.expires_at <= now() then raise exception 'This hold has expired' using errcode = '23514'; end if;
  if o.payment_status = 'at_pickup' and p_method not in ('cash', 'venmo_direct', 'cash_app_direct', 'zelle', 'paypal_me', 'apple_cash', 'other') then
    raise exception 'Pick how the customer paid' using errcode = '22023';
  end if;
  if o.payment_status = 'at_pickup' and p_method is null then raise exception 'Pick how the customer paid' using errcode = '22023'; end if;
  perform id from products where id in (select product_id from shop_order_lines where order_id = o.id)
    order by id for update;
  update shop_orders set status = 'picked_up', picked_up_at = now() where id = p_order;
  if o.payment_status = 'paid' then return o.sale_id; end if;
  sale := quick_sale(jsonb_build_object(
    'business_id', p_business,
    'client_id', null,
    'items', (select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'price_cents', price_cents)
      order by product_id) from shop_order_lines where order_id = p_order),
    'payment', jsonb_build_object('method', p_method, 'reference', coalesce(p_reference, 'Online order ' || o.code))
  ));
  update shop_orders set sale_id = sale, paid_at = now() where id = p_order;
  return sale;
end;
$$;
