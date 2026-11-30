-- A product row remains the stock-bearing variant so existing formulas,
-- barcodes, sales and stock histories keep their original product IDs.
alter table public.products
  add column if not exists catalog_type text check (catalog_type in ('professional','retail','merchandise')),
  add column if not exists catalog_group text check (length(catalog_group) <= 80),
  add column if not exists variant_label text check (length(variant_label) <= 80),
  add column if not exists sku text check (length(sku) <= 64),
  add column if not exists pos_hidden boolean not null default false;

create unique index if not exists products_location_sku
  on public.products (business_id, lower(sku)) where sku is not null;

drop index if exists public.products_identity;
create unique index products_identity on public.products
  (business_id, lower(brand), lower(coalesce(line, '')), lower(coalesce(shade, name)), coalesce(size, 0), lower(coalesce(variant_label, '')));
