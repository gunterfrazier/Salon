/** Taking an order's stock: oldest-expiring lot first, only once, shortfalls reported (TEST_DATABASE_URL). */
import pg from "pg";
import { describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("warehouse stock", () => {
  it("takes stock FEFO once and reports what was short", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [b] = await q(`insert into businesses(name, policy_settings) values ('A','{}') returning id`);
      const [br] = await q(`insert into hv_brands(name) values ('WH Test') returning id`);
      const [p] = await q(`insert into hv_products(brand_id, name) values ($1,'Dev') returning id`, [br.id]);
      const [v] = await q(`insert into hv_variants(product_id, sku, wholesale_cents) values ($1,'WH-1',1000) returning id`, [p.id]);
      const [v2] = await q(`insert into hv_variants(product_id, sku, wholesale_cents) values ($1,'WH-2',1000) returning id`, [p.id]);
      const [late] = await q(`insert into hv_lots(variant_id, lot, expires_on, on_hand) values ($1,'LATE','2028-01-01',5) returning id`, [v.id]);
      const [soon] = await q(`insert into hv_lots(variant_id, lot, expires_on, on_hand) values ($1,'SOON','2027-01-01',3) returning id`, [v.id]);
      const [o] = await q(`insert into hv_orders(business_id, payment_method, fulfillment, subtotal_cents, total_cents, status) values ($1,'terms','ship',1,1,'processing') returning id`, [b.id]);
      await q(`insert into hv_order_lines(order_id, variant_id, sku, name, qty, unit_cents, line_cents) values ($1,$2,'WH-1','Dev',4,1,4), ($1,$3,'WH-2','Dev',2,1,2)`, [o.id, v.id, v2.id]);

      const short = (await q(`select hv_take_order_stock($1, 'Sam') as s`, [o.id]))[0].s;
      expect(short).toEqual([{ sku: "WH-2", short: 2 }]);
      const left = await q(`select lot, on_hand from hv_lots where variant_id = $1 order by lot`, [v.id]);
      expect(left).toEqual([{ lot: "LATE", on_hand: 4 }, { lot: "SOON", on_hand: 0 }]);
      expect((await q(`select sum(change)::int as n from hv_stock_moves where order_id = $1`, [o.id]))[0].n).toBe(-4);
      // Only once.
      expect((await q(`select hv_take_order_stock($1, 'Sam') as s`, [o.id]))[0].s).toEqual([]);
      expect((await q(`select on_hand from hv_lots where id = $1`, [late.id]))[0].on_hand).toBe(4);
      expect(soon.id).toBeTruthy();
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});

describe.skipIf(!url)("atomic PO receiving", () => {
  it("rolls back invalid receipts and rejects stale replay", async () => {
    const db = new pg.Client({ connectionString: url });
    await db.connect();
    const q = async (sql: string, v: unknown[] = []) => (await db.query(sql, v)).rows;
    try {
      await db.query("begin");
      const [vendor] = await q("insert into hv_vendors(name) values ('Receipt test') returning id");
      const [brand] = await q("insert into hv_brands(name) values ('Receipt test') returning id");
      const [product] = await q("insert into hv_products(brand_id,name) values ($1,'Receipt test') returning id", [brand.id]);
      const [variant] = await q("insert into hv_variants(product_id,sku,wholesale_cents) values ($1,'RECEIPT-TEST',100) returning id", [product.id]);
      const [po] = await q("insert into hv_pos(vendor_id,status) values ($1,'sent') returning id", [vendor.id]);
      const [line] = await q("insert into hv_po_lines(po_id,variant_id,qty) values ($1,$2,5) returning id", [po.id,variant.id]);
      const receipt = (qty: number, expected_received: number) => ({ line_id: line.id, qty, expected_received });
      const receive = (rows: unknown[]) => q("select hv_receive_po($1,$2::jsonb,'Test') as result",[po.id,JSON.stringify(rows)]);
      await db.query("savepoint invalid");
      await expect(receive([receipt(2,0),receipt(4,2)])).rejects.toThrow();
      await db.query("rollback to savepoint invalid");
      expect((await q("select count(*)::int as n from hv_stock_moves where po_id=$1",[po.id]))[0].n).toBe(0);
      expect((await receive([receipt(2,0)]))[0].result).toEqual({units:2,complete:false});
      await db.query("savepoint replay");
      await expect(receive([receipt(2,0)])).rejects.toThrow();
      await db.query("rollback to savepoint replay");
      expect((await receive([receipt(3,2)]))[0].result).toEqual({units:3,complete:true});
      expect((await q("select sum(change)::int as n from hv_stock_moves where po_id=$1",[po.id]))[0].n).toBe(5);
    } finally {
      await db.query("rollback");
      await db.end();
    }
  });
});
