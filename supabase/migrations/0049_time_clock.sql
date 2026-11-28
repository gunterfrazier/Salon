-- Time clock, staff schedule and hourly pay.
--
-- Pay types gain hourly and hourly + commission, with an hourly rate.
alter table staff drop constraint if exists staff_pay_type_check;
alter table staff add constraint staff_pay_type_check check (pay_type in ('none', 'commission', 'booth_rent', 'hourly', 'hourly_commission'));
alter table staff add column if not exists hourly_rate_cents int not null default 0 check (hourly_rate_cents between 0 and 100000);

-- The salon's clock rules: on/off, how close to the salon counts as on-site,
-- overtime after so many hours a week and at what rate.
alter table businesses add column if not exists clock_settings jsonb not null default '{}'::jsonb;

-- One row per shift worked. Where the phone was at clock-in and clock-out is kept
-- (only at those two moments; nothing in between). Edits keep the earlier times.
create table if not exists time_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  clock_in timestamptz not null,
  clock_out timestamptz,
  in_where jsonb,            -- {lat, lng, accuracy, meters, onSite}
  out_where jsonb,
  -- Clocked in or out away from the salon with a manager's OK (or by a manager).
  override_by uuid references staff(id) on delete set null,
  note text,
  edits jsonb not null default '[]'::jsonb,  -- [{at, by, note, clock_in, clock_out}] earlier values
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in)
);
create unique index if not exists time_entries_one_open on time_entries (staff_id) where clock_out is null;
create index if not exists time_entries_range on time_entries (business_id, clock_in);

create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  staff_id uuid not null references staff(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  note text,
  created_by uuid references staff(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists shifts_range on shifts (business_id, starts_at);

do $$ declare t text; begin
  foreach t in array array['time_entries', 'shifts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists business_isolation on %I', t);
    execute format('create policy business_isolation on %I for all using (business_id in (select my_business_ids())) with check (business_id in (select my_business_ids()))', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
