-- Stylist stations: a staff screen can belong to one team member (their own
-- station, showing only their clients), and any screen can be turned off.
-- Turning a screen off keeps its playlist and paired TVs; the TVs show
-- "turned off" until it's back on.
alter table public.screens
  add column if not exists staff_id uuid references public.staff(id) on delete cascade,
  add column if not exists enabled boolean not null default true;

-- One station per team member.
create unique index if not exists screens_one_station_per_staff
  on public.screens (business_id, staff_id) where staff_id is not null;
