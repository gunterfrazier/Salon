-- A fulfillment transition and stock debit either both commit or neither does.
create or replace function public.hv_move_order_stock(p_order uuid, p_from text, p_to text, p_by text, p_patch jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  o hv_orders%rowtype;
  short jsonb;
begin
  select * into o from hv_orders where id=p_order for update;
  if not found or o.status <> p_from then raise exception 'Order changed; reload'; end if;
  if not (
    (o.status='placed' and p_to in ('processing','cancelled'))
    or (o.status='processing' and (p_to='cancelled' or (p_to='ready_for_pickup' and o.fulfillment='pickup') or (p_to='shipped' and o.fulfillment in ('ship','delivery')) or (p_to='delivered' and o.fulfillment='delivery')))
    or (o.status in ('shipped','ready_for_pickup') and p_to='delivered')
    or (o.status='awaiting_payment' and p_to='cancelled')
  ) then raise exception 'Invalid order transition'; end if;
  if p_to='cancelled' and o.payment_status='paid' then raise exception 'Refund before cancellation'; end if;

  if p_to in ('shipped','ready_for_pickup','delivered') then
    -- Consistent variant ordering serializes competing orders and avoids deadlocks.
    perform v.id from hv_variants v
    where v.id in (select variant_id from hv_order_lines where order_id=p_order)
    order by v.id for update;
    short := hv_take_order_stock(p_order,p_by);
    if jsonb_array_length(short)>0 then raise exception 'Warehouse stock is short: %', short; end if;
  end if;

  update hv_orders set status=p_to, updated_at=now(),
    shipped_at=case when p_to='shipped' then now() else shipped_at end,
    carrier=case when p_to='shipped' then coalesce(p_patch->>'carrier','') else carrier end,
    tracking=case when p_to='shipped' then coalesce(p_patch->>'tracking','') else tracking end,
    delivered_at=case when p_to='delivered' then now() else delivered_at end,
    picked_up_at=case when p_to='delivered' and p_from='ready_for_pickup' then now() else picked_up_at end,
    delivered_to=case when p_to='delivered' and p_patch ? 'delivered_to' then coalesce(p_patch->>'delivered_to','') else delivered_to end,
    delivery_photo=case when p_to='delivered' and p_patch ? 'delivery_photo' then p_patch->>'delivery_photo' else delivery_photo end,
    delivery_signature=case when p_to='delivered' and p_patch ? 'delivery_signature' then p_patch->>'delivery_signature' else delivery_signature end,
    cancelled_at=case when p_to='cancelled' then now() else cancelled_at end,
    payable_on=case when channel='store' and p_to in ('shipped','delivered') then (p_patch->>'payable_on')::date else payable_on end
  where id=p_order;
end;
$$;
revoke all on function public.hv_move_order_stock(uuid,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.hv_move_order_stock(uuid,text,text,text,jsonb) to service_role;
