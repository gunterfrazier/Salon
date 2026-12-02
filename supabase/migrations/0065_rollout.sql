-- Rollout controls: new experiences go to a pilot first, then everyone, and
-- each can be paused on its own without losing what salons already set up.
--   onboarding_wizard:   the owner setup wizard (and holding new salons' online
--                        booking until the owner publishes it)
--   guest_booking_layout: the full-photo phone booking design
-- mode: off (nobody), pilot (listed salons, plus new salons when new_salons is on), all.
-- No row: pilot with nobody listed.

create table if not exists public.platform_rollout (
  key text primary key check (key in ('onboarding_wizard', 'guest_booking_layout')),
  mode text not null default 'pilot' check (mode in ('off', 'pilot', 'all')),
  pilot_business_ids uuid[] not null default '{}',
  -- Pilot: salons created from now on join automatically.
  new_salons boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.platform_rollout enable row level security;
grant all on public.platform_rollout to service_role;
-- Read and written only through the server (no policies).

-- Setup funnel, for the pilot: when each salon reached each step and finished.
create table if not exists public.onboarding_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  event text not null check (length(event) between 1 and 40),
  step text,
  at timestamptz not null default now()
);
create index if not exists onboarding_events_business on public.onboarding_events (business_id, at);
alter table public.onboarding_events enable row level security;
grant all on public.onboarding_events to service_role;
