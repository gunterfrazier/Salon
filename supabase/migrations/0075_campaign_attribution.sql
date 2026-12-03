alter table public.promo_codes add column if not exists public_showcase boolean not null default false;

alter table public.promo_redemptions add column if not exists campaign_channel text
  check (campaign_channel in ('salon', 'social', 'email', 'sms', 'screen'));

create or replace function public.book_campaign_appointment(p jsonb, expected jsonb, discount integer, channel text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare appt uuid;
begin
  appt := book_appointment_with_promo(p, expected, discount);
  update promo_redemptions set campaign_channel = channel
    where appointment_id = appt and promo_id = (expected->>'id')::uuid;
  return appt;
end;
$$;
revoke all on function public.book_campaign_appointment(jsonb, jsonb, integer, text) from public, anon, authenticated;
grant execute on function public.book_campaign_appointment(jsonb, jsonb, integer, text) to service_role;
