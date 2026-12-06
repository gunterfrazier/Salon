-- Hairvana Release 6: vendor drop-ship for supply orders (a no-login link for
-- vendors to enter tracking), local delivery routes with a driver view and
-- proof of delivery, and returns with salon credits. Server-only.

-- Products a vendor ships straight to the salon.
alter table public.hv_products add column if not exists fulfilled_by text not null default 'warehouse' check (fulfilled_by in ('warehouse', 'vendor'));

create table if not exists public.hv_vendor_shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.hv_orders(id) on delete cascade,
  vendor_id uuid not null references public.hv_vendors(id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'sent' check (status in ('sent', 'shipped', 'cancelled')),
  carrier text not null default '',
  tracking text not null default '',
  vendor_note text not null default '',
  sent_at timestamptz not null default now(),
  due_by date,
  shipped_at timestamptz,
  unique (order_id, vendor_id)
);

-- Local delivery routes.
create table if not exists public.hv_routes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 60),
  -- 0 = Sunday … 6 = Saturday
  weekdays int[] not null default '{}',
  driver_id uuid references public.hq_staff(id) on delete set null,
  cutoff text not null default '12:00' check (cutoff ~ '^\d{2}:\d{2}$'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.hv_accounts add column if not exists route_id uuid references public.hv_routes(id) on delete set null;
alter table public.hv_accounts add column if not exists route_stop int not null default 0;

alter table public.hv_orders
  add column if not exists delivery_on date,
  add column if not exists delivered_to text not null default '',
  add column if not exists delivery_photo text,
  add column if not exists delivery_signature text,
  add column if not exists delivery_note text not null default '',
  add column if not exists credit_cents int not null default 0 check (credit_cents >= 0);

-- Returns (RMAs) and credits on a salon's supply account.
create table if not exists public.hv_returns (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 901) unique,
  order_id uuid not null references public.hv_orders(id) on delete restrict,
  business_id uuid not null references public.businesses(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested', 'approved', 'rejected', 'received', 'closed')),
  reason text not null check (reason in ('damaged', 'wrong_item', 'missing', 'defective', 'not_needed', 'other')),
  salon_note text not null default '',
  photo_path text,
  send_back boolean not null default true,
  return_label_url text,
  return_tracking text not null default '',
  hq_note text not null default '',
  credit_cents int not null default 0 check (credit_cents >= 0),
  requested_by text not null default '',
  requested_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hv_returns_status on public.hv_returns (status, created_at);

create table if not exists public.hv_return_lines (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.hv_returns(id) on delete cascade,
  order_line_id uuid not null references public.hv_order_lines(id) on delete restrict,
  qty int not null check (qty between 1 and 999),
  -- What happened when it came back.
  outcome text check (outcome in ('restock', 'write_off', 'to_vendor'))
);

create table if not exists public.hv_credits (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  -- Positive adds credit; negative uses it.
  change_cents int not null check (change_cents <> 0),
  reason text not null default '',
  return_id uuid references public.hv_returns(id) on delete set null,
  order_id uuid references public.hv_orders(id) on delete set null,
  by_name text not null default '',
  at timestamptz not null default now()
);
create index if not exists hv_credits_business on public.hv_credits (business_id, at desc);

do $$
declare t text;
begin
  foreach t in array array['hv_vendor_shipments', 'hv_routes', 'hv_returns', 'hv_return_lines', 'hv_credits'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Vendor-shipped products don't leave our warehouse.
create or replace function public.hv_take_order_stock(p_order uuid, p_by text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  o hv_orders%rowtype;
  l record;
  lt record;
  need int;
  take int;
  short jsonb := '[]'::jsonb;
begin
  select * into o from hv_orders where id = p_order for update;
  if not found then raise exception 'order not found'; end if;
  if o.stock_taken_at is not null then return '[]'::jsonb; end if;
  for l in
    select ol.variant_id, sum(ol.qty)::int as qty, min(ol.sku) as sku
    from hv_order_lines ol
    join hv_variants v on v.id = ol.variant_id
    join hv_products p on p.id = v.product_id
    where ol.order_id = p_order and p.fulfilled_by = 'warehouse'
    group by ol.variant_id
  loop
    need := l.qty;
    for lt in select id, on_hand from hv_lots where variant_id = l.variant_id and on_hand > 0 order by expires_on nulls last, received_at for update loop
      exit when need = 0;
      take := least(need, lt.on_hand);
      update hv_lots set on_hand = on_hand - take where id = lt.id;
      insert into hv_stock_moves (variant_id, lot_id, change, reason, order_id, by_name) values (l.variant_id, lt.id, -take, 'ship', p_order, coalesce(p_by, ''));
      need := need - take;
    end loop;
    if need > 0 then short := short || jsonb_build_object('sku', l.sku, 'short', need); end if;
  end loop;
  update hv_orders set stock_taken_at = now() where id = p_order;
  return short;
end;
$$;
revoke all on function public.hv_take_order_stock(uuid, text) from public, anon, authenticated;
grant execute on function public.hv_take_order_stock(uuid, text) to service_role;
