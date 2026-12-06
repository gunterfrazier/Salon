-- Hairvana store drop-ship: salons list Hairvana products in their online store
-- at or above the minimum market price (hv_variants.map_cents). The client pays
-- Hairvana; Hairvana ships from its warehouse (or the vendor) and pays the salon
-- the difference after tax, freight and the salon's wholesale cost, on a
-- monthly statement, 30 days after delivery. Server-only.

-- The salon's price for each Hairvana product it lists.
create table if not exists public.hv_store_listings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  variant_id uuid not null references public.hv_variants(id) on delete cascade,
  price_cents int not null check (price_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, variant_id)
);

-- Monthly statements of what Hairvana owes each salon.
create table if not exists public.hv_payouts (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 2001) unique,
  business_id uuid not null references public.businesses(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'paid', 'void')),
  amount_cents int not null,
  period_end date not null,
  method text not null default '' check (method in ('', 'ach', 'check', 'credit', 'other')),
  reference text not null default '',
  paid_at timestamptz,
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists hv_payouts_business on public.hv_payouts (business_id, created_at desc);

-- A store sale is fulfilled as a Hairvana order on the salon's account,
-- shipped to the salon's client and paid for by the client.
alter table public.hv_orders
  add column if not exists channel text not null default 'supply' check (channel in ('supply', 'store')),
  add column if not exists customer jsonb,
  add column if not exists store_code text check (store_code is null or store_code ~ '^[A-Z0-9]{6}$'),
  add column if not exists freight_cents int check (freight_cents is null or freight_cents >= 0),
  add column if not exists wholesale_cents int check (wholesale_cents is null or wholesale_cents >= 0),
  add column if not exists payable_on date,
  add column if not exists share_cents int,
  add column if not exists payout_id uuid references public.hv_payouts(id) on delete set null,
  add column if not exists refund_payout_id uuid references public.hv_payouts(id) on delete set null,
  add column if not exists checkout_expires_at timestamptz;
create index if not exists hv_orders_channel on public.hv_orders (channel, business_id, created_at desc);
create index if not exists hv_orders_payable on public.hv_orders (payable_on) where channel = 'store' and payout_id is null;

-- What the salon pays Hairvana for each unit sold (its wholesale price at the time).
alter table public.hv_order_lines add column if not exists wholesale_cents int check (wholesale_cents is null or wholesale_cents >= 0);

-- What clients pay for shipping on drop-ship orders.
alter table public.hv_settings
  add column if not exists store_ship_cents int not null default 795 check (store_ship_cents >= 0),
  add column if not exists store_free_over_cents int not null default 7500 check (store_free_over_cents >= 0);

do $$
declare t text;
begin
  foreach t in array array['hv_store_listings', 'hv_payouts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
