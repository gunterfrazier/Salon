-- Chairvana HQ: the employees-only workspace at hq.chairvana.app.
-- Employee accounts are separate from salon membership. Everything here is
-- read and written by the server after it checks the employee, their role and
-- their two-step sign-in, so these tables have no client policies at all.

create table if not exists public.hq_staff (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null unique check (email = lower(email) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  name text not null default '' check (length(name) <= 80),
  roles text[] not null default '{}' check (roles <@ array['owner', 'support', 'catalog', 'orders', 'warehouse', 'driver', 'finance', 'read_only']::text[]),
  active boolean not null default true,
  invited_by uuid references public.hq_staff(id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

-- One-time links to set a password (invites and resets). Only a hash is kept.
create table if not exists public.hq_setup_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  staff_id uuid not null references public.hq_staff(id) on delete cascade,
  purpose text not null check (purpose in ('invite', 'reset')),
  created_by uuid references public.hq_staff(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists hq_setup_links_staff on public.hq_setup_links (staff_id, created_at desc);

-- Who did what in HQ. Rows are never changed or removed.
create table if not exists public.hq_audit (
  id bigint generated always as identity primary key,
  staff_id uuid references public.hq_staff(id) on delete set null,
  email text,
  action text not null check (length(action) between 1 and 80),
  target_type text,
  target_id text,
  detail jsonb not null default '{}',
  ip text,
  at timestamptz not null default now()
);
create index if not exists hq_audit_at on public.hq_audit (at desc);
create index if not exists hq_audit_target on public.hq_audit (target_type, target_id, at desc);

create or replace function public.hq_audit_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'The HQ audit log can''t be changed';
end;
$$;
drop trigger if exists hq_audit_append_only on public.hq_audit;
create trigger hq_audit_append_only before update or delete on public.hq_audit
  for each row execute function public.hq_audit_append_only();

alter table public.hq_staff enable row level security;
alter table public.hq_setup_links enable row level security;
alter table public.hq_audit enable row level security;
revoke all on public.hq_staff, public.hq_setup_links, public.hq_audit from anon, authenticated;
grant all on public.hq_staff, public.hq_setup_links to service_role;
grant select, insert on public.hq_audit to service_role;

-- The signed-in employee's roles, only after two-step sign-in (for future database rules).
create or replace function public.hq_roles() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((
    select roles from hq_staff
    where auth_user_id = auth.uid() and active and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
  ), '{}'::text[]);
$$;
revoke all on function public.hq_roles() from public, anon;
grant execute on function public.hq_roles() to authenticated;

-- The login id for an email (server only), for linking an employee to an existing login.
create or replace function public.auth_user_id_for_email(p_email text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;
revoke all on function public.auth_user_id_for_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_id_for_email(text) to service_role;
