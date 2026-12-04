-- Performance evaluations: customizable templates (new hire, annual, merit),
-- the stylist's numbers against the salon average, a goal and a benchmark,
-- manager ratings (1–5) with notes, and sign-off by the manager and the stylist.

create table if not exists public.eval_templates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  kind text not null default 'custom' check (kind in ('new_hire', 'annual', 'merit', 'custom')),
  period_days integer not null default 365 check (period_days between 7 and 730),
  compare jsonb not null default '{"salon": true, "goal": true, "benchmark": false}',
  metrics jsonb not null default '[]',
  ratings jsonb not null default '[]',
  merit boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists eval_templates_business on public.eval_templates (business_id);

create table if not exists public.evaluations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  template_id uuid references public.eval_templates(id) on delete set null,
  kind text not null default 'custom' check (kind in ('new_hire', 'annual', 'merit', 'custom')),
  title text not null check (length(title) between 1 and 120),
  period_from date not null,
  period_to date not null check (period_to >= period_from),
  compare jsonb not null default '{}',
  metrics jsonb not null default '[]',
  -- The numbers as they stood when the manager signed (null while a draft).
  results jsonb,
  ratings jsonb not null default '[]',
  strengths text not null default '',
  improvements text not null default '',
  next_goals text not null default '',
  merit boolean not null default false,
  merit_pct numeric(5, 2) check (merit_pct is null or merit_pct between 0 and 100),
  status text not null default 'draft' check (status in ('draft', 'shared', 'signed')),
  created_by uuid references public.staff(id) on delete set null,
  manager_signed_by uuid references public.staff(id) on delete set null,
  manager_signed_at timestamptz,
  staff_signed_at timestamptz,
  staff_comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists evaluations_business_staff on public.evaluations (business_id, staff_id, period_to desc);

-- Owners and managers of the salon.
create or replace function public.i_manage(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from staff where business_id = p_business and auth_user_id = auth.uid() and active and role in ('owner', 'manager')
  );
$$;

alter table public.eval_templates enable row level security;
alter table public.evaluations enable row level security;

drop policy if exists eval_templates_read on public.eval_templates;
create policy eval_templates_read on public.eval_templates for select using (business_id in (select my_business_ids()));
drop policy if exists eval_templates_write on public.eval_templates;
create policy eval_templates_write on public.eval_templates for all using (public.i_manage(business_id)) with check (public.i_manage(business_id));

-- Managers see and write everyone's; a stylist sees only their own, once it's shared.
drop policy if exists evaluations_read on public.evaluations;
create policy evaluations_read on public.evaluations for select using (
  public.i_manage(business_id)
  or (status <> 'draft' and staff_id in (select id from staff where auth_user_id = auth.uid() and active))
);
drop policy if exists evaluations_write on public.evaluations;
create policy evaluations_write on public.evaluations for all using (public.i_manage(business_id)) with check (public.i_manage(business_id));

-- The stylist signs their own shared evaluation, with an optional comment.
create or replace function public.sign_evaluation(p_id uuid, p_comment text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  update evaluations e
  set status = 'signed', staff_signed_at = now(), staff_comment = left(coalesce(p_comment, ''), 2000), updated_at = now()
  where e.id = p_id
    and e.status = 'shared'
    and e.staff_id in (select id from staff where auth_user_id = auth.uid() and active);
  get diagnostics v_n = row_count;
  return v_n = 1;
end;
$$;
revoke all on function public.sign_evaluation(uuid, text) from public;
grant execute on function public.sign_evaluation(uuid, text) to authenticated;
grant execute on function public.i_manage(uuid) to authenticated;
grant select, insert, update, delete on public.eval_templates, public.evaluations to authenticated;
