-- Salon onboarding and feature settings.
--
-- Features: which parts of Chairvana a salon uses (online booking, checkout,
-- inventory, the front desk…). An owner picks a starting set in setup and can
-- change it any time. Turning a feature off keeps its data.
--   * salon_groups.feature_defaults: the organization's choice for every location.
--   * businesses.features: this salon's (or location's) own choices, over the group's.
--   * Both empty (null): the salon works exactly as before this release.
-- Each value is {"key": true|false}; unknown keys are ignored by the app.
--
-- Onboarding: the owner's setup wizard progress, kept on the server so it
-- resumes on any device. Versioned so a later wizard can tell old drafts apart.

alter table public.salon_groups add column if not exists feature_defaults jsonb;
alter table public.businesses add column if not exists features jsonb;
alter table public.businesses add column if not exists setup_profile text
  check (setup_profile in ('solo', 'team', 'multi'));

create table if not exists public.salon_onboarding (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  version int not null default 1,
  -- The step to return to: profile, branding, services, team, client, review.
  step text not null default 'type',
  -- Draft answers that aren't saved to salon records yet (profile choice, skipped steps…).
  data jsonb not null default '{}'::jsonb,
  -- Invitations already sent from the wizard, by email, so a retry never sends twice.
  invited jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  -- When the owner published public booking from the wizard.
  launched_at timestamptz
);
alter table public.salon_onboarding enable row level security;
grant all on public.salon_onboarding to service_role;
-- Read and written only through the server (no policies).
