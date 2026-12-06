/** Payments, loyalty and paid amounts on orders (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("finance tables", () => {
  it("tracks partial payments, earns points once per order, and stays private", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [o] = await q(`insert into hv_orders(business_id, payment_method, payment_status, fulfillment, subtotal_cents, total_cents, status, due_on) values ($1,'terms','invoiced','ship',10000,10000,'delivered','2026-11-01') returning id, paid_cents`, [b.id]);
      expect(o.paid_cents).toBe(0);
      const [p] = await q(`insert into hv_payments(business_id, amount_cents, method, received_on) values ($1, 4000, 'check', '2026-12-01') returning id, number`, [b.id]);
      expect(Number(p.number)).toBeGreaterThanOrEqual(4001);
      await q(`insert into hv_payment_applications(payment_id, order_id, cents) values ($1,$2,4000)`, [p.id, o.id]);
      await q(`update hv_orders set paid_cents = 4000 where id = $1`, [o.id]);
      await db.query("savepoint s");
      await expect(db.query(`update hv_orders set paid_cents = -1 where id = $1`, [o.id])).rejects.toThrow();
      await db.query("rollback to savepoint s");

      await q(`insert into hv_loyalty(business_id, change, order_id) values ($1, 100, $2)`, [b.id, o.id]);
      await db.query("savepoint t");
      await expect(db.query(`insert into hv_loyalty(business_id, change, order_id) values ($1, 100, $2)`, [b.id, o.id])).rejects.toThrow();
      await db.query("rollback to savepoint t");
      await q(`insert into hv_loyalty(business_id, change, order_id) values ($1, -100, $2)`, [b.id, o.id]);

      for (const t of ["hv_payments", "hv_payment_applications", "hv_loyalty"]) {
        const [g] = await q(`select has_table_privilege('authenticated', $1, 'select') as a, has_table_privilege('anon', $1, 'select') as b`, [`public.${t}`]);
        expect(g, t).toEqual({ a: false, b: false });
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
