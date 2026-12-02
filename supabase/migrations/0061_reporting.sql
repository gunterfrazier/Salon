-- Buildout Release 3: reporting, the daily close and targets.
--
--   * KPI targets: the owner's goal for each scorecard metric, with who set it and when.
--   * Daily close: for each salon day, the cash counted in the drawer against what the
--     day's cash payments say should be there. One close per day; never edited afterwards.
--   * Saved reports: a report-builder view kept for one person or shared with everyone
--     who can see reports.

create table if not exists public.kpi_targets (
  business_id uuid not null references public.businesses(id) on delete cascade,
  kpi_key text not null check (kpi_key ~ '^[a-z0-9_]{1,40}$'),
  target numeric not null check (target >= 0),
  set_by uuid references public.staff(id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (business_id, kpi_key)
);
alter table public.kpi_targets enable row level security;
grant all on public.kpi_targets to service_role;

create table if not exists public.drawer_closes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  day date not null,
  opening_cents int not null default 0 check (opening_cents >= 0),
  -- Net cash taken that day (payments minus cash refunds), worked out at close.
  cash_net_cents int not null,
  counted_cents int not null check (counted_cents >= 0),
  variance_cents int generated always as (counted_cents - opening_cents - cash_net_cents) stored,
  -- Totals by payment method at close, for the record.
  tenders jsonb not null default '[]'::jsonb,
  note text check (note is null or length(note) <= 500),
  closed_by uuid references public.staff(id) on delete set null,
  closed_at timestamptz not null default now(),
  unique (business_id, day)
);
alter table public.drawer_closes enable row level security;
grant all on public.drawer_closes to service_role;

create or replace function public.drawer_closes_locked() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.businesses where id = old.business_id) then
    return old;
  end if;
  raise exception 'A closed day can''t be changed. Note any correction on the next day''s close.' using errcode = '42501';
end;
$$;
drop trigger if exists drawer_closes_locked on public.drawer_closes;
create trigger drawer_closes_locked before update or delete on public.drawer_closes
for each row execute function public.drawer_closes_locked();

create table if not exists public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_staff_id uuid references public.staff(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  shared boolean not null default false,
  config jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists saved_reports_business on public.saved_reports (business_id, created_at desc);
alter table public.saved_reports enable row level security;
grant all on public.saved_reports to service_role;
