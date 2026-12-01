-- Buildout Release 4: connected commerce, each part switched on separately.
--
--   * External shop links: a salon lists its own merch site (e.g. print-on-demand). The
--     outside site owns checkout; Chairvana only counts clicks.
--   * Shopify connections: for salons that already sell on Shopify. Shopify stays the
--     system of record for its checkout, orders and taxes. Access tokens are stored
--     encrypted by the app. Webhooks are recorded once each (Shopify retries).
--   * Supplier program: approved supplier items a salon can offer, with a price floor
--     and a versioned commission basis; an append-only payout ledger (pending → payable
--     → paid, or reversed by a new row). Off until contracts, tax and fees are approved.

alter table public.businesses add column if not exists store_settings jsonb not null default '{}'::jsonb;

create table if not exists public.link_clicks (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  link_key text not null check (length(link_key) between 1 and 40),
  clicked_at timestamptz not null default now()
);
create index if not exists link_clicks_business on public.link_clicks (business_id, link_key, clicked_at desc);
alter table public.link_clicks enable row level security;
grant all on public.link_clicks to service_role;

create table if not exists public.shopify_connections (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  shop_domain text not null unique check (shop_domain ~ '^[a-z0-9][a-z0-9-]*\.myshopify\.com$'),
  -- AES-GCM ciphertext (base64) of the Admin API token; the key lives only in the app's secrets.
  token_ciphertext text not null,
  scopes text not null default '',
  connected_by uuid references public.staff(id) on delete set null,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  status text not null default 'active' check (status in ('active', 'uninstalled', 'error')),
  status_detail text
);
alter table public.shopify_connections enable row level security;
grant all on public.shopify_connections to service_role;

-- Pending installs: the random state sent to Shopify, checked on the way back.
create table if not exists public.shopify_install_states (
  state text primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  shop_domain text not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);
alter table public.shopify_install_states enable row level security;
grant all on public.shopify_install_states to service_role;

create table if not exists public.external_id_map (
  business_id uuid not null references public.businesses(id) on delete cascade,
  provider text not null check (provider in ('shopify')),
  kind text not null check (kind in ('product', 'variant', 'location', 'order')),
  external_id text not null,
  local_id uuid,
  -- Which system may change stock for this item at this location.
  inventory_writer text check (inventory_writer is null or inventory_writer in ('chairvana', 'shopify')),
  synced_at timestamptz not null default now(),
  primary key (business_id, provider, kind, external_id)
);
create index if not exists external_id_map_local on public.external_id_map (business_id, kind, local_id);
alter table public.external_id_map enable row level security;
grant all on public.external_id_map to service_role;

create table if not exists public.webhook_events (
  provider text not null,
  event_id text not null,
  topic text not null,
  shop_domain text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  primary key (provider, event_id)
);
alter table public.webhook_events enable row level security;
grant all on public.webhook_events to service_role;

create table if not exists public.supplier_programs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  active boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.supplier_programs enable row level security;
grant all on public.supplier_programs to service_role;

-- How a salon's share is worked out; a new version for every change, never edited.
create table if not exists public.commission_versions (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.supplier_programs(id) on delete cascade,
  -- Share of the program minimum price (basis points, 2000 = 20%).
  base_share_bp int not null check (base_share_bp between 0 and 10000),
  -- Share of the amount above the minimum (basis points, 10000 = all of it).
  above_floor_bp int not null check (above_floor_bp between 0 and 10000),
  effective_from timestamptz not null default now(),
  note text
);
create index if not exists commission_versions_program on public.commission_versions (program_id, effective_from desc);
alter table public.commission_versions enable row level security;
grant all on public.commission_versions to service_role;

create table if not exists public.program_items (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.supplier_programs(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  brand text,
  supplier_sku text not null,
  min_price_cents int not null check (min_price_cents >= 0),
  advertised_price_cents int check (advertised_price_cents is null or advertised_price_cents >= min_price_cents),
  consumer_ok boolean not null default false,
  active boolean not null default true,
  unique (program_id, supplier_sku)
);
alter table public.program_items enable row level security;
grant all on public.program_items to service_role;

create table if not exists public.payout_ledger (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  -- An independent stylist paid directly, when they're the seller.
  staff_id uuid references public.staff(id) on delete set null,
  program_item_id uuid references public.program_items(id) on delete set null,
  commission_version_id uuid references public.commission_versions(id) on delete set null,
  order_ref text not null,
  status text not null check (status in ('pending', 'payable', 'paid', 'reversed')),
  amount_cents int not null,
  -- A status change or reversal points at the row it follows.
  follows_id bigint references public.payout_ledger(id),
  note text,
  recorded_at timestamptz not null default now(),
  check (status <> 'reversed' or (amount_cents <= 0 and follows_id is not null))
);
create index if not exists payout_ledger_business on public.payout_ledger (business_id, recorded_at desc);
alter table public.payout_ledger enable row level security;
grant select, insert on public.payout_ledger to service_role;

create or replace function public.payout_ledger_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.businesses where id = old.business_id) then
    return old;
  end if;
  raise exception 'Payout records can''t be changed. Add a new row instead.' using errcode = '42501';
end;
$$;
drop trigger if exists payout_ledger_append_only on public.payout_ledger;
create trigger payout_ledger_append_only before update or delete on public.payout_ledger
for each row execute function public.payout_ledger_append_only();
