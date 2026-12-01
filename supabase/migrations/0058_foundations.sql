-- Buildout Release 0: foundations shared by every later workstream.
--   * Legal entities: who owns the money for a location (an LLC, a sole proprietor).
--     A group of locations can hold one or more; each location points at one.
--   * Approvals: one queue for things a manager must OK (discounts, voids, refunds,
--     punch corrections, shift overrides, price changes). Decisions are recorded.
--   * Audit events: an append-only trail of sensitive changes (roles, permissions,
--     prices, approvals). Rows are never edited or deleted.

create table if not exists public.legal_entities (
  id uuid primary key default gen_random_uuid(),
  -- A group's entity, or (no group yet) one salon's.
  group_id uuid references public.salon_groups(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  entity_type text not null default 'llc' check (entity_type in ('llc', 'sole_proprietor', 'corporation', 'partnership', 'other')),
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (group_id is not null or business_id is not null)
);
create index if not exists legal_entities_group on public.legal_entities (group_id) where group_id is not null;
create index if not exists legal_entities_business on public.legal_entities (business_id) where business_id is not null;
alter table public.legal_entities enable row level security;
-- Read and changed only through the server (no policies).
grant all on public.legal_entities to service_role;

alter table public.businesses add column if not exists legal_entity_id uuid references public.legal_entities(id) on delete set null;

create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('discount', 'void', 'refund', 'punch_correction', 'shift_override', 'price_change', 'time_off')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  subject_type text not null check (length(subject_type) between 1 and 40),
  subject_id text not null check (length(subject_id) between 1 and 80),
  summary text not null check (length(summary) between 1 and 200),
  payload jsonb not null default '{}'::jsonb,
  reason text check (reason is null or length(reason) <= 500),
  requested_by uuid references public.staff(id) on delete set null,
  decided_by uuid references public.staff(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null))
);
-- One open request per thing.
create unique index if not exists approvals_one_pending on public.approvals (business_id, kind, subject_type, subject_id) where status = 'pending';
create index if not exists approvals_queue on public.approvals (business_id, status, created_at desc);
alter table public.approvals enable row level security;
create policy approvals_read on public.approvals for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.approvals to authenticated;
grant all on public.approvals to service_role;

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_staff_id uuid references public.staff(id) on delete set null,
  actor_user_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_.]+$'),
  subject_type text not null,
  subject_id text not null,
  before jsonb,
  after jsonb,
  reason text check (reason is null or length(reason) <= 500),
  recorded_at timestamptz not null default now()
);
create index if not exists audit_events_business on public.audit_events (business_id, recorded_at desc);
create index if not exists audit_events_subject on public.audit_events (business_id, subject_type, subject_id, recorded_at desc);
alter table public.audit_events enable row level security;
-- Owners and managers read it through the server; nobody edits it.
grant select, insert on public.audit_events to service_role;

create or replace function public.audit_events_append_only() returns trigger
language plpgsql as $$
begin
  -- Rows go away only with their salon (the cascade runs as a delete of the business).
  if tg_op = 'DELETE' and not exists (select 1 from public.businesses where id = old.business_id) then
    return old;
  end if;
  raise exception 'Audit events can''t be changed or deleted.' using errcode = '42501';
end;
$$;
drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only before update or delete on public.audit_events
for each row execute function public.audit_events_append_only();

-- Every approval decision lands in the audit trail.
create or replace function public.record_approval_decision() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> old.status then
    insert into public.audit_events (business_id, actor_staff_id, action, subject_type, subject_id, before, after, reason)
    values (new.business_id, new.decided_by, 'approval.' || new.status, new.subject_type, new.subject_id,
            jsonb_build_object('status', old.status, 'kind', old.kind),
            jsonb_build_object('status', new.status, 'kind', new.kind, 'approval_id', new.id),
            new.decision_note);
  end if;
  return new;
end;
$$;
drop trigger if exists record_approval_decision on public.approvals;
create trigger record_approval_decision after update on public.approvals
for each row execute function public.record_approval_decision();

-- A decided request stays decided.
create or replace function public.approvals_lock_decided() returns trigger
language plpgsql as $$
begin
  if old.status <> 'pending' then
    raise exception 'This request was already decided.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists approvals_lock_decided on public.approvals;
create trigger approvals_lock_decided before update on public.approvals
for each row execute function public.approvals_lock_decided();
