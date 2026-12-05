-- Hairvana Supply portal (Release 4): salons order from the catalog inside
-- Chairvana, paying by card or bank (Stripe) or on net terms. HQ works the
-- orders. Resale certificates make retail-for-resale lines tax-exempt.
-- All of it is server-only: the app shows each salon its own orders after
-- checking who's asking, and HQ costs never leave HQ.

alter table public.hv_accounts
  add column if not exists terms text not null default 'none' check (terms in ('none', 'net15', 'net30')),
  add column if not exists credit_limit_cents int not null default 0 check (credit_limit_cents >= 0),
  add column if not exists tax_rate_bp int not null default 0 check (tax_rate_bp between 0 and 1500),
  add column if not exists on_hold boolean not null default false,
  add column if not exists hold_note text not null default '',
  add column if not exists local_delivery boolean not null default false,
  add column if not exists ship_to jsonb;

create table if not exists public.hv_settings (
  id boolean primary key default true check (id),
  free_ship_over_cents int not null default 15000 check (free_ship_over_cents >= 0),
  flat_ship_cents int not null default 1295 check (flat_ship_cents >= 0),
  delivery_cents int not null default 0 check (delivery_cents >= 0),
  pickup_address text not null default '',
  pickup_hours text not null default '',
  order_email text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.hv_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.hv_tax_certs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  state text not null check (state ~ '^[A-Z]{2}$'),
  cert_number text not null default '',
  path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text not null default '',
  expires_on date,
  uploaded_by uuid references public.staff(id) on delete set null,
  reviewed_by uuid references public.hq_staff(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hv_tax_certs_business on public.hv_tax_certs (business_id, created_at desc);

create table if not exists public.hv_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 50001) unique,
  business_id uuid not null references public.businesses(id) on delete restrict,
  placed_by uuid references public.staff(id) on delete set null,
  placed_by_name text not null default '',
  placed_by_email text,
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'placed', 'processing', 'shipped', 'ready_for_pickup', 'delivered', 'cancelled')),
  payment_method text not null check (payment_method in ('card', 'terms')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'invoiced', 'refunded')),
  fulfillment text not null check (fulfillment in ('ship', 'pickup', 'delivery')),
  ship_to jsonb,
  subtotal_cents int not null check (subtotal_cents >= 0),
  tax_cents int not null default 0 check (tax_cents >= 0),
  shipping_cents int not null default 0 check (shipping_cents >= 0),
  total_cents int not null check (total_cents >= 0),
  due_on date,
  salon_note text not null default '',
  hq_note text not null default '',
  carrier text not null default '',
  tracking text not null default '',
  checkout_session_id text unique,
  payment_intent text,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  received_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hv_orders_queue on public.hv_orders (status, created_at);
create index if not exists hv_orders_business on public.hv_orders (business_id, created_at desc);

create table if not exists public.hv_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.hv_orders(id) on delete cascade,
  variant_id uuid references public.hv_variants(id) on delete set null,
  sku text not null,
  name text not null,
  size_label text not null default '',
  upc text,
  qty int not null check (qty between 1 and 999),
  unit_cents int not null check (unit_cents >= 0),
  line_cents int not null check (line_cents >= 0),
  taxable boolean not null default true,
  -- Our cost at the time of the order (HQ margin reports only).
  cost_cents int
);
create index if not exists hv_order_lines_order on public.hv_order_lines (order_id);

create table if not exists public.hv_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.hv_orders(id) on delete cascade,
  kind text not null,
  note text not null default '',
  by_name text not null default '',
  at timestamptz not null default now()
);
create index if not exists hv_order_events_order on public.hv_order_events (order_id, at);

do $$
declare t text;
begin
  foreach t in array array['hv_settings', 'hv_tax_certs', 'hv_orders', 'hv_order_lines', 'hv_order_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Resale certificates are private (signed links only).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hairvana-private', 'hairvana-private', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Hairvana as a supplier in salon inventory.
alter table public.products drop constraint if exists products_vendor_check;
alter table public.products add constraint products_vendor_check check (vendor in ('saloncentric', 'cosmoprof', 'hairvana', 'other'));
