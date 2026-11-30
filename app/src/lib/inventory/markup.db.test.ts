import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("catalog price batches", () => {
  it("changes only selected prices and restores them once", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    try {
      await db.query("begin");
      const [business] = (await db.query("insert into businesses(name,policy_settings) values ('Pricing fixture','{}') returning id,catalog_pricing")).rows;
      const variants = (await db.query("insert into products(business_id,brand,name,variant_label,sku,price_cents,cost_cents) values ($1,'Sample','Shampoo','Travel','SKU-1',1900,1000),($1,'Sample','Shampoo','Large','SKU-2',2500,1500) returning id,price_cents", [business.id])).rows;
      const picks = [{ id: variants[0].id, previous_price: 1900, next_price: 2000, cost: 1000, override_price: null, brand: "Sample", line: null, vendor: null, tags: [] }];
      const [batch] = (await db.query("select apply_catalog_prices($1,$2,$3) id", [business.id, JSON.stringify(business.catalog_pricing), JSON.stringify(picks)])).rows;
      const prices = () => db.query("select price_cents from products where business_id=$1 order by sku", [business.id]).then((result) => result.rows.map((row) => row.price_cents));
      expect(await prices()).toEqual([2000, 2500]);
      await db.query("select undo_catalog_prices($1,$2)", [business.id, batch.id]);
      expect(await prices()).toEqual([1900, 2500]);
      await expect(db.query("select undo_catalog_prices($1,$2)", [business.id, batch.id])).rejects.toMatchObject({ code: "40001" });
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
