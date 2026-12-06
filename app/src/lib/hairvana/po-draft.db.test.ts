import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("atomic purchase order draft", () => {
  it("preserves old contents after a failed replacement and rejects edits after sending", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows;
    try {
      await db.query("begin");
      const [vendor] = await q("insert into hv_vendors(name) values ('Draft test') returning id");
      const [brand] = await q("insert into hv_brands(name) values ('Draft test') returning id");
      const [product] = await q("insert into hv_products(brand_id,name) values ($1,'Draft test') returning id", [brand.id]);
      const [variant] = await q("insert into hv_variants(product_id,sku,wholesale_cents) values ($1,'DRAFT-TEST',100) returning id", [product.id]);
      const [po] = await q("insert into hv_pos(vendor_id,status) values ($1,'draft') returning id", [vendor.id]);
      const line = { variant_id: variant.id, qty: 4, cost_cents: 120 };
      const save = (rows: unknown[], note: string) => q("select hv_save_po_draft($1,null,$2,$3::jsonb)", [po.id,note,JSON.stringify(rows)]);
      await save([line], "original");
      await db.query("savepoint duplicate");
      await expect(save([line,line], "new")).rejects.toThrow();
      await db.query("rollback to savepoint duplicate");
      expect(await q("select qty,cost_cents from hv_po_lines where po_id=$1",[po.id])).toEqual([{qty:4,cost_cents:120}]);
      expect((await q("select note from hv_pos where id=$1",[po.id]))[0].note).toBe("original");
      await save([{...line,qty:6}], "changed");
      expect(await q("select qty from hv_po_lines where po_id=$1",[po.id])).toEqual([{qty:6}]);
      await q("update hv_pos set status='sent' where id=$1",[po.id]);
      await db.query("savepoint sent");
      await expect(save([], "bad")).rejects.toThrow(/Only a draft/);
      await db.query("rollback to savepoint sent");
      expect(await q("select qty from hv_po_lines where po_id=$1",[po.id])).toEqual([{qty:6}]);
      await db.query("set local role authenticated");
      await db.query("savepoint rolecheck");
      await expect(save([], "unauthorized")).rejects.toThrow(/permission denied/);
      await db.query("rollback to savepoint rolecheck");
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
