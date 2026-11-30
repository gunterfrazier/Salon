create table public.staff_time_off_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  first_day date not null,
  last_day date not null check (last_day >= first_day and last_day - first_day <= 366),
  reason text check (length(reason) <= 240),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index staff_time_off_schedule on public.staff_time_off_requests (business_id, staff_id, first_day, last_day) where status = 'approved';
alter table public.staff_time_off_requests enable row level security;
grant all on public.staff_time_off_requests to service_role;

alter table public.time_entries add column if not exists planning_approved_at timestamptz;
alter table public.time_entries add column if not exists planning_approved_by uuid;

create function public.lock_time_off_approval() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.staff_id::text, 3941));
  return new;
end;
$$;
create trigger lock_time_off_approval before insert or update of status on public.staff_time_off_requests
for each row execute function public.lock_time_off_approval();

create function public.validate_shift_time_off() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and row(new.staff_id, new.starts_at, new.ends_at, new.published_at)
      is not distinct from row(old.staff_id, old.starts_at, old.ends_at, old.published_at) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.staff_id::text, 3941));
  if exists (
    select 1 from public.staff_time_off_requests as request
    join public.businesses as salon on salon.id = request.business_id
    where request.business_id = new.business_id and request.staff_id = new.staff_id and request.status = 'approved'
      and new.ends_at > (request.first_day::timestamp at time zone salon.timezone)
      and new.starts_at < ((request.last_day + 1)::timestamp at time zone salon.timezone)
  ) then
    raise exception 'This employee has approved time off during the shift.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger validate_shift_time_off before insert or update on public.shifts
for each row execute function public.validate_shift_time_off();

create function public.reset_planning_approval() returns trigger language plpgsql as $$
begin
  if row(new.clock_in, new.clock_out) is distinct from row(old.clock_in, old.clock_out) then
    new.planning_approved_at := null;
    new.planning_approved_by := null;
  end if;
  return new;
end;
$$;
create trigger reset_planning_approval before update on public.time_entries
for each row execute function public.reset_planning_approval();
