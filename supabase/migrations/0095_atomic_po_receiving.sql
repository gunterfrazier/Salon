-- Receive a PO in one transaction, rejecting stale or excessive receipts.
create or replace function public.hv_receive_po(p_order uuid, p_rows jsonb, p_by text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  po hv_pos%rowtype;
  line hv_po_lines%rowtype;
  r record;
  lot_id uuid;
  units integer := 0;
  complete boolean;
begin
  select * into po from hv_pos where id = p_order for update;
  if not found or po.status not in ('sent','partial') then
    raise exception 'Purchase order is not open for receiving';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'No receipt lines';
  end if;
  for r in select * from jsonb_to_recordset(p_rows) as x(line_id uuid, qty integer, expected_received integer, lot text, expires date, bin text) order by line_id loop
    select * into line from hv_po_lines where id = r.line_id and po_id = p_order for update;
    if not found or r.qty is null or r.qty <= 0 or r.expected_received is distinct from line.received_qty or r.qty > line.qty - line.received_qty then
      raise exception 'Invalid, excessive or stale receipt; reload the purchase order';
    end if;
    insert into hv_lots(variant_id,on_hand,lot,expires_on,bin)
      values(line.variant_id,r.qty,coalesce(r.lot,''),r.expires,coalesce(r.bin,'')) returning id into lot_id;
    insert into hv_stock_moves(variant_id,lot_id,change,reason,po_id,by_name)
      values(line.variant_id,lot_id,r.qty,'receive',p_order,coalesce(p_by,''));
    update hv_po_lines set received_qty = received_qty + r.qty where id = line.id;
    if line.cost_cents > 0 then
      update hv_variants set cost_cents = line.cost_cents, default_bin = coalesce(nullif(r.bin,''),default_bin) where id = line.variant_id;
    end if;
    units := units + r.qty;
  end loop;
  select not exists(select 1 from hv_po_lines where po_id = p_order and received_qty < qty) into complete;
  update hv_pos set status = case when complete then 'received' else 'partial' end,
    received_at = case when complete then now() else null end, updated_at=now() where id = p_order;
  return jsonb_build_object('units',units,'complete',complete);
end;
$$;
revoke all on function public.hv_receive_po(uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.hv_receive_po(uuid,jsonb,text) to service_role;
