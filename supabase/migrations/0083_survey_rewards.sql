-- Survey thank-you rewards, given once when a survey is finished: the reward
-- promised when it was sent (survey_responses.vars.rewardConfig). Discounts and
-- free items become client rewards used at checkout; gift card credit goes on
-- a new gift card in the client's name. The same for everyone, whatever they answered.

alter table public.client_rewards drop constraint if exists client_rewards_kind_check;
alter table public.client_rewards add constraint client_rewards_kind_check check (kind in ('loyalty', 'referral', 'welcome', 'survey'));

create or replace function public.issue_survey_reward(p_response uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r survey_responses%rowtype;
  cfg jsonb;
  k text;
  v int;
  exp date;
  nm text;
  price int;
  lbl text;
  rid uuid;
  card gift_cards%rowtype;
  who text;
  out jsonb;
begin
  select * into r from survey_responses where id = p_response for update;
  if not found or r.status <> 'completed' or r.client_id is null then return null; end if;
  if r.reward is not null then return r.reward; end if;
  cfg := r.vars -> 'rewardConfig';
  if cfg is null or jsonb_typeof(cfg) <> 'object' or coalesce((cfg ->> 'enabled')::boolean, false) = false then return null; end if;
  k := cfg ->> 'kind';
  v := coalesce((cfg ->> 'value')::int, 0);
  exp := current_date + greatest(7, least(365, coalesce((cfg ->> 'expireDays')::int, 90)));

  if k in ('percent', 'amount') then
    if v <= 0 or (k = 'percent' and v > 100) then return null; end if;
    lbl := case when k = 'percent' then v || '% off' else to_char(v / 100.0, 'FM$999,990.00') || ' off' end;
    lbl := replace(lbl, '.00 off', ' off');
    insert into client_rewards (business_id, client_id, kind, label, discount_kind, value, earned_appointment_id, expires_on)
    values (r.business_id, r.client_id, 'survey', 'Survey thank-you: ' || lbl, k, v, r.appointment_id, exp)
    on conflict (kind, earned_appointment_id) do nothing returning id into rid;
    out := jsonb_build_object('kind', k, 'label', lbl || ' your next visit', 'expiresOn', exp, 'rewardId', rid);
  elsif k in ('service', 'product') then
    if k = 'service' then
      select name, price_cents into nm, price from services where id = nullif(cfg ->> 'serviceId', '')::uuid and business_id = r.business_id;
    else
      select name, price_cents into nm, price from products where id = nullif(cfg ->> 'productId', '')::uuid and business_id = r.business_id;
    end if;
    if nm is null or coalesce(price, 0) <= 0 then return null; end if;
    insert into client_rewards (business_id, client_id, kind, label, discount_kind, value, earned_appointment_id, expires_on)
    values (r.business_id, r.client_id, 'survey', 'Survey thank-you: a free ' || nm, 'amount', price, r.appointment_id, exp)
    on conflict (kind, earned_appointment_id) do nothing returning id into rid;
    out := jsonb_build_object('kind', k, 'label', 'a free ' || nm || ' at your next visit', 'expiresOn', exp, 'rewardId', rid);
  elsif k = 'giftcard' then
    if v <= 0 or v > 50000 then return null; end if;
    select trim(first_name || ' ' || coalesce(last_name, '')) into who from clients where id = r.client_id;
    insert into gift_cards (business_id, code, initial_cents, balance_cents, purchaser_client_id, recipient_name, message, expires_on)
    values (r.business_id, new_gift_code(r.business_id), v, v, r.client_id, nullif(who, ''), 'Thank you for taking our survey!', exp)
    returning * into card;
    insert into gift_card_moves (business_id, card_id, change_cents, kind, note) values (r.business_id, card.id, v, 'issue', 'Survey thank-you');
    out := jsonb_build_object('kind', k, 'label', 'a ' || replace(to_char(v / 100.0, 'FM$999,990.00'), '.00', '') || ' gift card', 'expiresOn', exp, 'code', card.code, 'cardId', card.id);
  else
    return null;
  end if;

  update survey_responses set reward = out where id = r.id;
  return out;
end;
$$;
revoke all on function public.issue_survey_reward(uuid) from public, anon, authenticated;
grant execute on function public.issue_survey_reward(uuid) to service_role;

-- A stylist's own feedback: their section's answers and score, no client details.
create or replace function public.my_survey_feedback(p_business uuid, p_from timestamptz, p_to timestamptz)
returns table (completed_at timestamptz, services text, stylist_score smallint, answers jsonb, questions jsonb)
language sql stable security definer set search_path = public as $$
  select r.completed_at, r.vars ->> 'services', r.stylist_score,
    coalesce((select jsonb_object_agg(a.key, a.value) from jsonb_each(r.answers) a
      where a.key in (select q ->> 'key' from jsonb_array_elements(r.questions) q where q ->> 'section' = 'stylist')), '{}'::jsonb),
    coalesce((select jsonb_agg(q) from jsonb_array_elements(r.questions) q where q ->> 'section' = 'stylist'), '[]'::jsonb)
  from survey_responses r
  where r.business_id = p_business
    and r.status = 'completed'
    and r.completed_at >= p_from and r.completed_at < p_to
    and r.staff_id in (select id from staff where auth_user_id = auth.uid() and business_id = p_business)
  order by r.completed_at desc
  limit 500;
$$;
revoke all on function public.my_survey_feedback(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.my_survey_feedback(uuid, timestamptz, timestamptz) to authenticated;
