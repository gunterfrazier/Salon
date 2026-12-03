-- Physical gift cards: the salon's own printed cards with a magnetic stripe,
-- a barcode or a printed number. Cards are added as stock (not activated, no
-- money on them); selling one activates it and loads the amount. Paying with
-- one works by swipe, scan or typing, like a code.

alter table public.gift_cards
  add column if not exists card_number text check (card_number ~ '^[A-Z0-9]{4,40}$');
create unique index if not exists gift_cards_card_number_key on public.gift_cards (business_id, card_number) where card_number is not null;

-- Stock: "inactive" cards with nothing on them yet.
alter table public.gift_cards drop constraint if exists gift_cards_status_check;
alter table public.gift_cards add constraint gift_cards_status_check check (status in ('active', 'void', 'inactive'));
alter table public.gift_cards drop constraint if exists gift_cards_initial_cents_check;
alter table public.gift_cards add constraint gift_cards_initial_cents_check
  check ((status = 'inactive' and initial_cents = 0 and balance_cents = 0) or (status <> 'inactive' and initial_cents > 0));

-- Add printed cards as stock; numbers already on file are skipped.
create or replace function public.register_gift_cards(biz uuid, numbers text[])
returns integer
language plpgsql
set search_path = public
as $$
declare
  n text;
  added int := 0;
begin
  if coalesce(array_length(numbers, 1), 0) > 500 then
    raise exception 'Add up to 500 cards at a time' using errcode = '22023';
  end if;
  foreach n in array numbers loop
    if n !~ '^[A-Z0-9]{4,40}$' then
      raise exception 'Check card number %', n using errcode = '22023';
    end if;
    insert into gift_cards (business_id, code, card_number, initial_cents, balance_cents, status)
    values (biz, new_gift_code(biz), n, 0, 0, 'inactive')
    on conflict (business_id, card_number) where card_number is not null do nothing;
    if found then added := added + 1; end if;
  end loop;
  return added;
end;
$$;

-- Selling a gift card: a new digital code, or a physical card (activated with the amount).
create or replace function public.sell_gift_card(p jsonb)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  biz uuid := (p->>'business_id')::uuid;
  amt int := (p->>'amount_cents')::int;
  num text := nullif(p->>'card_number', '');
  card gift_cards%rowtype;
begin
  if amt is null or amt <= 0 or amt > 100000 then
    raise exception 'Enter an amount up to $1,000' using errcode = '22023';
  end if;
  if num is not null then
    if num !~ '^[A-Z0-9]{4,40}$' then
      raise exception 'Check the card number' using errcode = '22023';
    end if;
    select * into card from gift_cards where business_id = biz and card_number = num for update;
    if found and card.status = 'active' then
      raise exception 'This card is already active with % on it. Use it at checkout, or pick another card.', to_char(card.balance_cents / 100.0, 'FM$999,990.00') using errcode = '23505';
    elsif found and card.status = 'void' then
      raise exception 'This card was cancelled. Use another card.' using errcode = '22023';
    elsif found then
      update gift_cards set status = 'active', initial_cents = amt, balance_cents = amt,
        purchaser_client_id = nullif(p->>'client_id', '')::uuid, recipient_name = nullif(trim(p->>'recipient_name'), ''),
        message = nullif(trim(p->>'message'), ''), expires_on = nullif(p->>'expires_on', '')::date, created_at = now()
      where id = card.id returning * into card;
    else
      insert into gift_cards (business_id, code, card_number, initial_cents, balance_cents, purchaser_client_id, recipient_name, message, expires_on)
      values (biz, new_gift_code(biz), num, amt, amt, nullif(p->>'client_id', '')::uuid, nullif(trim(p->>'recipient_name'), ''), nullif(trim(p->>'message'), ''), nullif(p->>'expires_on', '')::date)
      returning * into card;
    end if;
  else
    insert into gift_cards (business_id, code, initial_cents, balance_cents, purchaser_client_id, recipient_name, message, expires_on)
    values (biz, new_gift_code(biz), amt, amt, nullif(p->>'client_id', '')::uuid, nullif(trim(p->>'recipient_name'), ''), nullif(trim(p->>'message'), ''), nullif(p->>'expires_on', '')::date)
    returning * into card;
  end if;
  insert into gift_card_moves (business_id, card_id, change_cents, kind, note) values (biz, card.id, amt, 'issue', case when num is null then 'Sold' else 'Sold and activated' end);
  insert into payments (business_id, client_id, kind, method, amount_cents, status, external_reference, note)
  values (biz, card.purchaser_client_id, 'gift_card', (p->>'method')::payment_method, amt, 'succeeded', nullif(p->>'reference', ''), 'gift_card:' || coalesce(card.card_number, card.code));
  return jsonb_build_object('id', card.id, 'code', card.code, 'card_number', card.card_number);
end;
$$;

revoke all on function public.register_gift_cards(uuid, text[]) from public, anon;
grant execute on function public.register_gift_cards(uuid, text[]) to authenticated, service_role;
