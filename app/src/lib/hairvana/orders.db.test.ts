/** Supply orders are server-only; Hairvana is an inventory vendor (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("supply orders lockdown", () => {
  it("numbers orders, keeps them from salon logins, and accepts Hairvana products in inventory", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'buy@x.test') returning id`);
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      await q(`insert into staff(business_id, display_name, auth_user_id, role) values ($1,'Owner',$2,'owner')`, [b.id, u.id]);
      const [o] = await q(`insert into hv_orders(business_id, payment_method, fulfillment, subtotal_cents, total_cents) values ($1,'terms','ship',1000,1000) returning number`, [b.id]);
      expect(Number(o.number)).toBeGreaterThanOrEqual(50001);
      await q(`insert into products(business_id, kind, brand, name, vendor) values ($1,'supply','Hairvana','Foils','hairvana')`, [b.id]);
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: u.id }), u.id]);
      await db.query("set local role authenticated");
      for (const t of ["hv_orders", "hv_order_lines", "hv_tax_certs", "hv_settings"]) {
        await db.query("savepoint s");
        await expect(q(`select * from ${t}`)).rejects.toMatchObject({ code: "42501" });
        await db.query("rollback to savepoint s");
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
