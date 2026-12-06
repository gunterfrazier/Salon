-- Draft header and line replacement are a single transaction.
create or replace function public.hv_save_po_draft(p_order uuid, p_expected date, p_note text, p_rows jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  po hv_pos%rowtype;
begin
  select * into po from hv_pos where id = p_order for update;
  if not found or po.status <> 'draft' then
    raise exception 'Only a draft purchase order can be changed';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then
    raise exception 'Invalid purchase order lines';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_rows) as r(variant_id uuid, qty int, cost_cents int)
    where r.variant_id is null or r.qty is null or r.qty not between 1 and 100000 or r.cost_cents is null or r.cost_cents < 0
  ) then raise exception 'Invalid purchase order line'; end if;

  delete from hv_po_lines where po_id = p_order;
  insert into hv_po_lines(po_id, variant_id, qty, cost_cents)
    select p_order, r.variant_id, r.qty, r.cost_cents
    from jsonb_to_recordset(p_rows) as r(variant_id uuid, qty int, cost_cents int);
  update hv_pos set expected_on=p_expected, note=left(coalesce(p_note,''),1000), updated_at=now() where id=p_order;
end;
$$;
revoke all on function public.hv_save_po_draft(uuid,date,text,jsonb) from public, anon, authenticated;
grant execute on function public.hv_save_po_draft(uuid,date,text,jsonb) to service_role;
