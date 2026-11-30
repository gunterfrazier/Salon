alter table public.businesses add column if not exists catalog_pricing jsonb not null default '{"defaultMarkup":null,"rules":[]}'::jsonb;
alter table public.products
  add column if not exists catalog_tags text[] not null default '{}',
  add column if not exists price_override_cents int check (price_override_cents >= 0),
  add column if not exists storefront_listed boolean not null default false;

create table public.catalog_price_batches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  changes jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table public.catalog_price_batches enable row level security;
grant all on public.catalog_price_batches to service_role;

create function public.apply_catalog_prices(location uuid, expected_rules jsonb, picks jsonb) returns uuid
language plpgsql set search_path = public as $$
declare
  batch_id uuid;
  changed int;
begin
  if not exists (select 1 from public.businesses where id = location and catalog_pricing = expected_rules for update) then
    raise exception 'Pricing rules changed. Refresh your preview.' using errcode = '40001';
  end if;
  update public.products as product set price_cents = pick.next_price
    from jsonb_to_recordset(picks) as pick(id uuid, previous_price int, next_price int, cost int, override_price int, brand text, line text, vendor text, tags text[])
    where product.id = pick.id and product.business_id = location and not product.archived
      and product.price_cents is not distinct from pick.previous_price and product.cost_cents is not distinct from pick.cost
      and product.price_override_cents is not distinct from pick.override_price
      and product.brand = pick.brand and product.line is not distinct from pick.line
      and product.vendor is not distinct from pick.vendor and product.catalog_tags = pick.tags;
  get diagnostics changed = row_count;
  if changed <> jsonb_array_length(picks) then
    raise exception 'A product changed. Refresh your preview.' using errcode = '40001';
  end if;
  insert into public.catalog_price_batches(business_id,changes) values (location,picks) returning id into batch_id;
  return batch_id;
end;
$$;

create function public.undo_catalog_prices(location uuid, batch uuid) returns integer
language plpgsql set search_path = public as $$
declare
  picks jsonb;
  changed int;
begin
  perform 1 from public.businesses where id = location for update;
  select changes into picks from public.catalog_price_batches where id = batch and business_id = location and undone_at is null for update;
  if picks is null then raise exception 'This batch is no longer available.' using errcode = '40001'; end if;
  update public.products as product set price_cents = pick.previous_price
    from jsonb_to_recordset(picks) as pick(id uuid, previous_price int, next_price int)
    where product.id = pick.id and product.business_id = location and product.price_cents = pick.next_price;
  get diagnostics changed = row_count;
  if changed <> jsonb_array_length(picks) then
    raise exception 'A price has changed since publication. No prices were undone.' using errcode = '40001';
  end if;
  update public.catalog_price_batches set undone_at = now() where id = batch and business_id = location;
  return changed;
end;
$$;

revoke all on function public.apply_catalog_prices(uuid, jsonb, jsonb), public.undo_catalog_prices(uuid, uuid) from public, anon, authenticated;
grant execute on function public.apply_catalog_prices(uuid, jsonb, jsonb), public.undo_catalog_prices(uuid, uuid) to service_role;
