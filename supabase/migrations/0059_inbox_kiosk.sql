-- Buildout Release 1: the shared inbox, team chat, locked kiosk tablets and the staff clock.
--
-- Inbox: one thread per client and channel at a location. Texts a client sends to the salon
-- number land here (the Twilio webhook), and staff reply from the Inbox page. Read state is
-- per person. Team chat is separate from client threads and never shown to clients.
--
-- Kiosk devices: a tablet is locked to one job (client check-in or the staff time clock).
-- It keeps a device key in a cookie, has no staff sign-in, and is revoked remotely if lost.
-- Staff clock in on it with a personal PIN (stored hashed with the location's id).

create table if not exists public.inbox_threads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  channel text not null check (channel in ('sms', 'email')),
  -- Phone as 10 digits, or a lowercased email.
  contact text not null check (length(contact) between 3 and 254),
  contact_name text,
  status text not null default 'open' check (status in ('open', 'closed')),
  assigned_to uuid references public.staff(id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists inbox_threads_one_per_contact on public.inbox_threads (business_id, channel, contact);
create index if not exists inbox_threads_recent on public.inbox_threads (business_id, status, last_message_at desc);
alter table public.inbox_threads enable row level security;
create policy inbox_threads_read on public.inbox_threads for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.inbox_threads to authenticated;
grant all on public.inbox_threads to service_role;

create table if not exists public.inbox_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.inbox_threads(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  body text not null check (length(body) between 1 and 1600),
  author_staff_id uuid references public.staff(id) on delete set null,
  -- The outbox row that sends a reply, and the provider's id for an inbound text.
  outbox_id uuid references public.messages(id) on delete set null,
  provider_id text,
  created_at timestamptz not null default now()
);
create unique index if not exists inbox_messages_provider on public.inbox_messages (provider_id) where provider_id is not null;
create index if not exists inbox_messages_thread on public.inbox_messages (thread_id, created_at);
alter table public.inbox_messages enable row level security;
create policy inbox_messages_read on public.inbox_messages for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.inbox_messages to authenticated;
grant all on public.inbox_messages to service_role;

create table if not exists public.inbox_reads (
  thread_id uuid not null references public.inbox_threads(id) on delete cascade,
  staff_id uuid not null references public.staff(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (thread_id, staff_id)
);
alter table public.inbox_reads enable row level security;
grant all on public.inbox_reads to service_role;

create table if not exists public.team_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  channel text not null default 'general' check (channel ~ '^[a-z0-9-]{1,30}$'),
  author_staff_id uuid references public.staff(id) on delete set null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists team_messages_recent on public.team_messages (business_id, channel, created_at desc);
alter table public.team_messages enable row level security;
create policy team_messages_read on public.team_messages for select to authenticated using (business_id in (select public.my_business_ids()));
grant select on public.team_messages to authenticated;
grant all on public.team_messages to service_role;

create table if not exists public.kiosk_devices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  mode text not null check (mode in ('check_in', 'staff_clock')),
  key_hash text not null unique,
  exit_pin_hash text not null,
  paired_by uuid references public.staff(id) on delete set null,
  paired_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  -- Wrong PINs in a row on this tablet, and when it can be tried again.
  failed_pins int not null default 0,
  locked_until timestamptz
);
create index if not exists kiosk_devices_business on public.kiosk_devices (business_id, paired_at desc);
alter table public.kiosk_devices enable row level security;
-- Device keys and PIN hashes never leave the server.
grant all on public.kiosk_devices to service_role;

alter table public.staff add column if not exists clock_pin_hash text;
create unique index if not exists staff_clock_pin on public.staff (clock_pin_hash) where clock_pin_hash is not null;

-- Unpaid breaks inside a shift ([{start, end}]), and where the punch came from.
alter table public.time_entries add column if not exists breaks jsonb not null default '[]'::jsonb;
alter table public.time_entries add column if not exists source text not null default 'app';
alter table public.time_entries drop constraint if exists time_entries_source_check;
alter table public.time_entries add constraint time_entries_source_check check (source in ('app', 'kiosk', 'manager'));
