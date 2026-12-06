/** Store drop-ship sales live as Hairvana orders on the salon's account; listings and payouts stay server-only (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("store drop-ship tables", () => {
  it("records a store sale, one listing per product, and keeps tables private", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [br] = await q(`insert into hv_brands(name) values ('SD Test') returning id`);
      const [p] = await q(`insert into hv_products(brand_id, name, store_dropship) values ($1,'Oil',true) returning id`, [br.id]);
      const [v] = await q(`insert into hv_variants(product_id, sku, wholesale_cents, map_cents) values ($1,'SD-1',1400,2800) returning id`, [p.id]);
      await q(`insert into hv_store_listings(business_id, variant_id, price_cents) values ($1,$2,3200)`, [b.id, v.id]);
      await db.query("savepoint s");
      await expect(db.query(`insert into hv_store_listings(business_id, variant_id, price_cents) values ($1,$2,3000)`, [b.id, v.id])).rejects.toThrow();
      await db.query("rollback to savepoint s");
      const [o] = await q(`insert into hv_orders(business_id, channel, store_code, customer, payment_method, fulfillment, subtotal_cents, shipping_cents, total_cents, wholesale_cents, status)
        values ($1,'store','AB12CD','{"name":"Jo","email":"jo@x.com"}','card','ship',3200,795,3995,1400,'awaiting_payment') returning id, channel`, [b.id]);
      expect(o.channel).toBe("store");
      await db.query("savepoint t");
      await expect(db.query(`update hv_orders set channel = 'retail' where id = $1`, [o.id])).rejects.toThrow();
      await db.query("rollback to savepoint t");
      const [pay] = await q(`insert into hv_payouts(business_id, amount_cents, period_end) values ($1, 1500, '2027-01-31') returning id, number`, [b.id]);
      expect(Number(pay.number)).toBeGreaterThanOrEqual(2001);
      await q(`update hv_orders set payout_id = $1, share_cents = 1500 where id = $2`, [pay.id, o.id]);
      for (const t of ["hv_store_listings", "hv_payouts"]) {
        const [g] = await q(`select has_table_privilege('authenticated', $1, 'select') as a, has_table_privilege('anon', $1, 'select') as b`, [`public.${t}`]);
        expect(g, t).toEqual({ a: false, b: false });
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
