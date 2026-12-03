/**
 * The online store's pickup orders against a real Postgres: prices come from
 * the catalog, the last unit can't be sold twice, pickup records the sale, and
 * expired or cancelled holds go back on the shelf. Also the portfolio consent rule.
 * Runs only with TEST_DATABASE_URL.
 */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("pickup orders", () => {
  type Q = (sql: string, v?: unknown[]) => Promise<Record<string, unknown>[]>;
  const withDb = async (fn: (q: Q, fails: (sql: string, v: unknown[], pattern: RegExp) => Promise<void>) => Promise<void>) => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q: Q = async (sql, v = []) => (await db.query(sql, v)).rows;
    const fails = async (sql: string, v: unknown[], pattern: RegExp) => {
      await db.query("savepoint f");
      await expect(q(sql, v)).rejects.toThrow(pattern);
      await db.query("rollback to savepoint f");
    };
    try {
      await db.query("begin");
      await fn(q, fails);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  };
  const order = (biz: unknown, code: string, items: { product_id: unknown; qty: number }[], extra: Record<string, unknown> = {}) =>
    JSON.stringify({ business_id: biz, code, customer_name: "Ana", phone: "2565550100", items, ...extra });

  it("reserves stock at the catalog price and never oversells", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [p] = await q(`insert into products(business_id, kind, brand, name, price_cents, on_hand, storefront_listed, catalog_type) values ($1,'retail','Kenra','Shine Serum',2400,2,true,'retail') returning id`, [b.id]);
      const [pro] = await q(`insert into products(business_id, kind, brand, name, price_cents, on_hand, storefront_listed, catalog_type) values ($1,'developer','Kenra','Dev 20',900,9,true,'professional') returning id`, [b.id]);
      const [o1] = await q(`select place_pickup_order($1::jsonb) id`, [order(b.id, "AAAAAA", [{ product_id: p.id, qty: 1, price_cents: 1 } as never])]);
      expect(await q(`select total_cents, status from shop_orders where id=$1`, [o1.id])).toEqual([{ total_cents: 2400, status: "reserved" }]);
      await q(`select place_pickup_order($1::jsonb)`, [order(b.id, "BBBBBB", [{ product_id: p.id, qty: 1 }])]);
      await fails(`select place_pickup_order($1::jsonb)`, [order(b.id, "CCCCCC", [{ product_id: p.id, qty: 1 }])], /Only 0 left of Shine Serum/);
      await fails(`select place_pickup_order($1::jsonb)`, [order(b.id, "DDDDDD", [{ product_id: pro.id, qty: 1 }])], /no longer for sale/);
      await fails(`select place_pickup_order($1::jsonb)`, [JSON.stringify({ business_id: b.id, code: "EEEEEE", customer_name: "No contact", items: [{ product_id: p.id, qty: 1 }] })], /check/);
      // Cancelling one hold frees its unit.
      await q(`update shop_orders set status='cancelled' where id=$1`, [o1.id]);
      expect(await q(`select reserved_qty($1)::int n`, [p.id])).toEqual([{ n: 1 }]);
      // An expired hold frees its unit too.
      await q(`update shop_orders set expires_at = now() - interval '1 minute' where code='BBBBBB'`);
      expect(await q(`select reserved_qty($1)::int n`, [p.id])).toEqual([{ n: 0 }]);
    }));

  it("records the sale at pickup and closes the order once", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [p] = await q(`insert into products(business_id, kind, brand, name, price_cents, on_hand, storefront_listed, catalog_type) values ($1,'retail','Kenra','Shine Serum',2400,3,true,'retail') returning id`, [b.id]);
      const [o] = await q(`select place_pickup_order($1::jsonb) id`, [order(b.id, "AAAAAA", [{ product_id: p.id, qty: 2 }])]);
      const [s] = await q(`select complete_pickup($1, $2, 'cash', null) id`, [o.id, b.id]);
      expect(await q(`select status, sale_id from shop_orders where id=$1`, [o.id])).toEqual([{ status: "picked_up", sale_id: s.id }]);
      expect(await q(`select on_hand::int n from products where id=$1`, [p.id])).toEqual([{ n: 1 }]);
      expect(await q(`select sum(amount_cents)::int n from payments where business_id=$1 and kind='retail'`, [b.id])).toEqual([{ n: 4800 }]);
      await fails(`select complete_pickup($1, $2, 'cash', null)`, [o.id, b.id], /already closed/);
    }));

  it("locks in the scheduled special price in the salon's time zone and rejects a stale total", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings, timezone) values ('A','{}','Pacific/Honolulu') returning id`);
      await q(`update businesses set store_settings = jsonb_build_object('merchandising',jsonb_build_object('retailOffer',jsonb_build_object(
        'group','Conditioner','percent',10,'startsOn',(now() at time zone timezone)::date,'endsOn',(now() at time zone timezone)::date)))
        where id=$1`, [b.id]);
      const [p, other] = await q(`insert into products(business_id, kind, brand, name, price_cents, on_hand, storefront_listed, catalog_type, catalog_group)
        values ($1,'retail','Kenra','Conditioner',2405,3,true,'retail','Conditioner'),
          ($1,'retail','Kenra','Serum',2100,2,true,'retail','Styling') returning id`, [b.id]);
      const lines = [{ product_id: p.id, qty: 2 }, { product_id: other.id, qty: 1 }];
      await fails(`select place_pickup_order($1::jsonb)`, [order(b.id, "AAAAAA", lines, { expected_total: 6910 })], /price changed/);
      expect(await q(`select reserved_qty($1)::int n`, [p.id])).toEqual([{ n: 0 }]);
      const [o] = await q(`select place_pickup_order($1::jsonb) id`, [order(b.id, "AAAAAA", lines, { expected_total: 6428 })]);
      expect(await q(`select total_cents from shop_orders where id=$1`, [o.id])).toEqual([{ total_cents: 6428 }]);

      await q(`update businesses set store_settings = jsonb_set(store_settings,'{merchandising,retailOffer,endsOn}',
        to_jsonb((now() at time zone timezone)::date - 1)) where id=$1`, [b.id]);
      await fails(`select place_pickup_order($1::jsonb)`, [order(b.id, "BBBBBB", [{ product_id: p.id, qty: 1 }], { expected_total: 2164 })], /price changed/);
      await q(`select complete_pickup($1, $2, 'cash', null)`, [o.id, b.id]);
      expect(await q(`select sum(amount_cents)::int n from payments where business_id=$1 and kind='retail'`, [b.id])).toEqual([{ n: 6428 }]);
    }));

  it("enforces pickup holds, delivery choices, shipped totals, and prepaid fulfillment", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings, stripe_store_account_id, store_settings)
        values ('A','{}','acct_testStore','{"checkout":{"pickupPayment":"choice","holdDays":7,"shippingEnabled":true,"shippingBaseCents":600,"shippingExtraCents":125}}')
        returning id`);
      const [pickup, ship, both] = await q(`insert into products(business_id, kind, brand, name, price_cents, on_hand, storefront_listed, catalog_type, storefront_delivery)
        values ($1,'retail','Test','A',2400,1,true,'retail','pickup'), ($1,'retail','Test','B',1200,1,true,'retail','shipping'),
          ($1,'retail','Test','C',1000,2,true,'retail','both') returning id`, [b.id]);
      const payment = { payment_choice: "online", stripe_account: "acct_testStore" };
      const shipping = { ...payment, fulfillment: "shipping", shipping_address: {
        line1: "100 Example Street", city: "Birmingham", state: "AL", country: "US", postal_code: "35203",
      } };
      await fails(`select place_pickup_order($1)`, [order(b.id, "AAAAAA", [{ product_id: ship.id, qty: 1 }])], /Delivery options changed/);
      await fails(`select place_pickup_order($1)`, [order(b.id, "AAAAAA", [{ product_id: pickup.id, qty: 1 }], shipping)], /Delivery options changed/);
      await fails(`select place_pickup_order($1)`, [order(b.id, "AAAAAA", [{ product_id: ship.id, qty: 1 }], { ...shipping, payment_choice: "at_pickup" })], /Payment options changed/);
      await fails(`select place_pickup_order($1)`, [order(b.id, "AAAAAA", [{ product_id: ship.id, qty: 1 }], { ...shipping, shipping_address: { country: "CA" } })], /Delivery options changed/);

      const [hold] = await q(`select place_pickup_order($1) id`, [order(b.id, "AAAAAA", [{ product_id: pickup.id, qty: 1 }])]);
      expect(await q(`select round(extract(epoch from (expires_at-created_at))/86400)::int days from shop_orders where id=$1`, [hold.id]))
        .toEqual([{ days: 7 }]);
      await fails(`select stock_move(jsonb_build_object('product_id',$1::uuid,'reason','sold','change',-1))`, [pickup.id], /reserved for online orders/);
      await q(`update shop_orders set expires_at=now()-interval '1 second' where id=$1`, [hold.id]);
      await fails(`select complete_pickup($1,$2,'cash',null)`, [hold.id, b.id], /hold has expired/);

      const items = [{ product_id: ship.id, qty: 1 }, { product_id: both.id, qty: 2 }];
      const request = await q(`select gen_random_uuid() id`);
      const check = { ...shipping, request_id: request[0].id, expected_total: 4050 };
      await fails(`select place_pickup_order($1)`, [order(b.id, "BBBBBB", items, { ...check, expected_total: 3800 })], /price changed/);
      const [o] = await q(`select place_pickup_order($1) id`, [order(b.id, "BBBBBB", items, check)]);
      expect(await q(`select place_pickup_order($1) id`, [order(b.id, "CCCCCC", items, check)])).toEqual([o]);
      expect(await q(`select total_cents, shipping_cents, payment_status from shop_orders where id=$1`, [o.id]))
        .toEqual([{ total_cents: 4050, shipping_cents: 850, payment_status: "awaiting" }]);
      await q(`update shop_orders set checkout_session_id='cs_test_shipping', expires_at=now()-interval '1 minute' where id=$1`, [o.id]);
      expect(await q(`select reserved_qty($1)::int qty`, [ship.id])).toEqual([{ qty: 1 }]);
      await fails(`select record_store_payment($1, 'acct_other', 'cs_test_shipping', 'pi_shipping', 4300, 250)`, [o.id], /Unknown/);
      await fails(`select record_store_payment($1, 'acct_testStore', 'cs_test_shipping', 'pi_shipping', 4299, 250)`, [o.id], /does not match/);
      for (let i = 0; i < 2; i++) await q(`select record_store_payment($1,'acct_testStore','cs_test_shipping','pi_shipping',4300,250)`, [o.id]);
      expect(await q(`select kind::text, amount_cents from payments where business_id=$1 order by kind`, [b.id]))
        .toEqual([{ kind: "retail", amount_cents: 3200 }, { kind: "sales_tax", amount_cents: 250 }, { kind: "shipping", amount_cents: 850 }]);
      expect(await q(`select on_hand::int qty from products where id=$1`, [ship.id])).toEqual([{ qty: 0 }]);
      expect(await q(`select reserved_qty($1)::int qty`, [ship.id])).toEqual([{ qty: 0 }]);
      await fails(`select complete_pickup($1,$2,'cash',null)`, [o.id, b.id], /Order not found/);

      await q(`update businesses set store_settings=jsonb_set(store_settings,'{checkout,pickupPayment}','"online"') where id=$1`, [b.id]);
      await fails(`select place_pickup_order($1)`, [order(b.id, "CCCCCC", [{ product_id: pickup.id, qty: 1 }])], /Payment options changed/);
      const [prepaid] = await q(`select place_pickup_order($1) id`, [order(b.id, "CCCCCC", [{ product_id: pickup.id, qty: 1 }], payment)]);
      await fails(`select complete_pickup($1,$2,'cash',null)`, [prepaid.id, b.id], /Check the online payment/);
      await q(`update shop_orders set checkout_session_id='cs_test_pickup' where id=$1`, [prepaid.id]);
      await q(`select record_store_payment($1,'acct_testStore','cs_test_pickup','pi_pickup',2400,0)`, [prepaid.id]);
      await q(`select complete_pickup($1,$2,null,null)`, [prepaid.id, b.id]);
      expect(await q(`select status from shop_orders where id=$1`, [prepaid.id])).toEqual([{ status: "picked_up" }]);
      expect(await q(`select count(*)::int n from payments where business_id=$1 and stripe_payment_intent_id='pi_pickup'`, [b.id])).toEqual([{ n: 1 }]);
    }));

  it("publishes a look only with the client's OK", () =>
    withDb(async (q, fails) => {
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      await fails(`insert into portfolio_stories(business_id, slug, title, after_path, published_at) values ($1,'gloss','Gloss','x.jpg',now())`, [b.id], /check/);
      const [s] = await q(`insert into portfolio_stories(business_id, slug, title, after_path, consent_at, published_at) values ($1,'gloss','Gloss','x.jpg',now(),now()) returning id`, [b.id]);
      await fails(`update portfolio_stories set consent_withdrawn_at=now() where id=$1`, [s.id], /check/);
      await q(`update portfolio_stories set consent_withdrawn_at=now(), published_at=null where id=$1`, [s.id]);
      await fails(`insert into portfolio_stories(business_id, slug, title, after_path) values ($1,'Bad Slug','X','y.jpg')`, [b.id], /check/);
    }));
});
