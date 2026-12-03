-- Reserve the salon-local special price and confirm the total before creating a pickup hold.
create or replace function public.place_pickup_order(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  biz uuid := (p->>'business_id')::uuid;
  oid uuid := gen_random_uuid();
  item jsonb;
  prod record;
  want int;
  total int := 0;
  unit_price int;
  discount_percent int;
  special_group text;
  hold int := least(greatest(coalesce((p->>'hold_days')::int, 3), 1), 14);
begin
  if jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 0 or jsonb_array_length(p->'items') > 20 then
    raise exception 'Add between 1 and 20 products' using errcode = '22023';
  end if;
  select special->>'group', (special->>'percent')::int into special_group, discount_percent
  from (
    select store_settings #> '{merchandising,retailOffer}' as special,
           to_char(now() at time zone timezone, 'YYYY-MM-DD') as today
    from businesses where id = biz
  ) settings
  where today between special->>'startsOn' and special->>'endsOn'
    and special->>'percent' ~ '^([1-9]|[1-8][0-9]|90)$'
    and nullif(special->>'group', '') is not null;

  insert into shop_orders (id, business_id, code, customer_name, phone, email, source, total_cents, expires_at)
  values (oid, biz, p->>'code', p->>'customer_name', nullif(p->>'phone', ''), nullif(p->>'email', ''), nullif(p->>'source', ''), 0, now() + make_interval(days => hold));
  -- Lock in a fixed order so two orders for the same products don't deadlock.
  for item in select value from jsonb_array_elements(p->'items') order by value->>'product_id' loop
    want := (item->>'qty')::int;
    if want is null or want < 1 or want > 20 then
      raise exception 'Check the quantities' using errcode = '22023';
    end if;
    select id, name, brand, variant_label, price_cents, on_hand, catalog_group into prod
    from products
    where id = (item->>'product_id')::uuid and business_id = biz and not archived and storefront_listed
      and coalesce(catalog_type, 'retail') <> 'professional' and price_cents is not null
    for update;
    if not found then
      raise exception 'A product is no longer for sale' using errcode = 'P0002';
    end if;
    if prod.on_hand - reserved_qty(prod.id) < want then
      raise exception 'Only % left of %', greatest(floor(prod.on_hand - reserved_qty(prod.id)), 0), prod.name using errcode = '23514';
    end if;
    unit_price := prod.price_cents;
    if discount_percent is not null and prod.catalog_group = special_group then
      unit_price := unit_price - round(unit_price::numeric * discount_percent / 100)::int;
    end if;
    insert into shop_order_lines (order_id, product_id, name, qty, price_cents)
    values (oid, prod.id, trim(concat_ws(' ', prod.brand, prod.name, prod.variant_label)), want, unit_price);
    total := total + want * unit_price;
  end loop;
  if p->>'expected_total' is not null and (p->>'expected_total')::int <> total then
    raise exception 'Pickup price changed' using errcode = '23514';
  end if;
  update shop_orders set total_cents = total where id = oid;
  return oid;
end;
$$;
revoke all on function public.place_pickup_order(jsonb) from public, anon, authenticated;
grant execute on function public.place_pickup_order(jsonb) to service_role;
