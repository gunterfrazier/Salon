/** Drop-ship items skip warehouse stock; returns, routes and credits stay server-only (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("delivery and returns tables", () => {
  it("leaves vendor-shipped items out of warehouse stock and keeps the new tables private", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [br] = await q(`insert into hv_brands(name) values ('DS Test') returning id`);
      const [wh] = await q(`insert into hv_products(brand_id, name) values ($1,'Shelf') returning id`, [br.id]);
      const [ds] = await q(`insert into hv_products(brand_id, name, fulfilled_by) values ($1,'Dryer','vendor') returning id`, [br.id]);
      const [v1] = await q(`insert into hv_variants(product_id, sku, wholesale_cents) values ($1,'DS-1',1000) returning id`, [wh.id]);
      const [v2] = await q(`insert into hv_variants(product_id, sku, wholesale_cents) values ($1,'DS-2',9000) returning id`, [ds.id]);
      await q(`insert into hv_lots(variant_id, on_hand) values ($1, 5)`, [v1.id]);
      const [o] = await q(`insert into hv_orders(business_id, payment_method, fulfillment, subtotal_cents, total_cents, status) values ($1,'terms','ship',1,1,'processing') returning id`, [b.id]);
      const [l1] = await q(`insert into hv_order_lines(order_id, variant_id, sku, name, qty, unit_cents, line_cents) values ($1,$2,'DS-1','Shelf',2,1,2) returning id`, [o.id, v1.id]);
      await q(`insert into hv_order_lines(order_id, variant_id, sku, name, qty, unit_cents, line_cents) values ($1,$2,'DS-2','Dryer',1,1,1)`, [o.id, v2.id]);
      // The dryer ships from the vendor, so it isn't "short" in our warehouse.
      expect((await q(`select hv_take_order_stock($1, 'Sam') as s`, [o.id]))[0].s).toEqual([]);
      expect((await q(`select on_hand from hv_lots where variant_id = $1`, [v1.id]))[0].on_hand).toBe(3);

      const [r] = await q(`insert into hv_returns(order_id, business_id, reason) values ($1,$2,'damaged') returning id, number`, [o.id, b.id]);
      expect(Number(r.number)).toBeGreaterThanOrEqual(901);
      await q(`insert into hv_return_lines(return_id, order_line_id, qty) values ($1,$2,1)`, [r.id, l1.id]);
      await q(`insert into hv_credits(business_id, change_cents, reason, return_id) values ($1, 1500, 'Return', $2), ($1, -500, 'Used', null)`, [b.id, r.id]);
      expect((await q(`select sum(change_cents)::int as n from hv_credits where business_id = $1`, [b.id]))[0].n).toBe(1000);
      await db.query("savepoint s");
      await expect(db.query(`insert into hv_credits(business_id, change_cents) values ($1, 0)`, [b.id])).rejects.toThrow();
      await db.query("rollback to savepoint s");

      for (const t of ["hv_vendor_shipments", "hv_routes", "hv_returns", "hv_return_lines", "hv_credits"]) {
        const [g] = await q(`select has_table_privilege('authenticated', $1, 'select') as a, has_table_privilege('anon', $1, 'select') as b`, [`public.${t}`]);
        expect(g, t).toEqual({ a: false, b: false });
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
