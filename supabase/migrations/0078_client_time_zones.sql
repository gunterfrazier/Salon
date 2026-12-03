-- Clients see times in their own zone. Their device's zone is saved when they
-- book, so texts and emails (which can't ask the device) use it too.
alter table public.clients add column if not exists timezone text;

-- "Add to calendar": a private link per appointment for its calendar file.
alter table public.appointments add column if not exists calendar_token uuid not null default gen_random_uuid();
create unique index if not exists appointments_calendar_token on public.appointments (calendar_token);
