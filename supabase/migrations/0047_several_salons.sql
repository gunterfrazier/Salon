-- Stylists at several salons (or a salon and their own business).
--
-- 1. One login can be on more than one team: one team record per salon per login
--    (the first schema allowed one team record per login in total).
alter table staff drop constraint if exists staff_auth_user_id_key;
create unique index if not exists staff_one_per_salon on staff (business_id, auth_user_id) where auth_user_id is not null;

-- 2. Their booked time at their other salons, as plain times (no clients, services or
--    salon names), so no salon books them while they're with a client elsewhere.
--    Hands-on time of appointments and their personal time off. Readable by the server
--    and by people on the asking stylist's team.
create or replace function public.other_salon_busy(p_staff uuid, p_from timestamptz, p_to timestamptz)
returns table (start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = public as $$
  with me as (
    select s.id, s.business_id, s.auth_user_id from staff s
     where s.id = p_staff and s.auth_user_id is not null
       and (coalesce(auth.jwt() ->> 'role', '') = 'service_role'
            or s.business_id in (select my_business_ids()))
  ), others as (
    select o.id from staff o join me on o.auth_user_id = me.auth_user_id
     where o.business_id <> me.business_id and o.active and o.suspended_at is null
  )
  select lower(b.during), upper(b.during) from staff_busy_blocks b
   where b.staff_id in (select id from others) and b.during && tstzrange(p_from, p_to)
  union all
  select t.start_at, t.end_at from time_off t
   where t.staff_id in (select id from others) and not coalesce(t.salon_wide, false)
     and t.start_at < p_to and t.end_at > p_from
$$;
revoke execute on function public.other_salon_busy(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.other_salon_busy(uuid, timestamptz, timestamptz) to authenticated, service_role;
