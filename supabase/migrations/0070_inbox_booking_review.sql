-- Keep a retried staff confirmation attached to the original appointment.
create table public.inbox_booking_requests (
  business_id uuid not null references public.businesses(id) on delete cascade,
  request_id uuid not null,
  thread_id uuid not null references public.inbox_threads(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  appointment_id uuid references public.appointments(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (business_id, request_id)
);
alter table public.inbox_booking_requests enable row level security;
revoke all on public.inbox_booking_requests from public, anon, authenticated;
grant select, insert on public.inbox_booking_requests to service_role;

create function public.book_inbox_appointment(p jsonb, p_thread uuid, p_actor uuid, p_request uuid)
returns table (appointment_id uuid, created boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  salon uuid := (p->>'business_id')::uuid;
  client uuid := (p->>'client_id')::uuid;
  saved public.inbox_booking_requests%rowtype;
  booked uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(salon::text || ':' || p_request::text, 0));
  select * into saved from public.inbox_booking_requests
    where business_id = salon and request_id = p_request;
  if found then
    if saved.thread_id is distinct from p_thread or saved.staff_id is distinct from p_actor then
      raise exception 'Booking request not available' using errcode = '42501';
    end if;
    if saved.appointment_id is null then
      raise exception 'The original booking was removed' using errcode = 'P0002';
    end if;
    return query select saved.appointment_id, false;
    return;
  end if;

  perform 1 from public.inbox_threads as t
    where t.id = p_thread and t.business_id = salon and t.client_id = client and t.status = 'open'
    for update;
  if not found or not exists (
    select 1 from public.staff as s where s.id = p_actor and s.business_id = salon and s.active and s.suspended_at is null
  ) then
    raise exception 'The conversation or staff access has changed' using errcode = '42501';
  end if;

  booked := public.book_appointment(p || '{"allow_overlap":false,"outside_hours":false,"booked_via":"stylist"}'::jsonb);
  insert into public.inbox_booking_requests (business_id, request_id, thread_id, staff_id, appointment_id)
    values (salon, p_request, p_thread, p_actor, booked);
  return query select booked, true;
end;
$$;

revoke all on function public.book_inbox_appointment(jsonb, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.book_inbox_appointment(jsonb, uuid, uuid, uuid) to service_role;
