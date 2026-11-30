-- A partial deposit keeps the appointment pending. Serialize totals with the appointment lock.
create or replace function public.mark_deposit_received(p jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  appt appointments%rowtype;
  amount integer := coalesce((p->>'amount_cents')::int, 0);
  paid bigint;
  total bigint;
begin
  select * into appt from appointments where id = (p->>'appointment_id')::uuid for update;
  if not found or not appointment_is_open(appt.status) then
    raise exception 'This appointment is closed.' using errcode = 'P0002';
  end if;
  if amount <= 0 then
    raise exception 'Enter the deposit amount.' using errcode = '22023';
  end if;

  select coalesce(sum(amount_cents), 0) into paid from payments
    where appointment_id = appt.id and kind = 'deposit' and status = 'succeeded';
  select coalesce(sum(price_quoted_cents), 0) into total from appointment_services
    where appointment_id = appt.id;
  if paid + amount > total then
    raise exception 'That is more than the appointment total.' using errcode = '22023';
  end if;

  insert into payments (business_id, client_id, appointment_id, kind, method, amount_cents, status, external_reference)
  values (appt.business_id, appt.client_id, appt.id, 'deposit', (p->>'method')::payment_method,
          amount, 'succeeded', nullif(p->>'reference', ''));

  if appt.status = 'pending' and paid + amount >= appt.deposit_required_cents then
    update appointments set status = 'booked' where id = appt.id;
  end if;
end;
$$;

revoke all on function public.mark_deposit_received(jsonb) from public, anon;
grant execute on function public.mark_deposit_received(jsonb) to authenticated, service_role;
