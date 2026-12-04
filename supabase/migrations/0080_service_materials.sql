-- Cost tracker: a typical materials cost per service (color, developer, foils,
-- product used). Visits with color or product logged use that instead.
alter table public.services
  add column if not exists materials_cents integer not null default 0 check (materials_cents between 0 and 100000);

-- Demo salons: a starting estimate so the cost tracker has something to show
-- (about 12% of the price for color services, 4% for the rest). Only where it
-- isn't set yet; owners can change it under Settings → Services.
update public.services s
set materials_cents = round(s.price_cents * case when s.deposit_category = 'color' then 0.12 else 0.04 end)
where s.materials_cents = 0
  and s.price_cents > 0
  and exists (select 1 from public.demo_rows d where d.business_id = s.business_id and d.tbl = 'clients');
