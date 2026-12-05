-- Support access: a Chairvana employee opens a salon's app to help, for one
-- hour, with a reason. They get a temporary "Chairvana Support" team member
-- record (manager role) that counts only until support_until, and only with
-- two-step sign-in. Every session is kept, and the salon owner is told.

alter table public.staff add column if not exists support_until timestamptz;

create table if not exists public.support_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  hq_staff_id uuid not null references public.hq_staff(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  reason text not null check (length(reason) between 3 and 300),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);
create index if not exists support_sessions_business on public.support_sessions (business_id, started_at desc);
create index if not exists support_sessions_employee on public.support_sessions (hq_staff_id, started_at desc);
alter table public.support_sessions enable row level security;
revoke all on public.support_sessions from anon, authenticated;
grant all on public.support_sessions to service_role;

-- A support record counts only until it expires, and only with two-step sign-in.
create or replace function public.my_business_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select business_id from staff
  where auth_user_id = auth.uid() and active and suspended_at is null
    and (support_until is null or (support_until > now() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'))
$$;

create or replace function public.i_manage(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from staff
    where business_id = p_business and auth_user_id = auth.uid() and active and role in ('owner', 'manager')
      and (support_until is null or (support_until > now() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'))
  );
$$;
