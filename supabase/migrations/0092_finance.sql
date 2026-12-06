-- HQ finance: payments on account (partial, applied oldest-first), monthly
-- statements, and salon loyalty points. Server-only.

alter table public.hv_orders add column if not exists paid_cents int not null default 0 check (paid_cents >= 0);
-- Orders already marked paid count as fully paid.
update public.hv_orders set paid_cents = total_cents where payment_status = 'paid' and paid_cents = 0;

create table if not exists public.hv_payments (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 4001) unique,
  business_id uuid not null references public.businesses(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  method text not null check (method in ('check', 'ach', 'card', 'cash', 'other')),
  reference text not null default '',
  received_on date not null,
  note text not null default '',
  unapplied_cents int not null default 0 check (unapplied_cents >= 0),
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists hv_payments_business on public.hv_payments (business_id, received_on desc);

create table if not exists public.hv_payment_applications (
  payment_id uuid not null references public.hv_payments(id) on delete cascade,
  order_id uuid not null references public.hv_orders(id) on delete cascade,
  cents int not null check (cents > 0),
  primary key (payment_id, order_id)
);

alter table public.hv_accounts
  add column if not exists statement_email text check (statement_email is null or statement_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  add column if not exists last_statement_at timestamptz;

-- Loyalty: points on paid supply orders, turned into supply credit.
alter table public.hv_settings
  add column if not exists loyalty_on boolean not null default false,
  add column if not exists loyalty_points_per_dollar int not null default 1 check (loyalty_points_per_dollar between 0 and 100),
  add column if not exists loyalty_redeem_points int not null default 500 check (loyalty_redeem_points > 0),
  add column if not exists loyalty_redeem_cents int not null default 1000 check (loyalty_redeem_cents > 0);

create table if not exists public.hv_loyalty (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  change int not null check (change <> 0),
  reason text not null default '',
  order_id uuid references public.hv_orders(id) on delete set null,
  by_name text not null default '',
  at timestamptz not null default now()
);
create index if not exists hv_loyalty_business on public.hv_loyalty (business_id, at desc);
-- An order earns points once.
create unique index if not exists hv_loyalty_once on public.hv_loyalty (order_id) where change > 0 and order_id is not null;

do $$
declare t text;
begin
  foreach t in array array['hv_payments', 'hv_payment_applications', 'hv_loyalty'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
