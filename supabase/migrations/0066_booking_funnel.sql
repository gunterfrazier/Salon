-- Guest booking funnel, for the pilot: how many guests reached each booking
-- step per salon, day and layout. Counts only: nothing about the guest.
--   step:   services (opened booking), when (day and time), details, booked
--   layout: classic or photo (the full-photo phone design)
create table if not exists public.booking_funnel_daily (
  business_id uuid not null references public.businesses(id) on delete cascade,
  day date not null,
  layout text not null check (layout in ('classic', 'photo')),
  step text not null check (step in ('services', 'when', 'details', 'booked')),
  count integer not null default 0 check (count >= 0),
  primary key (business_id, day, layout, step)
);
alter table public.booking_funnel_daily enable row level security;
grant all on public.booking_funnel_daily to service_role;
-- Read and written only through the server (no policies).

create or replace function public.bump_booking_step(p_business uuid, p_day date, p_layout text, p_step text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.booking_funnel_daily (business_id, day, layout, step, count)
  values (p_business, p_day, p_layout, p_step, 1)
  on conflict (business_id, day, layout, step) do update set count = booking_funnel_daily.count + 1;
$$;
revoke all on function public.bump_booking_step(uuid, date, text, text) from public, anon, authenticated;
grant execute on function public.bump_booking_step(uuid, date, text, text) to service_role;
