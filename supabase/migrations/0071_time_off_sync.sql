-- Approved time off blocks booking. Booking reads time_off; the staff schedule's
-- requests (0055) never wrote to it, so clients could book someone on approved
-- leave. Now an approved request adds its time_off row, and cancelling it removes
-- the row. A request that already points at a time_off row (a sick day) is left alone.

alter table public.staff_time_off_requests
  add column if not exists time_off_id uuid references public.time_off(id) on delete set null;

create or replace function public.sync_time_off_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  tz text;
  new_id uuid;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') and new.time_off_id is null then
    select timezone into tz from public.businesses where id = new.business_id;
    insert into public.time_off (business_id, staff_id, start_at, end_at, all_day, salon_wide, reason)
    values (
      new.business_id,
      new.staff_id,
      new.first_day::timestamp at time zone tz,
      (new.last_day + 1)::timestamp at time zone tz,
      true,
      false,
      coalesce('Time off: ' || nullif(new.reason, ''), 'Time off')
    )
    returning id into new_id;
    new.time_off_id := new_id;
  elsif tg_op = 'UPDATE' and old.status = 'approved' and new.status <> 'approved' then
    -- Unlink here; the row itself is removed after the update (removing it now
    -- would make its foreign key touch this same row mid-update).
    new.time_off_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists sync_time_off_request on public.staff_time_off_requests;
create trigger sync_time_off_request before insert or update of status on public.staff_time_off_requests
for each row execute function public.sync_time_off_request();

create or replace function public.drop_time_off_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'approved' and new.status <> 'approved' and old.time_off_id is not null then
    delete from public.time_off where id = old.time_off_id;
  end if;
  return null;
end;
$$;

drop trigger if exists drop_time_off_request on public.staff_time_off_requests;
create trigger drop_time_off_request after update of status on public.staff_time_off_requests
for each row execute function public.drop_time_off_request();

-- Requests approved before this change: add their time_off rows now.
do $$
declare
  r record;
  tz text;
  tid uuid;
begin
  for r in select * from public.staff_time_off_requests where status = 'approved' and time_off_id is null loop
    select timezone into tz from public.businesses where id = r.business_id;
    insert into public.time_off (business_id, staff_id, start_at, end_at, all_day, salon_wide, reason)
    values (r.business_id, r.staff_id, r.first_day::timestamp at time zone tz, (r.last_day + 1)::timestamp at time zone tz, true, false,
            coalesce('Time off: ' || nullif(r.reason, ''), 'Time off'))
    returning id into tid;
    update public.staff_time_off_requests set time_off_id = tid where id = r.id;
  end loop;
end $$;
