-- Demo salon: fills a test salon with realistic sample data for every feature
-- (team, clients, a calendar from six weeks ago to two weeks ahead, checkouts
-- with tips and retail, reviews, formulas, inventory, gift cards, packages,
-- promo codes, rewards, the waitlist, walk-ins, shifts, time clock, inbox and
-- team chat). Running it again clears the earlier demo data and builds it
-- fresh around today, so the calendar stays current.
--
-- Safe for messages: sample clients have no email and haven't agreed to texts,
-- and their phone numbers are in the 555-01xx range set aside for fiction, so
-- reminders and notices never go out to them.
--
-- Only demo rows are removed on a refresh (tracked in demo_rows), along with
-- anything testers made for sample clients, sample team members or sample
-- appointments. The salon's own records are left alone.

create table if not exists public.demo_rows (
  business_id uuid not null references public.businesses(id) on delete cascade,
  tbl text not null,
  row_id uuid not null,
  primary key (business_id, tbl, row_id)
);
alter table public.demo_rows enable row level security;
grant all on public.demo_rows to service_role;

create or replace function public.clear_demo_salon(p_business uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clients uuid[];
  v_staff uuid[];
  v_products uuid[];
  v_appts uuid[];
begin
  select coalesce(array_agg(row_id), '{}') into v_clients from demo_rows where business_id = p_business and tbl = 'clients';
  select coalesce(array_agg(row_id), '{}') into v_staff from demo_rows where business_id = p_business and tbl = 'staff';
  select coalesce(array_agg(row_id), '{}') into v_products from demo_rows where business_id = p_business and tbl = 'products';
  -- Demo appointments, plus any a tester made for a sample client or sample team member.
  select coalesce(array_agg(id), '{}') into v_appts from appointments
   where business_id = p_business
     and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'appointments')
          or client_id = any(v_clients) or staff_id = any(v_staff));

  delete from payments where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts));
  delete from sale_items where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts) or product_id = any(v_products));
  delete from client_flags where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts));
  delete from balances where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts));
  delete from color_formulas where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts));
  delete from reviews where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts) or staff_id = any(v_staff));
  delete from messages where business_id = p_business and (client_id = any(v_clients) or appointment_id = any(v_appts));
  delete from walkins where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'walkins') or client_id = any(v_clients) or staff_id = any(v_staff));
  delete from waitlist where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'waitlist') or client_id = any(v_clients));
  delete from gift_cards where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'gift_cards') or purchaser_client_id = any(v_clients));
  delete from client_packages where business_id = p_business and (client_id = any(v_clients) or template_id in (select row_id from demo_rows where business_id = p_business and tbl = 'package_templates'));
  delete from package_templates where business_id = p_business and id in (select row_id from demo_rows where business_id = p_business and tbl = 'package_templates');
  delete from promo_codes where business_id = p_business and id in (select row_id from demo_rows where business_id = p_business and tbl = 'promo_codes');
  delete from client_rewards where business_id = p_business and client_id = any(v_clients);
  delete from inbox_threads where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'inbox_threads') or client_id = any(v_clients));
  delete from team_messages where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'team_messages') or author_staff_id = any(v_staff));
  delete from shifts where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'shifts') or staff_id = any(v_staff));
  delete from time_entries where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'time_entries') or staff_id = any(v_staff));
  delete from time_off where business_id = p_business and (id in (select row_id from demo_rows where business_id = p_business and tbl = 'time_off') or staff_id = any(v_staff));
  delete from staff_busy_blocks where staff_id = any(v_staff);
  delete from appointments where id = any(v_appts);
  delete from clients where id = any(v_clients);

  -- Products a tester sold online can't be removed; archive those instead.
  begin
    delete from products where id = any(v_products);
  exception when foreign_key_violation then
    update products set archived = true where id = any(v_products);
  end;
  begin
    delete from staff where id = any(v_staff);
  exception when foreign_key_violation then
    update staff set active = false, bookable = false where id = any(v_staff);
  end;

  delete from demo_rows where business_id = p_business;
end;
$$;

