/** The catalog (with our costs) is HQ-only; SKUs and UPCs are unique (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("Hairvana catalog lockdown", () => {
  it("keeps salon logins out and SKUs unique", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into hv_brands(name, house) values ('Hairvana Test', true) returning id`);
      const [p] = await q(`insert into hv_products(brand_id, name) values ($1, 'Bond Shampoo') returning id`, [b.id]);
      await q(`insert into hv_variants(product_id, sku, upc, wholesale_cents, cost_cents) values ($1, 'HV-T-1', '036000291452', 1800, 900)`, [p.id]);
      await db.query("savepoint s");
      await expect(q(`insert into hv_variants(product_id, sku, wholesale_cents) values ($1, 'HV-T-1', 1)`, [p.id])).rejects.toMatchObject({ code: "23505" });
      await db.query("rollback to savepoint s");
      await expect(q(`insert into hv_variants(product_id, sku, upc, wholesale_cents) values ($1, 'HV-T-2', '036000291452', 1)`, [p.id])).rejects.toMatchObject({ code: "23505" });
      await db.query("rollback to savepoint s");
      expect((await q(`select count(*)::int as n from hv_price_tiers where is_default`))[0].n).toBe(1);
      const [u] = await q(`insert into auth.users(id, email) values (gen_random_uuid(), 'own@x.test') returning id`);
      await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify({ role: "authenticated", sub: u.id, aal: "aal2" }), u.id]);
      await db.query("set local role authenticated");
      for (const t of ["hv_variants", "hv_products", "hv_brands", "hv_vendors", "hv_salon_prices", "hv_accounts", "hv_price_tiers"]) {
        await db.query("savepoint t");
        await expect(q(`select * from ${t}`)).rejects.toMatchObject({ code: "42501" });
        await db.query("rollback to savepoint t");
      }
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
