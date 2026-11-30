alter table public.shifts
  add column if not exists published_at timestamptz default now(),
  add column if not exists revision integer not null default 0;

create table if not exists public.shift_audit (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  shift_id uuid not null,
  actor uuid,
  event text not null check (event in ('added','moved','published','removed')),
  recorded_at timestamptz not null default now()
);
alter table public.shift_audit enable row level security;
create policy shift_audit_read on public.shift_audit for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.shift_audit to authenticated;
grant all on public.shift_audit to service_role;

create or replace function public.validate_shift_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  location_tz text;
  daily_limit int;
  day_start timestamptz;
  day_end timestamptz;
begin
  if tg_op = 'UPDATE' then
    new.revision := old.revision + 1;
    if row(new.business_id, new.staff_id, new.starts_at, new.ends_at) =
       row(old.business_id, old.staff_id, old.starts_at, old.ends_at) then
      return new;
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.staff_id::text, 3941));
  if not exists (select 1 from public.staff where id = new.staff_id and business_id = new.business_id
      and active and suspended_at is null and role::text <> 'renter' and pay_type::text is distinct from 'booth_rent') then
    raise exception 'Select an active employee at this location.' using errcode = '23514';
  end if;
  if exists (select 1 from public.shifts where staff_id = new.staff_id and id <> new.id
      and starts_at < new.ends_at and ends_at > new.starts_at) then
    raise exception 'That overlaps another shift for this person.' using errcode = '23P01';
  end if;
  select timezone, coalesce((staffing_rules->>'dailyShiftLimit')::int, 0)
    into location_tz, daily_limit from public.businesses where id = new.business_id;
  if daily_limit > 0 then
    day_start := date_trunc('day', new.starts_at at time zone location_tz) at time zone location_tz;
    day_end := (date_trunc('day', new.starts_at at time zone location_tz) + interval '1 day') at time zone location_tz;
    if (select count(*) from public.shifts where staff_id = new.staff_id and id <> new.id
        and starts_at >= day_start and starts_at < day_end) >= daily_limit then
      raise exception 'This person reached their daily shift limit.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger validate_shift_assignment before insert or update on public.shifts
for each row execute function public.validate_shift_assignment();

create or replace function public.record_shift_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.businesses where id = old.business_id) then return null; end if;
    insert into public.shift_audit (business_id, shift_id, actor, event) values (old.business_id, old.id, auth.uid(), 'removed');
  else
    insert into public.shift_audit (business_id, shift_id, actor, event)
      values (new.business_id, new.id, coalesce(auth.uid(), nullif(current_setting('app.shift_audit_actor', true), '')::uuid),
        case when tg_op = 'INSERT' then 'added' when new.published_at is not null and old.published_at is null then 'published' else 'moved' end);
  end if;
  return null;
end;
$$;
create trigger record_shift_audit after insert or update or delete on public.shifts
for each row execute function public.record_shift_audit();

create or replace function public.publish_staffing_week(location uuid, picks jsonb, actor_id uuid) returns integer
language plpgsql security invoker set search_path = public as $$
declare changed integer;
begin
  perform set_config('app.shift_audit_actor', actor_id::text, true);
  update public.shifts as shift
     set published_at = now()
    from jsonb_to_recordset(picks) as pick(id uuid, revision integer)
   where shift.business_id = location and shift.id = pick.id
     and shift.revision = pick.revision and shift.published_at is null;
  get diagnostics changed = row_count;
  if changed <> jsonb_array_length(picks) then
    raise exception 'The draft schedule changed. Refresh and review it.' using errcode = '40001';
  end if;
  return changed;
end;
$$;
revoke all on function public.publish_staffing_week(uuid, jsonb, uuid) from public, anon;
grant execute on function public.publish_staffing_week(uuid, jsonb, uuid) to service_role;
