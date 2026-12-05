-- Client surveys. The salon builds its survey (businesses.survey_settings);
-- each visit that gets one has a survey_responses row with a private link.
-- Answers about the app go to app_feedback, which only Chairvana can read.

alter table public.businesses add column if not exists survey_settings jsonb not null default '{}'::jsonb;

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  staff_id uuid references public.staff(id) on delete set null,
  token text not null unique check (token ~ '^[0-9a-f]{64}$'),
  source text not null default 'auto' check (source in ('auto', 'manual')),
  status text not null default 'sent' check (status in ('sent', 'started', 'completed')),
  -- The questions as they were when it was sent, with names filled in.
  questions jsonb not null default '[]',
  vars jsonb not null default '{}',
  -- Salon, stylist and overall answers (app answers live in app_feedback).
  answers jsonb not null default '{}',
  salon_score smallint check (salon_score between 1 and 5),
  stylist_score smallint check (stylist_score between 1 and 5),
  nps smallint check (nps between 0 and 10),
  contact_ok boolean,
  reward jsonb,
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (appointment_id)
);
create index if not exists survey_responses_business on public.survey_responses (business_id, completed_at desc);
create index if not exists survey_responses_client on public.survey_responses (client_id, sent_at desc);
create index if not exists survey_responses_staff on public.survey_responses (staff_id, completed_at desc);

create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete set null,
  response_id uuid unique references public.survey_responses(id) on delete set null,
  answers jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_created on public.app_feedback (created_at desc);

alter table public.survey_responses enable row level security;
alter table public.app_feedback enable row level security;

-- Owners and managers read their salon's responses (with client names).
-- Writes go through the server; app feedback has no client policies at all.
drop policy if exists survey_responses_read on public.survey_responses;
create policy survey_responses_read on public.survey_responses for select using (public.i_manage(business_id));
grant select on public.survey_responses to authenticated;
revoke all on public.app_feedback from anon, authenticated;
