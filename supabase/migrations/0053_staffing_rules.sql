-- Each salon location owns its own staffing plan, like its shifts and hours.
alter table public.businesses
  add column if not exists staffing_rules jsonb not null default '{"templates":[],"overrides":[]}'::jsonb
  check (jsonb_typeof(staffing_rules) = 'object');
