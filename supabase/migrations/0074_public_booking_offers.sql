alter table public.promo_codes add column if not exists public_booking boolean not null default false;

-- Lock the offer before checking the final limits. The booking and its
-- redemption must either both succeed or both roll back.
create or replace function public.book_appointment_with_promo(
  p jsonb, expected jsonb, discount integer
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  offer promo_codes%rowtype;
  salon uuid := (p->>'business_id')::uuid;
  client uuid := (p->>'client_id')::uuid;
  local_zone text;
  visit_date date;
  total_uses bigint;
  client_uses bigint;
  appt uuid;
begin
  select * into offer from promo_codes
    where id = (expected->>'id')::uuid and business_id = salon for update;
  if not found or (to_jsonb(offer) - 'business_id' - 'created_at') is distinct from expected or not offer.active then
    raise exception 'The offer changed. Apply the code again.' using errcode = 'P0740';
  end if;

  select timezone into local_zone from businesses where id = salon;
  visit_date := ((p->>'start_at')::timestamptz at time zone local_zone)::date;
  if (offer.starts_on is not null and visit_date < offer.starts_on)
     or (offer.ends_on is not null and visit_date > offer.ends_on) then
    raise exception 'That offer is not available on this date.' using errcode = 'P0740';
  end if;

  select count(*), count(*) filter (where r.client_id = client)
    into total_uses, client_uses
    from promo_redemptions r
    left join appointments a on a.id = r.appointment_id
    where r.promo_id = offer.id and a.status is distinct from 'cancelled'::appointment_status;
  if (offer.max_uses is not null and total_uses >= offer.max_uses) or client_uses >= offer.per_client then
    raise exception 'That offer has reached its usage limit.' using errcode = 'P0740';
  end if;
  if offer.new_clients_only and (
     exists (select 1 from clients where id = client and business_id = salon and prior_visit_count > 0)
     or exists (select 1 from appointments where business_id = salon and client_id = client and status = 'completed')
  ) then
    raise exception 'That offer is for new clients.' using errcode = 'P0740';
  end if;

  appt := book_appointment(p);
  insert into promo_redemptions (business_id, promo_id, client_id, appointment_id, discount_cents)
    values (salon, offer.id, client, appt, discount);
  return appt;
end;
$$;

revoke all on function public.book_appointment_with_promo(jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.book_appointment_with_promo(jsonb, jsonb, integer) to service_role;
