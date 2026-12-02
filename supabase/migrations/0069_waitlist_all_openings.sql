-- History covers all offered starts. Keep the most recent offer time and count
-- for the staff view, and backfill older starts from the existing outbox keys.
alter table public.waitlist add column offer_token uuid not null default gen_random_uuid() unique;

with history as (
  select w.id, array_agg(distinct slots.slot order by slots.slot) as starts
  from public.waitlist w
  join public.messages m on m.business_id = w.business_id
    and split_part(m.dedupe_key, ':', 2) = w.id::text
  cross join lateral unnest(string_to_array(split_part(m.dedupe_key, ':', 3), '|')) as slots(slot)
  where w.status = 'active' and m.template = 'waitlistOffer' and m.dedupe_key like 'waitlist:%'
  group by w.id
)
update public.waitlist w set last_offered_slots = array(
  select distinct slot from unnest(w.last_offered_slots || h.starts) as slots(slot)
)
from history h where h.id = w.id;

comment on column public.waitlist.last_offered_slots is 'Distinct salon-local starts already offered for this entry';

-- Reserve the offer and write its outbox rows together, including skipped
-- deliveries. A concurrent scan can only commit once for an entry version.
create function public.queue_waitlist_offer(
  p_business uuid, p_entry uuid, p_offer_count integer, p_slots text[],
  p_now timestamptz, p_messages jsonb
) returns integer
language plpgsql set search_path = public, pg_temp as $$
declare
  recipient uuid;
  queued integer;
begin
  update public.waitlist
  set offers = offers + 1, last_offered_at = p_now,
      last_offered_slots = last_offered_slots || p_slots
  where id = p_entry and business_id = p_business and status = 'active'
    and offers = p_offer_count
    and cardinality(p_slots) > 0
    and not (last_offered_slots && p_slots)
    and jsonb_array_length(p_messages) > 0
  returning client_id into recipient;
  if not found then return 0; end if;

  with inserted as (
    insert into public.messages (business_id, client_id, audience, channel, template, body,
      to_address, dedupe_key, send_after, status, error)
    select p_business, recipient, 'client', m.channel, 'waitlistOffer', m.body,
      m.to_address, 'waitlist:' || p_entry || ':offer-' || (p_offer_count + 1),
      p_now, m.status, m.error
    from jsonb_to_recordset(p_messages) as m(channel text, body text, to_address text, status text, error text)
    returning status
  )
  select count(*)::integer into queued from inserted where status = 'queued';
  return queued;
end;
$$;

revoke all on function public.queue_waitlist_offer(uuid, uuid, integer, text[], timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.queue_waitlist_offer(uuid, uuid, integer, text[], timestamptz, jsonb) to service_role;
