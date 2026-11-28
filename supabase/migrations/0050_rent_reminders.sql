-- Booth rent due dates and reminders.
--   staff.booth_rent_due_day: weekly rent, the weekday it's due (0 = Sunday … 6 = Saturday);
--                             monthly rent, the day of the month (1–28). Null: Monday / the 1st.
--   staff.booth_rent_since:   first day rent is owed (the running balance counts from here).
--   businesses.rent_settings: reminders before the due date and while past due.
alter table staff add column if not exists booth_rent_due_day int check (booth_rent_due_day between 0 and 28);
alter table staff add column if not exists booth_rent_since date;
alter table businesses add column if not exists rent_settings jsonb not null default '{}'::jsonb;
