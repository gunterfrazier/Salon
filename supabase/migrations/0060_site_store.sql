-- Buildout Release 2: the salon website and the native online store.
--
--   * Product photos for the store, POS tiles and screens.
--   * Public stylist profiles: specialties, and a switch to hide a profile.
--   * Portfolio stories: a featured look with its goal, approach and aftercare,
--     a named stylist, a service to book and the products used. A story is only
--     public while the client's written OK is on record; withdrawing it takes
--     the story down (the app also deletes the photos).
--   * Pickup orders from the online store: stock is reserved when the order is
--     placed (two buyers can't take the last one), paid in the salon at pickup,
--     and released when an order is cancelled or its hold expires.

create table if not exists public.product_photos (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  path text not null,
  alt text check (alt is null or length(alt) <= 140),
  sort int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists product_photos_product on public.product_photos (product_id, sort, created_at);
alter table public.product_photos enable row level security;
grant all on public.product_photos to service_role;

alter table public.staff add column if not exists specialties text[] not null default '{}';
alter table public.staff add column if not exists profile_public boolean not null default true;
alter table public.staff drop constraint if exists staff_specialties_check;
alter table public.staff add constraint staff_specialties_check check (cardinality(specialties) <= 8);

create table if not exists public.portfolio_stories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title text not null check (length(title) between 1 and 100),
  subtitle text check (subtitle is null or length(subtitle) <= 160),
  staff_id uuid references public.staff(id) on delete set null,
  service_id uuid references public.services(id) on delete set null,
  goal text check (goal is null or length(goal) <= 600),
  approach text check (approach is null or length(approach) <= 1200),
  aftercare text check (aftercare is null or length(aftercare) <= 600),
  before_path text,
  after_path text not null,
  product_ids uuid[] not null default '{}',
  -- The client whose hair it is, and their OK for public use.
  client_id uuid references public.clients(id) on delete set null,
  consent_at timestamptz,
  consent_note text check (consent_note is null or length(consent_note) <= 300),
  consent_withdrawn_at timestamptz,
  published_at timestamptz,
  created_by uuid references public.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Published only with the client's OK on record and not withdrawn.
  check (published_at is null or (consent_at is not null and consent_withdrawn_at is null))
);
create unique index if not exists portfolio_stories_slug on public.portfolio_stories (business_id, slug);
create index if not exists portfolio_stories_public on public.portfolio_stories (business_id, published_at desc) where published_at is not null;
alter table public.portfolio_stories enable row level security;
grant all on public.portfolio_stories to service_role;

create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{6}$'),
  customer_name text not null check (length(customer_name) between 1 and 80),
  phone text check (phone is null or length(phone) <= 30),
  email text check (email is null or length(email) <= 254),
  status text not null default 'reserved' check (status in ('reserved', 'ready', 'picked_up', 'cancelled')),
  total_cents int not null check (total_cents >= 0),
  expires_at timestamptz not null,
  -- Where the buyer came from (a portfolio story, a stylist profile…), for tracking.
  source text check (source is null or length(source) <= 120),
  sale_id uuid,
  ready_at timestamptz,
  picked_up_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (phone is not null or email is not null)
);
create unique index if not exists shop_orders_code on public.shop_orders (business_id, code);
create index if not exists shop_orders_open on public.shop_orders (business_id, status, created_at desc);
alter table public.shop_orders enable row level security;
create policy shop_orders_read on public.shop_orders for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.shop_orders to authenticated;
grant all on public.shop_orders to service_role;

create table if not exists public.shop_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.shop_orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  name text not null,
  qty int not null check (qty between 1 and 20),
  price_cents int not null check (price_cents >= 0)
);
create index if not exists shop_order_lines_order on public.shop_order_lines (order_id);
create index if not exists shop_order_lines_product on public.shop_order_lines (product_id);
alter table public.shop_order_lines enable row level security;
grant all on public.shop_order_lines to service_role;

-- Units held by open pickup orders (reserved or ready, hold not expired).
create or replace function public.reserved_qty(p_product uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.qty), 0)
  from shop_order_lines l join shop_orders o on o.id = l.order_id
  where l.product_id = p_product and o.status in ('reserved', 'ready') and o.expires_at > now()
$$;

/*
 * Place a pickup order from the online store.
 * p = {business_id, code, customer_name, phone, email, source, hold_days, items: [{product_id, qty}]}
 * Locks each product row, so two buyers can't both take the last unit. Prices
 * come from the catalog, never from the buyer. Returns the order id.
 */
create or replace function public.place_pickup_order(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  biz uuid := (p->>'business_id')::uuid;
  oid uuid := gen_random_uuid();
  item jsonb;
  prod record;
  want int;
  total int := 0;
  hold int := least(greatest(coalesce((p->>'hold_days')::int, 3), 1), 14);
begin
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 or jsonb_array_length(p->'items') > 20 then
    raise exception 'Add between 1 and 20 products' using errcode = '22023';
  end if;
  insert into shop_orders (id, business_id, code, customer_name, phone, email, source, total_cents, expires_at)
  values (oid, biz, p->>'code', p->>'customer_name', nullif(p->>'phone', ''), nullif(p->>'email', ''), nullif(p->>'source', ''), 0, now() + make_interval(days => hold));
  -- Lock in a fixed order so two orders for the same products don't deadlock.
  for item in select value from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    want := (item->>'qty')::int;
    if want is null or want < 1 or want > 20 then
      raise exception 'Check the quantities' using errcode = '22023';
    end if;
    select id, name, brand, variant_label, price_cents, on_hand into prod
    from products
    where id = (item->>'product_id')::uuid and business_id = biz and not archived and storefront_listed
      and coalesce(catalog_type, 'retail') <> 'professional' and price_cents is not null
    for update;
    if not found then
      raise exception 'A product is no longer for sale' using errcode = 'P0002';
    end if;
    if prod.on_hand - reserved_qty(prod.id) < want then
      raise exception 'Only % left of %', greatest(floor(prod.on_hand - reserved_qty(prod.id)), 0), prod.name using errcode = '23514';
    end if;
    insert into shop_order_lines (order_id, product_id, name, qty, price_cents)
    values (oid, prod.id, trim(concat_ws(' ', prod.brand, prod.name, prod.variant_label)), want, prod.price_cents);
    total := total + want * prod.price_cents;
  end loop;
  update shop_orders set total_cents = total where id = oid;
  return oid;
end;
$$;
revoke all on function public.place_pickup_order(jsonb) from public, anon, authenticated;
grant execute on function public.place_pickup_order(jsonb) to service_role;

/*
 * Picked up and paid in the salon: records the retail sale (stock and money,
 * through quick_sale) and closes the order, together.
 */
create or replace function public.complete_pickup(p_order uuid, p_business uuid, p_method text, p_reference text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  o record;
  sale uuid;
begin
  select * into o from shop_orders where id = p_order and business_id = p_business for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status not in ('reserved', 'ready') then raise exception 'This order is already closed' using errcode = '23514'; end if;
  sale := quick_sale(jsonb_build_object(
    'business_id', p_business,
    'client_id', null,
    'items', (select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'price_cents', price_cents)) from shop_order_lines where order_id = p_order),
    'payment', jsonb_build_object('method', p_method, 'reference', coalesce(p_reference, 'Online order ' || o.code))
  ));
  update shop_orders set status = 'picked_up', picked_up_at = now(), sale_id = sale where id = p_order;
  return sale;
end;
$$;
revoke all on function public.complete_pickup(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.complete_pickup(uuid, uuid, text, text) to service_role;
