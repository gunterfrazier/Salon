-- Chairvana HQ support desk: tickets salons open from the app, the reply
-- thread (with HQ-only notes), saved replies, announcements to salons, and
-- help center articles. Salons read their own tickets and the published
-- articles; everything else is written by the server after it checks who's asking.

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  business_id uuid not null references public.businesses(id) on delete cascade,
  opened_by_staff uuid references public.staff(id) on delete set null,
  opened_by_user uuid references auth.users(id) on delete set null,
  opener_email text,
  topic text not null default 'other' check (topic in ('billing', 'booking', 'payments', 'messages', 'devices', 'orders', 'account', 'bug', 'idea', 'other')),
  subject text not null check (length(subject) between 1 and 160),
  status text not null default 'new' check (status in ('new', 'open', 'waiting', 'solved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  assignee uuid references public.hq_staff(id) on delete set null,
  page_url text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  first_response_at timestamptz,
  solved_at timestamptz,
  last_salon_at timestamptz not null default now(),
  last_hq_at timestamptz
);
create index if not exists support_tickets_queue on public.support_tickets (status, priority, created_at);
create index if not exists support_tickets_business on public.support_tickets (business_id, created_at desc);

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_kind text not null check (author_kind in ('salon', 'hq', 'system')),
  author_staff uuid references public.staff(id) on delete set null,
  author_hq uuid references public.hq_staff(id) on delete set null,
  author_name text not null default '',
  body text not null check (length(body) between 1 and 10000),
  -- HQ-only notes the salon never sees.
  internal boolean not null default false,
  created_at timestamptz not null default now(),
  check (not internal or author_kind = 'hq')
);
create index if not exists support_messages_ticket on public.support_messages (ticket_id, created_at);

create table if not exists public.support_saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 80),
  body text not null check (length(body) between 1 and 5000),
  created_by uuid references public.hq_staff(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  body text not null default '' check (length(body) <= 2000),
  level text not null default 'info' check (level in ('info', 'warning')),
  -- Empty: every salon.
  business_ids uuid[] not null default '{}',
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references public.hq_staff(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.announcement_dismissals (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

create table if not exists public.help_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title text not null check (length(title) between 1 and 140),
  summary text not null default '' check (length(summary) <= 300),
  body text not null default '' check (length(body) <= 30000),
  topic text not null default 'other',
  published boolean not null default false,
  views integer not null default 0,
  updated_by uuid references public.hq_staff(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_saved_replies enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_dismissals enable row level security;
alter table public.help_articles enable row level security;
revoke all on public.support_saved_replies from anon, authenticated;

-- Owners and managers see their salon's tickets; anyone else sees the ones they opened.
drop policy if exists support_tickets_read on public.support_tickets;
create policy support_tickets_read on public.support_tickets for select using (
  public.i_manage(business_id) or (opened_by_user = auth.uid() and business_id in (select my_business_ids()))
);
drop policy if exists support_messages_read on public.support_messages;
create policy support_messages_read on public.support_messages for select using (
  not internal and ticket_id in (select id from public.support_tickets)
);
grant select on public.support_tickets, public.support_messages to authenticated;

drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select using (
  starts_at <= now() and (ends_at is null or ends_at > now())
  and (cardinality(business_ids) = 0 or business_ids && array(select my_business_ids()))
);
grant select on public.announcements to authenticated;
drop policy if exists announcement_dismissals_own on public.announcement_dismissals;
create policy announcement_dismissals_own on public.announcement_dismissals for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert on public.announcement_dismissals to authenticated;

drop policy if exists help_articles_read on public.help_articles;
create policy help_articles_read on public.help_articles for select using (published);
grant select on public.help_articles to anon, authenticated;