create or replace function public.seed_demo_salon(p_business uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  b record;
  tz text;
  hours jsonb;
  today date;
  d date;
  wk text;
  open_t time;
  close_t time;
  t timestamptz;
  t_end timestamptz;
  close_at timestamptz;
  v_id uuid;
  v_appt uuid;
  v_client uuid;
  v_status appointment_status;
  st record;
  sv record;
  i int;
  n int;
  r float8;
  dur int;
  tip int;
  online boolean;
  v_staff_ids uuid[];
  v_clients uuid[] := '{}';
  v_svc uuid[];
  v_retail uuid[];
  v_jordan uuid;
  v_maya uuid;
  v_alex uuid;
  v_tasha uuid;
  v_cut uuid;
  v_blowout uuid;
  v_gloss uuid;
  v_tpl uuid;
  v_thread uuid;
  v_sale uuid;
  v_prod record;
  counts jsonb;
  firsts text[] := array['Ava','Brooke','Chloe','Dana','Ella','Faith','Grace','Hannah','Isla','Jade','Kayla','Lena','Mia','Nora','Olivia','Paige','Quinn','Riley','Sophie','Tessa','Uma','Violet','Willow','Ximena','Yara','Zoe','Aaliyah','Bella','Camila','Destiny','Emma','Gabby','Harper','Ivy','Josie','Kendall','Lucy','Marcus','Nate','Owen'];
  lasts text[] := array['Adams','Bennett','Carter','Dawson','Ellis','Foster','Garcia','Hayes','Irwin','Jensen','Kim','Lawson','Morgan','Nguyen','Owens','Patel','Quincy','Russell','Shaw','Tate','Underwood','Vaughn','Walsh','Xu','Young','Zimmerman','Brooks','Cole','Diaz','Evans','Fleming','Grant','Hill','Ingram','Jordan','Knight','Lopez','Moore','Nash','Ortiz'];
  review_bodies text[] := array[
    'Love my color! Exactly what I asked for.',
    'Always a great experience. The salon is so relaxing.',
    'Best haircut I''ve had in years.',
    'Booked online in a minute and was in and out on time.',
    'Super friendly and listened to what I wanted.',
    'My blowout lasted all week!'];
  methods payment_method[] := array['card','card','card','cash','venmo','zelle','cash_app_pay','apple_pay']::payment_method[];
begin
  select id, timezone, business_hours into b from businesses where id = p_business;
  if not found then raise exception 'No salon %', p_business; end if;
  perform clear_demo_salon(p_business);
  perform setseed(0.42);

  tz := coalesce(nullif(b.timezone, ''), 'America/Chicago');
  hours := coalesce(b.business_hours, '{"tue":["09:00","17:00"],"wed":["09:00","17:00"],"thu":["09:00","19:00"],"fri":["09:00","19:00"],"sat":["09:00","15:00"]}'::jsonb);
  today := (now() at time zone tz)::date;

  -- Every feature on, team salon, online booking open.
  update businesses set features = null, setup_profile = 'team' where id = p_business;

  -- Team: two stylists, a booth renter, a manager who also takes clients, and the front desk.
  insert into staff (business_id, role, display_name, email, phone, bookable, color, title, bio, specialties, profile_public, pay_type, service_commission_pct, retail_commission_pct, sort)
  values (p_business, 'stylist', 'Jordan Reyes', null, '205-555-0181', true, '#3f6a84', 'Senior stylist', 'Precision cuts and lived-in color. Ten years behind the chair.', array['Balayage','Precision cuts'], true, 'commission', 45, 10, 20)
  returning id into v_jordan;
  insert into staff (business_id, role, display_name, phone, bookable, color, title, bio, specialties, profile_public, pay_type, booth_rent_cents, booth_rent_period, booth_rent_due_day, sort)
  values (p_business, 'renter', 'Maya Chen', '205-555-0182', true, '#8a5a9e', 'Color specialist', 'Vivid color, blonding and gentle lightening for every hair type.', array['Vivids','Blonding'], true, 'booth_rent', 25000, 'week', 1, 21)
  returning id into v_maya;
  insert into staff (business_id, role, display_name, phone, bookable, color, title, bio, specialties, profile_public, pay_type, service_commission_pct, retail_commission_pct, sort)
  values (p_business, 'manager', 'Alex Rivera', '205-555-0183', true, '#b5763a', 'Salon manager', 'Classic barbering, fades and beard care.', array['Fades','Beard care'], true, 'hourly_commission', 30, 10, 22)
  returning id into v_alex;
  insert into staff (business_id, role, display_name, phone, bookable, color, title, profile_public, pay_type, hourly_rate_cents, sort)
  values (p_business, 'front_desk', 'Tasha Brooks', '205-555-0184', false, '#4f7d5c', 'Front desk', false, 'hourly', 1500, 23)
  returning id into v_tasha;
  update staff set hourly_rate_cents = 1400 where id = v_alex;
  insert into demo_rows select p_business, 'staff', x from unnest(array[v_jordan, v_maya, v_alex, v_tasha]) x;

  -- Clients: 40, some from online booking, with notes and preferences.
  for i in 1..40 loop
    insert into clients (business_id, first_name, last_name, phone, email, sms_opt_in, source, notes, prior_visit_count, quiet, created_at)
    values (p_business, firsts[i], lasts[i], '205-555-01' || lpad((i + 9)::text, 2, '0'), null, false,
            (case when i % 3 = 0 then 'online' else 'manual' end)::client_source,
            case i when 1 then 'Prefers quiet appointments. Sensitive scalp.' when 4 then 'Allergic to PPD; do a patch test.' when 9 then 'Loves a cool-toned blonde.' when 15 then 'Running late is common; text her the day before.' else null end,
            (i % 7), i in (1, 22), now() - make_interval(days => 60 + i * 3))
    returning id into v_client;
    v_clients := v_clients || v_client;
    insert into demo_rows values (p_business, 'clients', v_client);
  end loop;
  update clients set referred_by = v_clients[2] where id in (v_clients[12], v_clients[18]);

  -- Bookable services (not add-ons) and the team who take appointments.
  select array_agg(id order by sort, name) into v_svc from services
   where business_id = p_business and not coalesce(archived, false) and not coalesce(is_add_on, false) and price_cents > 0;
  if v_svc is null then raise exception 'The salon needs services before demo data can be added.'; end if;
  select id into v_cut from services where id = any(v_svc) and name ilike '%cut%' order by price_cents limit 1;
  select id into v_blowout from services where id = any(v_svc) and (name ilike '%blow%' or name ilike '%style%') order by price_cents limit 1;
  select id into v_gloss from services where id = any(v_svc) and (name ilike '%gloss%' or name ilike '%toner%' or name ilike '%color%') order by price_cents limit 1;
  v_cut := coalesce(v_cut, v_svc[1]);
  v_blowout := coalesce(v_blowout, v_svc[least(2, array_length(v_svc, 1))]);
  v_gloss := coalesce(v_gloss, v_svc[least(3, array_length(v_svc, 1))]);
  select array_agg(id order by sort) into v_staff_ids from staff where business_id = p_business and active and bookable and suspended_at is null;

  -- Products: professional color and developer, retail care and merchandise.
  with ins as (
  insert into products (business_id, kind, catalog_type, brand, line, name, shade, size, unit, barcode, sku, vendor, cost_cents, price_cents, on_hand, min_qty, max_qty, storefront_listed, catalog_group)
  values
    (p_business, 'color', 'professional', 'Redken', 'Shades EQ', 'Shades EQ Gloss', '09V', 2, 'oz', '0884486151001', 'EQ-09V', 'saloncentric', 1050, 0, 8, 4, 16, false, 'Color'),
    (p_business, 'color', 'professional', 'Redken', 'Shades EQ', 'Shades EQ Gloss', '06NB', 2, 'oz', '0884486151002', 'EQ-06NB', 'saloncentric', 1050, 0, 2, 4, 16, false, 'Color'),
    (p_business, 'color', 'professional', 'Wella', 'Koleston Perfect', 'Koleston Perfect', '7/0', 2, 'oz', '0070018004001', 'KP-70', 'cosmoprof', 925, 0, 11, 4, 18, false, 'Color'),
    (p_business, 'developer', 'professional', 'Redken', 'Pro-oxide', 'Developer 20 vol', null, 32, 'oz', '0884486151010', 'DEV-20', 'saloncentric', 1600, 0, 5, 2, 8, false, 'Developer'),
    (p_business, 'lightener', 'professional', 'Schwarzkopf', 'BlondMe', 'Bond Enforcing Premium Lightener', null, 16, 'oz', '0400017800001', 'BM-LT', 'cosmoprof', 3800, 0, 1, 2, 4, false, 'Lightener'),
    (p_business, 'treatment', 'professional', 'Olaplex', null, 'No.1 Bond Multiplier', null, 3.3, 'oz', '0896364002001', 'OLA-1', 'other', 4500, 0, 3, 1, 4, false, 'Treatment'),
    (p_business, 'care', 'retail', 'Olaplex', null, 'No.3 Hair Perfector', null, 3.3, 'oz', '0896364002003', 'OLA-3', 'other', 1500, 3000, 12, 4, 20, true, 'Treatment'),
    (p_business, 'care', 'retail', 'Olaplex', null, 'No.4 Bond Maintenance Shampoo', null, 8.5, 'oz', '0896364002004', 'OLA-4', 'other', 1500, 3000, 9, 4, 20, true, 'Shampoo'),
    (p_business, 'care', 'retail', 'Olaplex', null, 'No.5 Bond Maintenance Conditioner', null, 8.5, 'oz', '0896364002005', 'OLA-5', 'other', 1500, 3000, 7, 4, 20, true, 'Conditioner'),
    (p_business, 'care', 'retail', 'Redken', 'Acidic Bonding', 'Acidic Bonding Concentrate Shampoo', null, 10.1, 'oz', '0884486151020', 'RK-ABS', 'saloncentric', 1450, 2900, 3, 4, 12, true, 'Shampoo'),
    (p_business, 'care', 'retail', 'Redken', 'All Soft', 'All Soft Conditioner', null, 10.1, 'oz', '0884486151021', 'RK-ASC', 'saloncentric', 1200, 2400, 6, 3, 12, true, 'Conditioner'),
    (p_business, 'care', 'retail', 'Moroccanoil', null, 'Moroccanoil Treatment', null, 3.4, 'oz', '0729238100001', 'MO-TR', 'other', 2400, 4800, 10, 3, 15, true, 'Styling'),
    (p_business, 'care', 'retail', 'Kenra', null, 'Volume Spray 25', null, 10, 'oz', '0014926100025', 'KN-V25', 'cosmoprof', 900, 1900, 14, 4, 20, true, 'Styling'),
    (p_business, 'care', 'retail', 'Bumble and bumble', null, 'Hairdresser''s Invisible Oil', null, 3.4, 'oz', '0685428000001', 'BB-HIO', 'other', 2200, 4400, 5, 3, 10, true, 'Styling'),
    (p_business, 'retail', 'merchandise', 'Intensity', null, 'Salon tote bag', null, 1, 'each', '2000000000011', 'MER-TOTE', 'other', 600, 2000, 18, 5, 30, true, 'Merchandise'),
    (p_business, 'retail', 'merchandise', 'Intensity', null, 'Silk scrunchie set', null, 1, 'each', '2000000000012', 'MER-SCR', 'other', 400, 1500, 25, 5, 40, true, 'Merchandise'),
    (p_business, 'retail', 'merchandise', 'Wet Brush', null, 'Original Detangler brush', null, 1, 'each', '0736658000001', 'WB-OD', 'other', 550, 1600, 0, 4, 12, true, 'Tools'),
    (p_business, 'supply', 'professional', 'Framar', null, 'Foil roll', null, 1, 'each', '0628250000001', 'FR-FOIL', 'other', 1800, 0, 4, 2, 8, false, 'Supplies')
  returning id)
  insert into demo_rows select p_business, 'products', id from ins;
  insert into stock_moves (business_id, product_id, change, on_hand_after, reason, unit, note, created_at)
  select p_business, row_id, p.on_hand + 4, p.on_hand + 4, 'received', p.unit, 'Opening order', now() - interval '40 days'
    from demo_rows dr join products p on p.id = dr.row_id where dr.business_id = p_business and dr.tbl = 'products';
  select array_agg(row_id) into v_retail from demo_rows dr join products p on p.id = dr.row_id
   where dr.business_id = p_business and dr.tbl = 'products' and p.price_cents > 0 and p.on_hand > 0;

  -- Maya is off three days next week.
  insert into time_off (business_id, staff_id, start_at, end_at, reason, all_day)
  values (p_business, v_maya, ((today + 7)::timestamp at time zone tz), ((today + 10)::timestamp at time zone tz), 'Color education class', true)
  returning id into v_id;
  insert into demo_rows values (p_business, 'time_off', v_id);

  -- The calendar: six weeks back through two weeks ahead.
  for d in select generate_series(today - 42, today + 14, interval '1 day')::date loop
    wk := lower(to_char(d, 'dy'));
    continue when hours->wk is null or jsonb_typeof(hours->wk) <> 'array';
    open_t := (hours->wk->>0)::time;
    close_t := (hours->wk->>1)::time;
    close_at := (d + close_t) at time zone tz;
    for st in select id from staff where id = any(v_staff_ids) loop
      continue when st.id = v_maya and d between today + 7 and today + 9;
      t := (d + open_t) at time zone tz;
      loop
        v_id := v_svc[1 + floor(random() * array_length(v_svc, 1))::int];
        select id, price_cents, coalesce(active_min, 60) + coalesce(processing_min, 0) + coalesce(finish_min, 0) as mins, deposit_category
          into sv from services where id = v_id;
        dur := greatest(15, least(sv.mins, 240));
        t_end := t + make_interval(mins => dur);
        exit when t_end > close_at;
        r := random();
        -- Busier in the past, filling up less the further out it is.
        if r < (case when d < today then 0.78 when d = today then 0.7 else 0.62 - (d - today) * 0.03 end) then
          v_client := v_clients[1 + floor(random() * 40)::int];
          online := random() < 0.4;
          if t_end <= now() then
            r := random();
            v_status := case when r < 0.04 then 'no_show' when r < 0.08 then 'cancelled' else 'completed' end;
          elsif t <= now() then
            v_status := 'in_service';
          elsif d = today then
            v_status := case when t < now() + interval '1 hour' then 'checked_in' else 'confirmed' end;
          else
            v_status := case when random() < 0.5 then 'confirmed' else 'booked' end;
          end if;
          if v_status = 'checked_in' and t > now() + interval '20 minutes' then v_status := 'confirmed'; end if;
          insert into appointments (business_id, client_id, staff_id, start_at, end_at, status, booked_via, deposit_required_cents, cancelled_by, cancel_reason, cancelled_at, created_at)
          values (p_business, v_client, st.id, t, t_end, v_status, case when online then 'online' else 'stylist' end,
                  case when online and sv.deposit_category = 'color' then 2500 else 0 end,
                  case when v_status = 'cancelled' then 'client' end,
                  case when v_status = 'cancelled' then 'Schedule conflict' end,
                  case when v_status = 'cancelled' then t - interval '1 day' end,
                  least(now(), t - interval '9 days'))
          returning id into v_appt;
          insert into demo_rows values (p_business, 'appointments', v_appt);
          insert into appointment_services (appointment_id, service_id, list_price_cents, price_quoted_cents, sort) values (v_appt, sv.id, sv.price_cents, sv.price_cents, 0);

          if online and sv.deposit_category = 'color' and v_status <> 'cancelled' then
            insert into payments (business_id, client_id, appointment_id, kind, method, amount_cents, status, note, created_at)
            values (p_business, v_client, v_appt, 'deposit', 'card', 2500, 'succeeded', 'Online deposit', least(now(), t - interval '8 days'));
          end if;

          if v_status = 'completed' then
            insert into payments (business_id, client_id, appointment_id, kind, method, amount_cents, status, created_at)
            values (p_business, v_client, v_appt, 'service', methods[1 + floor(random() * 8)::int], greatest(0, sv.price_cents - case when online and sv.deposit_category = 'color' then 2500 else 0 end), 'succeeded', t_end);
            if random() < 0.6 then
              tip := (round(sv.price_cents * (0.15 + random() * 0.07) / 100.0) * 100)::int;
              insert into payments (business_id, client_id, appointment_id, kind, method, amount_cents, status, created_at)
              values (p_business, v_client, v_appt, 'tip', 'card', tip, 'succeeded', t_end);
            end if;
            if random() < 0.22 and v_retail is not null then
              v_id := v_retail[1 + floor(random() * array_length(v_retail, 1))::int];
              select id, name, price_cents into v_prod from products where id = v_id;
              v_sale := gen_random_uuid();
              insert into sale_items (business_id, sale_id, appointment_id, client_id, product_id, name, qty, price_cents, created_at)
              values (p_business, v_sale, v_appt, v_client, v_prod.id, v_prod.name, 1, v_prod.price_cents, t_end);
              insert into payments (business_id, client_id, appointment_id, kind, method, amount_cents, status, created_at)
              values (p_business, v_client, v_appt, 'retail', 'card', v_prod.price_cents, 'succeeded', t_end);
            end if;
            if sv.deposit_category = 'color' and random() < 0.7 then
              insert into color_formulas (business_id, client_id, appointment_id, formula_text, developer, processing_min, notes, created_at)
              values (p_business, v_client, v_appt,
                      (array['Shades EQ 09V + 09T, 1:1', 'Koleston 7/0 + 7/1 roots, 6/0 lowlights', 'BlondMe lightener, foils, toned with EQ 09V', 'Shades EQ 06NB glaze, full head'])[1 + floor(random() * 4)::int],
                      (array['20 vol', 'Processing solution', '30 vol'])[1 + floor(random() * 3)::int], 20 + floor(random() * 3)::int * 5,
                      case when random() < 0.3 then 'Client loved it; keep the same next time.' end, t_end);
            end if;
            if random() < 0.25 and t_end < now() - interval '1 day' then
              insert into reviews (business_id, client_id, appointment_id, staff_id, services, rating, body, display_name, status, submitted_at, created_at)
              select p_business, v_client, v_appt, st.id, s.name, case when random() < 0.85 then 5 else 4 end,
                     review_bodies[1 + floor(random() * 6)::int], c.first_name || ' ' || left(coalesce(c.last_name, ''), 1) || '.',
                     'published', t_end + interval '1 day', t_end
                from services s, clients c where s.id = sv.id and c.id = v_client;
            end if;
          elsif v_status = 'no_show' then
            insert into client_flags (business_id, client_id, type, appointment_id, fee_charged_cents, created_at)
            values (p_business, v_client, 'no_show', v_appt, 0, t_end);
          end if;
        end if;
        -- Next opening on the quarter hour, sometimes with a gap.
        t := t_end + make_interval(mins => (floor(random() * 3) * 15)::int);
      end loop;
    end loop;
  end loop;

  -- A client with an open balance.
  insert into balances (business_id, client_id, amount_cents, reason, created_at)
  values (p_business, v_clients[15], 2500, 'Card declined at checkout; paying next visit', now() - interval '10 days');

  -- Gift cards: two active, one partly used, one used up.
  for i in 1..4 loop
    insert into gift_cards (business_id, code, initial_cents, balance_cents, purchaser_client_id, recipient_name, message, created_at)
    values (p_business, new_gift_code(p_business), (array[5000, 10000, 7500, 2500])[i], (array[5000, 10000, 3200, 0])[i], v_clients[i + 4],
            (array['Mom', 'Sarah', 'Jess', 'Coworker'])[i], (array['Happy birthday!', 'Merry Christmas!', 'Treat yourself.', null])[i], now() - make_interval(days => 5 + i * 9))
    returning id into v_id;
    insert into demo_rows values (p_business, 'gift_cards', v_id);
    insert into gift_card_moves (business_id, card_id, change_cents, kind, note, created_at) values (p_business, v_id, (array[5000, 10000, 7500, 2500])[i], 'issue', 'Sold at the front desk', now() - make_interval(days => 5 + i * 9));
    insert into payments (business_id, client_id, kind, method, amount_cents, status, note, created_at)
    values (p_business, v_clients[i + 4], 'gift_card', 'card', (array[5000, 10000, 7500, 2500])[i], 'succeeded', 'Gift card', now() - make_interval(days => 5 + i * 9));
    if i >= 3 then
      insert into gift_card_moves (business_id, card_id, change_cents, kind, note, created_at)
      values (p_business, v_id, -((array[5000, 10000, 4300, 2500])[i]), 'redeem', 'Used at checkout', now() - make_interval(days => i));
    end if;
  end loop;

  -- Packages: a blowout series and a cut series, three clients using them.
  insert into package_templates (business_id, name, service_id, visits, price_cents, expire_months)
  values (p_business, 'Blowout bar: 5 visits', v_blowout, 5, 17500, 6) returning id into v_tpl;
  insert into demo_rows values (p_business, 'package_templates', v_tpl);
  insert into client_packages (business_id, client_id, template_id, name, service_id, visits_total, visits_used, price_cents, expires_on, created_at)
  values (p_business, v_clients[3], v_tpl, 'Blowout bar: 5 visits', v_blowout, 5, 2, 17500, today + 150, now() - interval '30 days'),
         (p_business, v_clients[7], v_tpl, 'Blowout bar: 5 visits', v_blowout, 5, 4, 17500, today + 60, now() - interval '100 days');
  insert into package_templates (business_id, name, service_id, visits, price_cents, expire_months)
  values (p_business, 'Cut club: 4 cuts', v_cut, 4, 18000, 12) returning id into v_tpl;
  insert into demo_rows values (p_business, 'package_templates', v_tpl);
  insert into client_packages (business_id, client_id, template_id, name, service_id, visits_total, visits_used, price_cents, expires_on, created_at)
  values (p_business, v_clients[11], v_tpl, 'Cut club: 4 cuts', v_cut, 4, 1, 18000, today + 300, now() - interval '20 days');
  insert into payments (business_id, client_id, kind, method, amount_cents, status, note, created_at)
  values (p_business, v_clients[3], 'package', 'card', 17500, 'succeeded', 'Blowout bar: 5 visits', now() - interval '30 days'),
         (p_business, v_clients[11], 'package', 'cash', 18000, 'succeeded', 'Cut club: 4 cuts', now() - interval '20 days');

  -- Promo codes.
  with ins as (
  insert into promo_codes (business_id, code, description, kind, value, new_clients_only, starts_on, ends_on, max_uses, per_client)
  values (p_business, 'WELCOME15', '15% off your first visit', 'percent', 15, true, today - 30, null, null, 1),
         (p_business, 'HOLIDAY10', '$10 off through the holidays', 'amount', 1000, false, today - 5, (date_trunc('year', today) + interval '1 year - 1 day')::date, 100, 1)
  on conflict (business_id, code) do nothing
  returning id)
  insert into demo_rows select p_business, 'promo_codes', id from ins;
  with ins as (
  insert into promo_codes (business_id, code, description, kind, value, service_ids, per_client)
  values (p_business, 'GLOSS20', '20% off a gloss', 'percent', 20, array[v_gloss], 1)
  on conflict (business_id, code) do nothing
  returning id)
  insert into demo_rows select p_business, 'promo_codes', id from ins;

  -- Rewards: loyalty and a referral.
  insert into client_rewards (business_id, client_id, kind, label, discount_kind, value, expires_on)
  values (p_business, v_clients[5], 'loyalty', '10th visit: $20 off', 'amount', 2000, today + 60),
         (p_business, v_clients[9], 'loyalty', '10th visit: $20 off', 'amount', 2000, today + 45),
         (p_business, v_clients[2], 'referral', 'Thanks for sending Lena: 15% off', 'percent', 15, today + 90);
  update client_rewards set other_client_id = v_clients[12] where business_id = p_business and client_id = v_clients[2] and kind = 'referral';

  -- Waitlist: three clients hoping for an earlier opening.
  for i in 1..3 loop
    insert into waitlist (business_id, client_id, staff_id, service_ids, weekdays, time_from, time_to, date_from, date_to, note, source)
    values (p_business, v_clients[20 + i], case when i = 1 then v_jordan end, array[v_svc[1 + (i * 3) % array_length(v_svc, 1)]],
            case when i = 2 then array[6] else '{}'::int[] end, (array[540, 720, 600])[i], (array[720, 1020, 900])[i], today, today + 14,
            (array['Any morning works', 'Saturdays only', null])[i], case when i = 3 then 'online' else 'staff' end)
    returning id into v_id;
    insert into demo_rows values (p_business, 'waitlist', v_id);
  end loop;

  -- Walk-ins today: two waiting, one in the chair, two done.
  for i in 1..5 loop
    insert into walkins (business_id, token, client_id, name, phone, service_ids, staff_id, status, source, minutes, joined_at, started_at, finished_at)
    values (p_business, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), case when i <= 2 then v_clients[30 + i] end,
            (array['Ava Adams', 'Brooke Bennett', 'Sam Walker', 'Leo Park', 'Rosa Diaz'])[i], '205-555-01' || (90 + i),
            array[v_cut], case when i >= 3 then (array[v_jordan, v_alex, v_jordan])[i - 2] end,
            (array['waiting', 'waiting', 'in_service', 'done', 'done'])[i], (array['kiosk', 'online', 'desk', 'kiosk', 'desk'])[i], 30,
            now() - make_interval(mins => (array[10, 25, 40, 150, 220])[i]),
            case when i >= 3 then now() - make_interval(mins => (array[20, 130, 200])[i - 2]) end,
            case when i >= 4 then now() - make_interval(mins => (array[100, 170])[i - 3]) end)
    returning id into v_id;
    insert into demo_rows values (p_business, 'walkins', v_id);
  end loop;

  -- Front desk shifts this week and next, and two weeks of time clock.
  for d in select generate_series(today - 14, today + 13, interval '1 day')::date loop
    wk := lower(to_char(d, 'dy'));
    continue when hours->wk is null or jsonb_typeof(hours->wk) <> 'array';
    open_t := (hours->wk->>0)::time;
    close_t := (hours->wk->>1)::time;
    if d >= today - (extract(isodow from today)::int - 1) then
      insert into shifts (business_id, staff_id, starts_at, ends_at, note, published_at)
      values (p_business, v_tasha, (d + open_t) at time zone tz, (d + close_t) at time zone tz, null, now() - interval '3 days')
      returning id into v_id;
      insert into demo_rows values (p_business, 'shifts', v_id);
    end if;
    if d < today then
      insert into time_entries (business_id, staff_id, clock_in, clock_out, source, breaks)
      values (p_business, v_tasha, ((d + open_t) at time zone tz) - interval '6 minutes', ((d + close_t) at time zone tz) + interval '4 minutes', 'kiosk',
              jsonb_build_array(jsonb_build_object('start', to_jsonb((d + time '12:30') at time zone tz), 'end', to_jsonb((d + time '13:00') at time zone tz))))
      returning id into v_id;
      insert into demo_rows values (p_business, 'time_entries', v_id);
    elsif d = today and now() > (d + open_t) at time zone tz and now() < (d + close_t) at time zone tz then
      insert into time_entries (business_id, staff_id, clock_in, source) values (p_business, v_tasha, ((d + open_t) at time zone tz) - interval '3 minutes', 'kiosk')
      returning id into v_id;
      insert into demo_rows values (p_business, 'time_entries', v_id);
    end if;
  end loop;

  -- Inbox: text conversations with clients.
  for i in 1..4 loop
    insert into inbox_threads (business_id, client_id, channel, contact, contact_name, status, assigned_to, last_message_at, last_inbound_at, created_at)
    values (p_business, v_clients[i * 4], 'sms', '205-555-01' || lpad((i * 4 + 9)::text, 2, '0'), firsts[i * 4] || ' ' || lasts[i * 4],
            case when i = 4 then 'closed' else 'open' end, case when i = 2 then v_tasha end,
            now() - make_interval(hours => i * 5), now() - make_interval(hours => i * 5 + 1), now() - make_interval(days => i))
    returning id into v_thread;
    insert into demo_rows values (p_business, 'inbox_threads', v_thread);
    insert into inbox_messages (thread_id, business_id, direction, body, author_staff_id, created_at) values
      (v_thread, p_business, 'in', (array['Hi! Do you have anything open Saturday morning?', 'Running about 10 minutes late, sorry!', 'Can I add a gloss to my appointment Thursday?', 'Thank you so much, I love it!'])[i], null, now() - make_interval(hours => i * 5 + 1)),
      (v_thread, p_business, 'out', (array['We have 10:30 with Jordan. Want it?', 'No problem, see you soon!', 'Yes! I added it. It adds about 30 minutes.', 'So glad! See you in six weeks.'])[i], case when i = 2 then v_tasha else v_jordan end, now() - make_interval(hours => i * 5));
  end loop;

  -- Team chat.
  for i in 1..5 loop
    insert into team_messages (business_id, channel, author_staff_id, body, created_at)
    values (p_business, 'general', (array[v_alex, v_jordan, v_tasha, v_maya, v_alex])[i],
            (array['Color order arrives Thursday. Let me know if we''re low on anything else.', 'Can someone cover my 4:00 on Friday?', 'I''ve got it! Moving it to Alex''s column.', 'Reminder: I''m at a color class next week.', 'Great week, everyone. Retail is up again.'])[i],
            now() - make_interval(hours => (6 - i) * 20))
    returning id into v_id;
    insert into demo_rows values (p_business, 'team_messages', v_id);
  end loop;

  -- Scorecard targets (rates as 0–1, money in cents).
  insert into kpi_targets (business_id, kpi_key, target) values
    (p_business, 'rebooked_at_visit', 0.6), (p_business, 'retail_attachment', 0.25), (p_business, 'no_show_rate', 0.03),
    (p_business, 'booked_online', 0.4), (p_business, 'average_ticket', 12000)
  on conflict (business_id, kpi_key) do update set target = excluded.target, set_at = now();

  select jsonb_object_agg(x.tbl, x.cnt) into counts from (select tbl, count(*) cnt from demo_rows where business_id = p_business group by tbl) x;
  return counts;
end;
$$;

revoke all on function public.seed_demo_salon(uuid) from public, anon, authenticated;
revoke all on function public.clear_demo_salon(uuid) from public, anon, authenticated;
grant execute on function public.seed_demo_salon(uuid) to service_role;
grant execute on function public.clear_demo_salon(uuid) to service_role;

-- Intensity Salon is the test salon: fill it now, and put it in both pilots.
do $$
declare v uuid;
begin
  select id into v from public.businesses where slug = 'intensity-salon';
  if v is not null and exists (select 1 from public.services where business_id = v) then
    -- A problem filling the demo never holds up a deploy; the Platform page can load it again.
    begin
      perform public.seed_demo_salon(v);
    exception when others then
      raise warning 'Demo data for Intensity Salon was not loaded: %', sqlerrm;
    end;
    insert into public.platform_rollout (key, mode, pilot_business_ids, updated_by)
    values ('onboarding_wizard', 'pilot', array[v], 'demo setup'), ('guest_booking_layout', 'pilot', array[v], 'demo setup')
    on conflict (key) do update set pilot_business_ids = (select array_agg(distinct x) from unnest(platform_rollout.pilot_business_ids || v) x), updated_at = now();
  end if;
end $$;
