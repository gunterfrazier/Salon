-- Hairvana catalog (Chairvana HQ, Release 3): vendors, brands (Hairvana's own
-- line and others), products with variants (size, color, case pack, UPC),
-- where each is sold, safety information, prices (our cost, wholesale, case,
-- sale, suggested retail, minimum advertised), price tiers and per-salon
-- prices. HQ-only for now: the server shows salons their own prices in the
-- Supply portal (Release 4), and our cost never leaves HQ.

create table if not exists public.hv_vendors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  terms text not null default '',
  lead_days int not null default 7 check (lead_days between 0 and 180),
  drop_ships boolean not null default false,
  notes text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.hv_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 80),
  house boolean not null default false,
  vendor_id uuid references public.hv_vendors(id) on delete set null,
  about text not null default '' check (length(about) <= 2000),
  logo_path text,
  min_order_cents int not null default 0 check (min_order_cents >= 0),
  -- Some professional lines sell only to licensed salons.
  licensed_only boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.hv_products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.hv_brands(id) on delete restrict,
  name text not null check (length(name) between 1 and 160),
  description text not null default '' check (length(description) <= 5000),
  category text not null default 'other' check (category in ('color', 'developer', 'lightener', 'care', 'styling', 'treatment', 'texture', 'tools', 'disposables', 'sanitation', 'other')),
  -- Where it's sold: back bar for salon use, retail for salons to resell, drop-ship from salon online stores.
  professional boolean not null default true,
  retail boolean not null default false,
  store_dropship boolean not null default false,
  hazmat text not null default 'none' check (hazmat in ('none', 'limited', 'ground_only')),
  sds_path text,
  ingredients text not null default '' check (length(ingredients) <= 5000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hv_products_brand on public.hv_products (brand_id, name);

create table if not exists public.hv_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.hv_products(id) on delete cascade,
  sku text not null unique check (sku ~ '^[A-Za-z0-9._-]{1,40}$'),
  upc text check (upc is null or upc ~ '^[0-9]{8,14}$'),
  size_label text not null default '',
  color_label text not null default '',
  case_pack int not null default 1 check (case_pack between 1 and 1000),
  weight_oz numeric(8, 2) check (weight_oz is null or weight_oz >= 0),
  cost_cents int check (cost_cents is null or cost_cents >= 0),
  wholesale_cents int not null check (wholesale_cents >= 0),
  case_cents int check (case_cents is null or case_cents >= 0),
  sale_cents int check (sale_cents is null or sale_cents >= 0),
  sale_starts date,
  sale_ends date,
  msrp_cents int check (msrp_cents is null or msrp_cents >= 0),
  map_cents int check (map_cents is null or map_cents >= 0),
  active boolean not null default true,
  sort int not null default 0,
  check (sale_ends is null or sale_starts is null or sale_ends >= sale_starts)
);
create unique index if not exists hv_variants_upc on public.hv_variants (upc) where upc is not null;
create index if not exists hv_variants_product on public.hv_variants (product_id, sort);

create table if not exists public.hv_product_photos (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.hv_products(id) on delete cascade,
  path text not null,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.hv_price_tiers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 40),
  -- Off wholesale, in basis points (500 = 5%).
  discount_bp int not null default 0 check (discount_bp between 0 and 5000),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists hv_price_tiers_one_default on public.hv_price_tiers (is_default) where is_default;
insert into public.hv_price_tiers (name, discount_bp, is_default) values ('Standard', 0, true) on conflict (name) do nothing;
insert into public.hv_price_tiers (name, discount_bp) values ('Volume', 500), ('VIP', 1000) on conflict (name) do nothing;

-- A salon's supply account: its price tier (more comes in Release 4: terms, credit, resale certificate).
create table if not exists public.hv_accounts (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  tier_id uuid references public.hv_price_tiers(id) on delete set null,
  notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.hv_salon_prices (
  business_id uuid not null references public.businesses(id) on delete cascade,
  variant_id uuid not null references public.hv_variants(id) on delete cascade,
  price_cents int not null check (price_cents >= 0),
  primary key (business_id, variant_id)
);

do $$
declare t text;
begin
  foreach t in array array['hv_vendors', 'hv_brands', 'hv_products', 'hv_variants', 'hv_product_photos', 'hv_price_tiers', 'hv_accounts', 'hv_salon_prices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Product photos (public, like salon photos) and safety data sheets (PDF).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hairvana', 'hairvana', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
