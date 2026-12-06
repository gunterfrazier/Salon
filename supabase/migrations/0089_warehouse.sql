-- Hairvana warehouse (Chairvana HQ, Release 5): stock by bin and lot with
-- expiration dates, reorder points, purchase orders to vendors and receiving,
-- stock taken out oldest-expiring first when orders ship, shipping labels,
-- and a lot lookup for recalls. Server-only, like the rest of Hairvana.

alter table public.hv_variants
  add column if not exists reorder_point int check (reorder_point is null or reorder_point >= 0),
  add column if not exists reorder_qty int check (reorder_qty is null or reorder_qty > 0),
  add column if not exists default_bin text not null default '';

create table if not exists public.hv_lots (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.hv_variants(id) on delete cascade,
  lot text not null default '',
  expires_on date,
  bin text not null default '',
  on_hand int not null default 0 check (on_hand >= 0),
  received_at timestamptz not null default now()
);
create index if not exists hv_lots_variant on public.hv_lots (variant_id, expires_on nulls last, received_at);
create index if not exists hv_lots_lot on public.hv_lots (lot) where lot <> '';

create table if not exists public.hv_pos (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 7001) unique,
  vendor_id uuid not null references public.hv_vendors(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'received', 'cancelled')),
  expected_on date,
  note text not null default '',
  created_by uuid references public.hq_staff(id) on delete set null,
  sent_at timestamptz,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hv_po_lines (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.hv_pos(id) on delete cascade,
  variant_id uuid not null references public.hv_variants(id) on delete restrict,
  qty int not null check (qty between 1 and 100000),
  cost_cents int not null default 0 check (cost_cents >= 0),
  received_qty int not null default 0 check (received_qty >= 0),
  unique (po_id, variant_id)
);

create table if not exists public.hv_stock_moves (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.hv_variants(id) on delete cascade,
  lot_id uuid references public.hv_lots(id) on delete set null,
  change int not null,
  reason text not null check (reason in ('receive', 'ship', 'adjust', 'count', 'return', 'damage')),
  order_id uuid references public.hv_orders(id) on delete set null,
  po_id uuid references public.hv_pos(id) on delete set null,
  note text not null default '',
  by_name text not null default '',
  at timestamptz not null default now()
);
create index if not exists hv_stock_moves_variant on public.hv_stock_moves (variant_id, at desc);
create index if not exists hv_stock_moves_order on public.hv_stock_moves (order_id) where order_id is not null;

alter table public.hv_orders
  add column if not exists stock_taken_at timestamptz,
  add column if not exists label_url text,
  add column if not exists label_cost_cents int,
  add column if not exists shipment_id text;

alter table public.hv_settings
  add column if not exists ship_from jsonb,
  add column if not exists box_oz int not null default 8 check (box_oz >= 0);

do $$
declare t text;
begin
  foreach t in array array['hv_lots', 'hv_pos', 'hv_po_lines', 'hv_stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Takes an order's stock out of the warehouse, oldest-expiring lot first, once.
-- Lines short on stock are taken as far as they go and reported back.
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
  for l in select variant_id, sum(qty)::int as qty, min(sku) as sku from hv_order_lines where order_id = p_order and variant_id is not null group by variant_id loop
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
