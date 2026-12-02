-- Owner opt-in and metadata-only audit for the staff AI pilot.
create table public.ai_pilot_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  changed_by uuid references public.staff(id) on delete set null,
  changed_at timestamptz not null default now()
);

create table public.ai_draft_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  task text not null check (task in ('hours', 'service', 'policy', 'campaign', 'daily')),
  model text not null,
  source_date date,
  outcome text not null default 'started' check (outcome in ('started', 'ready', 'handoff', 'unavailable')),
  review text check (review in ('reviewed', 'dismissed')),
  provider_request_id text,
  created_at timestamptz not null default now()
);

create index ai_draft_runs_business_created on public.ai_draft_runs (business_id, created_at desc);

alter table public.ai_pilot_settings enable row level security;
alter table public.ai_draft_runs enable row level security;
revoke all on public.ai_pilot_settings, public.ai_draft_runs from public, anon, authenticated;
grant select, insert, update on public.ai_pilot_settings, public.ai_draft_runs to service_role;

-- One location lock protects both the quota and the opt-in check across workers.
create function public.reserve_ai_draft(p_business uuid, p_staff uuid, p_task text, p_model text, p_source_date date)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  allowed boolean;
  run_id uuid;
begin
  select enabled into allowed
    from public.ai_pilot_settings
    where business_id = p_business
    for update;
  if allowed is distinct from true or not exists (
    select 1 from public.staff where id = p_staff and business_id = p_business and active and suspended_at is null
  ) then
    return null;
  end if;
  if (
    select count(*) from public.ai_draft_runs
    where business_id = p_business and created_at > now() - interval '24 hours'
  ) >= 60 or (
    select count(*) from public.ai_draft_runs
    where business_id = p_business and created_at > now() - interval '1 minute'
  ) >= 6 then
    return null;
  end if;
  insert into public.ai_draft_runs (business_id, staff_id, task, model, source_date)
    values (p_business, p_staff, p_task, p_model, p_source_date)
    returning id into run_id;
  return run_id;
end;
$$;
revoke all on function public.reserve_ai_draft(uuid, uuid, text, text, date) from public, anon, authenticated;
grant execute on function public.reserve_ai_draft(uuid, uuid, text, text, date) to service_role;
