-- Printing from any device.
--
-- A "print station" is a device at the salon that has a printer (a desk tablet with a
-- Bluetooth or USB receipt printer, or a computer with a regular printer) and keeps the
-- Printers page open. Other devices (a stylist's phone) send print jobs to it: receipts,
-- gift cards, appointment cards and product labels. The station prints each job once.

create table if not exists public.print_stations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  -- What it can print: slips on a receipt printer, pages on a regular or label printer.
  receipt_printer boolean not null default false,
  page_printer boolean not null default true,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists print_stations_business on public.print_stations (business_id, last_seen_at desc);
alter table public.print_stations enable row level security;
grant all on public.print_stations to service_role;

create table if not exists public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  station_id uuid references public.print_stations(id) on delete set null,
  kind text not null check (kind in ('receipt', 'gift_card', 'appointment_card', 'labels')),
  -- What to print: {appointment} or {sale} for receipts, {card} for gift cards, a labels setup…
  payload jsonb not null,
  copies int not null default 1 check (copies between 1 and 20),
  status text not null default 'queued' check (status in ('queued', 'printing', 'printed', 'failed', 'cancelled')),
  requested_by uuid references public.staff(id) on delete set null,
  -- The station printing it now (a job sent to "any printer" keeps station_id empty).
  claimed_station uuid references public.print_stations(id) on delete set null,
  claimed_at timestamptz,
  printed_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists print_jobs_queue on public.print_jobs (business_id, status, created_at);
alter table public.print_jobs enable row level security;
grant all on public.print_jobs to service_role;

/*
 * A station takes the oldest job meant for it (or for any station) and marks it
 * printing, so two stations never print the same job. Jobs stuck "printing" for
 * two minutes (the station went away) can be taken again.
 */
create or replace function public.claim_print_job(p_business uuid, p_station uuid, p_receipt boolean, p_page boolean) returns setof public.print_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  update print_jobs j set status = 'printing', claimed_at = now(), claimed_station = p_station
  where j.id = (
    select id from print_jobs
    where business_id = p_business
      and (station_id is null or station_id = p_station)
      and (status = 'queued' or (status = 'printing' and claimed_at < now() - interval '2 minutes'))
      and created_at > now() - interval '1 day'
      and ((kind = 'receipt' and (p_receipt or p_page)) or (kind in ('gift_card', 'appointment_card') and (p_receipt or p_page)) or (kind = 'labels' and p_page))
    order by created_at
    limit 1
    for update skip locked
  )
  returning j.*;
end;
$$;
revoke all on function public.claim_print_job(uuid, uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.claim_print_job(uuid, uuid, boolean, boolean) to service_role;
