/** Pickup codes and lockers: one waiting order each; kiosk tables stay private (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("kiosk and lockers", () => {
  it("keeps codes and lockers to one order waiting for pickup", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [l] = await q(`insert into hv_lockers(label) values ('ZZ1') returning id`);
      const mk = async () => (await q(`insert into hv_orders(business_id, payment_method, fulfillment, subtotal_cents, total_cents, status) values ($1,'terms','pickup',1,1,'ready_for_pickup') returning id`, [b.id]))[0].id;
      const a = await mk(), c = await mk();
      await q(`update hv_orders set pickup_code = '123456', locker_id = $2 where id = $1`, [a, l.id]);
      await db.query("savepoint s");
      await expect(db.query(`update hv_orders set pickup_code = '123456' where id = $1`, [c])).rejects.toThrow();
      await db.query("rollback to savepoint s");
      await expect(db.query(`update hv_orders set locker_id = $2 where id = $1`, [c, l.id])).rejects.toThrow();
      await db.query("rollback to savepoint s");
      // Once picked up, the code and locker are free again.
      await q(`update hv_orders set status = 'delivered' where id = $1`, [a]);
      await q(`update hv_orders set pickup_code = '123456', locker_id = $2 where id = $1`, [c, l.id]);
      for (const t of ["hv_kiosks", "hv_lockers"]) {
        const [g] = await q(`select has_table_privilege('authenticated', $1, 'select') as a, has_table_privilege('anon', $1, 'select') as b`, [`public.${t}`]);
        expect(g, t).toEqual({ a: false, b: false });
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
