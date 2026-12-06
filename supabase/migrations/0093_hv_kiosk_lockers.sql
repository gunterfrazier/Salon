-- Hairvana kiosk and pickup lockers. A tablet at Hairvana lets salon staff order
-- (signing in with their salon's phone number and kiosk PIN) and pick up orders
-- with a pickup code. Lockers are software-only for now: the app assigns one and
-- shows its label; unlocking hardware can plug in later. Server-only.

create table if not exists public.hv_kiosks (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  key_hash text unique,
  pair_code_hash text unique,
  pair_expires_at timestamptz,
  paired_at timestamptz,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  failed_codes int not null default 0,
  locked_until timestamptz,
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.hv_lockers (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (length(label) between 1 and 12),
  size text not null default 'medium' check (size in ('small', 'medium', 'large')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.hv_accounts
  add column if not exists kiosk_pin_hash text,
  add column if not exists kiosk_failed int not null default 0,
  add column if not exists kiosk_locked_until timestamptz;

alter table public.hv_orders
  add column if not exists placed_via text not null default 'portal' check (placed_via in ('portal', 'kiosk', 'store', 'hq')),
  add column if not exists pickup_code text check (pickup_code is null or pickup_code ~ '^\d{6}$'),
  add column if not exists locker_id uuid references public.hv_lockers(id) on delete set null,
  add column if not exists picked_up_at timestamptz;
-- One open pickup per code, and one order per locker at a time.
create unique index if not exists hv_orders_pickup_code on public.hv_orders (pickup_code) where status = 'ready_for_pickup';
create unique index if not exists hv_orders_locker on public.hv_orders (locker_id) where status = 'ready_for_pickup';
update public.hv_orders set placed_via = 'store' where channel = 'store';

do $$
declare t text;
begin
  foreach t in array array['hv_kiosks', 'hv_lockers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
