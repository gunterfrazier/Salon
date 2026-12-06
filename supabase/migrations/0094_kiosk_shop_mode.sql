-- A salon kiosk tablet can also be a product display: clients browse the salon's
-- retail products and Hairvana products, and scan to buy on their own phone.
alter table public.kiosk_devices drop constraint if exists kiosk_devices_mode_check;
alter table public.kiosk_devices add constraint kiosk_devices_mode_check check (mode in ('check_in', 'staff_clock', 'shop'));
